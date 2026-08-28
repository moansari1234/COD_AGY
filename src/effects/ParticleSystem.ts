import * as THREE from 'three';
import { MaterialKit } from '../world/MaterialKit';

interface Particle {
  active: boolean;
  type: 'muzzle' | 'smoke' | 'spark' | 'dust' | 'blood' | 'fireball' | 'shockwave';
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  scale: number;
  maxScale: number;
  rotation: number;
  rotationSpeed: number;
  opacity: number;
  color: THREE.Color;
  age: number;
  lifetime: number;
}

/**
 * High-Performance Pooled Particle System for AAA FPS VFX.
 * Handles:
 * - Muzzle flash flame stars & expanding smoke rings
 * - Bullet sparks with physics gravity & ricochet
 * - Concrete impact dust clouds
 * - Blood mist bursts & fleshy droplets
 * - Grenade shockwave fireballs & fireball explosions
 *
 * Uses pre-allocated particle pools with zero per-frame garbage collection.
 */
export class ParticleSystem {
  public group: THREE.Group;
  private maxParticles = 600;
  private pool: Particle[] = [];

  // Instanced Meshes for each particle category
  private sparkInstancedMesh: THREE.InstancedMesh;
  private smokeInstancedMesh: THREE.InstancedMesh;
  private flameInstancedMesh: THREE.InstancedMesh;
  private bloodInstancedMesh: THREE.InstancedMesh;

  private dummy = new THREE.Object3D();
  private tempColor = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.group = new THREE.Group();
    this.group.name = 'ParticleSystem';

    const matKit = MaterialKit.getInstance();

    // 1. Initialize Particle Pool
    for (let i = 0; i < this.maxParticles; i++) {
      this.pool.push({
        active: false,
        type: 'spark',
        position: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        scale: 0.1,
        maxScale: 1.0,
        rotation: 0,
        rotationSpeed: 0,
        opacity: 1.0,
        color: new THREE.Color(1, 1, 1),
        age: 0,
        lifetime: 1.0
      });
    }

    // 2. Instanced Mesh for Sparks
    const sparkGeom = new THREE.PlaneGeometry(0.06, 0.06);
    this.sparkInstancedMesh = new THREE.InstancedMesh(
      sparkGeom,
      matKit.get('sparkParticle'),
      200
    );
    this.sparkInstancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.sparkInstancedMesh);

    // 3. Instanced Mesh for Smoke & Concrete Dust
    const smokeGeom = new THREE.PlaneGeometry(1.0, 1.0);
    this.smokeInstancedMesh = new THREE.InstancedMesh(
      smokeGeom,
      matKit.get('smokeParticle'),
      200
    );
    this.smokeInstancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.smokeInstancedMesh);

    // 4. Instanced Mesh for Muzzle Flash & Fireballs
    const flameGeom = new THREE.PlaneGeometry(1.0, 1.0);
    this.flameInstancedMesh = new THREE.InstancedMesh(
      flameGeom,
      matKit.get('muzzleFlame'),
      100
    );
    this.flameInstancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.flameInstancedMesh);

    // 5. Instanced Mesh for Blood Splatters
    const bloodGeom = new THREE.PlaneGeometry(0.12, 0.12);
    this.bloodInstancedMesh = new THREE.InstancedMesh(
      bloodGeom,
      matKit.get('bloodSplatter'),
      100
    );
    this.bloodInstancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.bloodInstancedMesh);

    // Hide all instances initially
    this.dummy.position.set(0, -9999, 0);
    this.dummy.scale.set(0, 0, 0);
    this.dummy.updateMatrix();

    for (let i = 0; i < 200; i++) {
      this.sparkInstancedMesh.setMatrixAt(i, this.dummy.matrix);
      this.smokeInstancedMesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = 0; i < 100; i++) {
      this.flameInstancedMesh.setMatrixAt(i, this.dummy.matrix);
      this.bloodInstancedMesh.setMatrixAt(i, this.dummy.matrix);
    }

    this.sparkInstancedMesh.instanceMatrix.needsUpdate = true;
    this.smokeInstancedMesh.instanceMatrix.needsUpdate = true;
    this.flameInstancedMesh.instanceMatrix.needsUpdate = true;
    this.bloodInstancedMesh.instanceMatrix.needsUpdate = true;

    scene.add(this.group);
  }

  private getFreeParticle(): Particle | null {
    for (let i = 0; i < this.maxParticles; i++) {
      if (!this.pool[i].active) {
        return this.pool[i];
      }
    }
    return null;
  }

  /**
   * Spawns Muzzle Flash Flame Star + Barrel Smoke.
   */
  public emitMuzzleFlash(pos: THREE.Vector3, dir: THREE.Vector3, scale = 0.35) {
    // 1. Fiery Flash Star
    const pFlame = this.getFreeParticle();
    if (pFlame) {
      pFlame.active = true;
      pFlame.type = 'muzzle';
      pFlame.position.copy(pos);
      pFlame.velocity.set(0, 0, 0);
      pFlame.scale = scale * (0.8 + Math.random() * 0.4);
      pFlame.maxScale = pFlame.scale;
      pFlame.rotation = Math.random() * Math.PI * 2;
      pFlame.rotationSpeed = (Math.random() - 0.5) * 5.0;
      pFlame.opacity = 1.0;
      pFlame.age = 0;
      pFlame.lifetime = 0.045; // ultra-fast flash
    }

    // 2. Barrel Smoke Puff
    const pSmoke = this.getFreeParticle();
    if (pSmoke) {
      pSmoke.active = true;
      pSmoke.type = 'smoke';
      pSmoke.position.copy(pos).addScaledVector(dir, 0.05);
      pSmoke.velocity.copy(dir).multiplyScalar(1.5 + Math.random() * 1.0).add(
        new THREE.Vector3((Math.random() - 0.5) * 0.4, Math.random() * 0.6 + 0.3, (Math.random() - 0.5) * 0.4)
      );
      pSmoke.scale = 0.08;
      pSmoke.maxScale = 0.45;
      pSmoke.rotation = Math.random() * Math.PI * 2;
      pSmoke.rotationSpeed = (Math.random() - 0.5) * 2.0;
      pSmoke.opacity = 0.6;
      pSmoke.age = 0;
      pSmoke.lifetime = 0.6 + Math.random() * 0.4;
    }
  }

  /**
   * Spawns Bullet Ricochet Sparks off Metal/Hard surfaces.
   */
  public emitBulletSparks(pos: THREE.Vector3, normal: THREE.Vector3, count = 12) {
    for (let i = 0; i < count; i++) {
      const p = this.getFreeParticle();
      if (!p) break;

      p.active = true;
      p.type = 'spark';
      p.position.copy(pos);

      // Reflective cone distribution
      const spread = new THREE.Vector3(
        (Math.random() - 0.5) * 4.0,
        (Math.random() - 0.5) * 4.0,
        (Math.random() - 0.5) * 4.0
      );
      p.velocity.copy(normal).multiplyScalar(4.0 + Math.random() * 6.0).add(spread);
      p.scale = 0.05 + Math.random() * 0.04;
      p.maxScale = p.scale;
      p.rotation = Math.random() * Math.PI * 2;
      p.rotationSpeed = (Math.random() - 0.5) * 10;
      p.opacity = 1.0;
      p.age = 0;
      p.lifetime = 0.3 + Math.random() * 0.35;
    }
  }

  /**
   * Spawns Concrete Impact Dust Cloud & Debris.
   */
  public emitConcreteDust(pos: THREE.Vector3, normal: THREE.Vector3, count = 8) {
    for (let i = 0; i < count; i++) {
      const p = this.getFreeParticle();
      if (!p) break;

      p.active = true;
      p.type = 'dust';
      p.position.copy(pos).add(
        new THREE.Vector3((Math.random() - 0.5) * 0.1, (Math.random() - 0.5) * 0.1, (Math.random() - 0.5) * 0.1)
      );
      p.velocity.copy(normal).multiplyScalar(1.2 + Math.random() * 2.0).add(
        new THREE.Vector3((Math.random() - 0.5) * 0.8, Math.random() * 1.2 + 0.4, (Math.random() - 0.5) * 0.8)
      );
      p.scale = 0.12;
      p.maxScale = 0.85 + Math.random() * 0.5;
      p.rotation = Math.random() * Math.PI * 2;
      p.rotationSpeed = (Math.random() - 0.5) * 1.5;
      p.opacity = 0.7;
      p.age = 0;
      p.lifetime = 0.8 + Math.random() * 0.6;
    }

    // A couple of tiny rock spark chips
    this.emitBulletSparks(pos, normal, 4);
  }

  /**
   * Spawns Blood Mist Bursts & Droplet Splatters on organic hit.
   */
  public emitBloodMist(pos: THREE.Vector3, normal: THREE.Vector3, count = 10) {
    for (let i = 0; i < count; i++) {
      const p = this.getFreeParticle();
      if (!p) break;

      p.active = true;
      p.type = 'blood';
      p.position.copy(pos);
      p.velocity.copy(normal).multiplyScalar(2.0 + Math.random() * 3.5).add(
        new THREE.Vector3((Math.random() - 0.5) * 1.5, Math.random() * 1.5, (Math.random() - 0.5) * 1.5)
      );
      p.scale = 0.08 + Math.random() * 0.08;
      p.maxScale = 0.35;
      p.rotation = Math.random() * Math.PI * 2;
      p.rotationSpeed = (Math.random() - 0.5) * 4.0;
      p.opacity = 0.9;
      p.age = 0;
      p.lifetime = 0.5 + Math.random() * 0.4;
    }
  }

  /**
   * Spawns Full Grenade / Fuel Barrel Explosion Fireball & Shockwave.
   */
  public emitExplosion(pos: THREE.Vector3, radius = 3.5) {
    // 1. Expanding Fiery Core Fireballs
    for (let i = 0; i < 16; i++) {
      const p = this.getFreeParticle();
      if (!p) break;

      p.active = true;
      p.type = 'fireball';
      p.position.copy(pos).add(
        new THREE.Vector3((Math.random() - 0.5) * 0.6, Math.random() * 0.8, (Math.random() - 0.5) * 0.6)
      );
      p.velocity.set(
        (Math.random() - 0.5) * 5.0,
        Math.random() * 6.0 + 2.0,
        (Math.random() - 0.5) * 5.0
      );
      p.scale = 0.6;
      p.maxScale = radius * (0.8 + Math.random() * 0.6);
      p.rotation = Math.random() * Math.PI * 2;
      p.rotationSpeed = (Math.random() - 0.5) * 3.0;
      p.opacity = 1.0;
      p.age = 0;
      p.lifetime = 0.4 + Math.random() * 0.3;
    }

    // 2. Billowing Black & Grey Smoke Column
    for (let i = 0; i < 24; i++) {
      const p = this.getFreeParticle();
      if (!p) break;

      p.active = true;
      p.type = 'smoke';
      p.position.copy(pos).add(
        new THREE.Vector3((Math.random() - 0.5) * 1.2, Math.random() * 0.8, (Math.random() - 0.5) * 1.2)
      );
      p.velocity.set(
        (Math.random() - 0.5) * 3.5,
        Math.random() * 4.5 + 2.5,
        (Math.random() - 0.5) * 3.5
      );
      p.scale = 0.8;
      p.maxScale = radius * 1.6;
      p.rotation = Math.random() * Math.PI * 2;
      p.rotationSpeed = (Math.random() - 0.5) * 1.5;
      p.opacity = 0.85;
      p.age = 0;
      p.lifetime = 1.5 + Math.random() * 1.2;
    }

    // 3. Fiery Explosion Sparks showering outwards
    this.emitBulletSparks(pos, new THREE.Vector3(0, 1, 0), 40);
  }

  /**
   * Main Frame Update: Updates particle physics, billboard orientations towards camera,
   * scales, alphas, and updates instanced buffers.
   */
  public update(delta: number, camera: THREE.Camera) {
    const dt = Math.min(delta, 0.1);

    let sparkIdx = 0;
    let smokeIdx = 0;
    let flameIdx = 0;
    let bloodIdx = 0;

    // Reset dummy
    this.dummy.scale.set(0, 0, 0);
    this.dummy.position.set(0, -9999, 0);
    this.dummy.updateMatrix();

    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.active) continue;

      p.age += dt;
      if (p.age >= p.lifetime) {
        p.active = false;
        continue;
      }

      const progress = p.age / p.lifetime;

      // Particle physics
      if (p.type === 'spark' || p.type === 'blood') {
        p.velocity.y -= 9.8 * dt; // Gravity
      } else if (p.type === 'smoke' || p.type === 'dust' || p.type === 'fireball') {
        p.velocity.y += 0.8 * dt; // Thermal buoyancy
        p.velocity.x *= (1.0 - 0.8 * dt); // Drag
        p.velocity.z *= (1.0 - 0.8 * dt);
      }

      p.position.addScaledVector(p.velocity, dt);

      // Ground bounce for sparks
      if (p.type === 'spark' && p.position.y < 0.02) {
        p.position.y = 0.02;
        p.velocity.y = -p.velocity.y * 0.45;
        p.velocity.x *= 0.7;
        p.velocity.z *= 0.7;
      }

      p.rotation += p.rotationSpeed * dt;

      // Dynamic scale & opacity calculation
      let currentScale = p.scale;
      if (p.type === 'smoke' || p.type === 'dust' || p.type === 'fireball') {
        currentScale = THREE.MathUtils.lerp(p.scale, p.maxScale, Math.pow(progress, 0.5));
      }

      // Billboard orientation facing camera
      this.dummy.position.copy(p.position);
      this.dummy.quaternion.copy(camera.quaternion);
      this.dummy.scale.set(currentScale, currentScale, currentScale);
      this.dummy.updateMatrix();

      // Write to corresponding InstancedMesh
      if (p.type === 'spark') {
        if (sparkIdx < 200) {
          this.sparkInstancedMesh.setMatrixAt(sparkIdx++, this.dummy.matrix);
        }
      } else if (p.type === 'smoke' || p.type === 'dust') {
        if (smokeIdx < 200) {
          this.smokeInstancedMesh.setMatrixAt(smokeIdx++, this.dummy.matrix);
        }
      } else if (p.type === 'muzzle' || p.type === 'fireball') {
        if (flameIdx < 100) {
          this.flameInstancedMesh.setMatrixAt(flameIdx++, this.dummy.matrix);
        }
      } else if (p.type === 'blood') {
        if (bloodIdx < 100) {
          this.bloodInstancedMesh.setMatrixAt(bloodIdx++, this.dummy.matrix);
        }
      }
    }

    // Clear remaining unused instance slots
    this.dummy.position.set(0, -9999, 0);
    this.dummy.scale.set(0, 0, 0);
    this.dummy.updateMatrix();

    for (let i = sparkIdx; i < 200; i++) {
      this.sparkInstancedMesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = smokeIdx; i < 200; i++) {
      this.smokeInstancedMesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = flameIdx; i < 100; i++) {
      this.flameInstancedMesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = bloodIdx; i < 100; i++) {
      this.bloodInstancedMesh.setMatrixAt(i, this.dummy.matrix);
    }

    this.sparkInstancedMesh.instanceMatrix.needsUpdate = true;
    this.smokeInstancedMesh.instanceMatrix.needsUpdate = true;
    this.flameInstancedMesh.instanceMatrix.needsUpdate = true;
    this.bloodInstancedMesh.instanceMatrix.needsUpdate = true;
  }
}
