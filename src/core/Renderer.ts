import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export interface RendererConfig {
  canvas?: HTMLCanvasElement;
  container?: HTMLElement;
  width?: number;
  height?: number;
  fov?: number;
  near?: number;
  far?: number;
  minDpr?: number;
  maxDpr?: number;
  toneMappingExposure?: number;
  shadowMapSize?: number;
  enableShadows?: boolean;
}

/**
 * AAA High Performance WebGL2 Renderer for Call of Duty Three.js FPS.
 * Features ACESFilmicToneMapping, SRGBColorSpace, PMREMGenerator studio lighting,
 * PCFSoftShadowMap, capped DPR (1.5-2.0), and responsive resize handling.
 */
export class Renderer {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly pmremGenerator: THREE.PMREMGenerator;
  public readonly envRenderTarget: THREE.WebGLRenderTarget;

  public sunLight!: THREE.DirectionalLight;
  public ambientLight!: THREE.HemisphereLight;

  private readonly config: Omit<Required<RendererConfig>, 'canvas'> & { canvas?: HTMLCanvasElement };
  private readonly container: HTMLElement;
  private resizeObserver: ResizeObserver | null = null;
  private currentWidth = 0;
  private currentHeight = 0;
  private currentDpr = 1.0;
  private isDisposed = false;

  // Flashbang / Damage Vignette fullscreen overlay
  private overlayScene: THREE.Scene;
  private overlayCamera: THREE.OrthographicCamera;
  private overlayMaterial: THREE.ShaderMaterial;
  private overlayMesh: THREE.Mesh;

  // Overlay uniforms state
  private flashIntensity = 0.0;
  private damageVignette = 0.0;

  constructor(config: RendererConfig = {}) {
    this.config = {
      canvas: config.canvas,
      container: config.container ?? document.body,
      width: config.width ?? (typeof window !== 'undefined' ? window.innerWidth : 1920),
      height: config.height ?? (typeof window !== 'undefined' ? window.innerHeight : 1080),
      fov: config.fov ?? 80, // Call of Duty default FOV
      near: config.near ?? 0.05,
      far: config.far ?? 1000,
      minDpr: config.minDpr ?? 1.0,
      maxDpr: config.maxDpr ?? 2.0, // Capped to 2.0 for high-DPI perf
      toneMappingExposure: config.toneMappingExposure ?? 1.1,
      shadowMapSize: config.shadowMapSize ?? 2048,
      enableShadows: config.enableShadows ?? true,
    };

    this.container = this.config.container;

    // 1. Initialize WebGL2 Renderer with high performance context
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.config.canvas,
      powerPreference: 'high-performance',
      antialias: true,
      stencil: false,
      depth: true,
      alpha: false,
      premultipliedAlpha: false,
    });

    // 2. Color Space & HDR Tone Mapping
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.config.toneMappingExposure;

    // 3. Shadow Maps
    if (this.config.enableShadows) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    // 4. Capped Device Pixel Ratio
    this.calculateAndSetDpr();

    // 5. Initialize Camera
    this.camera = new THREE.PerspectiveCamera(
      this.config.fov,
      this.config.width / this.config.height,
      this.config.near,
      this.config.far
    );
    this.camera.position.set(0, 1.7, 0); // Standard COD eye height (1.7m)

    // 6. PMREM Generator for Studio Environment & Image-Based Lighting (IBL)
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremGenerator.compileEquirectangularShader();
    
    // Generate high-fidelity PBR Studio environment map
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = this.pmremGenerator.fromScene(roomEnv, 0.04);
    roomEnv.dispose();

    // 7. Fullscreen Flashbang & Damage Overlay Pass
    this.overlayScene = new THREE.Scene();
    this.overlayCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    
    this.overlayMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uFlashIntensity: { value: 0.0 },
        uDamageIntensity: { value: 0.0 },
        uFlashColor: { value: new THREE.Color(1.0, 1.0, 1.0) },
        uDamageColor: { value: new THREE.Color(0.8, 0.02, 0.02) },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        uniform float uFlashIntensity;
        uniform float uDamageIntensity;
        uniform vec3 uFlashColor;
        uniform vec3 uDamageColor;

        void main() {
          // Vignette calculation for damage
          vec2 center = vUv - 0.5;
          float dist = length(center) * 1.4142; // Normalized 0 to 1 at corners
          float vignette = smoothstep(0.3, 1.0, dist) * uDamageIntensity;

          // Flashbang whiteout
          vec3 col = uFlashColor * uFlashIntensity;
          col += uDamageColor * vignette;

          float alpha = max(uFlashIntensity, vignette * 0.8);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });

    const overlayGeo = new THREE.PlaneGeometry(2, 2);
    this.overlayMesh = new THREE.Mesh(overlayGeo, this.overlayMaterial);
    this.overlayMesh.frustumCulled = false;
    this.overlayScene.add(this.overlayMesh);

    // 8. Mount Canvas to DOM if not already mounted
    if (!this.config.canvas && this.renderer.domElement.parentElement !== this.container) {
      this.renderer.domElement.style.position = 'absolute';
      this.renderer.domElement.style.top = '0';
      this.renderer.domElement.style.left = '0';
      this.renderer.domElement.style.width = '100%';
      this.renderer.domElement.style.height = '100%';
      this.renderer.domElement.style.display = 'block';
      this.renderer.domElement.style.outline = 'none';
      this.container.appendChild(this.renderer.domElement);
    }

    // 9. Resize Handling
    this.setupResizeHandler();
    this.resize(this.config.width, this.config.height);
  }

  /**
   * Set up studio directional lighting and environment on target scene.
   */
  public setupSceneLighting(scene: THREE.Scene): void {
    // Apply studio IBL
    scene.environment = this.envRenderTarget.texture;

    // Ambient / Hemisphere light for soft COD sky and ground bounce
    this.ambientLight = new THREE.HemisphereLight(0xddeeff, 0x222233, 0.45);
    scene.add(this.ambientLight);

    // Sun directional key light with high-res soft shadow map
    this.sunLight = new THREE.DirectionalLight(0xfff8ee, 2.2);
    this.sunLight.position.set(40, 60, 30);
    this.sunLight.castShadow = this.config.enableShadows;

    if (this.config.enableShadows) {
      this.sunLight.shadow.mapSize.width = this.config.shadowMapSize;
      this.sunLight.shadow.mapSize.height = this.config.shadowMapSize;
      this.sunLight.shadow.camera.near = 0.5;
      this.sunLight.shadow.camera.far = 200;

      const d = 50;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;

      this.sunLight.shadow.bias = -0.0001;
      this.sunLight.shadow.normalBias = 0.03;
      this.sunLight.shadow.radius = 2.0; // Soft PCF shadow kernel
    }

    scene.add(this.sunLight);
    scene.add(this.sunLight.target);
  }

  /**
   * Calculates capped device pixel ratio (clamped between minDpr and maxDpr).
   */
  private calculateAndSetDpr(): void {
    const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.currentDpr = Math.min(Math.max(rawDpr, this.config.minDpr), this.config.maxDpr);
    this.renderer.setPixelRatio(this.currentDpr);
  }

  /**
   * Initializes ResizeObserver and window event listeners for responsive rendering.
   */
  private setupResizeHandler(): void {
    if (typeof window === 'undefined') return;

    const onWindowResize = () => {
      if (this.isDisposed) return;
      const width = this.container === document.body ? window.innerWidth : this.container.clientWidth;
      const height = this.container === document.body ? window.innerHeight : this.container.clientHeight;
      this.resize(width, height);
    };

    window.addEventListener('resize', onWindowResize, { passive: true });

    if (typeof ResizeObserver !== 'undefined' && this.container !== document.body) {
      this.resizeObserver = new ResizeObserver((entries) => {
        if (this.isDisposed || entries.length === 0) return;
        const entry = entries[0];
        const width = entry.contentRect.width;
        const height = entry.contentRect.height;
        if (width > 0 && height > 0) {
          this.resize(width, height);
        }
      });
      this.resizeObserver.observe(this.container);
    }
  }

  /**
   * Resize renderer and camera to specific pixel dimensions.
   */
  public resize(width: number, height: number): void {
    if (width <= 0 || height <= 0 || (width === this.currentWidth && height === this.currentHeight)) {
      return;
    }

    this.currentWidth = width;
    this.currentHeight = height;
    this.calculateAndSetDpr();

    this.renderer.setSize(width, height, false);

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Update flashbang intensity and damage vignette uniforms.
   */
  public setFlashbangIntensity(intensity: number): void {
    this.flashIntensity = Math.min(Math.max(intensity, 0.0), 1.0);
    this.overlayMaterial.uniforms.uFlashIntensity.value = this.flashIntensity;
  }

  public setDamageVignette(intensity: number): void {
    this.damageVignette = Math.min(Math.max(intensity, 0.0), 1.0);
    this.overlayMaterial.uniforms.uDamageIntensity.value = this.damageVignette;
  }

  /**
   * Main zero-allocation render method.
   */
  public render(scene: THREE.Scene, camera: THREE.Camera = this.camera): void {
    if (this.isDisposed) return;

    // Render 3D scene
    this.renderer.autoClear = true;
    this.renderer.render(scene, camera);

    // Render post-process overlays if active
    if (this.flashIntensity > 0.001 || this.damageVignette > 0.001) {
      this.renderer.autoClear = false;
      this.renderer.render(this.overlayScene, this.overlayCamera);
    }
  }

  /**
   * Getters for dimensions and state.
   */
  public get width(): number {
    return this.currentWidth;
  }

  public get height(): number {
    return this.currentHeight;
  }

  public get dpr(): number {
    return this.currentDpr;
  }

  public get domElement(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  /**
   * Dispose all WebGL resources, geometries, materials, and listeners.
   */
  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    this.pmremGenerator.dispose();
    this.envRenderTarget.dispose();

    this.overlayMesh.geometry.dispose();
    this.overlayMaterial.dispose();

    this.renderer.dispose();

    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
