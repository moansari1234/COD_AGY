import * as THREE from 'three';

/**
 * Hitbox body regions for damage multipliers and precision hit registration.
 */
export type HitboxType = 'head' | 'torso' | 'arms' | 'legs';

/**
 * Surface types for visual particle effects, decals, and audio sound triggers.
 */
export type SurfaceType = 'metal' | 'concrete' | 'flesh' | 'wood' | 'dirt' | 'glass';

/**
 * Detailed hit result returned by raycasts and ballistics hit detection.
 */
export interface HitResult {
  hit: boolean;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  distance: number;
  hitbox: HitboxType;
  surface: SurfaceType;
  entityId: string | null;
  entity?: SpatialEntity;
  damage: number;
  isHeadshot: boolean;
  penetrated: boolean;
}

/**
 * Hitbox definition within a spatial entity.
 */
export interface EntityHitbox {
  type: HitboxType;
  multiplier: number; // 2.5 for head, 1.0 for torso, 0.8 for limbs
  bounds: THREE.Box3;
}

/**
 * Entity registered in the SpatialGrid for broad-phase queries.
 */
export interface SpatialEntity {
  id: string;
  type: 'player' | 'enemy' | 'prop' | 'wall' | 'cover' | 'target';
  layer: number; // Bitmask layer
  bounds: THREE.Box3;
  hitboxes?: EntityHitbox[];
  surfaceType: SurfaceType;
  isSolid: boolean;
  blocksLineOfSight: boolean;
  health?: number;
  maxHealth?: number;
  isAlive?: boolean;
  onDamage?: (damage: number, hitResult: HitResult) => void;
  userData?: Record<string, unknown>;
}

/**
 * Weapon operational states.
 */
export type WeaponState = 'idle' | 'firing' | 'reloading' | 'inspecting' | 'sprinting' | 'raising' | 'lowering';

/**
 * Fire modes supported by weapons.
 */
export type FireMode = 'auto' | 'burst' | 'semi';

/**
 * Weapon recoil and spring kinematics configuration.
 */
export interface RecoilConfig {
  // Angular Kick (Euler angles in radians applied to camera & gun)
  pitchKickMin: number; // Upward kick min
  pitchKickMax: number; // Upward kick max
  yawKickMin: number;   // Horizontal dispersion min
  yawKickMax: number;   // Horizontal dispersion max
  rollKickMin: number;  // Rotational tilt min
  rollKickMax: number;  // Rotational tilt max

  // Positional Kick (Meters applied to weapon model in view space)
  posKickZ: number;     // Backward punch into shoulder
  posKickY: number;     // Vertical weapon rise
  posKickX: number;     // Horizontal weapon kick

  // Spring Dynamics (Damped Harmonic Oscillator)
  springStiffness: number; // Angular spring stiffness (e.g., 280)
  springDamping: number;   // Angular spring damping (e.g., 24)
  posStiffness: number;    // Positional spring stiffness (e.g., 320)
  posDamping: number;      // Positional spring damping (e.g., 28)

  // Camera recoil factor (fraction of gun kick applied to camera look)
  cameraRecoilFactor: number;
}

/**
 * Weapon spread bloom configuration.
 */
export interface SpreadConfig {
  hipfireBase: number;      // Base spread angle (radians)
  adsBase: number;          // ADS spread angle (near zero)
  spreadPerShot: number;    // Bloom increase per shot fired
  spreadDecayRate: number;  // Bloom recovery rate (rad/s)
  maxSpread: number;        // Maximum bloom cap
  movePenalty: number;      // Movement spread multiplier
  sprintPenalty: number;    // Sprint spread multiplier
  airPenalty: number;       // Jump/Air spread multiplier
}

/**
 * Weapon specifications and gameplay attributes.
 */
export interface WeaponConfig {
  name: string;
  fireMode: FireMode;
  rpm: number;                  // Rounds per minute (e.g., 800)
  damageBase: number;           // Base damage at point-blank range (e.g., 34 -> 3-shot kill)
  damageMin: number;            // Min damage at max range (e.g., 20)
  effectiveRange: number;       // Range in meters before damage falloff begins
  maxRange: number;             // Maximum range in meters
  headshotMultiplier: number;   // e.g., 2.5x
  torsoMultiplier: number;      // e.g., 1.1x
  limbsMultiplier: number;      // e.g., 0.8x
  magazineSize: number;         // Magazine capacity
  maxReserveAmmo: number;       // Maximum reserve capacity
  reloadTimeTactical: number;   // Reload duration when ammo > 0 (seconds)
  reloadTimeEmpty: number;      // Reload duration when ammo === 0 (seconds)
  reloadCancelThreshold: number;// Fraction of reload (0.0-1.0) after which ammo is refilled

  // ADS Configuration
  adsTime: number;              // Transition duration into ADS (seconds)
  adsFovMultiplier: number;     // Camera FOV multiplier when aiming (e.g., 0.75x = zoomed)
  adsPosition: THREE.Vector3;   // Gun offset in view space when ADS aligned
  adsRotation: THREE.Euler;     // Gun rotation offset in view space when ADS aligned
  hipPosition: THREE.Vector3;   // Gun offset in view space when hipfiring
  hipRotation: THREE.Euler;     // Gun rotation offset in view space when hipfiring

  // Ballistics
  bulletSpeed: number;          // Muzzle velocity in m/s (e.g., 900 m/s)
  bulletDrop: number;           // Gravity multiplier for bullet trajectory
  bulletPenetration: number;    // Number of thin surfaces it can penetrate
  tracerColor: number;          // Hex color for bullet tracer (e.g., 0xffbb44)

  // Recoil & Bloom
  recoil: RecoilConfig;
  spread: SpreadConfig;
}

/**
 * Audio trigger callback signature for procedural audio or external sound systems.
 */
export type SoundTriggerType =
  | 'weapon_fire'
  | 'weapon_dry_fire'
  | 'weapon_reload_tactical'
  | 'weapon_reload_empty'
  | 'weapon_ads_in'
  | 'weapon_ads_out'
  | 'weapon_switch'
  | 'weapon_melee'
  | 'bullet_whizby'
  | 'bullet_ricochet'
  | 'impact_concrete'
  | 'impact_metal'
  | 'impact_flesh'
  | 'impact_wood'
  | 'impact_dirt'
  | 'hitmarker'
  | 'hitmarker_headshot'
  | 'kill_sound'
  | 'grenade_pin'
  | 'grenade_throw'
  | 'grenade_bounce'
  | 'grenade_explode'
  | 'flashbang_explode'
  | 'flashbang_tinnitus'
  | 'killstreak_uav'
  | 'killstreak_airstrike';

export interface SoundEvent {
  type: SoundTriggerType;
  position?: THREE.Vector3;
  volume?: number;
  pitch?: number;
  isHeadshot?: boolean;
}

export type SoundTriggerCallback = (event: SoundEvent) => void;

/**
 * Screen shake trauma event for explosion and heavy recoil impacts.
 */
export interface ScreenShakeEvent {
  trauma: number; // 0.0 - 1.0 trauma value
  direction?: THREE.Vector3;
}

/**
 * Flashbang blinding effect state.
 */
export interface FlashbangBlindState {
  intensity: number;  // 0.0 to 1.0 flash intensity (whiteout)
  afterImage: number; // 0.0 to 1.0 retinal burn duration
  duration: number;   // Total duration in seconds
  elapsed: number;    // Current elapsed time
  isBlinded: boolean;
}

/**
 * Movement state of the player for procedural bobbing and spread calculations.
 */
export interface PlayerMovementState {
  isGrounded: boolean;
  isWalking: boolean;
  isSprinting: boolean;
  isTacticalSprinting: boolean;
  isSliding: boolean;
  isCrouching: boolean;
  isJumping: boolean;
  speed: number;             // Current horizontal velocity magnitude
  velocity: THREE.Vector3;
  cameraPosition: THREE.Vector3;
  cameraQuaternion: THREE.Quaternion;
}
