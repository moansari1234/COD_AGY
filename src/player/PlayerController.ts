import * as THREE from 'three';
import { InputController } from '../core/InputController.js';
import { Weapon } from '../weapons/Weapon.js';
import { BallisticsSystem } from '../weapons/BallisticsSystem.js';
import { GrenadeSystem } from '../weapons/GrenadeSystem.js';
import { PlayerMovementState, ScreenShakeEvent } from '../types/index.js';

export interface PlayerControllerConfig {
  walkSpeed?: number;
  sprintSpeed?: number;
  tacticalSprintSpeed?: number;
  crouchSpeed?: number;
  slideSpeed?: number;
  jumpVelocity?: number;
  gravity?: number;
  eyeHeightStanding?: number;
  eyeHeightCrouching?: number;
}

/**
 * AAA First-Person Player Controller for Call of Duty Three.js FPS.
 * Manages movement kinematics (Walk, Sprint, Tactical Sprint, Slide, Jump),
 * camera look & recoil coupling, trauma screen shake, ADS zoom, weapon firing,
 * grenade throwing/cooking, and zero-allocation updates.
 */
export class PlayerController {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly input: InputController;
  public readonly ballistics: BallisticsSystem;
  public readonly grenadeSystem: GrenadeSystem;

  // Weapon Inventory
  public currentWeapon: Weapon | null = null;
  public weaponSlot1: Weapon | null = null;
  public weaponSlot2: Weapon | null = null;

  // Movement Specs
  private readonly walkSpeed: number;
  private readonly sprintSpeed: number;
  private readonly tacticalSprintSpeed: number;
  private readonly crouchSpeed: number;
  private readonly slideSpeed: number;
  private readonly jumpVelocity: number;
  private readonly gravity: number;
  private readonly eyeHeightStanding: number;
  private readonly eyeHeightCrouching: number;

  // Kinematic State
  public readonly position = new THREE.Vector3(0, 1.7, 5);
  public readonly velocity = new THREE.Vector3();
  public isGrounded = true;
  private currentEyeHeight = 1.7;

  // Trauma Screen Shake
  public trauma = 0.0;
  private shakeTime = 0.0;

  // Player Movement State for Weapons
  public readonly movementState: PlayerMovementState = {
    isGrounded: true,
    isWalking: false,
    isSprinting: false,
    isTacticalSprinting: false,
    isSliding: false,
    isCrouching: false,
    isJumping: false,
    speed: 0.0,
    velocity: new THREE.Vector3(),
    cameraPosition: new THREE.Vector3(),
    cameraQuaternion: new THREE.Quaternion(),
  };

  // Pre-allocated scratch objects
  private readonly scratchMove = new THREE.Vector3();
  private readonly scratchEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly scratchQuat = new THREE.Quaternion();
  private readonly scratchCamRecoil = new THREE.Euler();
  private readonly scratchForward = new THREE.Vector3();
  private readonly defaultFov = 80;

  constructor(
    camera: THREE.PerspectiveCamera,
    input: InputController,
    ballistics: BallisticsSystem,
    grenadeSystem: GrenadeSystem,
    config: PlayerControllerConfig = {}
  ) {
    this.camera = camera;
    this.input = input;
    this.ballistics = ballistics;
    this.grenadeSystem = grenadeSystem;

    this.walkSpeed = config.walkSpeed ?? 4.8;
    this.sprintSpeed = config.sprintSpeed ?? 7.2;
    this.tacticalSprintSpeed = config.tacticalSprintSpeed ?? 9.2;
    this.crouchSpeed = config.crouchSpeed ?? 2.4;
    this.slideSpeed = config.slideSpeed ?? 10.5;
    this.jumpVelocity = config.jumpVelocity ?? 5.6;
    this.gravity = config.gravity ?? 18.0;
    this.eyeHeightStanding = config.eyeHeightStanding ?? 1.7;
    this.eyeHeightCrouching = config.eyeHeightCrouching ?? 0.95;
    this.currentEyeHeight = this.eyeHeightStanding;

    this.camera.position.copy(this.position);

    // Bind Screen Shake
    this.grenadeSystem.onScreenShake = (event: ScreenShakeEvent) => this.addTrauma(event.trauma);
  }

  /**
   * Equip weapon in slot 1 or 2.
   */
  public equipWeapon(weapon: Weapon, slot: 1 | 2 = 1): void {
    if (slot === 1) {
      this.weaponSlot1 = weapon;
    } else {
      this.weaponSlot2 = weapon;
    }

    if (!this.currentWeapon || slot === 1) {
      if (this.currentWeapon) {
        this.camera.remove(this.currentWeapon.rootGroup);
      }
      this.currentWeapon = weapon;
      this.camera.add(weapon.rootGroup);

      weapon.onScreenShake = (event) => this.addTrauma(event.trauma);
    }
  }

  /**
   * Add screen shake trauma [0.0, 1.0].
   */
  public addTrauma(amount: number): void {
    this.trauma = Math.min(this.trauma + amount, 1.0);
  }

  /**
   * Fixed physics tick (60Hz) for movement, jumping, sliding, and weapon actions.
   */
  public fixedUpdate(dt: number): void {
    // 1. Process Movement Direction relative to camera yaw
    this.input.getWorldMovementVector(this.scratchMove);
    const hasMoveInput = this.scratchMove.lengthSq() > 0.001;

    // 2. Determine Movement Target Speed
    let targetSpeed = 0;
    if (hasMoveInput) {
      if (this.input.isSliding) {
        targetSpeed = this.slideSpeed;
      } else if (this.input.isTacticalSprinting && this.input.isForward) {
        targetSpeed = this.tacticalSprintSpeed;
      } else if (this.input.isSprinting && this.input.isForward) {
        targetSpeed = this.sprintSpeed;
      } else if (this.input.isCrouching) {
        targetSpeed = this.crouchSpeed;
      } else {
        targetSpeed = this.walkSpeed;
      }
    }

    // 3. Accelerate / Decelerate Horizontal Velocity
    const accel = this.isGrounded ? (hasMoveInput ? 24.0 : 18.0) : 4.0;
    const targetVx = this.scratchMove.x * targetSpeed;
    const targetVz = this.scratchMove.z * targetSpeed;

    this.velocity.x += (targetVx - this.velocity.x) * Math.min(accel * dt, 1.0);
    this.velocity.z += (targetVz - this.velocity.z) * Math.min(accel * dt, 1.0);

    // 4. Gravity & Jump Physics
    if (this.isGrounded) {
      if (this.input.isJumpJustPressed && !this.input.isSliding) {
        this.velocity.y = this.jumpVelocity;
        this.isGrounded = false;
        if (this.currentWeapon) {
          this.currentWeapon.onLandShock(-2.0);
        }
      } else {
        this.velocity.y = 0;
      }
    } else {
      this.velocity.y -= this.gravity * dt;
    }

    // 5. Integrate Position
    this.position.x += this.velocity.x * dt;
    this.position.y += this.velocity.y * dt;
    this.position.z += this.velocity.z * dt;

    // Ground plane collision (Y = 0)
    if (this.position.y <= 0) {
      if (!this.isGrounded && this.velocity.y < -3.0) {
        // Landing shock impact
        if (this.currentWeapon) {
          this.currentWeapon.onLandShock(Math.abs(this.velocity.y));
        }
        this.addTrauma(Math.min(Math.abs(this.velocity.y) * 0.03, 0.25));
      }
      this.position.y = 0;
      this.velocity.y = 0;
      this.isGrounded = true;
    }

    // 6. Smooth Eye Height (Crouch / Slide transition)
    const targetEyeHeight = this.input.isCrouching || this.input.isSliding ? this.eyeHeightCrouching : this.eyeHeightStanding;
    this.currentEyeHeight += (targetEyeHeight - this.currentEyeHeight) * Math.min(16.0 * dt, 1.0);

    // 7. Update Movement State Snapshot
    const horizontalSpeed = Math.sqrt(this.velocity.x * this.velocity.x + this.velocity.z * this.velocity.z);
    this.movementState.isGrounded = this.isGrounded;
    this.movementState.isWalking = this.isGrounded && horizontalSpeed > 0.5 && !this.input.isSprinting;
    this.movementState.isSprinting = this.isGrounded && this.input.isSprinting && !this.input.isTacticalSprinting;
    this.movementState.isTacticalSprinting = this.isGrounded && this.input.isTacticalSprinting;
    this.movementState.isSliding = this.input.isSliding;
    this.movementState.isCrouching = this.input.isCrouching;
    this.movementState.isJumping = !this.isGrounded;
    this.movementState.speed = horizontalSpeed;
    this.movementState.velocity.copy(this.velocity);
    this.movementState.cameraPosition.copy(this.camera.position);
    this.movementState.cameraQuaternion.copy(this.camera.quaternion);

    // 8. Grenade Cooking & Throwing Input Handling
    if (this.input.isLethalGrenadeJustPressed) {
      this.grenadeSystem.startCooking('frag');
    }
    if (this.input.isLethalGrenadeJustReleased) {
      this.input.getLookDirection(this.scratchForward);
      this.grenadeSystem.throwGrenade(this.camera.position, this.scratchForward, this.velocity, 'frag');
    }
    if (this.input.isTacticalGrenadeJustPressed) {
      this.input.getLookDirection(this.scratchForward);
      this.grenadeSystem.throwGrenade(this.camera.position, this.scratchForward, this.velocity, 'flashbang');
    }

    // 9. Weapon Reload Input
    if (this.input.isReloadJustPressed && this.currentWeapon) {
      this.currentWeapon.reload();
    }

    // 10. Weapon Switch Input (1, 2, Q, Wheel)
    if (this.input.isWeapon1JustPressed && this.weaponSlot1 && this.currentWeapon !== this.weaponSlot1) {
      this.equipWeapon(this.weaponSlot1, 1);
    } else if (this.input.isWeapon2JustPressed && this.weaponSlot2 && this.currentWeapon !== this.weaponSlot2) {
      this.equipWeapon(this.weaponSlot2, 2);
    } else if (this.input.isQuickSwitchJustPressed || this.input.wheelDelta !== 0) {
      if (this.weaponSlot1 && this.weaponSlot2) {
        const next = this.currentWeapon === this.weaponSlot1 ? this.weaponSlot2 : this.weaponSlot1;
        this.equipWeapon(next, next === this.weaponSlot1 ? 1 : 2);
      }
    }
  }

  /**
   * Render frame update for silky smooth camera look, weapon recoil interpolation, and trauma decay.
   */
  public renderUpdate(dt: number, interpolationAlpha: number): void {
    // 1. Camera Position (Player Y + Eye Height)
    this.camera.position.set(
      this.position.x,
      this.position.y + this.currentEyeHeight,
      this.position.z
    );

    // 2. Weapon ADS Handling
    const isAds = this.input.isAdsHeld && !this.input.isSprinting && !this.input.isTacticalSprinting;
    this.input.isAimingDownSights = isAds;
    if (this.currentWeapon) {
      this.currentWeapon.setAds(isAds);
    }

    // 3. Weapon Firing Logic
    if (this.currentWeapon && this.input.isLocked) {
      const shouldFire = this.currentWeapon.config.fireMode === 'auto' ? this.input.isFireHeld : this.input.isFireJustPressed;
      if (shouldFire) {
        const fireRes = this.currentWeapon.fire(this.camera.position, this.camera.quaternion, this.movementState);
        if (fireRes.fired) {
          this.ballistics.spawnBullet(
            fireRes.origin,
            fireRes.direction,
            fireRes.damage,
            fireRes.speed,
            fireRes.isHeadshotMultiplier,
            'player'
          );
        }
      }
    }

    // 4. Update Weapon Kinematics
    if (this.currentWeapon) {
      this.currentWeapon.update(dt, this.movementState);
    }

    // 5. Compute Camera Rotation (Input Yaw/Pitch + Weapon Recoil + Trauma Screen Shake)
    let finalPitch = this.input.pitch;
    let finalYaw = this.input.yaw;
    let finalRoll = 0.0;

    // Apply Recoil Kick to Camera
    if (this.currentWeapon) {
      this.currentWeapon.getCameraRecoilKick(this.scratchCamRecoil);
      finalPitch += this.scratchCamRecoil.x;
      finalYaw += this.scratchCamRecoil.y;
      finalRoll += this.scratchCamRecoil.z;
    }

    // Apply Trauma Screen Shake (Perlin harmonic noise)
    if (this.trauma > 0.001) {
      this.shakeTime += dt * 28.0; // 28Hz shake frequency
      const shakePower = this.trauma * this.trauma; // Non-linear trauma^2

      const shakePitch = (Math.sin(this.shakeTime * 1.3) * 0.03 + Math.cos(this.shakeTime * 2.7) * 0.015) * shakePower;
      const shakeYaw = (Math.cos(this.shakeTime * 1.1) * 0.03 + Math.sin(this.shakeTime * 2.1) * 0.015) * shakePower;
      const shakeRoll = Math.sin(this.shakeTime * 1.7) * 0.04 * shakePower;

      finalPitch += shakePitch;
      finalYaw += shakeYaw;
      finalRoll += shakeRoll;

      // Exponential decay of trauma
      this.trauma = Math.max(0, this.trauma - dt * 1.6);
    }

    // Apply final camera rotation
    this.scratchEuler.set(finalPitch, finalYaw, finalRoll, 'YXZ');
    this.camera.quaternion.setFromEuler(this.scratchEuler);

    // 6. Camera Dynamic FOV Zoom on ADS
    if (this.currentWeapon) {
      const targetFov = this.defaultFov * (1.0 - this.currentWeapon.adsProgress * (1.0 - this.currentWeapon.config.adsFovMultiplier));
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }
  }
}
