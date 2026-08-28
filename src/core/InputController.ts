import * as THREE from 'three';

export interface InputControllerConfig {
  domElement?: HTMLElement;
  mouseSensitivity?: number;
  adsSensitivityMultiplier?: number;
  invertY?: boolean;
  mouseSmoothing?: boolean;
  smoothingFactor?: number;
}

export type WeaponSlot = 1 | 2;

/**
 * AAA High Performance Pointer Lock Input Controller for Call of Duty Three.js FPS.
 * Manages Pointer Lock API, smooth mouse look with yaw/pitch clamping, WASD,
 * Sprint/Tactical Sprint, Crouch/Slide, Jump, Reload, ADS, Weapon Switching,
 * Melee, Lethal (Cookable Frag), Tactical (Flashbang), Killstreaks, and Pause.
 */
export class InputController {
  private readonly domElement: HTMLElement;
  private readonly sensitivity: number;
  private readonly adsMultiplier: number;
  private readonly invertY: boolean;
  private readonly smoothing: boolean;
  private readonly smoothingFactor: number;

  // Pointer Lock State
  public isLocked = false;

  // Camera Angles (Radians)
  public yaw = 0.0;
  public pitch = 0.0;

  // Raw and Smoothed Mouse Deltas
  private mouseDeltaX = 0.0;
  private mouseDeltaY = 0.0;
  private smoothedDeltaX = 0.0;
  private smoothedDeltaY = 0.0;

  // ADS State (affects mouse sensitivity)
  public isAimingDownSights = false;

  // Key tracking (State, JustPressed, JustReleased)
  private readonly keysHeld = new Uint8Array(256);
  private readonly keysJustPressed = new Uint8Array(256);
  private readonly keysJustReleased = new Uint8Array(256);

  // Mouse Buttons (0 = Left, 1 = Middle, 2 = Right)
  private readonly mouseButtonsHeld = new Uint8Array(3);
  private readonly mouseButtonsJustPressed = new Uint8Array(3);
  private readonly mouseButtonsJustReleased = new Uint8Array(3);

  // Mouse Wheel
  public wheelDelta = 0;

  // Movement Modifiers & Gestures
  public isSprinting = false;
  public isTacticalSprinting = false;
  public isCrouching = false;
  public isSliding = false;

  // Tactical Sprint Double-Tap Timing
  private lastShiftPressTime = 0;
  private readonly doubleTapThresholdMs = 280;

  // Slide state timer
  private slideTimer = 0;
  private readonly slideDuration = 0.85; // seconds

  // Pre-allocated vectors & quaternions for zero-allocation accessors
  private readonly tempEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly tempQuat = new THREE.Quaternion();
  private readonly tempVec = new THREE.Vector3();
  private readonly tempDir = new THREE.Vector3();

  // Bound Event Listeners for clean cleanup
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onMouseDownBound: (e: MouseEvent) => void;
  private readonly onMouseUpBound: (e: MouseEvent) => void;
  private readonly onMouseMoveBound: (e: MouseEvent) => void;
  private readonly onWheelBound: (e: WheelEvent) => void;
  private readonly onPointerLockChangeBound: () => void;
  private readonly onPointerLockErrorBound: () => void;
  private readonly onContextMenuBound: (e: MouseEvent) => void;

  constructor(config: InputControllerConfig = {}) {
    this.domElement = config.domElement ?? (typeof document !== 'undefined' ? document.body : ({} as HTMLElement));
    this.sensitivity = config.mouseSensitivity ?? 0.0022;
    this.adsMultiplier = config.adsSensitivityMultiplier ?? 0.6;
    this.invertY = config.invertY ?? false;
    this.smoothing = config.mouseSmoothing ?? false;
    this.smoothingFactor = config.smoothingFactor ?? 0.35;

    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onMouseDownBound = this.handleMouseDown.bind(this);
    this.onMouseUpBound = this.handleMouseUp.bind(this);
    this.onMouseMoveBound = this.handleMouseMove.bind(this);
    this.onWheelBound = this.handleWheel.bind(this);
    this.onPointerLockChangeBound = this.handlePointerLockChange.bind(this);
    this.onPointerLockErrorBound = this.handlePointerLockError.bind(this);
    this.onContextMenuBound = (e) => e.preventDefault();

    if (typeof window !== 'undefined') {
      this.attachEventListeners();
    }
  }

  /**
   * Attach all DOM and window event listeners.
   */
  private attachEventListeners(): void {
    window.addEventListener('keydown', this.onKeyDownBound, { passive: false });
    window.addEventListener('keyup', this.onKeyUpBound, { passive: false });
    window.addEventListener('mousedown', this.onMouseDownBound, { passive: false });
    window.addEventListener('mouseup', this.onMouseUpBound, { passive: false });
    window.addEventListener('mousemove', this.onMouseMoveBound, { passive: false });
    window.addEventListener('wheel', this.onWheelBound, { passive: false });
    window.addEventListener('contextmenu', this.onContextMenuBound);

    document.addEventListener('pointerlockchange', this.onPointerLockChangeBound);
    document.addEventListener('pointerlockerror', this.onPointerLockErrorBound);
  }

  /**
   * Request Pointer Lock on the DOM element.
   */
  public requestPointerLock(element: HTMLElement = this.domElement): void {
    if (typeof document === 'undefined') return;
    if (document.pointerLockElement !== element) {
      element.requestPointerLock();
    }
  }

  /**
   * Exit Pointer Lock.
   */
  public exitPointerLock(): void {
    if (typeof document !== 'undefined' && document.pointerLockElement) {
      document.exitPointerLock();
    }
  }

  private handlePointerLockChange(): void {
    this.isLocked = document.pointerLockElement === this.domElement || document.pointerLockElement !== null;
  }

  private handlePointerLockError(): void {
    console.warn('[InputController] Pointer Lock failed or was rejected.');
  }

  private getKeyCode(e: KeyboardEvent): number {
    // Fast hash key mapping to single byte (0-255)
    return e.keyCode || e.which || 0;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const code = this.getKeyCode(e);
    if (!this.keysHeld[code]) {
      this.keysJustPressed[code] = 1;
      this.keysHeld[code] = 1;
    }

    // Process tactical sprint double-tap
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      const now = performance.now();
      if (now - this.lastShiftPressTime <= this.doubleTapThresholdMs) {
        this.isTacticalSprinting = true;
      } else {
        this.isTacticalSprinting = false;
      }
      this.lastShiftPressTime = now;
      this.isSprinting = true;
    }

    // Process Slide / Crouch on 'C'
    if (e.code === 'KeyC' && this.keysJustPressed[code]) {
      if (this.isSprinting || this.isTacticalSprinting) {
        // Trigger slide if sprinting
        this.isSliding = true;
        this.slideTimer = this.slideDuration;
        this.isCrouching = true;
      } else {
        // Toggle crouch
        this.isCrouching = !this.isCrouching;
      }
    }

    // Prevent default browser shortcuts during active gameplay
    if (this.isLocked && ['Space', 'Tab', 'KeyR', 'KeyG', 'KeyE', 'KeyV', 'Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(e.code)) {
      e.preventDefault();
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    const code = this.getKeyCode(e);
    if (this.keysHeld[code]) {
      this.keysJustReleased[code] = 1;
      this.keysHeld[code] = 0;
    }

    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      this.isSprinting = false;
      this.isTacticalSprinting = false;
    }
  }

  private handleMouseDown(e: MouseEvent): void {
    if (!this.isLocked) {
      this.requestPointerLock();
      return;
    }

    const button = e.button;
    if (button >= 0 && button <= 2) {
      if (!this.mouseButtonsHeld[button]) {
        this.mouseButtonsJustPressed[button] = 1;
        this.mouseButtonsHeld[button] = 1;
      }
    }
  }

  private handleMouseUp(e: MouseEvent): void {
    const button = e.button;
    if (button >= 0 && button <= 2) {
      if (this.mouseButtonsHeld[button]) {
        this.mouseButtonsJustReleased[button] = 1;
        this.mouseButtonsHeld[button] = 0;
      }
    }
  }

  private handleMouseMove(e: MouseEvent): void {
    if (!this.isLocked) return;

    this.mouseDeltaX += e.movementX || 0;
    this.mouseDeltaY += e.movementY || 0;
  }

  private handleWheel(e: WheelEvent): void {
    if (!this.isLocked) return;
    this.wheelDelta += Math.sign(e.deltaY);
    e.preventDefault();
  }

  /**
   * Update method called once per frame to accumulate mouse look, decay timers, and clear transient triggers.
   */
  public update(dt: number): void {
    if (this.isLocked) {
      let dx = this.mouseDeltaX;
      let dy = this.mouseDeltaY;

      if (this.smoothing) {
        this.smoothedDeltaX += (dx - this.smoothedDeltaX) * this.smoothingFactor;
        this.smoothedDeltaY += (dy - this.smoothedDeltaY) * this.smoothingFactor;
        dx = this.smoothedDeltaX;
        dy = this.smoothedDeltaY;
      }

      const sens = this.isAimingDownSights ? this.sensitivity * this.adsMultiplier : this.sensitivity;

      this.yaw -= dx * sens;
      // Wrap yaw between 0 and 2*PI
      this.yaw = (this.yaw % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);

      const pitchDelta = dy * sens * (this.invertY ? -1 : 1);
      this.pitch -= pitchDelta;

      // Strict pitch clamp: -89.1 deg to +89.1 deg (-Math.PI*0.495 to Math.PI*0.495)
      const maxPitch = Math.PI * 0.495;
      this.pitch = Math.max(-maxPitch, Math.min(maxPitch, this.pitch));
    }

    // Reset accumulated mouse delta for next frame
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;

    // Update Slide Timer
    if (this.isSliding) {
      this.slideTimer -= dt;
      if (this.slideTimer <= 0) {
        this.isSliding = false;
      }
    }

    // Clear single-frame justPressed / justReleased triggers at the end of the frame
    this.keysJustPressed.fill(0);
    this.keysJustReleased.fill(0);
    this.mouseButtonsJustPressed.fill(0);
    this.mouseButtonsJustReleased.fill(0);
    this.wheelDelta = 0;
  }

  // ==========================================
  // INPUT QUERY METHODS (Zero Allocation)
  // ==========================================

  public get isMoving(): boolean {
    return this.isForward || this.isBackward || this.isLeft || this.isRight;
  }

  public get isForward(): boolean {
    // W (87) or ArrowUp (38)
    return this.keysHeld[87] === 1 || this.keysHeld[38] === 1;
  }

  public get isBackward(): boolean {
    // S (83) or ArrowDown (40)
    return this.keysHeld[83] === 1 || this.keysHeld[40] === 1;
  }

  public get isLeft(): boolean {
    // A (65) or ArrowLeft (37)
    return this.keysHeld[65] === 1 || this.keysHeld[37] === 1;
  }

  public get isRight(): boolean {
    // D (68) or ArrowRight (39)
    return this.keysHeld[68] === 1 || this.keysHeld[39] === 1;
  }

  public get isJumpHeld(): boolean {
    return this.keysHeld[32] === 1; // Space
  }

  public get isJumpJustPressed(): boolean {
    return this.keysJustPressed[32] === 1; // Space
  }

  public get isReloadJustPressed(): boolean {
    return this.keysJustPressed[82] === 1; // R
  }

  public get isFireHeld(): boolean {
    return this.mouseButtonsHeld[0] === 1; // Left Click
  }

  public get isFireJustPressed(): boolean {
    return this.mouseButtonsJustPressed[0] === 1; // Left Click
  }

  public get isFireJustReleased(): boolean {
    return this.mouseButtonsJustReleased[0] === 1; // Left Click
  }

  public get isAdsHeld(): boolean {
    return this.mouseButtonsHeld[2] === 1; // Right Click
  }

  public get isAdsJustPressed(): boolean {
    return this.mouseButtonsJustPressed[2] === 1; // Right Click
  }

  public get isWeapon1JustPressed(): boolean {
    return this.keysJustPressed[49] === 1; // '1'
  }

  public get isWeapon2JustPressed(): boolean {
    return this.keysJustPressed[50] === 1; // '2'
  }

  public get isQuickSwitchJustPressed(): boolean {
    return this.keysJustPressed[81] === 1; // 'Q'
  }

  public get isMeleeJustPressed(): boolean {
    return this.keysJustPressed[86] === 1; // 'V'
  }

  public get isLethalGrenadeHeld(): boolean {
    return this.keysHeld[71] === 1; // 'G' (Cookable Frag)
  }

  public get isLethalGrenadeJustPressed(): boolean {
    return this.keysJustPressed[71] === 1; // 'G'
  }

  public get isLethalGrenadeJustReleased(): boolean {
    return this.keysJustReleased[71] === 1; // 'G' (Throw upon release)
  }

  public get isTacticalGrenadeJustPressed(): boolean {
    return this.keysJustPressed[69] === 1; // 'E' (Flashbang)
  }

  public get isKillstreak1JustPressed(): boolean {
    return this.keysJustPressed[51] === 1; // '3' (UAV)
  }

  public get isKillstreak2JustPressed(): boolean {
    return this.keysJustPressed[52] === 1; // '4' (Airstrike)
  }

  public get isPauseJustPressed(): boolean {
    return this.keysJustPressed[27] === 1 || this.keysJustPressed[80] === 1; // Escape or 'P'
  }

  /**
   * Computes normalized 2D movement vector relative to current camera yaw.
   * Stores result in outVector (X = Strafe Right, Z = Forward).
   */
  public getMovementVector(outVector: THREE.Vector3): THREE.Vector3 {
    let moveX = 0;
    let moveZ = 0;

    if (this.isForward) moveZ += 1;
    if (this.isBackward) moveZ -= 1;
    if (this.isLeft) moveX -= 1;
    if (this.isRight) moveX += 1;

    const lengthSq = moveX * moveX + moveZ * moveZ;
    if (lengthSq > 0) {
      const invLen = 1 / Math.sqrt(lengthSq);
      moveX *= invLen;
      moveZ *= invLen;
    }

    outVector.set(moveX, 0, moveZ);
    return outVector;
  }

  /**
   * Computes world-space forward movement vector based on camera yaw.
   */
  public getWorldMovementVector(outVector: THREE.Vector3): THREE.Vector3 {
    this.getMovementVector(outVector);

    const sinYaw = Math.sin(this.yaw);
    const cosYaw = Math.cos(this.yaw);

    const localX = outVector.x;
    const localZ = outVector.z;

    // Transform local movement by yaw
    outVector.x = localX * cosYaw + localZ * sinYaw;
    outVector.y = 0;
    outVector.z = -localX * sinYaw + localZ * cosYaw;

    return outVector;
  }

  /**
   * Returns current rotation Euler angles ('YXZ' order).
   */
  public getRotationEuler(outEuler: THREE.Euler): THREE.Euler {
    outEuler.set(this.pitch, this.yaw, 0, 'YXZ');
    return outEuler;
  }

  /**
   * Returns current camera rotation quaternion.
   */
  public getRotationQuaternion(outQuat: THREE.Quaternion): THREE.Quaternion {
    this.tempEuler.set(this.pitch, this.yaw, 0, 'YXZ');
    outQuat.setFromEuler(this.tempEuler);
    return outQuat;
  }

  /**
   * Returns camera forward direction vector in world space.
   */
  public getLookDirection(outVector: THREE.Vector3): THREE.Vector3 {
    const cosPitch = Math.cos(this.pitch);
    outVector.set(
      Math.sin(this.yaw) * cosPitch,
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * cosPitch
    );
    return outVector;
  }

  /**
   * Clean up event listeners.
   */
  public dispose(): void {
    if (typeof window === 'undefined') return;

    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('mousedown', this.onMouseDownBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    window.removeEventListener('wheel', this.onWheelBound);
    window.removeEventListener('contextmenu', this.onContextMenuBound);

    document.removeEventListener('pointerlockchange', this.onPointerLockChangeBound);
    document.removeEventListener('pointerlockerror', this.onPointerLockErrorBound);
  }
}
