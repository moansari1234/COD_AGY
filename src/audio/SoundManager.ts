import { SoundEvent, SoundTriggerType } from '../types/index.js';
import { audioEngine, AudioEngine } from './AudioEngine.js';

/**
 * Modern Warfare Tactical Web Audio Synthesizer & Sound Manager Facade.
 * Provides unified access to AudioEngine procedural sound synthesis.
 */
export class SoundManager {
  private engine: AudioEngine;

  public masterVolume: number = 0.8;
  public sfxVolume: number = 0.9;
  public musicVolume: number = 0.5;

  constructor() {
    this.engine = audioEngine;
  }

  public initContext(): void {
    this.engine.init();
  }

  public resume(): void {
    this.engine.resume();
  }

  public setMasterVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    this.engine.setMasterVolume(this.masterVolume);
  }

  public setSfxVolume(vol: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
    this.engine.setSfxVolume(this.sfxVolume);
  }

  public setMusicVolume(vol: number): void {
    this.musicVolume = Math.max(0, Math.min(1, vol));
    this.engine.setMusicVolume(this.musicVolume);
  }

  public setMuted(muted: boolean): void {
    this.engine.setMuted(muted);
  }

  /**
   * Dispatches gameplay sound event
   */
  public play(event: SoundEvent): void {
    const pos = event.position ? [event.position.x, event.position.y, event.position.z] as [number, number, number] : undefined;
    const vol = event.volume ?? 1.0;

    switch (event.type) {
      case 'weapon_fire':
        this.engine.playM4A1({ position: pos, volume: vol });
        break;

      case 'weapon_dry_fire':
        this.engine.playDryFire();
        break;

      case 'weapon_reload_tactical':
        this.engine.playReloadPart('magIn', vol);
        break;

      case 'weapon_reload_empty':
        this.engine.playReloadPart('boltSlap', vol);
        break;

      case 'weapon_ads_in':
        this.engine.playADS('in');
        break;

      case 'weapon_ads_out':
        this.engine.playADS('out');
        break;

      case 'weapon_switch':
        this.engine.playADS('in');
        break;

      case 'weapon_melee':
        this.engine.playReloadPart('magOut', vol);
        break;

      case 'bullet_whizby':
        this.engine.playBulletWhizBy({ volume: vol });
        break;

      case 'bullet_ricochet':
        this.engine.playBulletWhizBy({ volume: vol * 0.8 });
        break;

      case 'impact_concrete':
        this.engine.playFootstep('concrete', { position: pos, volume: vol });
        break;

      case 'impact_metal':
        this.engine.playFootstep('metal', { position: pos, volume: vol });
        break;

      case 'impact_wood':
        this.engine.playFootstep('wood', { position: pos, volume: vol });
        break;

      case 'impact_dirt':
        this.engine.playFootstep('gravel', { position: pos, volume: vol });
        break;

      case 'impact_flesh':
        this.engine.playHitmarker('standard', vol);
        break;

      case 'hitmarker':
        this.engine.playHitmarker(event.isHeadshot ? 'headshot' : 'standard', vol);
        break;

      case 'hitmarker_headshot':
        this.engine.playHitmarker('headshot', vol);
        break;

      case 'kill_sound':
        this.engine.playHitmarker('lethal', vol);
        break;

      case 'grenade_pin':
        this.engine.playReloadPart('magOut', vol);
        break;

      case 'grenade_throw':
        this.engine.playADS('out');
        break;

      case 'grenade_bounce':
        this.engine.playFootstep('metal', { position: pos, volume: vol * 0.6 });
        break;

      case 'grenade_explode':
        this.engine.playExplosion({ position: pos, volume: vol });
        break;

      case 'flashbang_explode':
        this.engine.playExplosion({ position: pos, volume: vol, causeTinnitus: true });
        break;

      case 'flashbang_tinnitus':
        this.engine.triggerTinnitus(4.0);
        break;

      case 'killstreak_uav':
        this.engine.playRadioAnnouncer('uav_active');
        break;

      case 'killstreak_airstrike':
        this.engine.playRadioAnnouncer('precision_airstrike');
        break;
    }
  }

  // Public Convenience Helpers
  public playHitmarker(): void {
    this.engine.playStandardHit();
  }

  public playHeadshotHitmarker(): void {
    this.engine.playHeadshotHit();
  }

  public playArmorHit(): void {
    this.engine.playHitmarker('armor');
  }

  public playRifleShot(): void {
    this.engine.playM4A1();
  }

  public playPistolShot(): void {
    this.engine.playPistol();
  }

  public playKnifeSlash(): void {
    this.engine.playADS('in');
  }

  public playReloadSound(): void {
    this.engine.playReloadPart('magIn');
  }

  public playDryFire(): void {
    this.engine.playDryFire();
  }

  public playExplosion(): void {
    this.engine.playExplosion();
  }

  public playFlashbang(): void {
    this.engine.playExplosion({ causeTinnitus: true });
  }

  public playXpPopup(): void {
    this.engine.playHitmarker('lethal');
  }

  public playStreakReady(): void {
    this.engine.playRadioAnnouncer('uav_active');
  }

  public playRadarSweepPing(): void {
    this.engine.playBulletWhizBy({ speed: 1.5 });
  }

  public playAirstrikeSound(): void {
    this.engine.playRadioAnnouncer('precision_airstrike');
    this.engine.playExplosion({ volume: 1.5 });
  }

  public playUiClick(): void {
    this.engine.playADS('in');
  }

  public playUiHover(): void {
    this.engine.playADS('out');
  }

  public setLowHealthHeartbeat(active: boolean): void {
    this.engine.setHealth(active ? 20 : 100);
  }
}

export const soundManager = new SoundManager();
