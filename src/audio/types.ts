/**
 * Web Audio API Types and Interfaces for Call of Duty Three.js FPS Engine
 */

export type AcousticProfile = 'indoor' | 'outdoor';

export type SurfaceType = 'concrete' | 'metal' | 'gravel' | 'wood';

export type ReloadSoundPart = 
  | 'magOut' 
  | 'magIn' 
  | 'boltSlap' 
  | 'dryFire' 
  | 'adsIn' 
  | 'adsOut';

export type HitmarkerType = 'standard' | 'headshot' | 'lethal' | 'armor';

export type AnnouncerVoiceLine = 
  | 'target_down'
  | 'uav_active'
  | 'precision_airstrike'
  | 'low_health'
  | 'tactical_nuke'
  | 'reloading'
  | 'enemy_spotted'
  | 'objective_secured'
  | 'care_package'
  | 'victory'
  | 'defeat';

export interface Vector3D {
  x: number;
  y: number;
  z: number;
}

export type Position3D = [number, number, number] | Vector3D;

export interface GunshotOptions {
  position?: Position3D;
  acousticProfile?: AcousticProfile;
  volume?: number;
  isSuppressed?: boolean;
  distance?: number;
}

export interface ExplosionOptions {
  position?: Position3D;
  distance?: number;
  causeTinnitus?: boolean;
  isIndoor?: boolean;
  volume?: number;
}

export interface FootstepOptions {
  surface?: SurfaceType;
  position?: Position3D;
  speedMultiplier?: number;
  volume?: number;
}

export interface BulletWhizByOptions {
  side?: 'left' | 'right' | 'random';
  speed?: number;
  volume?: number;
}

export interface AudioSettings {
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
  voiceVolume: number;
  muted: boolean;
}

export interface RadioChatterOptions {
  line: AnnouncerVoiceLine | string;
  callsign?: string;
  volume?: number;
  customText?: string;
}
