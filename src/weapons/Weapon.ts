import * as THREE from 'three';
import {
  WeaponConfig,
  WeaponState,
  PlayerMovementState,
  SoundTriggerCallback,
  SoundTriggerType,
  ScreenShakeEvent,
} from '../types/index.js';

export interface FireResult {
  fired: boolean;
  origin: THREE.Vector3;
  direction: THREE.Vector3;
  damage: number;
  speed: number;
  tracerColor: number;
  isHeadshotMultiplier: number;
}

/**
 * AAA Weapon Base Class with Call of Duty gunplay feel.
 * Manages RPM fire rates, second-order recoil spring kinematics, dynamic spread bloom,
 * smooth ADS transforms, procedural Lissajous breath sway, walk/sprint/slide bobbing,
 * landing dipping shock, and reload state cycles.
 */
export class Weapon {
  public readonly config: WeaponConfig;

  // Viewmodel Scene Hierarchy
  public readonly rootGroup = new THREE.Group();
  public readonly weaponGroup = new THREE.Group();
  public readonly muzzleFlashLight: THREE.PointLight;
  public readonly muzzleFlashSprite: THREE.Sprite;

  // Ammo & Magazine State
  public ammo: number;
  public reserveAmmo: number;
  public state: WeaponState = 'idle';

  // Timers
  private readonly fireInterval: number;
  private fireTimer = 0.0;
  private reloadTimer = 0.0;
  private currentReloadDuration = 0.0;
  private reloadAmmoAdded = false;
  private muzzleFlashTimer = 0.0;

  // ADS Progress & Smoothing
  public adsProgress = 0.0; // 0.0 = Hipfire, 1.0 = Fully Aimed Down Sights
  private targetAds = 0.0;

  // Dynamic Spread Bloom (Radians)
  public currentSpread = 0.0;

  // Procedural Breath Sway Timers
  private swayTime = 0.0;
  private bobPhase = 0.0;

  // Second-Order Angular Recoil Spring (Euler: Pitch, Yaw, Roll)
  private readonly angularRecoilPos = new THREE.Vector3();
  private readonly angularRecoilVel = new THREE.Vector3();

  // Second-Order Positional Recoil Spring (Local View Space: X, Y, Z)
  private readonly posRecoilPos = new THREE.Vector3();
  private readonly posRecoilVel = new THREE.Vector3();

  // Landing Shock / Jump Impulse Spring
  private landingShockPos = 0.0;
  private landingShockVel = 0.0;

  // Pre-allocated scratch objects for zero-allocation hot paths
  private readonly scratchMuzzleWorld = new THREE.Vector3();
  private readonly scratchShootDir = new THREE.Vector3();
  private readonly scratchCamForward = new THREE.Vector3();
  private readonly scratchCamRight = new THREE.Vector3();
  private readonly scratchCamUp = new THREE.Vector3();
  private readonly scratchEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly scratchQuat = new THREE.Quaternion();
  private readonly scratchSpreadQuat = new THREE.Quaternion();
  private readonly defaultFireResult: FireResult;

  // Callbacks
  public onSoundTrigger: SoundTriggerCallback | null = null;
  public onScreenShake: ((event: ScreenShakeEvent) => void) | null = null;

  constructor(config: WeaponConfig) {
    this.config = config;
    this.ammo = config.magazineSize;
    this.reserveAmmo = config.maxReserveAmmo;
    this.fireInterval = 60.0 / config.rpm;
    this.currentSpread = config.spread.hipfireBase;

    this.rootGroup.name = `WeaponRoot_${config.name}`;
    this.weaponGroup.name = `WeaponModel_${config.name}`;
    this.rootGroup.add(this.weaponGroup);

    // Initial Hipfire Pose
    this.weaponGroup.position.copy(config.hipPosition);
    this.weaponGroup.rotation.copy(config.hipRotation);

    // Muzzle Flash Point Light
    this.muzzleFlashLight = new THREE.PointLight(0xffaa33, 0.0, 10.0, 2.0);
    this.muzzleFlashLight.position.set(0, 0.05, -0.6);
    this.weaponGroup.add(this.muzzleFlashLight);

    // Muzzle Flash Billboard Sprite
    const flashCanvas = this.createMuzzleFlashTexture();
    const flashTexture = new THREE.CanvasTexture(flashCanvas);
    const flashMat = new THREE.SpriteMaterial({
      map: flashTexture,
      color: 0xffeedd,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    });
    this.muzzleFlashSprite = new THREE.Sprite(flashMat);
    this.muzzleFlashSprite.scale.set(0.35, 0.35, 0.35);
    this.muzzleFlashSprite.position.set(0, 0.05, -0.65);
    this.muzzleFlashSprite.visible = false;
    this.weaponGroup.add(this.muzzleFlashSprite);

    this.defaultFireResult = {
      fired: false,
      origin: new THREE.Vector3(),
      direction: new THREE.Vector3(),
      damage: config.damageBase,
      speed: config.bulletSpeed,
      tracerColor: config.tracerColor,
      isHeadshotMultiplier: config.headshotMultiplier,
    };
  }

  /**
   * Procedural Muzzle Flash Texture Generator.
   */
  private createMuzzleFlashTexture(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
      grad.addColorStop(0.2, 'rgba(255, 220, 100, 0.85)');
      grad.addColorStop(0.5, 'rgba(255, 120, 20, 0.4)');
      grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);

      // Star spikes
      ctx.strokeStyle = 'rgba(255, 240, 180, 0.9)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(64, 8);
      ctx.lineTo(64, 120);
      ctx.moveTo(8, 64);
      ctx.lineTo(120, 64);
      ctx.moveTo(24, 24);
      ctx.lineTo(104, 104);
      ctx.moveTo(104, 24);
      ctx.lineTo(24, 104);
      ctx.stroke();
    }
    return canvas;
  }

  /**
   * Set Aim Down Sights (ADS) target state.
   */
  public setAds(aiming: boolean): void {
    if (this.state === 'sprinting' && aiming) return;
    this.targetAds = aiming ? 1.0 : 0.0;

    if (aiming && this.adsProgress < 0.1) {
      this.triggerSound('weapon_ads_in');
    } else if (!aiming && this.adsProgress > 0.9) {
      this.triggerSound('weapon_ads_out');
    }
  }

  /**
   * Start weapon reload cycle (tactical or empty).
   */
  public reload(): boolean {
    if (this.state === 'reloading' || this.ammo >= this.config.magazineSize || this.reserveAmmo <= 0) {
      return false;
    }

    const isEmpty = this.ammo === 0;
    this.state = 'reloading';
    this.currentReloadDuration = isEmpty ? this.config.reloadTimeEmpty : this.config.reloadTimeTactical;
    this.reloadTimer = this.currentReloadDuration;
    this.reloadAmmoAdded = false;

    // Reset ADS when starting reload
    this.targetAds = 0.0;

    this.triggerSound(isEmpty ? 'weapon_reload_empty' : 'weapon_reload_tactical');
    return true;
  }

  /**
   * Cancel active reload (e.g. on sprint or weapon switch).
   */
  public cancelReload(): void {
    if (this.state === 'reloading') {
      this.state = 'idle';
      this.reloadTimer = 0;
      this.reloadAmmoAdded = false;
    }
  }

  /**
   * Trigger weapon inspection animation.
   */
  public inspect(): void {
    if (this.state === 'idle' && this.adsProgress < 0.05) {
      this.state = 'inspecting';
    }
  }

  /**
   * Trigger shock impact on hard jump landing.
   */
  public onLandShock(impactVelocity: number): void {
    const shock = Math.min(Math.max(impactVelocity * 0.03, 0.02), 0.12);
    this.landingShockVel -= shock * 35.0;
  }

  /**
   * Trigger primary weapon fire.
   */
  public fire(
    cameraPos: THREE.Vector3,
    cameraQuat: THREE.Quaternion,
    playerMovement: PlayerMovementState,
    outResult: FireResult = this.defaultFireResult
  ): FireResult {
    outResult.fired = false;

    if (this.fireTimer > 0) {
      return outResult;
    }

    // Check reloading state or empty magazine
    if (this.state === 'reloading') {
      return outResult;
    }

    if (this.ammo <= 0) {
      this.fireTimer = 0.2; // Dry fire debounce
      this.triggerSound('weapon_dry_fire');
      return outResult;
    }

    // 1. Consume Ammo & Set Fire Timer
    this.ammo--;
    this.fireTimer = this.fireInterval;
    this.state = 'firing';

    // 2. Apply Second-Order Recoil Spring Impulses
    const recoil = this.config.recoil;
    
    // Angular Recoil Impulse (Pitch Up, Random Yaw Dispersion, Roll Tilt)
    const pitchKick = THREE.MathUtils.randFloat(recoil.pitchKickMin, recoil.pitchKickMax);
    const yawKick = THREE.MathUtils.randFloat(recoil.yawKickMin, recoil.yawKickMax);
    const rollKick = THREE.MathUtils.randFloat(recoil.rollKickMin, recoil.rollKickMax);

    // Damped kick impulse velocity
    this.angularRecoilVel.x -= pitchKick * (1.0 - this.adsProgress * 0.4);
    this.angularRecoilVel.y += yawKick * (1.0 - this.adsProgress * 0.45);
    this.angularRecoilVel.z += rollKick * (1.0 - this.adsProgress * 0.5);

    // Positional Recoil Impulse (Kick back Z, Rise Y, Side X)
    this.posRecoilVel.z += recoil.posKickZ * (1.0 - this.adsProgress * 0.5);
    this.posRecoilVel.y += recoil.posKickY * (1.0 - this.adsProgress * 0.6);
    this.posRecoilVel.x += recoil.posKickX * (Math.random() - 0.5) * (1.0 - this.adsProgress * 0.6);

    // 3. Dynamic Spread Bloom
    this.currentSpread = Math.min(
      this.currentSpread + this.config.spread.spreadPerShot,
      this.config.spread.maxSpread
    );

    // 4. Compute Firing Ray with Spread
    this.scratchCamForward.set(0, 0, -1).applyQuaternion(cameraQuat);
    this.scratchCamRight.set(1, 0, 0).applyQuaternion(cameraQuat);
    this.scratchCamUp.set(0, 1, 0).applyQuaternion(cameraQuat);

    // Compute random conical spread angle
    const spreadAngle = this.currentSpread;
    const randRadius = Math.tan(spreadAngle) * Math.sqrt(Math.random());
    const randAngle = Math.random() * Math.PI * 2;
    const spreadX = Math.cos(randAngle) * randRadius;
    const spreadY = Math.sin(randAngle) * randRadius;

    this.scratchShootDir.copy(this.scratchCamForward)
      .addScaledVector(this.scratchCamRight, spreadX)
      .addScaledVector(this.scratchCamUp, spreadY)
      .normalize();

    // Muzzle World Position
    this.muzzleFlashSprite.getWorldPosition(this.scratchMuzzleWorld);

    // 5. Trigger Muzzle Flash
    this.muzzleFlashTimer = 0.045; // 45ms flash
    this.muzzleFlashLight.intensity = 3.5;
    this.muzzleFlashSprite.visible = true;
    this.muzzleFlashSprite.material.rotation = Math.random() * Math.PI * 2;

    // 6. Sound & Screen Shake
    this.triggerSound('weapon_fire');
    if (this.onScreenShake) {
      this.onScreenShake({
        trauma: (pitchKick + Math.abs(yawKick)) * 1.8,
      });
    }

    // 7. Populate Return Result
    outResult.fired = true;
    outResult.origin.copy(this.scratchMuzzleWorld);
    outResult.direction.copy(this.scratchShootDir);
    outResult.damage = this.config.damageBase;
    outResult.speed = this.config.bulletSpeed;
    outResult.tracerColor = this.config.tracerColor;
    outResult.isHeadshotMultiplier = this.config.headshotMultiplier;

    return outResult;
  }

  /**
   * Main Weapon Update Loop (Zero-allocation hot path).
   * Updates spring kinematics, Lissajous breath sway, walk bob, ADS interpolation, and reload cycles.
   */
  public update(dt: number, playerMovement: PlayerMovementState): void {
    // 1. Fire Cooldown Timer
    if (this.fireTimer > 0) {
      this.fireTimer -= dt;
      if (this.fireTimer <= 0) {
        this.fireTimer = 0;
        if (this.state === 'firing') {
          this.state = 'idle';
        }
      }
    }

    // 2. Muzzle Flash Timer
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        this.muzzleFlashTimer = 0;
        this.muzzleFlashLight.intensity = 0.0;
        this.muzzleFlashSprite.visible = false;
      }
    }

    // 3. Reload Cycle & Ammo Replenishment
    if (this.state === 'reloading') {
      this.reloadTimer -= dt;
      const progress = 1.0 - this.reloadTimer / this.currentReloadDuration;

      // Replenish ammo at reload cancel threshold
      if (progress >= this.config.reloadCancelThreshold && !this.reloadAmmoAdded) {
        const needed = this.config.magazineSize - this.ammo;
        const available = Math.min(needed, this.reserveAmmo);
        this.ammo += available;
        this.reserveAmmo -= available;
        this.reloadAmmoAdded = true;
      }

      if (this.reloadTimer <= 0) {
        this.reloadTimer = 0;
        this.state = 'idle';
        this.reloadAmmoAdded = false;
      }
    }

    // 4. Smooth ADS Transition (Hermite / Smoothstep Spring)
    const adsSpeed = 1.0 / this.config.adsTime;
    if (this.adsProgress < this.targetAds) {
      this.adsProgress = Math.min(this.adsProgress + dt * adsSpeed, this.targetAds);
    } else if (this.adsProgress > this.targetAds) {
      this.adsProgress = Math.max(this.adsProgress - dt * adsSpeed, this.targetAds);
    }

    // 5. Dynamic Spread Bloom Decay & Movement Modifiers
    const spreadCfg = this.config.spread;
    let baseTargetSpread = THREE.MathUtils.lerp(spreadCfg.hipfireBase, spreadCfg.adsBase, this.adsProgress);

    if (!playerMovement.isGrounded) {
      baseTargetSpread *= spreadCfg.airPenalty;
    } else if (playerMovement.isSprinting || playerMovement.isTacticalSprinting) {
      baseTargetSpread *= spreadCfg.sprintPenalty;
    } else if (playerMovement.isWalking && playerMovement.speed > 0.5) {
      baseTargetSpread *= spreadCfg.movePenalty;
    }

    if (this.currentSpread > baseTargetSpread) {
      this.currentSpread = Math.max(
        this.currentSpread - spreadCfg.spreadDecayRate * dt,
        baseTargetSpread
      );
    } else {
      this.currentSpread = baseTargetSpread;
    }

    // 6. Recoil Spring Simulation (Damped Harmonic Oscillator)
    const recoil = this.config.recoil;

    // Angular Spring: acc = -k * pos - c * vel
    const angAccX = -recoil.springStiffness * this.angularRecoilPos.x - recoil.springDamping * this.angularRecoilVel.x;
    const angAccY = -recoil.springStiffness * this.angularRecoilPos.y - recoil.springDamping * this.angularRecoilVel.y;
    const angAccZ = -recoil.springStiffness * this.angularRecoilPos.z - recoil.springDamping * this.angularRecoilVel.z;

    this.angularRecoilVel.x += angAccX * dt;
    this.angularRecoilVel.y += angAccY * dt;
    this.angularRecoilVel.z += angAccZ * dt;

    this.angularRecoilPos.x += this.angularRecoilVel.x * dt;
    this.angularRecoilPos.y += this.angularRecoilVel.y * dt;
    this.angularRecoilPos.z += this.angularRecoilVel.z * dt;

    // Positional Spring: acc = -k * pos - c * vel
    const posAccX = -recoil.posStiffness * this.posRecoilPos.x - recoil.posDamping * this.posRecoilVel.x;
    const posAccY = -recoil.posStiffness * this.posRecoilPos.y - recoil.posDamping * this.posRecoilVel.y;
    const posAccZ = -recoil.posStiffness * this.posRecoilPos.z - recoil.posDamping * this.posRecoilVel.z;

    this.posRecoilVel.x += posAccX * dt;
    this.posRecoilVel.y += posAccY * dt;
    this.posRecoilVel.z += posAccZ * dt;

    this.posRecoilPos.x += this.posRecoilVel.x * dt;
    this.posRecoilPos.y += this.posRecoilVel.y * dt;
    this.posRecoilPos.z += this.posRecoilVel.z * dt;

    // Landing Shock Spring
    const landAcc = -220.0 * this.landingShockPos - 18.0 * this.landingShockVel;
    this.landingShockVel += landAcc * dt;
    this.landingShockPos += this.landingShockVel * dt;

    // 7. Procedural Breath Sway (Multi-harmonic Lissajous Curves)
    this.swayTime += dt;
    const swayAmp = THREE.MathUtils.lerp(1.0, 0.12, this.adsProgress);
    const swayX = (Math.sin(this.swayTime * 1.15) * 0.002 + Math.sin(this.swayTime * 2.3) * 0.001) * swayAmp;
    const swayY = (Math.cos(this.swayTime * 0.95) * 0.002 + Math.cos(this.swayTime * 1.7) * 0.001) * swayAmp;

    // 8. Procedural Movement Bobbing (Walk / Sprint / Slide)
    let bobSpeed = 0.0;
    if (playerMovement.isGrounded && playerMovement.speed > 0.1) {
      bobSpeed = playerMovement.isTacticalSprinting ? 14.0 : playerMovement.isSprinting ? 11.5 : 7.5;
    }
    this.bobPhase += bobSpeed * dt;

    const bobWeight = (1.0 - this.adsProgress * 0.85) * Math.min(playerMovement.speed / 5.0, 1.0);
    const isSprint = playerMovement.isSprinting || playerMovement.isTacticalSprinting;

    // Figure-8 walk bobbing
    const bobX = Math.cos(this.bobPhase) * (isSprint ? 0.035 : 0.012) * bobWeight;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * (isSprint ? 0.04 : 0.015) * bobWeight;
    const bobRoll = Math.sin(this.bobPhase) * (isSprint ? 0.08 : 0.02) * bobWeight;

    // Sprint Pose Tilt
    const sprintProgress = isSprint ? Math.min(playerMovement.speed / 6.0, 1.0) * (1.0 - this.adsProgress) : 0.0;
    const sprintPitch = sprintProgress * 0.35;
    const sprintYaw = sprintProgress * -0.3;
    const sprintY = sprintProgress * -0.06;

    // 9. Compute Final Viewmodel Transform
    // Interpolate Base Position (Hip -> ADS)
    const targetPos = this.weaponGroup.position;
    targetPos.lerpVectors(this.config.hipPosition, this.config.adsPosition, this.adsProgress);

    // Apply Recoil, Bob, Sway, Landing Shock & Sprint
    targetPos.x += this.posRecoilPos.x + bobX + swayX;
    targetPos.y += this.posRecoilPos.y - bobY + swayY + this.landingShockPos + sprintY;
    targetPos.z += this.posRecoilPos.z;

    // Interpolate Base Rotation (Hip -> ADS)
    const baseRot = this.scratchEuler;
    baseRot.x = THREE.MathUtils.lerp(this.config.hipRotation.x, this.config.adsRotation.x, this.adsProgress);
    baseRot.y = THREE.MathUtils.lerp(this.config.hipRotation.y, this.config.adsRotation.y, this.adsProgress);
    baseRot.z = THREE.MathUtils.lerp(this.config.hipRotation.z, this.config.adsRotation.z, this.adsProgress);

    // Apply Recoil, Sway, Bob Roll & Sprint Pose
    this.weaponGroup.rotation.x = baseRot.x + this.angularRecoilPos.x + sprintPitch;
    this.weaponGroup.rotation.y = baseRot.y + this.angularRecoilPos.y + sprintYaw;
    this.weaponGroup.rotation.z = baseRot.z + this.angularRecoilPos.z + bobRoll;
  }

  /**
   * Expose camera recoil kick angles to apply to player look controller.
   */
  public getCameraRecoilKick(outEuler: THREE.Euler): THREE.Euler {
    const factor = this.config.recoil.cameraRecoilFactor * (1.0 - this.adsProgress * 0.35);
    outEuler.set(
      this.angularRecoilPos.x * factor,
      this.angularRecoilPos.y * factor,
      this.angularRecoilPos.z * factor * 0.5,
      'YXZ'
    );
    return outEuler;
  }

  /**
   * Sound event helper.
   */
  private triggerSound(type: SoundTriggerType): void {
    if (this.onSoundTrigger) {
      this.onSoundTrigger({ type });
    }
  }

  /**
   * Dispose weapon materials, geometries, and textures.
   */
  public dispose(): void {
    this.muzzleFlashSprite.material.map?.dispose();
    this.muzzleFlashSprite.material.dispose();
  }
}
