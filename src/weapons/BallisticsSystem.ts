import * as THREE from 'three';
import { SpatialGrid } from '../core/SpatialGrid.js';
import { HitResult, SoundTriggerCallback, SoundTriggerType, SurfaceType } from '../types/index.js';

export interface BallisticsConfig {
  maxBullets?: number;
  maxSparks?: number;
  maxDustPuffs?: number;
  maxDecals?: number;
  gravity?: number;
  tracerLength?: number;
  tracerRadius?: number;
}

interface Bullet {
  active: boolean;
  position: THREE.Vector3;
  prevPosition: THREE.Vector3;
  velocity: THREE.Vector3;
  damage: number;
  headshotMultiplier: number;
  traveledDistance: number;
  maxRange: number;
  lifetime: number;
  shooterId: string;
  tracerMesh: THREE.Mesh;
}

interface SparkParticle {
  active: boolean;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
  size: number;
}

interface DustParticle {
  active: boolean;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  scale: number;
  maxScale: number;
  life: number;
  maxLife: number;
  opacity: number;
  rotation: number;
  rotSpeed: number;
  mesh: THREE.Sprite;
}

interface BulletDecal {
  active: boolean;
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
}

/**
 * AAA Ballistics Simulation & Impact VFX System for Call of Duty Three.js FPS.
 * Features high-velocity bullet tracers, continuous raycast collision with hitbox discrimination,
 * bouncing metal/concrete sparks, expanding dust puffs, normal-mapped bullet hole decals,
 * glancing-angle ricochets, and camera near-miss whizby sound triggers.
 */
export class BallisticsSystem {
  public readonly scene: THREE.Scene;
  public readonly spatialGrid: SpatialGrid;

  // Configuration
  private readonly maxBullets: number;
  private readonly maxSparks: number;
  private readonly maxDustPuffs: number;
  private readonly maxDecals: number;
  private readonly gravity: number;
  private readonly tracerLength: number;

  // Pools
  private readonly bullets: Bullet[] = [];
  private readonly sparks: SparkParticle[] = [];
  private readonly dustPuffs: DustParticle[] = [];
  private readonly decals: BulletDecal[] = [];
  private decalIndex = 0;

  // Visual Groups
  public readonly group = new THREE.Group();
  private readonly bulletGroup = new THREE.Group();
  private readonly sparkInstancedMesh: THREE.InstancedMesh;
  private readonly dustGroup = new THREE.Group();
  private readonly decalGroup = new THREE.Group();

  // Materials & Textures
  private readonly tracerMaterial: THREE.MeshBasicMaterial;
  private readonly tracerGeometry: THREE.BufferGeometry;
  private readonly sparkMaterial: THREE.MeshBasicMaterial;
  private readonly dustTexture: THREE.CanvasTexture;
  private readonly decalMaterial: THREE.MeshStandardMaterial;
  private readonly decalGeometry: THREE.PlaneGeometry;

  // Audio Callback
  public onSoundTrigger: SoundTriggerCallback | null = null;

  // Zero-allocation scratch objects
  private readonly scratchRayDir = new THREE.Vector3();
  private readonly scratchHit = {
    hit: false,
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 1, 0),
    distance: 0,
    hitbox: 'torso' as const,
    surface: 'concrete' as const,
    entityId: null as string | null,
    damage: 0,
    isHeadshot: false,
    penetrated: false,
  };
  private readonly scratchMatrix = new THREE.Matrix4();
  private readonly scratchPosition = new THREE.Vector3();
  private readonly scratchQuaternion = new THREE.Quaternion();
  private readonly scratchScale = new THREE.Vector3();
  private readonly scratchForward = new THREE.Vector3(0, 0, -1);
  private readonly scratchUp = new THREE.Vector3(0, 1, 0);

  constructor(scene: THREE.Scene, spatialGrid: SpatialGrid, config: BallisticsConfig = {}) {
    this.scene = scene;
    this.spatialGrid = spatialGrid;

    this.maxBullets = config.maxBullets ?? 128;
    this.maxSparks = config.maxSparks ?? 256;
    this.maxDustPuffs = config.maxDustPuffs ?? 64;
    this.maxDecals = config.maxDecals ?? 96;
    this.gravity = config.gravity ?? 9.81 * 1.5;
    this.tracerLength = config.tracerLength ?? 2.8;

    this.group.name = 'BallisticsSystem';
    this.group.add(this.bulletGroup);
    this.group.add(this.dustGroup);
    this.group.add(this.decalGroup);
    scene.add(this.group);

    // 1. Bullet Tracer Assets
    this.tracerGeometry = new THREE.CylinderGeometry(0.015, 0.015, 1.0, 5);
    this.tracerGeometry.rotateX(Math.PI * 0.5); // Align along Z axis
    this.tracerMaterial = new THREE.MeshBasicMaterial({
      color: 0xffcc44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    for (let i = 0; i < this.maxBullets; i++) {
      const mesh = new THREE.Mesh(this.tracerGeometry, this.tracerMaterial);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.bulletGroup.add(mesh);

      this.bullets.push({
        active: false,
        position: new THREE.Vector3(),
        prevPosition: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        damage: 34,
        headshotMultiplier: 2.5,
        traveledDistance: 0,
        maxRange: 500,
        lifetime: 0,
        shooterId: '',
        tracerMesh: mesh,
      });
    }

    // 2. Instanced Sparks System
    const sparkGeo = new THREE.BoxGeometry(0.025, 0.025, 0.06);
    this.sparkMaterial = new THREE.MeshBasicMaterial({
      color: 0xffaa22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparkInstancedMesh = new THREE.InstancedMesh(sparkGeo, this.sparkMaterial, this.maxSparks);
    this.sparkInstancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparkInstancedMesh.count = 0;
    this.sparkInstancedMesh.frustumCulled = false;
    this.group.add(this.sparkInstancedMesh);

    for (let i = 0; i < this.maxSparks; i++) {
      this.sparks.push({
        active: false,
        position: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        life: 0,
        maxLife: 0.3,
        size: 1.0,
      });
    }

    // 3. Concrete Dust Puffs
    this.dustTexture = new THREE.CanvasTexture(this.createDustTexture());
    for (let i = 0; i < this.maxDustPuffs; i++) {
      const dustMat = new THREE.SpriteMaterial({
        map: this.dustTexture,
        color: 0xd0c8b8,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(dustMat);
      sprite.visible = false;
      this.dustGroup.add(sprite);

      this.dustPuffs.push({
        active: false,
        position: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        scale: 0.2,
        maxScale: 1.2,
        life: 0,
        maxLife: 0.6,
        opacity: 0.7,
        rotation: 0,
        rotSpeed: 0,
        mesh: sprite,
      });
    }

    // 4. Bullet Hole Decals with Normal & Diffuse Texture
    const decalDiffuse = new THREE.CanvasTexture(this.createDecalDiffuse());
    const decalNormal = new THREE.CanvasTexture(this.createDecalNormal());

    this.decalGeometry = new THREE.PlaneGeometry(0.14, 0.14);
    this.decalMaterial = new THREE.MeshStandardMaterial({
      map: decalDiffuse,
      normalMap: decalNormal,
      normalScale: new THREE.Vector2(1.5, 1.5),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      roughness: 0.85,
      metalness: 0.1,
    });

    for (let i = 0; i < this.maxDecals; i++) {
      const decalMesh = new THREE.Mesh(this.decalGeometry, this.decalMaterial.clone());
      decalMesh.visible = false;
      this.decalGroup.add(decalMesh);

      this.decals.push({
        active: false,
        mesh: decalMesh,
        age: 0,
        maxAge: 20.0,
      });
    }
  }

  /**
   * Procedural Dust Puff Cloud Texture.
   */
  private createDustTexture(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
      grad.addColorStop(0.0, 'rgba(230, 220, 205, 0.8)');
      grad.addColorStop(0.4, 'rgba(210, 200, 185, 0.45)');
      grad.addColorStop(0.8, 'rgba(180, 170, 155, 0.12)');
      grad.addColorStop(1.0, 'rgba(160, 150, 135, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
    }
    return canvas;
  }

  /**
   * Procedural Bullet Hole Decal Diffuse Map.
   */
  private createDecalDiffuse(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      // Background transparent
      ctx.clearRect(0, 0, 128, 128);

      // Chipped concrete crater
      const grad = ctx.createRadialGradient(64, 64, 12, 64, 64, 56);
      grad.addColorStop(0.0, 'rgba(20, 18, 16, 1.0)'); // Dark deep hole
      grad.addColorStop(0.3, 'rgba(50, 45, 40, 0.95)');
      grad.addColorStop(0.6, 'rgba(90, 85, 80, 0.7)');
      grad.addColorStop(0.85, 'rgba(140, 135, 125, 0.3)');
      grad.addColorStop(1.0, 'rgba(160, 155, 145, 0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(64, 64, 56, 0, Math.PI * 2);
      ctx.fill();

      // Deep center hole
      ctx.fillStyle = '#080808';
      ctx.beginPath();
      ctx.arc(64, 64, 12, 0, Math.PI * 2);
      ctx.fill();

      // Cracks & fracture lines
      ctx.strokeStyle = 'rgba(25, 22, 20, 0.85)';
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
        ctx.beginPath();
        ctx.moveTo(64 + Math.cos(angle) * 12, 64 + Math.sin(angle) * 12);
        ctx.lineTo(64 + Math.cos(angle) * 54, 64 + Math.sin(angle) * 54);
        ctx.stroke();
      }
    }
    return canvas;
  }

  /**
   * Procedural Bullet Hole Normal Map for surface depth and chipping.
   */
  private createDecalNormal(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      // Base flat normal (128, 128, 255)
      ctx.fillStyle = 'rgb(128, 128, 255)';
      ctx.fillRect(0, 0, 128, 128);

      const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 52);
      grad.addColorStop(0.0, 'rgb(128, 128, 255)');
      grad.addColorStop(0.4, 'rgb(160, 100, 230)');
      grad.addColorStop(0.8, 'rgb(100, 150, 220)');
      grad.addColorStop(1.0, 'rgb(128, 128, 255)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(64, 64, 52, 0, Math.PI * 2);
      ctx.fill();
    }
    return canvas;
  }

  /**
   * Spawn a high-velocity bullet into the simulation.
   */
  public spawnBullet(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    damage: number,
    speed: number,
    headshotMultiplier: number,
    shooterId = 'player'
  ): void {
    for (let i = 0; i < this.maxBullets; i++) {
      const b = this.bullets[i];
      if (!b.active) {
        b.active = true;
        b.position.copy(origin);
        b.prevPosition.copy(origin);
        b.velocity.copy(direction).normalize().multiplyScalar(speed);
        b.damage = damage;
        b.headshotMultiplier = headshotMultiplier;
        b.traveledDistance = 0;
        b.lifetime = 0;
        b.shooterId = shooterId;

        b.tracerMesh.visible = true;
        b.tracerMesh.position.copy(origin);
        b.tracerMesh.scale.set(1, 1, 0.01);
        break;
      }
    }
  }

  /**
   * Spawn bullet impact sparks for hard surfaces.
   */
  public spawnSparks(point: THREE.Vector3, normal: THREE.Vector3, count = 12): void {
    let spawned = 0;
    for (let i = 0; i < this.maxSparks && spawned < count; i++) {
      const s = this.sparks[i];
      if (!s.active) {
        s.active = true;
        s.position.copy(point).addScaledVector(normal, 0.02);

        // Reflection direction with random hemispherical spread
        const randX = (Math.random() - 0.5) * 1.6;
        const randY = (Math.random() - 0.5) * 1.6;
        const randZ = (Math.random() - 0.5) * 1.6;
        const speed = THREE.MathUtils.randFloat(6.0, 18.0);

        s.velocity.copy(normal).add(new THREE.Vector3(randX, randY, randZ)).normalize().multiplyScalar(speed);
        s.life = 0;
        s.maxLife = THREE.MathUtils.randFloat(0.15, 0.35);
        s.size = THREE.MathUtils.randFloat(0.8, 1.4);
        spawned++;
      }
    }
  }

  /**
   * Spawn expanding concrete dust puff.
   */
  public spawnDustPuff(point: THREE.Vector3, normal: THREE.Vector3): void {
    for (let i = 0; i < this.maxDustPuffs; i++) {
      const d = this.dustPuffs[i];
      if (!d.active) {
        d.active = true;
        d.position.copy(point).addScaledVector(normal, 0.08);
        d.velocity.copy(normal).multiplyScalar(THREE.MathUtils.randFloat(0.5, 1.8));
        d.velocity.y += 0.4; // Rise upward
        d.scale = 0.2;
        d.maxScale = THREE.MathUtils.randFloat(0.8, 1.4);
        d.life = 0;
        d.maxLife = THREE.MathUtils.randFloat(0.4, 0.7);
        d.opacity = 0.75;
        d.rotation = Math.random() * Math.PI * 2;
        d.rotSpeed = (Math.random() - 0.5) * 1.5;

        d.mesh.visible = true;
        d.mesh.position.copy(d.position);
        d.mesh.scale.set(d.scale, d.scale, d.scale);
        d.mesh.material.opacity = d.opacity;
        d.mesh.material.rotation = d.rotation;
        break;
      }
    }
  }

  /**
   * Spawn normal-mapped bullet hole decal on hit surface.
   */
  public spawnDecal(point: THREE.Vector3, normal: THREE.Vector3): void {
    const decal = this.decals[this.decalIndex];
    this.decalIndex = (this.decalIndex + 1) % this.maxDecals;

    decal.active = true;
    decal.age = 0;
    decal.mesh.visible = true;

    // Offset slightly along normal to prevent Z-fighting
    decal.mesh.position.copy(point).addScaledVector(normal, 0.003);

    // Align decal plane to hit normal
    this.scratchQuaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    decal.mesh.quaternion.copy(this.scratchQuaternion);

    // Apply random roll rotation around normal
    decal.mesh.rotateZ(Math.random() * Math.PI * 2);

    (decal.mesh.material as THREE.MeshStandardMaterial).opacity = 1.0;
  }

  /**
   * Main Fixed Update Loop for Ballistics (deterministic 60Hz physics).
   */
  public update(dt: number, cameraPosition?: THREE.Vector3): void {
    // 1. Bullets Simulation
    for (let i = 0; i < this.maxBullets; i++) {
      const b = this.bullets[i];
      if (!b.active) continue;

      b.lifetime += dt;
      b.prevPosition.copy(b.position);

      // Apply gravity drop
      b.velocity.y -= this.gravity * dt;

      // Displace position
      b.position.addScaledVector(b.velocity, dt);

      // Traveled distance
      this.scratchRayDir.subVectors(b.position, b.prevPosition);
      const stepDist = this.scratchRayDir.length();
      b.traveledDistance += stepDist;

      if (stepDist > 0.001) {
        this.scratchRayDir.multiplyScalar(1.0 / stepDist);

        // Raycast against Spatial Grid
        const hit = this.spatialGrid.raycast(
          b.prevPosition,
          this.scratchRayDir,
          stepDist,
          (entity) => entity.id !== b.shooterId,
          this.scratchHit
        );

        if (hit && hit.hit) {
          // Process Hit
          this.handleBulletHit(b, hit);
          b.active = false;
          b.tracerMesh.visible = false;
          continue;
        }

        // Camera Whizby / Near-Miss check
        if (cameraPosition && b.shooterId !== 'player') {
          const distToCam = b.position.distanceTo(cameraPosition);
          if (distToCam < 2.2) {
            this.triggerSound('bullet_whizby', b.position);
          }
        }
      }

      // Max Range or Lifetime Expiry
      if (b.traveledDistance >= b.maxRange || b.lifetime > 3.0) {
        b.active = false;
        b.tracerMesh.visible = false;
        continue;
      }

      // Update Visual Tracer Mesh
      const tracerLen = Math.min(stepDist * 1.5, this.tracerLength);
      b.tracerMesh.position.copy(b.position);
      
      // Orient tracer along velocity vector
      this.scratchRayDir.copy(b.velocity).normalize();
      this.scratchQuaternion.setFromUnitVectors(this.scratchForward, this.scratchRayDir);
      b.tracerMesh.quaternion.copy(this.scratchQuaternion);
      b.tracerMesh.scale.set(1, 1, tracerLen);
    }

    // 2. Sparks Simulation & Instanced Mesh Update
    let activeSparkCount = 0;
    for (let i = 0; i < this.maxSparks; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;

      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        continue;
      }

      // Physics: velocity, gravity, ground bounce at Y=0
      s.velocity.y -= this.gravity * 2.0 * dt;
      s.position.addScaledVector(s.velocity, dt);

      if (s.position.y < 0.02) {
        s.position.y = 0.02;
        s.velocity.y = -s.velocity.y * 0.4;
        s.velocity.x *= 0.7;
        s.velocity.z *= 0.7;
      }

      // Update Instanced Matrix
      const progress = s.life / s.maxLife;
      const scaleVal = s.size * (1.0 - progress);

      this.scratchPosition.copy(s.position);
      this.scratchRayDir.copy(s.velocity).normalize();
      this.scratchQuaternion.setFromUnitVectors(this.scratchForward, this.scratchRayDir);
      this.scratchScale.set(scaleVal, scaleVal, scaleVal * 2.5);

      this.scratchMatrix.compose(this.scratchPosition, this.scratchQuaternion, this.scratchScale);
      this.sparkInstancedMesh.setMatrixAt(activeSparkCount, this.scratchMatrix);
      activeSparkCount++;
    }

    this.sparkInstancedMesh.count = activeSparkCount;
    if (activeSparkCount > 0) {
      this.sparkInstancedMesh.instanceMatrix.needsUpdate = true;
    }

    // 3. Dust Puffs Simulation
    for (let i = 0; i < this.maxDustPuffs; i++) {
      const d = this.dustPuffs[i];
      if (!d.active) continue;

      d.life += dt;
      if (d.life >= d.maxLife) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }

      const progress = d.life / d.maxLife;
      d.position.addScaledVector(d.velocity, dt);
      d.velocity.multiplyScalar(0.92); // Air drag
      d.scale = THREE.MathUtils.lerp(0.2, d.maxScale, Math.sqrt(progress));
      d.opacity = 0.75 * (1.0 - progress);
      d.rotation += d.rotSpeed * dt;

      d.mesh.position.copy(d.position);
      d.mesh.scale.set(d.scale, d.scale, d.scale);
      d.mesh.material.opacity = d.opacity;
      d.mesh.material.rotation = d.rotation;
    }

    // 4. Decals Aging & Fade
    for (let i = 0; i < this.maxDecals; i++) {
      const dec = this.decals[i];
      if (!dec.active) continue;

      dec.age += dt;
      if (dec.age >= dec.maxAge) {
        dec.active = false;
        dec.mesh.visible = false;
        continue;
      }

      if (dec.age > dec.maxAge - 3.0) {
        const fade = (dec.maxAge - dec.age) / 3.0;
        (dec.mesh.material as THREE.MeshStandardMaterial).opacity = fade;
      }
    }
  }

  /**
   * Process bullet impact against environment or target.
   */
  private handleBulletHit(bullet: Bullet, hit: HitResult): void {
    const hitPoint = hit.point;
    const hitNormal = hit.normal;
    const surface = hit.surface;

    // 1. Calculate Damage
    let damage = bullet.damage;
    if (hit.hitbox === 'head') {
      damage *= bullet.headshotMultiplier;
      this.triggerSound('hitmarker_headshot', hitPoint, true);
    } else if (hit.hitbox === 'arms' || hit.hitbox === 'legs') {
      damage *= 0.8;
      this.triggerSound('hitmarker', hitPoint, false);
    } else {
      this.triggerSound('hitmarker', hitPoint, false);
    }

    // Apply damage to entity if registered
    if (hit.entity && hit.entity.onDamage) {
      hit.entity.onDamage(damage, hit);
    }

    // 2. Glancing Angle Ricochet Audio Trigger
    const dotDirNormal = Math.abs(this.scratchRayDir.dot(hitNormal));
    if ((surface === 'metal' || surface === 'concrete') && dotDirNormal < 0.32) {
      this.triggerSound('bullet_ricochet', hitPoint);
    }

    // 3. Surface Impact Effects
    switch (surface) {
      case 'metal':
        this.spawnSparks(hitPoint, hitNormal, 18);
        this.spawnDecal(hitPoint, hitNormal);
        this.triggerSound('impact_metal', hitPoint);
        break;

      case 'concrete':
      case 'dirt':
        this.spawnSparks(hitPoint, hitNormal, 6);
        this.spawnDustPuff(hitPoint, hitNormal);
        this.spawnDecal(hitPoint, hitNormal);
        this.triggerSound('impact_concrete', hitPoint);
        break;

      case 'flesh':
        this.spawnDustPuff(hitPoint, hitNormal);
        this.triggerSound('impact_flesh', hitPoint);
        break;

      case 'wood':
        this.spawnDustPuff(hitPoint, hitNormal);
        this.spawnDecal(hitPoint, hitNormal);
        this.triggerSound('impact_wood', hitPoint);
        break;

      default:
        this.spawnDustPuff(hitPoint, hitNormal);
        this.spawnDecal(hitPoint, hitNormal);
        this.triggerSound('impact_concrete', hitPoint);
        break;
    }
  }

  private triggerSound(
    type: SoundTriggerType,
    position?: THREE.Vector3,
    isHeadshot?: boolean
  ): void {
    if (this.onSoundTrigger) {
      this.onSoundTrigger({
        type,
        position,
        isHeadshot,
      });
    }
  }

  /**
   * Cleanup all geometries, materials, and textures.
   */
  public dispose(): void {
    this.tracerGeometry.dispose();
    this.tracerMaterial.dispose();
    this.sparkMaterial.dispose();
    this.dustTexture.dispose();
    this.decalGeometry.dispose();
    this.decalMaterial.dispose();
  }
}
