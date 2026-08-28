import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/**
 * Modern Warfare Style Custom Tactical Post-Processing Shader.
 * Integrates:
 * 1. Gritty Modern Warfare Color Grading (Bleach bypass, lifted cool shadows, warm highlights, desaturated tones)
 * 2. Filmic Procedural Animated Grain
 * 3. Optical Lens Vignette
 * 4. Dynamic Chromatic Aberration (Recoil & Damage Spikes)
 * 5. Radial Speed Distortion
 */
export const TacticalPostShader = {
  name: 'TacticalPostShader',
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uGrainIntensity: { value: 0.05 },
    uVignetteDarkness: { value: 0.95 },
    uVignetteOffset: { value: 1.1 },
    uChromaticAberration: { value: 0.002 },
    uContrast: { value: 1.12 },
    uSaturation: { value: 0.88 },
    uRadialSpeedBlur: { value: 0.0 }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrainIntensity;
    uniform float uVignetteDarkness;
    uniform float uVignetteOffset;
    uniform float uChromaticAberration;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uRadialSpeedBlur;
    varying vec2 vUv;

    // High quality pseudo-random noise generator
    float random(vec2 p) {
      vec2 k1 = vec2(
        23.14069263277926, // e^pi (Gelfond's constant)
        2.665144142690225 // 2^sqrt(2) (Gelfond-Schneider constant)
      );
      return fract(cos(dot(p, k1)) * 12345.678);
    }

    void main() {
      vec2 uv = vUv;
      vec2 center = vec2(0.5, 0.5);
      vec2 dir = uv - center;
      float dist = length(dir);

      // 1. Chromatic Aberration (Radial color channel displacement)
      float ca = uChromaticAberration * (dist * 1.5);
      float r = texture2D(tDiffuse, uv + normalize(dir) * ca).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv - normalize(dir) * ca).b;
      vec3 color = vec3(r, g, b);

      // 2. Radial Speed Blur (during sprint/slash)
      if (uRadialSpeedBlur > 0.001) {
        vec3 blurColor = vec3(0.0);
        float samples = 5.0;
        for (float i = 0.0; i < 5.0; i++) {
          float scale = 1.0 - uRadialSpeedBlur * (i / samples) * dist;
          blurColor += texture2D(tDiffuse, center + dir * scale).rgb;
        }
        color = mix(color, blurColor / samples, 0.5);
      }

      // 3. Modern Warfare Color Grading & Bleach-Bypass Contrast
      // Desaturation
      float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = mix(vec3(luma), color, uSaturation);

      // S-curve Contrast adjustment
      color = (color - 0.5) * uContrast + 0.5;

      // Gritty Tactical Color Tinting (lifted cool cyan shadows, warm amber highlights)
      vec3 shadowTint = vec3(0.85, 0.92, 1.02);
      vec3 highlightTint = vec3(1.05, 1.02, 0.95);
      color *= mix(shadowTint, highlightTint, clamp(luma, 0.0, 1.0));

      // 4. Filmic Animated Grain
      float grain = (random(uv * 2.0 + fract(uTime * 17.0)) - 0.5) * uGrainIntensity;
      color += grain;

      // 5. Optical Lens Vignette
      float vignette = smoothstep(uVignetteOffset, uVignetteOffset - 0.55, dist);
      color *= mix(1.0 - uVignetteDarkness, 1.0, vignette);

      gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
    }
  `
};

/**
 * AAA Post-Processing Pipeline Manager.
 * Orchestrates UnrealBloomPass, SSAOPass, and Custom Tactical ShaderPass.
 */
export class PostProcessing {
  public composer: EffectComposer;
  public renderPass: RenderPass;
  public bloomPass: UnrealBloomPass;
  public ssaoPass?: SSAOPass;
  public tacticalPass: ShaderPass;
  public outputPass: OutputPass;

  // Dynamic parameters
  private targetCA = 0.002;
  private currentCA = 0.002;
  private targetSpeedBlur = 0.0;
  private currentSpeedBlur = 0.0;
  private time = 0;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    width = window.innerWidth,
    height = window.innerHeight,
    enableSSAO = false
  ) {
    this.composer = new EffectComposer(renderer);

    // 1. Base Scene Render Pass
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    // 2. SSAO Pass (Optional, for contact shadows)
    if (enableSSAO) {
      try {
        this.ssaoPass = new SSAOPass(scene, camera, width, height);
        this.ssaoPass.kernelRadius = 12;
        this.ssaoPass.minDistance = 0.001;
        this.ssaoPass.maxDistance = 0.15;
        this.composer.addPass(this.ssaoPass);
      } catch (err) {
        console.warn('[PostProcessing] SSAO pass initialization skipped:', err);
      }
    }

    // 3. UnrealBloomPass (Fine-tuned for holographic sights, laser beam, sparks & muzzle flash)
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.55,  // strength
      0.35,  // radius
      0.82   // threshold (only bright glowing elements bloom)
    );
    this.composer.addPass(this.bloomPass);

    // 4. Custom Tactical Post Shader Pass (Modern Warfare LUT, Grain, Vignette, CA)
    this.tacticalPass = new ShaderPass(TacticalPostShader);
    this.composer.addPass(this.tacticalPass);

    // 5. Output Pass (Proper color space conversion)
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  /**
   * Triggers a momentary Chromatic Aberration & Lens Jolt Spike (on weapon fire, explosion, or damage).
   */
  public triggerImpactShock(intensity = 0.02) {
    this.currentCA = intensity;
  }

  /**
   * Sets the sprint speed radial blur intensity.
   */
  public setSpeedBlur(intensity: number) {
    this.targetSpeedBlur = intensity;
  }

  /**
   * Resizes all internal render targets when window dimensions change.
   */
  public setSize(width: number, height: number) {
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(width, height);
    if (this.ssaoPass) {
      this.ssaoPass.setSize(width, height);
    }
  }

  /**
   * Updates time uniform and smoothly relaxes CA & speed blur back to idle levels.
   */
  public update(delta: number) {
    const dt = Math.min(delta, 0.1);
    this.time += dt;

    // Decay Chromatic Aberration back to baseline (0.002)
    this.currentCA = THREE.MathUtils.lerp(this.currentCA, this.targetCA, dt * 8.0);
    this.currentSpeedBlur = THREE.MathUtils.lerp(this.currentSpeedBlur, this.targetSpeedBlur, dt * 10.0);

    const uniforms = this.tacticalPass.uniforms;
    if (uniforms) {
      uniforms.uTime.value = this.time;
      uniforms.uChromaticAberration.value = this.currentCA;
      uniforms.uRadialSpeedBlur.value = this.currentSpeedBlur;
    }
  }

  /**
   * Renders the post-processed frame.
   */
  public render(delta: number) {
    this.update(delta);
    this.composer.render(delta);
  }
}
