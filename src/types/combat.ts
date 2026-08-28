import * as THREE from 'three';

export type HitboxZone = 'head' | 'torso' | 'limbs';

export const HITBOX_MULTIPLIERS: Record<HitboxZone, number> = {
  head: 2.5,
  torso: 1.0,
  limbs: 0.7
};

export type EnemyState =
  | 'PATROL'
  | 'ALERT'
  | 'SEEK_COVER'
  | 'SUPPRESSIVE_FIRE'
  | 'FLANK'
  | 'PUSH'
  | 'RETREAT'
  | 'DEAD';

export type EnemyFaction = 'SHADOW_COMPANY' | 'SPETSNAZ' | 'URBAN_MERC';

export type TacticalCalloutType =
  | 'CONTACT'
  | 'TAKING_FIRE'
  | 'FLANKING_LEFT'
  | 'FLANKING_RIGHT'
  | 'SUPPRESSING'
  | 'PUSHING'
  | 'MAN_DOWN'
  | 'RETREATING'
  | 'TARGET_DOWN';

export interface HitboxUserData {
  soldierId: string;
  zone: HitboxZone;
  multiplier: number;
}

export interface HitResult {
  hit: boolean;
  damage: number;
  rawDamage: number;
  hitZone: HitboxZone;
  multiplier: number;
  hitPoint: THREE.Vector3;
  hitNormal: THREE.Vector3;
  isKill: boolean;
  isHeadshot: boolean;
  soldierId: string;
  remainingHealth: number;
  armorAbsorbed: number;
  shooterName: string;
}

export interface CoverPoint {
  id: string;
  position: THREE.Vector3;
  normal: THREE.Vector3; // Direction facing away from cover (towards danger)
  height: 'low' | 'high'; // low = crouch cover, high = stand cover
  occupiedBy?: string | null;
  quality: number; // 0 to 1 score based on distance and angle to player
}

export interface TacticalSpawnPoint {
  id: string;
  position: THREE.Vector3;
  rotation: number;
  faction?: EnemyFaction;
  preferredState?: EnemyState;
  patrolRoute?: THREE.Vector3[];
}

export interface WaveConfig {
  waveNumber: number;
  totalEnemies: number;
  simultaneousMax: number;
  spawnInterval: number;
  spetsnazRatio: number;
  shadowCompanyRatio: number;
  aggressionMultiplier: number;
  accuracyMultiplier: number;
  healthMultiplier: number;
}

export interface KillfeedEntry {
  id: string;
  killer: string;
  victim: string;
  weapon: string;
  isHeadshot: boolean;
  timestamp: number;
}

export interface ScoreEvent {
  title: string;
  points: number;
  isHeadshot?: boolean;
  isLongshot?: boolean;
  isRevenge?: boolean;
  streakCount?: number;
}

export interface IHUDController {
  onHitConfirmed(isHeadshot: boolean, isKill: boolean, damage: number): void;
  onEnemyKilled(entry: KillfeedEntry, score: ScoreEvent): void;
  onPlayerDamaged(damage: number, damageDirection?: THREE.Vector3): void;
  updateWaveInfo(wave: number, enemiesRemaining: number, totalInWave: number): void;
  showTacticalNotification(message: string, durationMs?: number): void;
}

export interface IKillfeed {
  addEntry(killer: string, victim: string, weapon: string, isHeadshot: boolean): void;
}

export interface AICombatStats {
  accuracy: number;        // Base cone spread in radians
  reactionTime: number;    // Time in seconds before firing once player is spotted
  fireRate: number;        // Shots per second
  burstSize: number;       // Bullets per burst
  burstCooldown: number;   // Pause between bursts
  health: number;          // Max HP
  armor: number;           // Armor durability (absorbs 30% of torso damage)
  moveSpeed: number;       // Base movement speed m/s
  sprintSpeed: number;     // Sprint speed m/s
  flankTendency: number;   // 0.0 - 1.0 probability of picking flank routes
  retreatHealthThreshold: number; // HP threshold (e.g. 25)
}
