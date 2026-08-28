import * as THREE from 'three';
import { ProceduralTextures } from '../utils/ProceduralTextures';

interface BloodParticle {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: THREE.Color;
}

interface BloodDecal {
  mesh: THREE.Mesh;
  currentScale: number;
  targetScale: number;
  alpha: number;
  life: number;
  maxLife: number;
}

/**
 * High-performance GPU blood particle and decal manager with zero allocation in tick loops.
 */
export class BloodFXManager {
  private static instance: BloodFXManager | null = null;
  private scene: THREE.Scene;

  // Particle System
  private maxParticles = 600;
  private particles: BloodParticle[] = [];
  private particleGeometry: THREE.BufferGeometry;
  private particleMaterial: THREE.PointsMaterial;
  private particlePoints: THREE.Points;
  private positionsArray: Float32Array;
  private colorsArray: Float32Array;

  // Decals
  private decals: BloodDecal[] = [];
  private decalGeometry: THREE.PlaneGeometry;
  private decalMaterialCache: THREE.MeshBasicMaterial[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    // Initialize point cloud for blood droplets and mist
    this.positionsArray = new Float32Array(this.maxParticles * 3);
    this.colorsArray = new Float32Array(this.maxParticles * 3);

    this.particleGeometry = new THREE.BufferGeometry();
    this.particleGeometry.setAttribute('position', new THREE.BufferAttribute(this.positionsArray, 3));
    this.particleGeometry.setAttribute('color', new THREE.BufferAttribute(this.colorsArray, 3));

    this.particleMaterial = new THREE.PointsMaterial({
      size: 0.12,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.NormalBlending
    });

    this.particlePoints = new THREE.Points(this.particleGeometry, this.particleMaterial);
    this.particlePoints.frustumCulled = false;
    this.scene.add(this.particlePoints);

    // Decal base geometry
    this.decalGeometry = new THREE.PlaneGeometry(1, 1);
    this.decalGeometry.rotateX(-Math.PI / 2); // Flat on floor
  }

  public static getInstance(scene?: THREE.Scene): BloodFXManager {
    if (!this.instance) {
      if (!scene) throw new Error('Scene required for BloodFXManager initialization');
      this.instance = new BloodFXManager(scene);
    }
    return this.instance;
  }

  /**
   * Spawns a directional burst of blood mist and droplets upon projectile impact
   */
  public spawnBloodBurst(
    position: THREE.Vector3,
    impactNormal: THREE.Vector3,
    intensity: number = 1.0,
    isHeadshot: boolean = false
  ): void {
    const count = Math.min(
      this.maxParticles - this.particles.length,
      Math.floor((isHeadshot ? 45 : 22) * intensity)
    );

    const baseRed = isHeadshot ? 0.7 : 0.55;

    for (let i = 0; i < count; i++) {
      // Directional cone outward from impact normal with spread
      const spread = isHeadshot ? 0.8 : 0.5;
      const velocity = new THREE.Vector3(
        (Math.random() - 0.5) * spread + impactNormal.x * 0.7,
        Math.random() * spread + Math.max(0.2, impactNormal.y * 0.5) + (isHeadshot ? 1.5 : 0.5),
        (Math.random() - 0.5) * spread + impactNormal.z * 0.7
      ).multiplyScalar(2.0 + Math.random() * (isHeadshot ? 5.0 : 3.0));

      const particle: BloodParticle = {
        position: position.clone().add(
          new THREE.Vector3(
            (Math.random() - 0.5) * 0.1,
            (Math.random() - 0.5) * 0.1,
            (Math.random() - 0.5) * 0.1
          )
        ),
        velocity,
        size: isHeadshot ? 0.14 : 0.09,
        alpha: 1.0,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.45,
        color: new THREE.Color(
          baseRed + (Math.random() - 0.5) * 0.15,
          0.02 + Math.random() * 0.03,
          0.04 + Math.random() * 0.03
        )
      };

      this.particles.push(particle);
    }
  }

  /**
   * Spawns an expanding blood pool decal underneath a fallen combatant
   */
  public spawnFloorBloodDecal(position: THREE.Vector3, finalRadius: number = 0.9): void {
    const variantIndex = Math.floor(Math.random() * 4);
    const texture = ProceduralTextures.getBloodSplatterTexture(variantIndex);

    const material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    });

    const mesh = new THREE.Mesh(this.decalGeometry, material);
    mesh.position.set(position.x, position.y + 0.02 + Math.random() * 0.005, position.z);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    mesh.scale.set(0.1, 0.1, 0.1);

    this.scene.add(mesh);

    this.decals.push({
      mesh,
      currentScale: 0.1,
      targetScale: finalRadius * (0.8 + Math.random() * 0.4),
      alpha: 0.9,
      life: 0,
      maxLife: 25.0 // Persistent decal for 25s
    });

    // Cap active decals to prevent memory buildup
    if (this.decals.length > 30) {
      const oldest = this.decals.shift();
      if (oldest) {
        this.scene.remove(oldest.mesh);
        (oldest.mesh.material as THREE.Material).dispose();
      }
    }
  }

  /**
   * Updates physics for all active blood particles and decals
   */
  public update(delta: number): void {
    const gravity = -9.8;

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += delta;

      if (p.life >= p.maxLife || p.position.y < 0.02) {
        this.particles.splice(i, 1);
        continue;
      }

      // Gravity and air drag
      p.velocity.y += gravity * delta;
      p.velocity.multiplyScalar(Math.pow(0.92, delta * 60));
      p.position.addScaledVector(p.velocity, delta);

      // Fade out near end of life
      p.alpha = Math.max(0, 1.0 - p.life / p.maxLife);
    }

    // Write to GPU buffer
    const posAttr = this.particleGeometry.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.particleGeometry.getAttribute('color') as THREE.BufferAttribute;

    const count = this.particles.length;
    for (let i = 0; i < this.maxParticles; i++) {
      if (i < count) {
        const p = this.particles[i];
        this.positionsArray[i * 3] = p.position.x;
        this.positionsArray[i * 3 + 1] = p.position.y;
        this.positionsArray[i * 3 + 2] = p.position.z;

        this.colorsArray[i * 3] = p.color.r * p.alpha;
        this.colorsArray[i * 3 + 1] = p.color.g * p.alpha;
        this.colorsArray[i * 3 + 2] = p.color.b * p.alpha;
      } else {
        this.positionsArray[i * 3] = 0;
        this.positionsArray[i * 3 + 1] = -100;
        this.positionsArray[i * 3 + 2] = 0;
      }
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;

    // Update decals
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i];
      d.life += delta;

      // Expand pool smoothly over first 2 seconds
      if (d.currentScale < d.targetScale) {
        d.currentScale = THREE.MathUtils.lerp(d.currentScale, d.targetScale, delta * 2.5);
        d.mesh.scale.set(d.currentScale, d.currentScale, d.currentScale);
      }

      // Fade out slowly in last 5 seconds
      if (d.life > d.maxLife - 5.0) {
        d.alpha = Math.max(0, (d.maxLife - d.life) / 5.0);
        (d.mesh.material as THREE.MeshBasicMaterial).opacity = d.alpha;
      }

      if (d.life >= d.maxLife) {
        this.scene.remove(d.mesh);
        (d.mesh.material as THREE.Material).dispose();
        this.decals.splice(i, 1);
      }
    }
  }

  /**
   * Dispose all resources
   */
  public dispose(): void {
    this.scene.remove(this.particlePoints);
    this.particleGeometry.dispose();
    this.particleMaterial.dispose();

    for (const d of this.decals) {
      this.scene.remove(d.mesh);
      (d.mesh.material as THREE.Material).dispose();
    }
    this.decals = [];
    this.particles = [];
    this.decalGeometry.dispose();
    BloodFXManager.instance = null;
  }
}
