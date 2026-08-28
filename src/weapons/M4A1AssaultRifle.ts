import * as THREE from 'three';
import { MaterialKit } from '../world/MaterialKit';

/**
 * Ultra-detailed Procedural M4A1 Assault Rifle.
 * Built with geometric fidelity: Picatinny quad-rails, EOTech-style holographic sight
 * with parallax reticle, vented handguard, tactical foregrip, curved PMAG magazine,
 * reciprocating bolt carrier, tactical PEQ laser beam, and complete procedural FPS animations.
 */
export class M4A1AssaultRifle {
  public root: THREE.Group;
  public muzzlePoint: THREE.Object3D;
  public laserBeam: THREE.Mesh;
  public laserDot: THREE.Mesh;
  public holoReticle: THREE.Mesh;
  public magazineMesh: THREE.Group;
  public boltCarrier: THREE.Mesh;
  public dustCover: THREE.Mesh;

  // Viewmodel Transform Offsets
  public hipPosition = new THREE.Vector3(0.18, -0.22, -0.42);
  public hipRotation = new THREE.Euler(0.02, -0.04, 0.0);

  // ADS Position - Perfectly centers the Holographic Sight reticle
  public adsPosition = new THREE.Vector3(0.0, -0.145, -0.32);
  public adsRotation = new THREE.Euler(0.0, 0.0, 0.0);

  // Sprint Tuck Position (lowered diagonally across chest)
  public sprintPosition = new THREE.Vector3(0.24, -0.32, -0.35);
  public sprintRotation = new THREE.Euler(-0.4, 0.55, -0.35);

  // Weapon Animation States
  public currentPosition = new THREE.Vector3();
  public currentRotation = new THREE.Euler();
  private recoilOffset = new THREE.Vector3();
  private recoilRotation = new THREE.Euler();
  private swayOffset = new THREE.Vector3();
  private swayRotation = new THREE.Euler();

  // Animation Timers & Parameters
  private bobTimer = 0;
  private recoilSpring = 0;
  private boltRecoil = 0;
  private isReloading = false;
  private reloadTimer = 0;
  private reloadDuration = 2.2; // seconds
  private laserActive = true;

  // Audio / FX callbacks
  public onFireCallback?: () => void;

  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'M4A1_AssaultRifle';

    const matKit = MaterialKit.getInstance();
    const gunmetalDark = matKit.get('gunmetalDark');
    const gunmetalTrim = matKit.get('gunmetalTrim');
    const polymerDark = matKit.get('polymerDark');
    const holoGlass = matKit.get('holoGlass');
    const holoReticleMat = matKit.get('holoReticle');
    const laserBeamMat = matKit.get('laserBeam');

    // -------------------------------------------------------------
    // 1. Lower & Upper Receiver Body
    // -------------------------------------------------------------
    const lowerReceiverGeom = new THREE.BoxGeometry(0.042, 0.065, 0.22);
    const lowerReceiver = new THREE.Mesh(lowerReceiverGeom, polymerDark);
    lowerReceiver.position.set(0, 0, -0.02);
    this.root.add(lowerReceiver);

    const upperReceiverGeom = new THREE.BoxGeometry(0.044, 0.05, 0.24);
    const upperReceiver = new THREE.Mesh(upperReceiverGeom, gunmetalDark);
    upperReceiver.position.set(0, 0.048, -0.03);
    this.root.add(upperReceiver);

    // Brass Deflector & Forward Assist
    const deflectorGeom = new THREE.ConeGeometry(0.015, 0.025, 4);
    const deflector = new THREE.Mesh(deflectorGeom, gunmetalDark);
    deflector.rotation.z = Math.PI / 2;
    deflector.position.set(0.026, 0.055, 0.01);
    this.root.add(deflector);

    const fwdAssistGeom = new THREE.CylinderGeometry(0.008, 0.008, 0.03, 8);
    const fwdAssist = new THREE.Mesh(fwdAssistGeom, gunmetalDark);
    fwdAssist.rotation.z = Math.PI / 4;
    fwdAssist.position.set(0.03, 0.06, 0.05);
    this.root.add(fwdAssist);

    // Ejection Port & Reciprocating Bolt Carrier
    const ejectionPortGeom = new THREE.BoxGeometry(0.01, 0.02, 0.06);
    const ejectionPortCutout = new THREE.Mesh(ejectionPortGeom, polymerDark);
    ejectionPortCutout.position.set(0.022, 0.05, -0.02);
    this.root.add(ejectionPortCutout);

    const boltGeom = new THREE.CylinderGeometry(0.012, 0.012, 0.055, 8);
    this.boltCarrier = new THREE.Mesh(boltGeom, gunmetalTrim);
    this.boltCarrier.rotation.x = Math.PI / 2;
    this.boltCarrier.position.set(0.015, 0.05, -0.02);
    this.root.add(this.boltCarrier);

    // Dust Cover
    const dustCoverGeom = new THREE.BoxGeometry(0.004, 0.018, 0.058);
    this.dustCover = new THREE.Mesh(dustCoverGeom, gunmetalDark);
    this.dustCover.position.set(0.024, 0.038, -0.02);
    this.dustCover.rotation.z = -0.3;
    this.root.add(this.dustCover);

    // Fire Selector Switch (Semi / Auto)
    const selectorGeom = new THREE.CylinderGeometry(0.007, 0.007, 0.008, 8);
    const selector = new THREE.Mesh(selectorGeom, gunmetalTrim);
    selector.rotation.z = Math.PI / 2;
    selector.position.set(-0.022, 0.015, 0.04);
    this.root.add(selector);

    // Trigger Guard & Match Trigger
    const triggerGuardGeom = new THREE.TorusGeometry(0.022, 0.003, 6, 12, Math.PI);
    const triggerGuard = new THREE.Mesh(triggerGuardGeom, polymerDark);
    triggerGuard.rotation.y = Math.PI / 2;
    triggerGuard.rotation.x = Math.PI;
    triggerGuard.position.set(0, -0.034, 0.02);
    this.root.add(triggerGuard);

    const triggerGeom = new THREE.CylinderGeometry(0.002, 0.003, 0.02, 6);
    const trigger = new THREE.Mesh(triggerGeom, gunmetalTrim);
    trigger.rotation.x = -0.35;
    trigger.position.set(0, -0.025, 0.025);
    this.root.add(trigger);

    // Ergonomic Pistol Grip (angled at -18 degrees)
    const gripGeom = new THREE.BoxGeometry(0.034, 0.12, 0.045);
    const grip = new THREE.Mesh(gripGeom, polymerDark);
    grip.position.set(0, -0.075, 0.065);
    grip.rotation.x = -0.32;
    this.root.add(grip);

    // -------------------------------------------------------------
    // 2. Buffer Tube & SOPMOD / CTR Collapsible Stock
    // -------------------------------------------------------------
    const bufferTubeGeom = new THREE.CylinderGeometry(0.015, 0.015, 0.18, 12);
    const bufferTube = new THREE.Mesh(bufferTubeGeom, gunmetalDark);
    bufferTube.rotation.x = Math.PI / 2;
    bufferTube.position.set(0, 0.038, 0.18);
    this.root.add(bufferTube);

    const stockBodyGeom = new THREE.BoxGeometry(0.044, 0.11, 0.16);
    const stockBody = new THREE.Mesh(stockBodyGeom, polymerDark);
    stockBody.position.set(0, 0.02, 0.22);
    this.root.add(stockBody);

    const buttpadGeom = new THREE.BoxGeometry(0.046, 0.125, 0.018);
    const buttpad = new THREE.Mesh(buttpadGeom, polymerDark);
    buttpad.position.set(0, 0.02, 0.305);
    this.root.add(buttpad);

    // -------------------------------------------------------------
    // 3. Vented Handguard & Picatinny Rail System
    // -------------------------------------------------------------
    const handguardGeom = new THREE.CylinderGeometry(0.028, 0.028, 0.26, 8);
    const handguard = new THREE.Mesh(handguardGeom, gunmetalDark);
    handguard.rotation.x = Math.PI / 2;
    handguard.position.set(0, 0.038, -0.27);
    this.root.add(handguard);

    // Picatinny Top Rail (continuous grooved rail)
    const railTopGeom = new THREE.BoxGeometry(0.024, 0.01, 0.44);
    const railTop = new THREE.Mesh(railTopGeom, gunmetalDark);
    railTop.position.set(0, 0.078, -0.16);
    this.root.add(railTop);

    // Individual rail tooth grooves for high fidelity
    const railTeethCount = 18;
    const toothGeom = new THREE.BoxGeometry(0.026, 0.005, 0.008);
    for (let i = 0; i < railTeethCount; i++) {
      const tooth = new THREE.Mesh(toothGeom, gunmetalTrim);
      tooth.position.set(0, 0.082, -0.34 + i * 0.022);
      this.root.add(tooth);
    }

    // Tactical Foregrip (Vertical Grip on bottom rail)
    const foregripGeom = new THREE.CylinderGeometry(0.015, 0.017, 0.1, 10);
    const foregrip = new THREE.Mesh(foregripGeom, polymerDark);
    foregrip.position.set(0, -0.03, -0.26);
    this.root.add(foregrip);

    // -------------------------------------------------------------
    // 4. Barrel, Gas Block, and Suppressor
    // -------------------------------------------------------------
    const barrelGeom = new THREE.CylinderGeometry(0.01, 0.01, 0.36, 12);
    const barrel = new THREE.Mesh(barrelGeom, gunmetalDark);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.038, -0.42);
    this.root.add(barrel);

    // Tactical Suppressor (Silencer)
    const suppressorGeom = new THREE.CylinderGeometry(0.02, 0.02, 0.16, 16);
    const suppressor = new THREE.Mesh(suppressorGeom, gunmetalDark);
    suppressor.rotation.x = Math.PI / 2;
    suppressor.position.set(0, 0.038, -0.62);
    this.root.add(suppressor);

    // Suppressor Knurled End Cap
    const capGeom = new THREE.CylinderGeometry(0.021, 0.021, 0.02, 16);
    const cap = new THREE.Mesh(capGeom, gunmetalTrim);
    cap.rotation.x = Math.PI / 2;
    cap.position.set(0, 0.038, -0.70);
    this.root.add(cap);

    // Muzzle Point (where flash & bullets spawn)
    this.muzzlePoint = new THREE.Object3D();
    this.muzzlePoint.position.set(0, 0.038, -0.72);
    this.root.add(this.muzzlePoint);

    // -------------------------------------------------------------
    // 5. Curved PMAG 30-Round Magazine (Detachable Group)
    // -------------------------------------------------------------
    this.magazineMesh = new THREE.Group();
    const magTopGeom = new THREE.BoxGeometry(0.03, 0.09, 0.065);
    const magTop = new THREE.Mesh(magTopGeom, polymerDark);
    magTop.position.set(0, -0.04, 0);
    this.magazineMesh.add(magTop);

    const magBottomGeom = new THREE.BoxGeometry(0.03, 0.12, 0.065);
    const magBottom = new THREE.Mesh(magBottomGeom, polymerDark);
    magBottom.position.set(0, -0.13, -0.02);
    magBottom.rotation.x = 0.22; // slight forward curve
    this.magazineMesh.add(magBottom);

    // Magazine Base Floorplate
    const floorplateGeom = new THREE.BoxGeometry(0.034, 0.015, 0.075);
    const floorplate = new THREE.Mesh(floorplateGeom, polymerDark);
    floorplate.position.set(0, -0.19, -0.035);
    floorplate.rotation.x = 0.22;
    this.magazineMesh.add(floorplate);

    this.magazineMesh.position.set(0, -0.03, -0.06);
    this.root.add(this.magazineMesh);

    // -------------------------------------------------------------
    // 6. EOTech EXPS3 Holographic Sight & Glowing Reticle
    // -------------------------------------------------------------
    const sightGroup = new THREE.Group();
    sightGroup.position.set(0, 0.088, -0.06);

    // Sight Base & QD Mount
    const sightBaseGeom = new THREE.BoxGeometry(0.038, 0.02, 0.10);
    const sightBase = new THREE.Mesh(sightBaseGeom, gunmetalDark);
    sightBase.position.set(0, 0.01, 0);
    sightGroup.add(sightBase);

    // Sight Protective Aluminum Hood
    const sightHoodGeom = new THREE.BoxGeometry(0.048, 0.045, 0.09);
    const sightHood = new THREE.Mesh(sightHoodGeom, gunmetalDark);
    sightHood.position.set(0, 0.035, 0);
    sightGroup.add(sightHood);

    // Sight Lens Opening Cutout (Window Glass)
    const lensGeom = new THREE.PlaneGeometry(0.032, 0.03);
    const lensFront = new THREE.Mesh(lensGeom, holoGlass);
    lensFront.position.set(0, 0.035, -0.044);
    sightGroup.add(lensFront);

    const lensRear = new THREE.Mesh(lensGeom, holoGlass);
    lensRear.position.set(0, 0.035, 0.044);
    sightGroup.add(lensRear);

    // Holographic Glowing Reticle (Projected inside sight tunnel)
    const reticleGeom = new THREE.PlaneGeometry(0.026, 0.026);
    this.holoReticle = new THREE.Mesh(reticleGeom, holoReticleMat);
    this.holoReticle.position.set(0, 0.035, -0.01);
    sightGroup.add(this.holoReticle);

    this.root.add(sightGroup);

    // -------------------------------------------------------------
    // 7. Tactical PEQ-15 Laser Module & Red Laser Beam
    // -------------------------------------------------------------
    const peqBoxGeom = new THREE.BoxGeometry(0.032, 0.022, 0.075);
    const peqBox = new THREE.Mesh(peqBoxGeom, polymerDark);
    peqBox.position.set(-0.038, 0.05, -0.22);
    this.root.add(peqBox);

    // Red Laser Diode Aperture
    const laserLensGeom = new THREE.CylinderGeometry(0.003, 0.003, 0.005, 8);
    const laserLens = new THREE.Mesh(laserLensGeom, matKit.get('gunmetalTrim'));
    laserLens.rotation.x = Math.PI / 2;
    laserLens.position.set(-0.038, 0.05, -0.26);
    this.root.add(laserLens);

    // Volumetric Laser Beam Line
    const laserBeamGeom = new THREE.CylinderGeometry(0.0015, 0.004, 40, 6);
    this.laserBeam = new THREE.Mesh(laserBeamGeom, laserBeamMat);
    this.laserBeam.rotation.x = -Math.PI / 2;
    this.laserBeam.position.set(-0.038, 0.05, -20.26);
    this.root.add(this.laserBeam);

    // Red Laser Dot at target
    const dotGeom = new THREE.SphereGeometry(0.015, 8, 8);
    this.laserDot = new THREE.Mesh(dotGeom, laserBeamMat);
    this.laserDot.position.set(-0.038, 0.05, -40.0);
    this.root.add(this.laserDot);

    // Initialize position
    this.currentPosition.copy(this.hipPosition);
    this.currentRotation.copy(this.hipRotation);
    this.root.position.copy(this.hipPosition);
    this.root.rotation.copy(this.hipRotation);
  }

  /**
   * Fires a single round: triggers recoil impulse, bolt reciprocation, and callbacks.
   */
  public fire(): boolean {
    if (this.isReloading) return false;

    // Recoil Kick (Snappy vertical muzzle climb and backward kick)
    this.recoilSpring = 1.0;
    this.boltRecoil = 1.0;

    this.recoilOffset.set(
      (Math.random() - 0.5) * 0.004,
      (Math.random() - 0.5) * 0.003,
      0.035 + Math.random() * 0.01
    );

    this.recoilRotation.set(
      0.085 + Math.random() * 0.025,
      (Math.random() - 0.5) * 0.03,
      (Math.random() - 0.5) * 0.02
    );

    if (this.onFireCallback) {
      this.onFireCallback();
    }

    return true;
  }

  /**
   * Triggers tactical magazine reload sequence.
   */
  public reload() {
    if (this.isReloading) return;
    this.isReloading = true;
    this.reloadTimer = 0;
  }

  public setLaser(enabled: boolean) {
    this.laserActive = enabled;
    this.laserBeam.visible = enabled;
    this.laserDot.visible = enabled;
  }

  /**
   * Main Frame Update: Handles ADS transition, sprint tuck, weapon bob,
   * mouse sway, recoil recovery, and reload kinematics.
   */
  public update(
    delta: number,
    isMoving: boolean,
    isSprinting: boolean,
    isADS: boolean,
    mouseDeltaX = 0,
    mouseDeltaY = 0
  ) {
    const dt = Math.min(delta, 0.1);

    // 1. Target Pose Selection (ADS, Sprint, Hip)
    let targetPos = this.hipPosition;
    let targetRot = this.hipRotation;

    if (isSprinting && !isADS) {
      targetPos = this.sprintPosition;
      targetRot = this.sprintRotation;
    } else if (isADS) {
      targetPos = this.adsPosition;
      targetRot = this.adsRotation;
    }

    // 2. Smooth Interpolation to Target Stance
    const lerpSpeed = isADS ? 18.0 : 12.0;
    this.currentPosition.lerp(targetPos, dt * lerpSpeed);

    this.currentRotation.x = THREE.MathUtils.lerp(this.currentRotation.x, targetRot.x, dt * lerpSpeed);
    this.currentRotation.y = THREE.MathUtils.lerp(this.currentRotation.y, targetRot.y, dt * lerpSpeed);
    this.currentRotation.z = THREE.MathUtils.lerp(this.currentRotation.z, targetRot.z, dt * lerpSpeed);

    // 3. Movement Walk / Sprint Bobbing (Figure-8 harmonic oscillator)
    if (isMoving && !isADS) {
      const bobFreq = isSprinting ? 14.0 : 8.5;
      const bobAmp = isSprinting ? 0.018 : 0.008;
      this.bobTimer += dt * bobFreq;

      const bobX = Math.cos(this.bobTimer * 0.5) * bobAmp * 0.8;
      const bobY = Math.sin(this.bobTimer) * bobAmp;
      this.swayOffset.set(bobX, bobY, 0);
    } else {
      this.swayOffset.lerp(new THREE.Vector3(), dt * 8.0);
    }

    // 4. Mouse Look Inertial Sway
    const swayFactor = isADS ? 0.0003 : 0.0012;
    const targetSwayRotX = -mouseDeltaY * swayFactor;
    const targetSwayRotY = -mouseDeltaX * swayFactor;

    this.swayRotation.x = THREE.MathUtils.lerp(this.swayRotation.x, targetSwayRotX, dt * 10.0);
    this.swayRotation.y = THREE.MathUtils.lerp(this.swayRotation.y, targetSwayRotY, dt * 10.0);
    this.swayRotation.z = THREE.MathUtils.lerp(this.swayRotation.z, -targetSwayRotY * 0.5, dt * 10.0);

    // 5. Recoil Spring Recovery
    this.recoilSpring = Math.max(0, this.recoilSpring - dt * 14.0);
    this.recoilOffset.multiplyScalar(Math.max(0, 1.0 - dt * 18.0));
    this.recoilRotation.x = THREE.MathUtils.lerp(this.recoilRotation.x, 0, dt * 20.0);
    this.recoilRotation.y = THREE.MathUtils.lerp(this.recoilRotation.y, 0, dt * 20.0);
    this.recoilRotation.z = THREE.MathUtils.lerp(this.recoilRotation.z, 0, dt * 20.0);

    // 6. Bolt Carrier Reciprocation
    this.boltRecoil = Math.max(0, this.boltRecoil - dt * 25.0);
    this.boltCarrier.position.z = -0.02 + this.boltRecoil * 0.045;

    // 7. Reload Animation Kinematics
    if (this.isReloading) {
      this.reloadTimer += dt;
      const progress = this.reloadTimer / this.reloadDuration;

      if (progress < 0.35) {
        // Drop old magazine
        const dropFactor = progress / 0.35;
        this.magazineMesh.position.y = -0.03 - dropFactor * 0.28;
        this.magazineMesh.rotation.z = dropFactor * 0.5;
      } else if (progress < 0.7) {
        // Grab and insert new magazine
        const insertFactor = (progress - 0.35) / 0.35;
        this.magazineMesh.position.y = -0.31 + insertFactor * 0.28;
        this.magazineMesh.rotation.z = (1.0 - insertFactor) * 0.5;
      } else {
        // Lock magazine in and reset
        this.magazineMesh.position.set(0, -0.03, -0.06);
        this.magazineMesh.rotation.set(0, 0, 0);
      }

      if (this.reloadTimer >= this.reloadDuration) {
        this.isReloading = false;
        this.reloadTimer = 0;
      }
    }

    // 8. Apply Combined Transform to Weapon Root
    this.root.position.set(
      this.currentPosition.x + this.swayOffset.x + this.recoilOffset.x,
      this.currentPosition.y + this.swayOffset.y + this.recoilOffset.y,
      this.currentPosition.z + this.swayOffset.z + this.recoilOffset.z
    );

    this.root.rotation.set(
      this.currentRotation.x + this.swayRotation.x + this.recoilRotation.x,
      this.currentRotation.y + this.swayRotation.y + this.recoilRotation.y,
      this.currentRotation.z + this.swayRotation.z + this.recoilRotation.z
    );

    // Holographic Reticle Subtle Parallax Shift
    if (this.holoReticle) {
      this.holoReticle.position.x = -this.swayRotation.y * 0.05;
      this.holoReticle.position.y = 0.035 + this.swayRotation.x * 0.05;
    }
  }

  public getMuzzleWorldPosition(outVec: THREE.Vector3): THREE.Vector3 {
    return this.muzzlePoint.getWorldPosition(outVec);
  }
}
