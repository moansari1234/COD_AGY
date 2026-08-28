/**
 * Call of Duty Three.js FPS - Procedural Web Audio Engine
 * Comprehensive zero-latency procedural sound synthesis, spatial audio,
 * iconic hitmarkers, tinnitus, radio chatter, and GMI Cloud MiniMax Music integration.
 */

import {
  AcousticProfile,
  SurfaceType,
  ReloadSoundPart,
  HitmarkerType,
  AnnouncerVoiceLine,
  GunshotOptions,
  ExplosionOptions,
  FootstepOptions,
  BulletWhizByOptions,
  AudioSettings,
  RadioChatterOptions,
  Position3D
} from './types';
import { generateIndoorImpulseResponse, generateOutdoorImpulseResponse } from './ImpulseResponses';
import { Synthesizer } from './Synthesizer';
import { RadioVoiceSynth } from './RadioVoiceSynth';
import { MusicManager } from './MusicManager';

export class AudioEngine {
  private static instance: AudioEngine | null = null;

  // Web Audio Context & State
  public ctx!: AudioContext;
  private isInitialized: boolean = false;
  private isMuted: boolean = false;

  // Master Routing Nodes
  private masterGainNode!: GainNode;
  private masterCompressorNode!: DynamicsCompressorNode;
  private worldGainNode!: GainNode;
  private worldLowPassFilter!: BiquadFilterNode;
  private uiGainNode!: GainNode;
  private sfxGainNode!: GainNode;
  private voiceGainNode!: GainNode;

  // Spatial Convolution Reverb Nodes
  private indoorConvolver!: ConvolverNode;
  private outdoorConvolver!: ConvolverNode;

  // Sub-Engines
  private synth!: Synthesizer;
  private radioSynth!: RadioVoiceSynth;
  public music!: MusicManager;

  // Settings
  private settings: AudioSettings = {
    masterVolume: 1.0,
    sfxVolume: 1.0,
    musicVolume: 0.65,
    voiceVolume: 1.0,
    muted: false
  };

  // Low-Health & Tinnitus Dynamic Audio State
  private currentHealthPercent: number = 1.0;
  private tinnitusRecoveryTimeout: number | null = null;

  constructor() {
    this.setupAudioContext();
    this.setupUnlockListeners();
  }

  public static getInstance(): AudioEngine {
    if (!AudioEngine.instance) {
      AudioEngine.instance = new AudioEngine();
    }
    return AudioEngine.instance;
  }

  /**
   * Initializes Web Audio Context, Master Graph, and Convolver Reverbs
   */
  private setupAudioContext(): void {
    if (typeof window === 'undefined') return;

    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) {
      console.warn('[AudioEngine] Web Audio API is not supported in this environment.');
      return;
    }

    this.ctx = new AudioContextClass({ latencyHint: 'interactive' });
    this.buildMasterGraph();
    this.isInitialized = true;
  }

  /**
   * Builds the master node graph:
   * [SFX/World Sources] -> [sfxGain] -> [worldLowPassFilter] -> [worldGain] \
   * [UI/Hitmarker/Heartbeat] -> [uiGain] ------------------------------------> [masterGain] -> [Compressor] -> [Destination]
   * [Radio Voice Chatter] -> [voiceGain] ----------------------------------/
   * [Music Stream/Synth] -> [MusicManager] --------------------------------/
   */
  private buildMasterGraph(): void {
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 1. Dynamics Compressor to prevent digital clipping under heavy fire
    this.masterCompressorNode = ctx.createDynamicsCompressor();
    this.masterCompressorNode.threshold.setValueAtTime(-2.0, now);
    this.masterCompressorNode.knee.setValueAtTime(4.0, now);
    this.masterCompressorNode.ratio.setValueAtTime(8.0, now);
    this.masterCompressorNode.attack.setValueAtTime(0.002, now);
    this.masterCompressorNode.release.setValueAtTime(0.05, now);
    this.masterCompressorNode.connect(ctx.destination);

    // 2. Master Gain
    this.masterGainNode = ctx.createGain();
    this.masterGainNode.gain.setValueAtTime(this.settings.masterVolume, now);
    this.masterGainNode.connect(this.masterCompressorNode);

    // 3. World Audio Chain (Muffled by Low-Health & Tinnitus)
    this.worldGainNode = ctx.createGain();
    this.worldGainNode.gain.setValueAtTime(1.0, now);
    this.worldGainNode.connect(this.masterGainNode);

    this.worldLowPassFilter = ctx.createBiquadFilter();
    this.worldLowPassFilter.type = 'lowpass';
    this.worldLowPassFilter.frequency.setValueAtTime(20000, now);
    this.worldLowPassFilter.Q.setValueAtTime(0.7, now);
    this.worldLowPassFilter.connect(this.worldGainNode);

    // 4. SFX Bus
    this.sfxGainNode = ctx.createGain();
    this.sfxGainNode.gain.setValueAtTime(this.settings.sfxVolume, now);
    this.sfxGainNode.connect(this.worldLowPassFilter);

    // 5. UI Bus (Direct to Master, bypasses World Muffle)
    this.uiGainNode = ctx.createGain();
    this.uiGainNode.gain.setValueAtTime(1.0, now);
    this.uiGainNode.connect(this.masterGainNode);

    // 6. Voice Bus (Announcer & Radio Chatter)
    this.voiceGainNode = ctx.createGain();
    this.voiceGainNode.gain.setValueAtTime(this.settings.voiceVolume, now);
    this.voiceGainNode.connect(this.masterGainNode);

    // 7. Convolution Reverb Nodes (Indoor & Outdoor)
    this.indoorConvolver = ctx.createConvolver();
    this.indoorConvolver.buffer = generateIndoorImpulseResponse(ctx);
    this.indoorConvolver.connect(this.worldLowPassFilter);

    this.outdoorConvolver = ctx.createConvolver();
    this.outdoorConvolver.buffer = generateOutdoorImpulseResponse(ctx);
    this.outdoorConvolver.connect(this.worldLowPassFilter);

    // 8. Instantiate Sub-Systems
    this.synth = new Synthesizer(
      ctx,
      this.sfxGainNode,
      this.uiGainNode,
      this.indoorConvolver,
      this.outdoorConvolver
    );

    this.radioSynth = new RadioVoiceSynth(
      ctx,
      this.voiceGainNode,
      this.synth.getWhiteNoiseBuffer()
    );

    this.music = new MusicManager(ctx, this.masterGainNode);
    this.music.setVolume(this.settings.musicVolume, 0);
  }

  /**
   * Browser Autoplay Policy: Automatically unlocks/resumes audio context on first user interaction
   */
  private setupUnlockListeners(): void {
    if (typeof window === 'undefined') return;

    const unlock = () => {
      this.resume();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('click', unlock);
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('touchstart', unlock);
    };

    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('click', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    window.addEventListener('touchstart', unlock, { passive: true });
  }

  /**
   * Resumes the AudioContext if suspended
   */
  public async resume(): Promise<void> {
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch (e) {
        console.warn('[AudioEngine] Could not resume audio context:', e);
      }
    }
  }

  /**
   * Explicit initialization helper
   */
  public init(): void {
    if (!this.isInitialized) {
      this.setupAudioContext();
    }
    this.resume();
  }

  // =========================================================================
  // 3D Spatial Audio Listener Sync (Three.js Camera integration)
  // =========================================================================
  public setListenerPosition(x: number, y: number, z: number): void {
    if (!this.ctx) return;
    const listener = this.ctx.listener;
    const now = this.ctx.currentTime;

    if (listener.positionX) {
      listener.positionX.setValueAtTime(x, now);
      listener.positionY.setValueAtTime(y, now);
      listener.positionZ.setValueAtTime(z, now);
    } else {
      listener.setPosition(x, y, z);
    }
  }

  public setListenerOrientation(
    forwardX: number, forwardY: number, forwardZ: number,
    upX: number = 0, upY: number = 1, upZ: number = 0
  ): void {
    if (!this.ctx) return;
    const listener = this.ctx.listener;
    const now = this.ctx.currentTime;

    if (listener.forwardX) {
      listener.forwardX.setValueAtTime(forwardX, now);
      listener.forwardY.setValueAtTime(forwardY, now);
      listener.forwardZ.setValueAtTime(forwardZ, now);
      listener.upX.setValueAtTime(upX, now);
      listener.upY.setValueAtTime(upY, now);
      listener.upZ.setValueAtTime(upZ, now);
    } else {
      listener.setOrientation(forwardX, forwardY, forwardZ, upX, upY, upZ);
    }
  }

  /**
   * Synchronizes spatial audio listener with a Three.js Camera
   */
  public updateFromCamera(camera: { position: { x: number; y: number; z: number }; matrixWorld?: { elements: number[] | Float32Array } }): void {
    this.setListenerPosition(camera.position.x, camera.position.y, camera.position.z);

    if (camera.matrixWorld) {
      const e = camera.matrixWorld.elements;
      // Forward vector (-Z column in camera matrix)
      const forwardX = -e[8];
      const forwardY = -e[9];
      const forwardZ = -e[10];
      // Up vector (+Y column in camera matrix)
      const upX = e[4];
      const upY = e[5];
      const upZ = e[6];
      this.setListenerOrientation(forwardX, forwardY, forwardZ, upX, upY, upZ);
    }
  }

  // =========================================================================
  // Master Volume & Setting Controls
  // =========================================================================
  public setMasterVolume(volume: number): void {
    this.settings.masterVolume = Math.max(0, Math.min(1, volume));
    if (!this.isMuted && this.masterGainNode) {
      this.masterGainNode.gain.setValueAtTime(this.settings.masterVolume, this.ctx.currentTime);
    }
  }

  public setSfxVolume(volume: number): void {
    this.settings.sfxVolume = Math.max(0, Math.min(1, volume));
    if (this.sfxGainNode) {
      this.sfxGainNode.gain.setValueAtTime(this.settings.sfxVolume, this.ctx.currentTime);
    }
  }

  public setMusicVolume(volume: number): void {
    this.settings.musicVolume = Math.max(0, Math.min(1, volume));
    this.music.setVolume(this.settings.musicVolume);
  }

  public setVoiceVolume(volume: number): void {
    this.settings.voiceVolume = Math.max(0, Math.min(1, volume));
    if (this.voiceGainNode) {
      this.voiceGainNode.gain.setValueAtTime(this.settings.voiceVolume, this.ctx.currentTime);
    }
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    this.settings.muted = muted;
    if (this.masterGainNode) {
      this.masterGainNode.gain.setValueAtTime(muted ? 0 : this.settings.masterVolume, this.ctx.currentTime);
    }
  }

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  // =========================================================================
  // Procedural Sound Effects API
  // =========================================================================

  /**
   * M4A1 5.56mm Assault Rifle Gunshot
   */
  public playM4A1(options: GunshotOptions = {}): void {
    this.resume();
    this.synth.synthesizeM4A1Shot(options);
    this.music.duck(-4, 0.08, 0.18); // Subtly duck music on automatic fire
  }

  /**
   * 9mm Pistol Gunshot
   */
  public playPistol(options: GunshotOptions = {}): void {
    this.resume();
    this.synth.synthesizePistolShot(options);
    this.music.duck(-3, 0.06, 0.15);
  }

  /**
   * Hitmarker Sound (Standard, Headshot, Lethal, Armor)
   */
  public playHitmarker(type: HitmarkerType = 'standard', volume: number = 1.0): void {
    this.resume();
    this.synth.synthesizeHitmarker(type, volume);
  }

  public playStandardHit(): void {
    this.playHitmarker('standard');
  }

  public playHeadshotHit(): void {
    this.playHitmarker('headshot', 1.25);
  }

  public playLethalHit(): void {
    this.playHitmarker('lethal', 1.2);
  }

  /**
   * Bullet Supersonic Whiz-By Doppler Zip
   */
  public playBulletWhizBy(options: BulletWhizByOptions = {}): void {
    this.resume();
    this.synth.synthesizeBulletWhizBy(options);
  }

  /**
   * Surface-Differentiated Footstep
   */
  public playFootstep(surface: SurfaceType = 'concrete', options: FootstepOptions = {}): void {
    this.resume();
    this.synth.synthesizeFootstep({ ...options, surface });
  }

  /**
   * Explosions & Grenades (+ Tinnitus & World Sound Muffle)
   */
  public playExplosion(options: ExplosionOptions = {}): void {
    this.resume();
    this.synth.synthesizeExplosion(options);
    this.music.duck(-14, 0.6, 1.8); // Heavy ducking during explosions

    if (options.causeTinnitus || (options.distance !== undefined && options.distance < 12)) {
      this.triggerTinnitus();
    }
  }

  /**
   * Triggers realistic ear-ringing tinnitus and muffled auditory stun
   */
  public triggerTinnitus(durationSeconds: number = 4.0): void {
    this.resume();
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 1. Synthesize 4000Hz pure piercing tone
    this.synth.triggerTinnitusEffect(durationSeconds);

    // 2. Clamp world lowpass filter down to 350Hz (muffled explosion stun)
    this.worldLowPassFilter.frequency.cancelScheduledValues(now);
    this.worldLowPassFilter.frequency.setValueAtTime(350, now);
    this.worldLowPassFilter.frequency.exponentialRampToValueAtTime(
      this.getHealthCutoffFrequency(), 
      now + durationSeconds
    );

    // 3. Temporarily duck world gain
    this.worldGainNode.gain.cancelScheduledValues(now);
    this.worldGainNode.gain.setValueAtTime(0.18, now);
    this.worldGainNode.gain.linearRampToValueAtTime(1.0, now + durationSeconds);
  }

  /**
   * Weapon Reload & Handling Mechanics
   */
  public playReloadPart(part: ReloadSoundPart, volume: number = 1.0): void {
    this.resume();
    this.synth.synthesizeReloadPart(part, volume);
  }

  public playMagOut(): void {
    this.playReloadPart('magOut');
  }

  public playMagIn(): void {
    this.playReloadPart('magIn');
  }

  public playBoltSlap(): void {
    this.playReloadPart('boltSlap');
  }

  public playDryFire(): void {
    this.playReloadPart('dryFire');
  }

  public playADS(type: 'in' | 'out' = 'in'): void {
    this.playReloadPart(type === 'in' ? 'adsIn' : 'adsOut');
  }

  /**
   * Tactical Radio Announcer Voice Lines & Chatter
   */
  public playRadioAnnouncer(line: AnnouncerVoiceLine | string, options: Partial<RadioChatterOptions> = {}): void {
    this.resume();
    this.music.duck(-6, 0.8, 0.4); // Duck background music during tactical announcements
    this.radioSynth.playVoiceLine({ line, ...options });
  }

  // =========================================================================
  // Low-Health Audio System (Dynamic Heartbeat & World Lowpass Ducking)
  // =========================================================================
  public setHealth(currentHealth: number, maxHealth: number = 100): void {
    const healthPercent = Math.max(0, Math.min(1, currentHealth / maxHealth));
    this.currentHealthPercent = healthPercent;
    const now = this.ctx.currentTime;

    if (healthPercent <= 0.35) {
      // Low Health State Active:
      // 1. Calculate elevated Heartbeat BPM (75 BPM at 35% HP -> 160 BPM at 5% HP)
      const t = (0.35 - healthPercent) / 0.35; // 0.0 to 1.0
      const targetBpm = Math.round(75 + t * 85);
      this.synth.updateHeartbeatBpm(targetBpm);

      // 2. Muffle World Audio Low-Pass Filter
      const cutoff = this.getHealthCutoffFrequency();
      this.worldLowPassFilter.frequency.cancelScheduledValues(now);
      this.worldLowPassFilter.frequency.linearRampToValueAtTime(cutoff, now + 0.3);

      // 3. Duck world gain slightly
      const worldGainTarget = 0.4 + (healthPercent / 0.35) * 0.6;
      this.worldGainNode.gain.cancelScheduledValues(now);
      this.worldGainNode.gain.linearRampToValueAtTime(worldGainTarget, now + 0.3);

      // 4. Duck music
      this.music.setLowHealthDucking(true, 0.3);
    } else {
      // Healthy State:
      this.synth.stopHeartbeatLoop();
      this.music.setLowHealthDucking(false);

      this.worldLowPassFilter.frequency.cancelScheduledValues(now);
      this.worldLowPassFilter.frequency.linearRampToValueAtTime(20000, now + 0.5);

      this.worldGainNode.gain.cancelScheduledValues(now);
      this.worldGainNode.gain.linearRampToValueAtTime(1.0, now + 0.5);
    }
  }

  private getHealthCutoffFrequency(): number {
    if (this.currentHealthPercent > 0.35) return 20000;
    // Non-linear perceptual curve: 35% HP -> 4000Hz, 15% HP -> 1200Hz, 5% HP -> 450Hz
    const normalized = Math.max(0.05, this.currentHealthPercent) / 0.35;
    return Math.round(400 + Math.pow(normalized, 2.5) * 3600);
  }

  // =========================================================================
  // Soundtrack Streaming Controls (GMI Cloud MiniMax Music 3.0)
  // =========================================================================
  public playMusicTrack(track: import('./MusicManager').SoundtrackTrack): void {
    this.resume();
    this.music.playTrack(track);
  }

  public playMusic(): void {
    this.resume();
    this.music.play();
  }

  public pauseMusic(): void {
    this.music.pause();
  }

  public stopMusic(): void {
    this.music.stop();
  }
}

// Export singleton helper
export const audioEngine = AudioEngine.getInstance();
