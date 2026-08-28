import * as THREE from 'three';
import { MaterialKit } from './MaterialKit';

/**
 * AAA Tactical Environment Lighting & Atmospheric Effects.
 * Features directional sunlight with cascaded shadow setup, cool ambient sky fill,
 * volumetric god rays (light shafts) streaming through skylights, flickering indoor
 * fluorescent point lights, and 2500+ instanced airborne dust motes.
 */
export class EnvironmentLighting {
  public sunLight: THREE.DirectionalLight;
  public hemiLight: THREE.HemisphereLight;
  public godRays: THREE.Mesh[] = [];
  public indoorLights: { light: THREE.PointLight; baseIntensity: number; flickerOffset: number }[] = [];
  public dustPoints: THREE.Points;
  private dustPositions: Float32Array;
  private dustVelocities: Float32Array;
  private time = 0;

  constructor(scene: THREE.Scene, skylightPositions: THREE.Vector3[] = [], indoorLightPositions: THREE.Vector3[] = []) {
    // -------------------------------------------------------------
    // 1. Direct Outdoor Sunlight with Tuned Shadows
    // -------------------------------------------------------------
    this.sunLight = new THREE.DirectionalLight(0xfff3db, 2.6);
    this.sunLight.position.set(45, 60, 35);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 0.5;
    this.sunLight.shadow.camera.far = 160;
    this.sunLight.shadow.camera.left = -50;
    this.sunLight.shadow.camera.right = 50;
    this.sunLight.shadow.camera.top = 50;
    this.sunLight.shadow.camera.bottom = -50;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.radius = 2.0;
    scene.add(this.sunLight);

    // -------------------------------------------------------------
    // 2. Cool Ambient Hemisphere Fill (Modern Warfare Color Tone)
    // -------------------------------------------------------------
    this.hemiLight = new THREE.HemisphereLight(0xb2d0f5, 0x3d352c, 0.95);
    this.hemiLight.position.set(0, 50, 0);
    scene.add(this.hemiLight);

    // -------------------------------------------------------------
    // 3. Volumetric God Rays (Light Shafts through Skylights)
    // -------------------------------------------------------------
    const godRayShader = {
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewPosition;
        void main() {
          vUv = uv;
          vNormal = normalize(normalMatrix * normal);
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vViewPosition = -mvPosition.xyz;
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewPosition;
        void main() {
          // Vertical linear fade from top to bottom
          float verticalFade = (1.0 - vUv.y);
          // Radial cylinder / edge falloff
          float edgeFade = sin(vUv.x * 3.14159);
          // Subtle animated dust noise drift
          float noise = sin(vUv.y * 20.0 - uTime * 1.5 + vUv.x * 10.0) * 0.15 + 0.85;

          float alpha = verticalFade * edgeFade * noise * 0.38;
          gl_FragColor = vec4(uColor, alpha);
        }
      `
    };

    skylightPositions.forEach((pos, idx) => {
      const godRayMat = new THREE.ShaderMaterial({
        vertexShader: godRayShader.vertexShader,
        fragmentShader: godRayShader.fragmentShader,
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color(0xfffae0) }
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      });

      // Cone/pyramid geometry angling down with the sunlight vector
      const shaftGeom = new THREE.CylinderGeometry(1.5, 4.2, 9.0, 16, 8, true);
      const shaft = new THREE.Mesh(shaftGeom, godRayMat);
      shaft.position.set(pos.x - 1.5, pos.y - 4.5, pos.z - 1.2);
      shaft.rotation.z = 0.22;
      shaft.rotation.x = 0.18;
      scene.add(shaft);
      this.godRays.push(shaft);
    });

    // -------------------------------------------------------------
    // 4. Flickering Indoor Fluorescent Lights
    // -------------------------------------------------------------
    indoorLightPositions.forEach((pos, i) => {
      const ptLight = new THREE.PointLight(0xddeeff, 1.8, 16, 1.8);
      ptLight.position.copy(pos);
      scene.add(ptLight);

      this.indoorLights.push({
        light: ptLight,
        baseIntensity: 1.8,
        flickerOffset: i * 1.73
      });
    });

    // -------------------------------------------------------------
    // 5. Airborne Dust Motes System (2500 particles with Brownian motion)
    // -------------------------------------------------------------
    const dustCount = 2500;
    const dustGeom = new THREE.BufferGeometry();
    this.dustPositions = new Float32Array(dustCount * 3);
    this.dustVelocities = new Float32Array(dustCount * 3);

    for (let i = 0; i < dustCount; i++) {
      const i3 = i * 3;
      this.dustPositions[i3] = (Math.random() - 0.5) * 80;
      this.dustPositions[i3 + 1] = Math.random() * 12 + 0.2;
      this.dustPositions[i3 + 2] = (Math.random() - 0.5) * 80;

      this.dustVelocities[i3] = (Math.random() - 0.5) * 0.4;
      this.dustVelocities[i3 + 1] = (Math.random() - 0.5) * 0.15;
      this.dustVelocities[i3 + 2] = (Math.random() - 0.5) * 0.4;
    }

    dustGeom.setAttribute('position', new THREE.BufferAttribute(this.dustPositions, 3));
    const dustMat = MaterialKit.getInstance().get('dustMote') as THREE.PointsMaterial;
    this.dustPoints = new THREE.Points(dustGeom, dustMat);
    scene.add(this.dustPoints);
  }

  /**
   * Update dynamic lights, god ray uniforms, and airborne dust particles.
   */
  public update(delta: number) {
    const dt = Math.min(delta, 0.1);
    this.time += dt;

    // 1. Update God Rays Shader Time
    this.godRays.forEach(ray => {
      const mat = ray.material as THREE.ShaderMaterial;
      if (mat.uniforms && mat.uniforms.uTime) {
        mat.uniforms.uTime.value = this.time;
      }
    });

    // 2. Flickering Fluorescent Lights Simulation
    this.indoorLights.forEach(item => {
      const noise1 = Math.sin(this.time * 25.0 + item.flickerOffset);
      const noise2 = Math.sin(this.time * 65.0 + item.flickerOffset * 2.1);
      const isDropout = Math.random() < 0.008; // occasional micro-dropout

      if (isDropout) {
        item.light.intensity = item.baseIntensity * 0.2;
      } else {
        const flicker = (noise1 * 0.08 + noise2 * 0.04);
        item.light.intensity = item.baseIntensity * (1.0 + flicker);
      }
    });

    // 3. Update Dust Motes with Brownian Motion
    const posAttr = this.dustPoints.geometry.attributes.position as THREE.BufferAttribute;
    const array = posAttr.array as Float32Array;

    for (let i = 0; i < array.length; i += 3) {
      // Drift
      array[i] += this.dustVelocities[i] * dt;
      array[i + 1] += this.dustVelocities[i + 1] * dt + Math.sin(this.time + i) * 0.002;
      array[i + 2] += this.dustVelocities[i + 2] * dt;

      // Wrap around bounding volume
      if (array[i] < -40) array[i] = 40;
      if (array[i] > 40) array[i] = -40;
      if (array[i + 1] < 0.2) array[i + 1] = 12.0;
      if (array[i + 1] > 12.0) array[i + 1] = 0.2;
      if (array[i + 2] < -40) array[i + 2] = 40;
      if (array[i + 2] > 40) array[i + 2] = -40;
    }

    posAttr.needsUpdate = true;
  }
}
