import * as THREE from 'three';
import { MaterialKit } from '../world/MaterialKit';

/**
 * Procedural Tactical 9mm Sidearm (Glock/Combat Master hybrid).
 * Features serrated steel slide, polymer frame, tritium 3-dot night sights,
 * tactical under-barrel rail light, snappy slide reciprocation, and fast single-fire cycle.
 */
export class Pistol9mm {
  public root: THREE.Group;
  public slideGroup: THREE.Group;
  public frameGroup: THREE.Group;
  public magazineMesh: THREE.Group;
  public muzzlePoint: THREE.Object3D;

  // Viewmodel Offsets
  public hipPosition = new THREE.Vector3(0.16, -0.20, -0.36);
  public hipRotation = new THREE.Euler(0.02, -0.03, 0.0);

  // ADS Position - Aligns the 3 Tritium glowing dots perfectly
  public adsPosition = new THREE.Vector3(0.0, -0.122, -0.26);
  public adsRotation = new THREE.Euler(0.0, 0.0, 0.0);

  // Sprint Tuck Position
  public sprintPosition = new THREE.Vector3(0.18, -0.28, -0.30);
  public sprintRotation = new THREE.Euler(-0.5, 0.45, -0.28);

  // Dynamic transforms
  public currentPosition = new THREE.Vector3();
  public currentRotation = new THREE.Euler();
  private recoilOffset = new THREE.Vector3();
  private recoilRotation = new THREE.Euler();
  private swayOffset = new THREE.Vector3();
  private swayRotation = new THREE.Euler();

  // Animation parameters
  private bobTimer = 0;
  private slideBlowback = 0;
  private isReloading = false;
  private reloadTimer = 0;
  private reloadDuration = 1.6; // seconds

  public onFireCallback?: () => void;

  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'Pistol_9mm';

    const matKit = MaterialKit.getInstance();
    const gunmetalDark = matKit.get('gunmetalDark');
    const gunmetalTrim = matKit.get('gunmetalTrim');
    const polymerDark = matKit.get('polymerDark');
    const tritiumGreen = matKit.get('tritiumGreen');

    // -------------------------------------------------------------
    // 1. Polymer Frame & Grip
    // -------------------------------------------------------------
    this.frameGroup = new THREE.Group();

    // Grip
    const gripGeom = new THREE.BoxGeometry(0.03, 0.11, 0.042);
    const grip = new THREE.Mesh(gripGeom, polymerDark);
    grip.position.set(0, -0.065, 0.025);
    grip.rotation.x = -0.24;
    this.frameGroup.add(grip);

    // Frame Body / Dust Cover
    const frameBodyGeom = new THREE.BoxGeometry(0.032, 0.035, 0.16);
    const frameBody = new THREE.Mesh(frameBodyGeom, polymerDark);
    frameBody.position.set(0, 0.005, -0.03);
    this.frameGroup.add(frameBody);

    // Trigger Guard & Trigger
    const triggerGuardGeom = new THREE.TorusGeometry(0.016, 0.003, 6, 12, Math.PI);
    const triggerGuard = new THREE.Mesh(triggerGuardGeom, polymerDark);
    triggerGuard.rotation.y = Math.PI / 2;
    triggerGuard.rotation.x = Math.PI;
    triggerGuard.position.set(0, -0.022, 0.005);
    this.frameGroup.add(triggerGuard);

    const triggerGeom = new THREE.BoxGeometry(0.004, 0.014, 0.006);
    const trigger = new THREE.Mesh(triggerGeom, gunmetalTrim);
    trigger.rotation.x = -0.3;
    trigger.position.set(0, -0.015, 0.01);
    this.frameGroup.add(trigger);

    // Under-barrel Tactical Light Unit
    const tacLightGeom = new THREE.BoxGeometry(0.026, 0.022, 0.055);
    const tacLight = new THREE.Mesh(tacLightGeom, polymerDark);
    tacLight.position.set(0, -0.022, -0.075);
    this.frameGroup.add(tacLight);

    const tacLensGeom = new THREE.CylinderGeometry(0.008, 0.008, 0.004, 12);
    const tacLens = new THREE.Mesh(tacLensGeom, matKit.get('holoGlass'));
    tacLens.rotation.x = Math.PI / 2;
    tacLens.position.set(0, -0.022, -0.103);
    this.frameGroup.add(tacLens);

    this.root.add(this.frameGroup);

    // -------------------------------------------------------------
    // 2. Stainless Match Barrel & Recoil Guide Rod
    // -------------------------------------------------------------
    const barrelGeom = new THREE.CylinderGeometry(0.007, 0.007, 0.15, 12);
    const barrel = new THREE.Mesh(barrelGeom, gunmetalTrim);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.026, -0.045);
    this.root.add(barrel);

    const guideRodGeom = new THREE.CylinderGeometry(0.004, 0.004, 0.12, 8);
    const guideRod = new THREE.Mesh(guideRodGeom, gunmetalTrim);
    guideRod.rotation.x = Math.PI / 2;
    guideRod.position.set(0, 0.01, -0.05);
    this.root.add(guideRod);

    // Muzzle Spawning Point
    this.muzzlePoint = new THREE.Object3D();
    this.muzzlePoint.position.set(0, 0.026, -0.13);
    this.root.add(this.muzzlePoint);

    // -------------------------------------------------------------
    // 3. Reciprocating Steel Slide & Tritium 3-Dot Sights
    // -------------------------------------------------------------
    this.slideGroup = new THREE.Group();

    // Slide Main Block
    const slideGeom = new THREE.BoxGeometry(0.033, 0.034, 0.175);
    const slide = new THREE.Mesh(slideGeom, gunmetalDark);
    slide.position.set(0, 0.028, -0.035);
    this.slideGroup.add(slide);

    // Slide Serrations (Rear & Front)
    const serrationGeom = new THREE.BoxGeometry(0.034, 0.015, 0.003);
    for (let i = 0; i < 5; i++) {
      // Rear serrations
      const sRear = new THREE.Mesh(serrationGeom, gunmetalTrim);
      sRear.position.set(0, 0.032, 0.025 - i * 0.006);
      this.slideGroup.add(sRear);

      // Front serrations
      const sFront = new THREE.Mesh(serrationGeom, gunmetalTrim);
      sFront.position.set(0, 0.032, -0.075 - i * 0.006);
      this.slideGroup.add(sFront);
    }

    // Ejection Port Cutout
    const ejPortGeom = new THREE.BoxGeometry(0.012, 0.018, 0.035);
    const ejPort = new THREE.Mesh(ejPortGeom, gunmetalTrim);
    ejPort.position.set(0.012, 0.032, -0.02);
    this.slideGroup.add(ejPort);

    // Tritium Front Sight Post & Glowing Dot
    const frontPostGeom = new THREE.BoxGeometry(0.006, 0.01, 0.008);
    const frontPost = new THREE.Mesh(frontPostGeom, gunmetalDark);
    frontPost.position.set(0, 0.048, -0.115);
    this.slideGroup.add(frontPost);

    const frontDotGeom = new THREE.SphereGeometry(0.0016, 6, 6);
    const frontDot = new THREE.Mesh(frontDotGeom, tritiumGreen);
    frontDot.position.set(0, 0.05, -0.111);
    this.slideGroup.add(frontDot);

    // Tritium Rear Sight Notch & Dual Glowing Dots
    const rearSightGeom = new THREE.BoxGeometry(0.022, 0.01, 0.008);
    const rearSight = new THREE.Mesh(rearSightGeom, gunmetalDark);
    rearSight.position.set(0, 0.048, 0.045);
    this.slideGroup.add(rearSight);

    const rearDotL = new THREE.Mesh(frontDotGeom, tritiumGreen);
    rearDotL.position.set(-0.007, 0.05, 0.049);
    this.slideGroup.add(rearDotL);

    const rearDotR = new THREE.Mesh(frontDotGeom, tritiumGreen);
    rearDotR.position.set(0.007, 0.05, 0.049);
    this.slideGroup.add(rearDotR);

    this.root.add(this.slideGroup);

    // -------------------------------------------------------------
    // 4. Detachable 15-Round Magazine
    // -------------------------------------------------------------
    this.magazineMesh = new THREE.Group();
    const magBodyGeom = new THREE.BoxGeometry(0.024, 0.12, 0.034);
    const magBody = new THREE.Mesh(magBodyGeom, gunmetalDark);
    this.magazineMesh.add(magBody);

    const floorPlateGeom = new THREE.BoxGeometry(0.028, 0.012, 0.044);
    const floorPlate = new THREE.Mesh(floorPlateGeom, polymerDark);
    floorPlate.position.set(0, -0.062, 0);
    this.magazineMesh.add(floorPlate);

    this.magazineMesh.position.set(0, -0.065, 0.025);
    this.magazineMesh.rotation.x = -0.24;
    this.root.add(this.magazineMesh);

    // Initial position
    this.currentPosition.copy(this.hipPosition);
    this.currentRotation.copy(this.hipRotation);
    this.root.position.copy(this.hipPosition);
    this.root.rotation.copy(this.hipRotation);
  }

  public fire(): boolean {
    if (this.isReloading) return false;

    // Slide Blowback & Recoil Kick
    this.slideBlowback = 1.0;

    this.recoilOffset.set(
      (Math.random() - 0.5) * 0.003,
      0.008,
      0.028
    );

    this.recoilRotation.set(
      0.16 + Math.random() * 0.03,
      (Math.random() - 0.5) * 0.02,
      (Math.random() - 0.5) * 0.015
    );

    if (this.onFireCallback) {
      this.onFireCallback();
    }

    return true;
  }

  public reload() {
    if (this.isReloading) return;
    this.isReloading = true;
    this.reloadTimer = 0;
  }

  public update(
    delta: number,
    isMoving: boolean,
    isSprinting: boolean,
    isADS: boolean,
    mouseDeltaX = 0,
    mouseDeltaY = 0
  ) {
    const dt = Math.min(delta, 0.1);

    // Stance selection
    let targetPos = this.hipPosition;
    let targetRot = this.hipRotation;

    if (isSprinting && !isADS) {
      targetPos = this.sprintPosition;
      targetRot = this.sprintRotation;
    } else if (isADS) {
      targetPos = this.adsPosition;
      targetRot = this.adsRotation;
    }

    // ADS lerping
    const lerpSpeed = isADS ? 22.0 : 14.0;
    this.currentPosition.lerp(targetPos, dt * lerpSpeed);
    this.currentRotation.x = THREE.MathUtils.lerp(this.currentRotation.x, targetRot.x, dt * lerpSpeed);
    this.currentRotation.y = THREE.MathUtils.lerp(this.currentRotation.y, targetRot.y, dt * lerpSpeed);
    this.currentRotation.z = THREE.MathUtils.lerp(this.currentRotation.z, targetRot.z, dt * lerpSpeed);

    // Walk / sprint bobbing
    if (isMoving && !isADS) {
      const bobFreq = isSprinting ? 15.0 : 9.0;
      const bobAmp = isSprinting ? 0.015 : 0.006;
      this.bobTimer += dt * bobFreq;

      const bobX = Math.cos(this.bobTimer * 0.5) * bobAmp * 0.7;
      const bobY = Math.sin(this.bobTimer) * bobAmp;
      this.swayOffset.set(bobX, bobY, 0);
    } else {
      this.swayOffset.lerp(new THREE.Vector3(), dt * 8.0);
    }

    // Mouse Sway
    const swayFactor = isADS ? 0.0002 : 0.001;
    this.swayRotation.x = THREE.MathUtils.lerp(this.swayRotation.x, -mouseDeltaY * swayFactor, dt * 12.0);
    this.swayRotation.y = THREE.MathUtils.lerp(this.swayRotation.y, -mouseDeltaX * swayFactor, dt * 12.0);
    this.swayRotation.z = THREE.MathUtils.lerp(this.swayRotation.z, mouseDeltaX * swayFactor * 0.4, dt * 12.0);

    // Recoil spring recovery
    this.recoilOffset.multiplyScalar(Math.max(0, 1.0 - dt * 22.0));
    this.recoilRotation.x = THREE.MathUtils.lerp(this.recoilRotation.x, 0, dt * 24.0);
    this.recoilRotation.y = THREE.MathUtils.lerp(this.recoilRotation.y, 0, dt * 24.0);
    this.recoilRotation.z = THREE.MathUtils.lerp(this.recoilRotation.z, 0, dt * 24.0);

    // Slide Blowback Reciprocation
    this.slideBlowback = Math.max(0, this.slideBlowback - dt * 30.0);
    this.slideGroup.position.z = this.slideBlowback * 0.035;

    // Reload kinematics
    if (this.isReloading) {
      this.reloadTimer += dt;
      const p = this.reloadTimer / this.reloadDuration;

      if (p < 0.4) {
        const drop = p / 0.4;
        this.magazineMesh.position.y = -0.065 - drop * 0.25;
      } else if (p < 0.75) {
        const ins = (p - 0.4) / 0.35;
        this.magazineMesh.position.y = -0.315 + ins * 0.25;
      } else {
        this.magazineMesh.position.set(0, -0.065, 0.025);
      }

      if (this.reloadTimer >= this.reloadDuration) {
        this.isReloading = false;
        this.reloadTimer = 0;
      }
    }

    // Apply combined transforms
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
  }

  public getMuzzleWorldPosition(outVec: THREE.Vector3): THREE.Vector3 {
    return this.muzzlePoint.getWorldPosition(outVec);
  }
}
