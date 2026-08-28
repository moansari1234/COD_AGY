import * as THREE from 'three';
import { SpatialGrid } from '../core/SpatialGrid.js';
import {
  SoundTriggerCallback,
  SoundTriggerType,
  ScreenShakeEvent,
  FlashbangBlindState,
  SpatialEntity,
  HitResult,
} from '../types/index.js';

export type GrenadeType = 'frag' | 'flashbang';

export interface GrenadeEntity {
  active: boolean;
  type: GrenadeType;
  position: THREE.Vector3;
  prevPosition: THREE.Vector3;
  velocity: THREE.Vector3;
  angularVelocity: THREE.Vector3;
  quaternion: THREE.Quaternion;
  fuseTimer: number;
  maxFuse: number;
  isCooking: boolean;
  mesh: THREE.Mesh;
}

export interface ExplosionVFX {
  active: boolean;
  position: THREE.Vector3;
  light: THREE.PointLight;
  shockwaveMesh: THREE.Mesh;
  life: number;
  maxLife: number;
  isFlashbang: boolean;
}

export interface GrenadeConfig {
  maxGrenades?: number;
  maxExplosions?: number;
  fragFuse?: number;
  flashbangFuse?: number;
  fragBlastRadius?: number;
  fragFatalRadius?: number;
  fragDamageMax?: number;
  throwVelocity?: number;
  bounciness?: number;
  friction?: number;
}

/**
 * AAA Throwable Grenade & Flashbang Simulation System for Call of Duty Three.js FPS.
 * Features physics bounce arcs, live cooking timer, explosive blast radius with LOS cover occlusion,
 * trauma screen shake, expanding shockwave VFX, and angle-dependent flashbang whiteout with tinnitus audio.
 */
export class GrenadeSystem {
  public readonly scene: THREE.Scene;
  public readonly spatialGrid: SpatialGrid;

  private readonly maxGrenades: number;
  private readonly maxExplosions: number;
  private readonly fragFuse: number;
  private readonly flashbangFuse: number;
  private readonly fragBlastRadius: number;
  private readonly fragFatalRadius: number;
  private readonly fragDamageMax: number;
  private readonly throwVelocity: number;
  private readonly bounciness: number;
  private readonly friction: number;

  // Pools
  public readonly group = new THREE.Group();
  private readonly grenades: GrenadeEntity[] = [];
  private readonly explosions: ExplosionVFX[] = [];

  // Active cooking state in hand
  public isCookingInHand = false;
  public cookTimeRemaining = 0.0;
  public cookingType: GrenadeType = 'frag';

  // Flashbang Blindness State for player
  public flashbangState: FlashbangBlindState = {
    intensity: 0.0,
    afterImage: 0.0,
    duration: 0.0,
    elapsed: 0.0,
    isBlinded: false,
  };

  // Materials & Geometries
  private readonly fragGeometry: THREE.BufferGeometry;
  private readonly flashGeometry: THREE.BufferGeometry;
  private readonly fragMaterial: THREE.MeshStandardMaterial;
  private readonly flashMaterial: THREE.MeshStandardMaterial;
  private readonly shockwaveGeometry: THREE.RingGeometry;

  // Callbacks
  public onSoundTrigger: SoundTriggerCallback | null = null;
  public onScreenShake: ((event: ScreenShakeEvent) => void) | null = null;
  public onFlashbangBlind: ((intensity: number, duration: number) => void) | null = null;

  // Zero-allocation scratch objects
  private readonly scratchRayDir = new THREE.Vector3();
  private readonly scratchHit: HitResult = {
    hit: false,
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 1, 0),
    distance: 0,
    hitbox: 'torso',
    surface: 'concrete',
    entityId: null,
    damage: 0,
    isHeadshot: false,
    penetrated: false,
  };
  private readonly scratchQuat = new THREE.Quaternion();
  private readonly scratchEuler = new THREE.Euler();
  private readonly scratchExplosionDir = new THREE.Vector3();
  private readonly scratchCamDir = new THREE.Vector3();
  private readonly scratchQueryEntities: SpatialEntity[] = [];

  constructor(scene: THREE.Scene, spatialGrid: SpatialGrid, config: GrenadeConfig = {}) {
    this.scene = scene;
    this.spatialGrid = spatialGrid;

    this.maxGrenades = config.maxGrenades ?? 24;
    this.maxExplosions = config.maxExplosions ?? 12;
    this.fragFuse = config.fragFuse ?? 3.5;
    this.flashbangFuse = config.flashbangFuse ?? 1.8;
    this.fragBlastRadius = config.fragBlastRadius ?? 9.0;
    this.fragFatalRadius = config.fragFatalRadius ?? 2.5;
    this.fragDamageMax = config.fragDamageMax ?? 200;
    this.throwVelocity = config.throwVelocity ?? 24.0;
    this.bounciness = config.bounciness ?? 0.52;
    this.friction = config.friction ?? 0.82;

    this.group.name = 'GrenadeSystem';
    scene.add(this.group);

    // 1. Grenade Models & Materials
    // Frag grenade (military olive drab cylinder/egg)
    this.fragGeometry = new THREE.CylinderGeometry(0.045, 0.045, 0.12, 10);
    this.fragMaterial = new THREE.MeshStandardMaterial({
      color: 0x3d4a2d,
      roughness: 0.6,
      metalness: 0.8,
    });

    // Flashbang (aluminum silver cylinder with blue tactical band)
    this.flashGeometry = new THREE.CylinderGeometry(0.038, 0.038, 0.14, 10);
    this.flashMaterial = new THREE.MeshStandardMaterial({
      color: 0xa8b0b8,
      roughness: 0.4,
      metalness: 0.9,
    });

    for (let i = 0; i < this.maxGrenades; i++) {
      const mesh = new THREE.Mesh(this.fragGeometry, this.fragMaterial);
      mesh.visible = false;
      this.group.add(mesh);

      this.grenades.push({
        active: false,
        type: 'frag',
        position: new THREE.Vector3(),
        prevPosition: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        angularVelocity: new THREE.Vector3(),
        quaternion: new THREE.Quaternion(),
        fuseTimer: 0,
        maxFuse: this.fragFuse,
        isCooking: false,
        mesh,
      });
    }

    // 2. Explosion VFX Shockwaves & Lights
    this.shockwaveGeometry = new THREE.RingGeometry(0.1, 0.5, 32);
    this.shockwaveGeometry.rotateX(-Math.PI * 0.5); // Lay flat on ground

    for (let i = 0; i < this.maxExplosions; i++) {
      const light = new THREE.PointLight(0xff7722, 0.0, 25.0, 1.8);
      light.castShadow = false;
      this.group.add(light);

      const shockMat = new THREE.MeshBasicMaterial({
        color: 0xffaa44,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const shockwaveMesh = new THREE.Mesh(this.shockwaveGeometry, shockMat);
      shockwaveMesh.visible = false;
      this.group.add(shockwaveMesh);

      this.explosions.push({
        active: false,
        position: new THREE.Vector3(),
        light,
        shockwaveMesh,
        life: 0,
        maxLife: 0.45,
        isFlashbang: false,
      });
    }
  }

  /**
   * Start cooking a grenade in player's hand.
   */
  public startCooking(type: GrenadeType = 'frag'): void {
    if (this.isCookingInHand) return;

    this.isCookingInHand = true;
    this.cookingType = type;
    this.cookTimeRemaining = type === 'frag' ? this.fragFuse : this.flashbangFuse;

    this.triggerSound('grenade_pin');
  }

  /**
   * Throw the currently cooked (or fresh) grenade into the world.
   */
  public throwGrenade(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    playerVelocity: THREE.Vector3,
    type: GrenadeType = this.cookingType
  ): boolean {
    const fuse = this.isCookingInHand && this.cookingType === type ? this.cookTimeRemaining : (type === 'frag' ? this.fragFuse : this.flashbangFuse);

    // Reset cooking state in hand
    this.isCookingInHand = false;

    // Allocate from pool
    for (let i = 0; i < this.maxGrenades; i++) {
      const g = this.grenades[i];
      if (!g.active) {
        g.active = true;
        g.type = type;
        g.position.copy(origin);
        g.prevPosition.copy(origin);

        // Throw velocity + slight upward pitch boost + player momentum
        g.velocity.copy(direction).normalize().multiplyScalar(this.throwVelocity);
        g.velocity.y += 3.2; // Upward loft
        g.velocity.addScaledVector(playerVelocity, 0.7);

        // Random tumbling angular spin
        g.angularVelocity.set(
          THREE.MathUtils.randFloat(-15, 15),
          THREE.MathUtils.randFloat(-15, 15),
          THREE.MathUtils.randFloat(-15, 15)
        );

        g.quaternion.identity();
        g.fuseTimer = fuse;
        g.maxFuse = type === 'frag' ? this.fragFuse : this.flashbangFuse;
        g.isCooking = true;

        // Apply visual geometry/material according to type
        g.mesh.geometry = type === 'frag' ? this.fragGeometry : this.flashGeometry;
        g.mesh.material = type === 'frag' ? this.fragMaterial : this.flashMaterial;
        g.mesh.visible = true;
        g.mesh.position.copy(origin);

        this.triggerSound('grenade_throw', origin);
        return true;
      }
    }

    return false;
  }

  /**
   * Spawn explosion VFX and shockwaves.
   */
  private spawnExplosionVFX(position: THREE.Vector3, isFlashbang: boolean): void {
    for (let i = 0; i < this.maxExplosions; i++) {
      const exp = this.explosions[i];
      if (!exp.active) {
        exp.active = true;
        exp.position.copy(position);
        exp.isFlashbang = isFlashbang;
        exp.life = 0;
        exp.maxLife = isFlashbang ? 0.25 : 0.45;

        exp.light.position.copy(position);
        exp.light.color.setHex(isFlashbang ? 0xeeffff : 0xff7722);
        exp.light.intensity = isFlashbang ? 20.0 : 15.0;
        exp.light.visible = true;

        exp.shockwaveMesh.position.copy(position).setY(position.y + 0.05);
        exp.shockwaveMesh.scale.set(0.1, 0.1, 0.1);
        exp.shockwaveMesh.visible = true;
        (exp.shockwaveMesh.material as THREE.MeshBasicMaterial).color.setHex(isFlashbang ? 0xddeeff : 0xffaa44);
        (exp.shockwaveMesh.material as THREE.MeshBasicMaterial).opacity = 0.9;
        break;
      }
    }
  }

  /**
   * Main Fixed-Step Physics Update (Deterministic 60Hz).
   */
  public update(
    dt: number,
    cameraPosition: THREE.Vector3,
    cameraForward: THREE.Vector3
  ): void {
    // 1. Update Cooking in Hand
    if (this.isCookingInHand) {
      this.cookTimeRemaining -= dt;
      if (this.cookTimeRemaining <= 0) {
        // Explode directly in player's hand!
        this.isCookingInHand = false;
        this.explodeGrenade(cameraPosition, this.cookingType, cameraPosition, cameraForward);
      }
    }

    // 2. Active Grenades Physics Simulation
    const gravity = 18.0; // Snappy COD grenade gravity

    for (let i = 0; i < this.maxGrenades; i++) {
      const g = this.grenades[i];
      if (!g.active) continue;

      g.fuseTimer -= dt;
      if (g.fuseTimer <= 0) {
        // Detonate Grenade
        g.active = false;
        g.mesh.visible = false;
        this.explodeGrenade(g.position, g.type, cameraPosition, cameraForward);
        continue;
      }

      g.prevPosition.copy(g.position);

      // Apply Gravity & Air Drag
      g.velocity.y -= gravity * dt;
      g.velocity.multiplyScalar(0.995);

      // Displace position
      g.position.addScaledVector(g.velocity, dt);

      // Tumbling rotation
      this.scratchEuler.set(
        g.angularVelocity.x * dt,
        g.angularVelocity.y * dt,
        g.angularVelocity.z * dt,
        'XYZ'
      );
      this.scratchQuat.setFromEuler(this.scratchEuler);
      g.quaternion.multiply(this.scratchQuat);

      // Continuous Collision Detection with Spatial Grid
      this.scratchRayDir.subVectors(g.position, g.prevPosition);
      const stepDist = this.scratchRayDir.length();

      if (stepDist > 0.001) {
        this.scratchRayDir.multiplyScalar(1.0 / stepDist);

        const hit = this.spatialGrid.raycast(
          g.prevPosition,
          this.scratchRayDir,
          stepDist,
          (entity) => entity.isSolid,
          this.scratchHit
        );

        if (hit && hit.hit) {
          // Bounce reflection: v' = v - (1 + e) * (v · n) * n
          const hitNormal = hit.normal;
          const dot = g.velocity.dot(hitNormal);

          if (dot < 0) {
            g.position.copy(hit.point).addScaledVector(hitNormal, 0.04);
            
            // Elastic bounce
            const normalImpulse = -(1.0 + this.bounciness) * dot;
            g.velocity.addScaledVector(hitNormal, normalImpulse);

            // Friction on tangential velocity
            g.velocity.x *= this.friction;
            g.velocity.z *= this.friction;
            g.angularVelocity.multiplyScalar(0.7);

            // Trigger bounce sound if impact speed is sufficient
            const impactSpeed = Math.abs(dot);
            if (impactSpeed > 2.0) {
              this.triggerSound('grenade_bounce', hit.point);
            }
          }
        }
      }

      // Ground plane collision fallback (Y = 0)
      if (g.position.y < 0.05) {
        g.position.y = 0.05;
        if (g.velocity.y < 0) {
          g.velocity.y = -g.velocity.y * this.bounciness;
          g.velocity.x *= this.friction;
          g.velocity.z *= this.friction;
          if (Math.abs(g.velocity.y) > 1.5) {
            this.triggerSound('grenade_bounce', g.position);
          }
        }
      }

      // Update Visual Mesh
      g.mesh.position.copy(g.position);
      g.mesh.quaternion.copy(g.quaternion);
    }

    // 3. Update Explosion VFX (Lights & Shockwaves)
    for (let i = 0; i < this.maxExplosions; i++) {
      const exp = this.explosions[i];
      if (!exp.active) continue;

      exp.life += dt;
      const progress = exp.life / exp.maxLife;

      if (exp.life >= exp.maxLife) {
        exp.active = false;
        exp.light.visible = false;
        exp.shockwaveMesh.visible = false;
        continue;
      }

      // Fade point light
      exp.light.intensity = THREE.MathUtils.lerp(exp.isFlashbang ? 20.0 : 15.0, 0.0, progress);

      // Expand shockwave ring
      const shockScale = THREE.MathUtils.lerp(0.5, exp.isFlashbang ? 6.0 : 9.0, Math.sqrt(progress));
      exp.shockwaveMesh.scale.set(shockScale, shockScale, shockScale);
      (exp.shockwaveMesh.material as THREE.MeshBasicMaterial).opacity = (1.0 - progress) * 0.85;
    }

    // 4. Update Flashbang Blindness Decay
    if (this.flashbangState.isBlinded) {
      this.flashbangState.elapsed += dt;
      const progress = this.flashbangState.elapsed / this.flashbangState.duration;

      if (progress >= 1.0) {
        this.flashbangState.intensity = 0.0;
        this.flashbangState.afterImage = 0.0;
        this.flashbangState.isBlinded = false;
      } else {
        // High intensity whiteout for first 35% of duration, then smooth fade
        if (progress < 0.35) {
          this.flashbangState.intensity = 1.0;
        } else {
          const fadeProgress = (progress - 0.35) / 0.65;
          this.flashbangState.intensity = 1.0 - fadeProgress;
        }
        this.flashbangState.afterImage = 1.0 - progress;
      }

      if (this.onFlashbangBlind) {
        this.onFlashbangBlind(this.flashbangState.intensity, this.flashbangState.duration);
      }
    }
  }

  /**
   * Handle Grenade Detonation (Blast Radius, Line of Sight Occlusion, Damage, Shake, and Blindness).
   */
  private explodeGrenade(
    position: THREE.Vector3,
    type: GrenadeType,
    cameraPosition: THREE.Vector3,
    cameraForward: THREE.Vector3
  ): void {
    if (type === 'frag') {
      this.triggerSound('grenade_explode', position);
      this.spawnExplosionVFX(position, false);

      // 1. Blast Damage & Falloff against Spatial Entities
      this.spatialGrid.querySphere(position, this.fragBlastRadius, this.scratchQueryEntities);

      for (let i = 0; i < this.scratchQueryEntities.length; i++) {
        const entity = this.scratchQueryEntities[i];
        const dist = entity.bounds.distanceToPoint(position);

        // Check Line of Sight (Obstacles and cover block explosion damage!)
        const hasLos = this.spatialGrid.hasLineOfSight(position, entity.bounds.getCenter(new THREE.Vector3()));
        if (!hasLos) {
          continue; // Cover blocked blast
        }

        // Damage Calculation
        let damage = 0;
        if (dist <= this.fragFatalRadius) {
          damage = this.fragDamageMax;
        } else {
          const falloff = 1.0 - (dist - this.fragFatalRadius) / (this.fragBlastRadius - this.fragFatalRadius);
          damage = this.fragDamageMax * Math.max(0, falloff);
        }

        if (entity.onDamage) {
          this.scratchHit.point.copy(position);
          this.scratchHit.normal.set(0, 1, 0);
          this.scratchHit.damage = damage;
          this.scratchHit.entity = entity;
          this.scratchHit.entityId = entity.id;
          entity.onDamage(damage, this.scratchHit);
        }
      }

      // 2. Trauma Screen Shake on Player Camera
      const distToPlayer = position.distanceTo(cameraPosition);
      if (distToPlayer < this.fragBlastRadius * 1.5) {
        const trauma = Math.max(0, 1.0 - distToPlayer / (this.fragBlastRadius * 1.5));
        if (this.onScreenShake) {
          this.onScreenShake({ trauma: trauma * trauma }); // Non-linear trauma response
        }
      }
    } else {
      // FLASHBANG DETONATION
      this.triggerSound('flashbang_explode', position);
      this.spawnExplosionVFX(position, true);

      // Distance and Line of Sight to player
      const distToPlayer = position.distanceTo(cameraPosition);
      const maxFlashDist = 22.0;

      if (distToPlayer < maxFlashDist) {
        const hasLos = this.spatialGrid.hasLineOfSight(position, cameraPosition);

        if (hasLos) {
          // Angle of incidence between camera look direction and explosion direction
          this.scratchExplosionDir.subVectors(position, cameraPosition).normalize();
          this.scratchCamDir.copy(cameraForward).normalize();

          const dot = this.scratchCamDir.dot(this.scratchExplosionDir);
          const distanceFactor = Math.max(0, 1.0 - distToPlayer / maxFlashDist);

          // Direct look (dot > 0.4 within 12m) -> Full 4.5s whiteout + tinnitus
          let blindDuration = 0.0;
          if (dot > 0.35) {
            blindDuration = 4.5 * distanceFactor;
            this.triggerSound('flashbang_tinnitus', cameraPosition);
          } else if (dot > -0.2) {
            // Peripheral look
            blindDuration = 2.4 * distanceFactor;
          } else {
            // Facing completely away
            blindDuration = 1.0 * distanceFactor;
          }

          if (blindDuration > 0.3) {
            this.flashbangState.isBlinded = true;
            this.flashbangState.intensity = 1.0;
            this.flashbangState.duration = blindDuration;
            this.flashbangState.elapsed = 0.0;
            this.flashbangState.afterImage = 1.0;

            if (this.onFlashbangBlind) {
              this.onFlashbangBlind(1.0, blindDuration);
            }
          }
        }
      }
    }
  }

  private triggerSound(
    type: SoundTriggerType,
    position?: THREE.Vector3
  ): void {
    if (this.onSoundTrigger) {
      this.onSoundTrigger({ type, position });
    }
  }

  /**
   * Dispose all geometries, materials, and lights.
   */
  public dispose(): void {
    this.fragGeometry.dispose();
    this.flashGeometry.dispose();
    this.fragMaterial.dispose();
    this.flashMaterial.dispose();
    this.shockwaveGeometry.dispose();
  }
}
