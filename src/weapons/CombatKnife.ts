import * as THREE from 'three';
import { MaterialKit } from '../world/MaterialKit';

/**
 * Procedural Combat Knife with Carbon Tanto Blade & Motion Blur Slash Trail.
 * Includes serrated spine, tactical grip, skull crusher pommel, and fast melee slash / stab animations.
 */
export class CombatKnife {
  public root: THREE.Group;
  public bladeTip: THREE.Object3D;
  public slashTrail: THREE.Mesh;
  private slashTrailMaterial: THREE.MeshBasicMaterial;

  // Stances
  public hipPosition = new THREE.Vector3(0.22, -0.22, -0.32);
  public hipRotation = new THREE.Euler(0.2, -0.35, 0.4);

  public sprintPosition = new THREE.Vector3(0.15, -0.30, -0.25);
  public sprintRotation = new THREE.Euler(-0.4, 0.6, -0.2);

  // Dynamic transforms
  public currentPosition = new THREE.Vector3();
  public currentRotation = new THREE.Euler();
  private swayOffset = new THREE.Vector3();
  private swayRotation = new THREE.Euler();
  private bobTimer = 0;

  // Melee Animation State
  private isSlashing = false;
  private slashTimer = 0;
  private slashDuration = 0.38; // seconds
  private slashType: 'slash' | 'stab' = 'slash';

  public onHitCallback?: () => void;

  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'Combat_Knife';

    const matKit = MaterialKit.getInstance();
    const carbonBlade = matKit.get('carbonBlade');
    const gunmetalTrim = matKit.get('gunmetalTrim');
    const polymerDark = matKit.get('polymerDark');

    // -------------------------------------------------------------
    // 1. Carbon Steel Blade (Dual-bevel Tanto Profile)
    // -------------------------------------------------------------
    const bladeGroup = new THREE.Group();

    // Main Blade Spine & Body
    const bladeBodyGeom = new THREE.BoxGeometry(0.006, 0.038, 0.18);
    const bladeBody = new THREE.Mesh(bladeBodyGeom, carbonBlade);
    bladeBody.position.set(0, 0.015, -0.10);
    bladeGroup.add(bladeBody);

    // Beveled Cutting Edge
    const edgeGeom = new THREE.CylinderGeometry(0.001, 0.005, 0.18, 4);
    const edge = new THREE.Mesh(edgeGeom, gunmetalTrim);
    edge.rotation.x = Math.PI / 2;
    edge.position.set(0, -0.006, -0.10);
    bladeGroup.add(edge);

    // Serrated Spine Teeth (top of blade)
    const toothGeom = new THREE.ConeGeometry(0.004, 0.008, 3);
    for (let i = 0; i < 6; i++) {
      const tooth = new THREE.Mesh(toothGeom, gunmetalTrim);
      tooth.rotation.z = Math.PI;
      tooth.rotation.y = Math.PI / 2;
      tooth.position.set(0, 0.036, -0.04 - i * 0.014);
      bladeGroup.add(tooth);
    }

    // Tanto Angled Point Tip
    const tipGeom = new THREE.ConeGeometry(0.019, 0.04, 4);
    const tip = new THREE.Mesh(tipGeom, carbonBlade);
    tip.rotation.x = -Math.PI / 2;
    tip.rotation.y = Math.PI / 4;
    tip.position.set(0, 0.005, -0.205);
    bladeGroup.add(tip);

    // Blood Fuller Groove
    const fullerGeom = new THREE.BoxGeometry(0.008, 0.005, 0.11);
    const fuller = new THREE.Mesh(fullerGeom, gunmetalTrim);
    fuller.position.set(0, 0.016, -0.09);
    bladeGroup.add(fuller);

    this.root.add(bladeGroup);

    // Blade Tip Point for Collision / VFX
    this.bladeTip = new THREE.Object3D();
    this.bladeTip.position.set(0, 0.005, -0.23);
    this.root.add(this.bladeTip);

    // -------------------------------------------------------------
    // 2. Steel Crossguard
    // -------------------------------------------------------------
    const guardGeom = new THREE.BoxGeometry(0.016, 0.058, 0.012);
    const guard = new THREE.Mesh(guardGeom, gunmetalTrim);
    guard.position.set(0, 0.008, -0.006);
    this.root.add(guard);

    // -------------------------------------------------------------
    // 3. Ergonomic G10 Handle & Fastening Screws
    // -------------------------------------------------------------
    const handleGeom = new THREE.BoxGeometry(0.024, 0.036, 0.12);
    const handle = new THREE.Mesh(handleGeom, polymerDark);
    handle.position.set(0, 0.006, 0.06);
    this.root.add(handle);

    // Torx handle screw pins
    const screwGeom = new THREE.CylinderGeometry(0.004, 0.004, 0.026, 8);
    for (let i = 0; i < 3; i++) {
      const screw = new THREE.Mesh(screwGeom, gunmetalTrim);
      screw.rotation.z = Math.PI / 2;
      screw.position.set(0, 0.006, 0.025 + i * 0.035);
      this.root.add(screw);
    }

    // -------------------------------------------------------------
    // 4. Skull Crusher Pommel & Lanyard Ring
    // -------------------------------------------------------------
    const pommelGeom = new THREE.ConeGeometry(0.012, 0.022, 4);
    const pommel = new THREE.Mesh(pommelGeom, gunmetalTrim);
    pommel.rotation.x = Math.PI / 2;
    pommel.position.set(0, 0.006, 0.13);
    this.root.add(pommel);

    // -------------------------------------------------------------
    // 5. Dynamic Motion Blur Slash Ribbon Trail
    // -------------------------------------------------------------
    const trailGeom = new THREE.PlaneGeometry(0.35, 0.18, 8, 1);
    this.slashTrailMaterial = new THREE.MeshBasicMaterial({
      color: 0x99ccff,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.slashTrail = new THREE.Mesh(trailGeom, this.slashTrailMaterial);
    this.slashTrail.position.set(0.05, 0, -0.15);
    this.slashTrail.rotation.y = Math.PI / 4;
    this.root.add(this.slashTrail);

    // Initialize position
    this.currentPosition.copy(this.hipPosition);
    this.currentRotation.copy(this.hipRotation);
    this.root.position.copy(this.hipPosition);
    this.root.rotation.copy(this.hipRotation);
  }

  /**
   * Triggers a fast melee slash attack.
   */
  public slash(type: 'slash' | 'stab' = 'slash') {
    if (this.isSlashing) return;
    this.isSlashing = true;
    this.slashType = type;
    this.slashTimer = 0;
  }

  public update(
    delta: number,
    isMoving: boolean,
    isSprinting: boolean,
    mouseDeltaX = 0,
    mouseDeltaY = 0
  ) {
    const dt = Math.min(delta, 0.1);

    // Target stance
    let targetPos = this.hipPosition;
    let targetRot = this.hipRotation;

    if (isSprinting && !this.isSlashing) {
      targetPos = this.sprintPosition;
      targetRot = this.sprintRotation;
    }

    // Smooth stance interpolation
    this.currentPosition.lerp(targetPos, dt * 12.0);
    this.currentRotation.x = THREE.MathUtils.lerp(this.currentRotation.x, targetRot.x, dt * 12.0);
    this.currentRotation.y = THREE.MathUtils.lerp(this.currentRotation.y, targetRot.y, dt * 12.0);
    this.currentRotation.z = THREE.MathUtils.lerp(this.currentRotation.z, targetRot.z, dt * 12.0);

    // Walk / sprint bobbing
    if (isMoving && !this.isSlashing) {
      const bobFreq = isSprinting ? 14.0 : 8.5;
      const bobAmp = isSprinting ? 0.016 : 0.007;
      this.bobTimer += dt * bobFreq;

      const bobX = Math.cos(this.bobTimer * 0.5) * bobAmp;
      const bobY = Math.sin(this.bobTimer) * bobAmp;
      this.swayOffset.set(bobX, bobY, 0);
    } else {
      this.swayOffset.lerp(new THREE.Vector3(), dt * 8.0);
    }

    // Mouse Inertia Sway
    this.swayRotation.x = THREE.MathUtils.lerp(this.swayRotation.x, -mouseDeltaY * 0.001, dt * 12.0);
    this.swayRotation.y = THREE.MathUtils.lerp(this.swayRotation.y, -mouseDeltaX * 0.001, dt * 12.0);

    // Melee Slash Kinematics
    let slashPosOffset = new THREE.Vector3();
    let slashRotOffset = new THREE.Euler();

    if (this.isSlashing) {
      this.slashTimer += dt;
      const p = this.slashTimer / this.slashDuration;

      if (this.slashType === 'slash') {
        // High-velocity diagonal slash arc (right to left)
        const curve = Math.sin(p * Math.PI);
        slashPosOffset.set(
          -0.35 * Math.sin(p * Math.PI * 1.2),
          0.12 * Math.sin(p * Math.PI),
          -0.18 * curve
        );
        slashRotOffset.set(
          -0.8 * curve,
          1.2 * (p - 0.5),
          -1.4 * curve
        );

        // Motion blur ribbon flare
        this.slashTrailMaterial.opacity = Math.max(0, Math.sin(p * Math.PI) * 0.65);
      } else {
        // Heavy forward stab thrust
        const curve = Math.sin(p * Math.PI);
        slashPosOffset.set(0.05 * curve, 0.02 * curve, -0.32 * curve);
        slashRotOffset.set(-0.2 * curve, 0.1 * curve, 0.0);
        this.slashTrailMaterial.opacity = Math.max(0, Math.sin(p * Math.PI) * 0.35);
      }

      // Halfway trigger hit check
      if (p >= 0.5 && p - (dt / this.slashDuration) < 0.5) {
        if (this.onHitCallback) this.onHitCallback();
      }

      if (this.slashTimer >= this.slashDuration) {
        this.isSlashing = false;
        this.slashTimer = 0;
        this.slashTrailMaterial.opacity = 0.0;
      }
    } else {
      this.slashTrailMaterial.opacity = 0.0;
    }

    // Apply transforms
    this.root.position.set(
      this.currentPosition.x + this.swayOffset.x + slashPosOffset.x,
      this.currentPosition.y + this.swayOffset.y + slashPosOffset.y,
      this.currentPosition.z + this.swayOffset.z + slashPosOffset.z
    );

    this.root.rotation.set(
      this.currentRotation.x + this.swayRotation.x + slashRotOffset.x,
      this.currentRotation.y + this.swayRotation.y + slashRotOffset.y,
      this.currentRotation.z + this.swayRotation.z + slashRotOffset.z
    );
  }

  public getTipWorldPosition(outVec: THREE.Vector3): THREE.Vector3 {
    return this.bladeTip.getWorldPosition(outVec);
  }
}
