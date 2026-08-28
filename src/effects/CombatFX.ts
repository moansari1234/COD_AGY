import * as THREE from 'three';
import { ProceduralTextures } from '../utils/ProceduralTextures';

interface Tracer {
  mesh: THREE.Line;
  start: THREE.Vector3;
  end: THREE.Vector3;
  direction: THREE.Vector3;
  distance: number;
  currentDist: number;
  speed: number;
  length: number;
  active: boolean;
}

interface Casing {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  rotVelocity: THREE.Vector3;
  life: number;
  maxLife: number;
  active: boolean;
}

interface Spark {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
}

/**
 * Combat visual effects manager: Bullet Tracers, Ejected Brass Casings, Impact Sparks, and Muzzle Flash pooling.
 */
export class CombatFXManager {
  private static instance: CombatFXManager | null = null;
  private scene: THREE.Scene;

  // Tracers Pool
  private tracerPool: Tracer[] = [];
  private tracerMaterial: THREE.LineBasicMaterial;

  // Casings Pool
  private casingPool: Casing[] = [];
  private casingGeometry: THREE.CylinderGeometry;
  private casingMaterial: THREE.MeshStandardMaterial;

  // Sparks Point Cloud
  private maxSparks = 300;
  private sparks: Spark[] = [];
  private sparkGeometry: THREE.BufferGeometry;
  private sparkMaterial: THREE.PointsMaterial;
  private sparkPoints: THREE.Points;
  private sparkPositions: Float32Array;

  // Shared Muzzle Flash Sprite
  private muzzleFlashMaterial: THREE.SpriteMaterial;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    // Tracer setup
    this.tracerMaterial = new THREE.LineBasicMaterial({
      color: 0xffbb44,
      linewidth: 2,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending
    });

    for (let i = 0; i < 40; i++) {
      const geom = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0, -1)
      ]);
      const line = new THREE.Line(geom, this.tracerMaterial);
      line.visible = false;
      this.scene.add(line);
      this.tracerPool.push({
        mesh: line,
        start: new THREE.Vector3(),
        end: new THREE.Vector3(),
        direction: new THREE.Vector3(),
        distance: 0,
        currentDist: 0,
        speed: 160.0, // 160 m/s tracer visual velocity
        length: 1.8,
        active: false
      });
    }

    // Casing setup (9mm / 5.45mm brass cartridge)
    this.casingGeometry = new THREE.CylinderGeometry(0.015, 0.015, 0.055, 6);
    this.casingMaterial = new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      metalness: 0.85,
      roughness: 0.25
    });

    for (let i = 0; i < 30; i++) {
      const mesh = new THREE.Mesh(this.casingGeometry, this.casingMaterial);
      mesh.visible = false;
      this.scene.add(mesh);
      this.casingPool.push({
        mesh,
        velocity: new THREE.Vector3(),
        rotVelocity: new THREE.Vector3(),
        life: 0,
        maxLife: 2.0,
        active: false
      });
    }

    // Sparks setup
    this.sparkPositions = new Float32Array(this.maxSparks * 3);
    this.sparkGeometry = new THREE.BufferGeometry();
    this.sparkGeometry.setAttribute('position', new THREE.BufferAttribute(this.sparkPositions, 3));
    this.sparkMaterial = new THREE.PointsMaterial({
      color: 0xffe066,
      size: 0.08,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.sparkPoints = new THREE.Points(this.sparkGeometry, this.sparkMaterial);
    this.sparkPoints.frustumCulled = false;
    this.scene.add(this.sparkPoints);

    // Muzzle Flash Sprite
    this.muzzleFlashMaterial = new THREE.SpriteMaterial({
      map: ProceduralTextures.getMuzzleFlashTexture(),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true
    });
  }

  public static getInstance(scene?: THREE.Scene): CombatFXManager {
    if (!this.instance) {
      if (!scene) throw new Error('Scene required for CombatFXManager initialization');
      this.instance = new CombatFXManager(scene);
    }
    return this.instance;
  }

  /**
   * Spawns a high-speed ballistic tracer beam from muzzle to target
   */
  public spawnTracer(from: THREE.Vector3, to: THREE.Vector3): void {
    const tracer = this.tracerPool.find(t => !t.active);
    if (!tracer) return;

    tracer.start.copy(from);
    tracer.end.copy(to);
    tracer.direction.subVectors(to, from);
    tracer.distance = tracer.direction.length();
    tracer.direction.normalize();
    tracer.currentDist = 0;
    tracer.active = true;
    tracer.mesh.visible = true;
  }

  /**
   * Ejects a spinning brass shell casing from the weapon chamber
   */
  public spawnEjectedCasing(position: THREE.Vector3, rightVector: THREE.Vector3, upVector: THREE.Vector3): void {
    const casing = this.casingPool.find(c => !c.active);
    if (!casing) return;

    casing.mesh.position.copy(position);
    casing.mesh.visible = true;
    casing.life = 0;
    casing.maxLife = 2.5;

    // Velocity to the right and slightly up/back
    casing.velocity.set(
      rightVector.x * (1.5 + Math.random() * 1.0) + upVector.x * 0.8 + (Math.random() - 0.5) * 0.4,
      rightVector.y * (1.5 + Math.random() * 1.0) + upVector.y * 0.8 + 1.2 + Math.random() * 0.5,
      rightVector.z * (1.5 + Math.random() * 1.0) + upVector.z * 0.8 + (Math.random() - 0.5) * 0.4
    );

    casing.rotVelocity.set(
      (Math.random() - 0.5) * 25,
      (Math.random() - 0.5) * 25,
      (Math.random() - 0.5) * 25
    );

    casing.active = true;
  }

  /**
   * Spawns armor impact sparks
   */
  public spawnSparks(position: THREE.Vector3, normal: THREE.Vector3, count: number = 10): void {
    const available = this.maxSparks - this.sparks.length;
    const spawnCount = Math.min(available, count);

    for (let i = 0; i < spawnCount; i++) {
      const vel = new THREE.Vector3(
        normal.x + (Math.random() - 0.5) * 1.2,
        normal.y + (Math.random() - 0.5) * 1.2 + 0.3,
        normal.z + (Math.random() - 0.5) * 1.2
      ).multiplyScalar(2.0 + Math.random() * 4.0);

      this.sparks.push({
        position: position.clone(),
        velocity: vel,
        life: 0,
        maxLife: 0.15 + Math.random() * 0.2
      });
    }
  }

  /**
   * Creates a dedicated muzzle flash sprite attachment for an enemy soldier
   */
  public createMuzzleFlashSprite(): THREE.Sprite {
    const sprite = new THREE.Sprite(this.muzzleFlashMaterial.clone());
    sprite.scale.set(0.4, 0.4, 0.4);
    sprite.visible = false;
    return sprite;
  }

  /**
   * Updates all active tracers, casings, and sparks
   */
  public update(delta: number): void {
    // 1. Update Tracers
    for (const t of this.tracerPool) {
      if (!t.active) continue;

      t.currentDist += t.speed * delta;
      if (t.currentDist >= t.distance + t.length) {
        t.active = false;
        t.mesh.visible = false;
        continue;
      }

      const headDist = Math.min(t.currentDist, t.distance);
      const tailDist = Math.max(0, t.currentDist - t.length);

      const headPos = t.start.clone().addScaledVector(t.direction, headDist);
      const tailPos = t.start.clone().addScaledVector(t.direction, tailDist);

      const posAttr = t.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      posAttr.setXYZ(0, tailPos.x, tailPos.y, tailPos.z);
      posAttr.setXYZ(1, headPos.x, headPos.y, headPos.z);
      posAttr.needsUpdate = true;
    }

    // 2. Update Casings
    for (const c of this.casingPool) {
      if (!c.active) continue;

      c.life += delta;
      if (c.life >= c.maxLife) {
        c.active = false;
        c.mesh.visible = false;
        continue;
      }

      // Physics
      c.velocity.y -= 9.8 * delta;
      c.mesh.position.addScaledVector(c.velocity, delta);
      c.mesh.rotation.x += c.rotVelocity.x * delta;
      c.mesh.rotation.y += c.rotVelocity.y * delta;
      c.mesh.rotation.z += c.rotVelocity.z * delta;

      // Ground bounce
      if (c.mesh.position.y <= 0.025) {
        c.mesh.position.y = 0.025;
        c.velocity.y = -c.velocity.y * 0.35;
        c.velocity.x *= 0.6;
        c.velocity.z *= 0.6;
        c.rotVelocity.multiplyScalar(0.5);
      }
    }

    // 3. Update Sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life += delta;
      if (s.life >= s.maxLife) {
        this.sparks.splice(i, 1);
        continue;
      }

      s.velocity.y -= 12.0 * delta;
      s.position.addScaledVector(s.velocity, delta);
    }

    // Update sparks buffer
    const sparkPosAttr = this.sparkGeometry.getAttribute('position') as THREE.BufferAttribute;
    const sparkCount = this.sparks.length;
    for (let i = 0; i < this.maxSparks; i++) {
      if (i < sparkCount) {
        const s = this.sparks[i];
        this.sparkPositions[i * 3] = s.position.x;
        this.sparkPositions[i * 3 + 1] = s.position.y;
        this.sparkPositions[i * 3 + 2] = s.position.z;
      } else {
        this.sparkPositions[i * 3] = 0;
        this.sparkPositions[i * 3 + 1] = -100;
        this.sparkPositions[i * 3 + 2] = 0;
      }
    }
    sparkPosAttr.needsUpdate = true;
  }

  /**
   * Clean up all GPU resources
   */
  public dispose(): void {
    for (const t of this.tracerPool) {
      this.scene.remove(t.mesh);
      t.mesh.geometry.dispose();
    }
    this.tracerPool = [];
    this.tracerMaterial.dispose();

    for (const c of this.casingPool) {
      this.scene.remove(c.mesh);
    }
    this.casingPool = [];
    this.casingGeometry.dispose();
    this.casingMaterial.dispose();

    this.scene.remove(this.sparkPoints);
    this.sparkGeometry.dispose();
    this.sparkMaterial.dispose();
    this.sparks = [];

    this.muzzleFlashMaterial.dispose();
    CombatFXManager.instance = null;
  }
}
