/**
 * Background Music Manager for GMI Cloud MiniMax Music 3.0 Soundtracks
 * Features seamless streaming across 4 tracks (Combat, Stealth, Climax, Victory),
 * smooth crossfading, dynamic ducking (gunshots, explosions, voice lines, low-health),
 * and procedural hybrid combat synth fallback.
 */

export type SoundtrackTrack = 'combat' | 'stealth' | 'climax' | 'victory';

export class MusicManager {
  private ctx: AudioContext;
  private musicDestination: AudioNode;
  
  // Volume and Ducking Gain Nodes
  private musicGainNode: GainNode;
  private duckingGainNode: GainNode;
  
  // Audio Element for MP3 Streaming
  private audioElement: HTMLAudioElement | null = null;
  private mediaSourceNode: MediaElementAudioSourceNode | null = null;
  
  // Track Mappings
  private trackUrls: Record<SoundtrackTrack, string> = {
    combat: '/audio/combat_theme.mp3',
    stealth: '/audio/stealth_theme.mp3',
    climax: '/audio/climax_theme.mp3',
    victory: '/audio/victory_theme.mp3',
  };

  private currentTrack: SoundtrackTrack = 'combat';
  private isLoaded: boolean = false;
  private isPlaying: boolean = false;
  private targetVolume: number = 0.65;

  // Dynamic Ducking State
  private isLowHealthDucked: boolean = false;

  // Procedural Synth Fallback
  private proceduralSynthActive: boolean = false;
  private proceduralInterval: number | null = null;

  constructor(ctx: AudioContext, musicDestination: AudioNode) {
    this.ctx = ctx;
    this.musicDestination = musicDestination;

    // Create Ducking & Master Music Gain nodes
    this.duckingGainNode = ctx.createGain();
    this.duckingGainNode.gain.setValueAtTime(1.0, ctx.currentTime);

    this.musicGainNode = ctx.createGain();
    this.musicGainNode.gain.setValueAtTime(this.targetVolume, ctx.currentTime);

    this.duckingGainNode.connect(this.musicGainNode);
    this.musicGainNode.connect(this.musicDestination);

    this.initAudioElement();
  }

  /**
   * Initializes HTML5 Audio element and routes it into Web Audio graph for streaming
   */
  private initAudioElement(): void {
    if (typeof window === 'undefined') return;

    this.audioElement = new Audio();
    this.audioElement.src = this.trackUrls[this.currentTrack];
    this.audioElement.loop = true;
    this.audioElement.crossOrigin = 'anonymous';
    this.audioElement.preload = 'auto';

    this.audioElement.addEventListener('canplaythrough', () => {
      this.isLoaded = true;
    });

    this.audioElement.addEventListener('error', () => {
      // If file not found, activate procedural music fallback
      if (this.isPlaying && !this.proceduralSynthActive) {
        this.startProceduralCombatMusic();
      }
    });

    try {
      this.mediaSourceNode = this.ctx.createMediaElementSource(this.audioElement);
      this.mediaSourceNode.connect(this.duckingGainNode);
    } catch (e) {
      // Ignore if already connected
    }
  }

  /**
   * Smoothly crossfades to a specific soundtrack track
   */
  public playTrack(track: SoundtrackTrack, fadeDuration: number = 0.8): void {
    if (this.currentTrack === track && this.isPlaying) return;

    const previousTrack = this.currentTrack;
    this.currentTrack = track;
    const url = this.trackUrls[track] || this.trackUrls.combat;

    if (!this.audioElement) {
      this.initAudioElement();
    }

    if (this.audioElement) {
      // Smooth fade out old track
      const now = this.ctx.currentTime;
      this.musicGainNode.gain.cancelScheduledValues(now);
      this.musicGainNode.gain.setValueAtTime(this.musicGainNode.gain.value, now);
      this.musicGainNode.gain.linearRampToValueAtTime(0.001, now + fadeDuration * 0.4);

      setTimeout(() => {
        if (!this.audioElement) return;
        this.audioElement.src = url;
        this.audioElement.loop = track !== 'victory'; // Victory is a one-shot fanfare
        this.audioElement.currentTime = 0;
        
        const playPromise = this.audioElement.play();
        if (playPromise !== undefined) {
          playPromise
            .then(() => {
              this.isPlaying = true;
              this.stopProceduralCombatMusic();
              // Smooth fade in new track
              const rampNow = this.ctx.currentTime;
              this.musicGainNode.gain.cancelScheduledValues(rampNow);
              this.musicGainNode.gain.setValueAtTime(0.001, rampNow);
              this.musicGainNode.gain.linearRampToValueAtTime(this.targetVolume, rampNow + fadeDuration * 0.6);
            })
            .catch(() => {
              this.startProceduralCombatMusic();
            });
        }
      }, fadeDuration * 400);
    }
  }

  /**
   * Starts playing current track
   */
  public play(): void {
    this.playTrack(this.currentTrack);
  }

  /**
   * Pauses playback
   */
  public pause(): void {
    this.isPlaying = false;
    if (this.audioElement) {
      this.audioElement.pause();
    }
    this.stopProceduralCombatMusic();
  }

  /**
   * Stops playback and resets position
   */
  public stop(): void {
    this.isPlaying = false;
    if (this.audioElement) {
      this.audioElement.pause();
      this.audioElement.currentTime = 0;
    }
    this.stopProceduralCombatMusic();
  }

  /**
   * Sets music volume with smooth ramp
   */
  public setVolume(volume: number, rampTime: number = 0.1): void {
    this.targetVolume = Math.max(0, Math.min(1, volume));
    const now = this.ctx.currentTime;
    this.musicGainNode.gain.cancelScheduledValues(now);
    this.musicGainNode.gain.linearRampToValueAtTime(this.targetVolume, now + rampTime);
  }

  /**
   * Dynamic ducking triggered by gunshots, explosions, or voice lines
   */
  public duck(duckDb: number = -6, holdTimeSeconds: number = 0.1, releaseTimeSeconds: number = 0.3): void {
    if (this.isLowHealthDucked) return; // Low health overrides short ducking

    const now = this.ctx.currentTime;
    const duckGain = Math.pow(10, duckDb / 20); // convert dB to linear gain

    this.duckingGainNode.gain.cancelScheduledValues(now);
    this.duckingGainNode.gain.setValueAtTime(this.duckingGainNode.gain.value, now);
    this.duckingGainNode.gain.linearRampToValueAtTime(duckGain, now + 0.02);
    this.duckingGainNode.gain.setValueAtTime(duckGain, now + holdTimeSeconds);
    this.duckingGainNode.gain.linearRampToValueAtTime(1.0, now + holdTimeSeconds + releaseTimeSeconds);
  }

  /**
   * Applies continuous low-health audio ducking
   */
  public setLowHealthDucking(active: boolean, duckLevel: number = 0.35): void {
    this.isLowHealthDucked = active;
    const now = this.ctx.currentTime;
    this.duckingGainNode.gain.cancelScheduledValues(now);
    const target = active ? duckLevel : 1.0;
    this.duckingGainNode.gain.linearRampToValueAtTime(target, now + 0.4);
  }

  // =========================================================================
  // Procedural MiniMax Music 3.0 Combat Synth Fallback
  // =========================================================================
  private startProceduralCombatMusic(): void {
    if (this.proceduralSynthActive) return;
    this.proceduralSynthActive = true;

    const bpm = 138;
    const stepDurationMs = (60 / bpm / 4) * 1000;
    let step = 0;

    this.proceduralInterval = window.setInterval(() => {
      if (!this.isPlaying || !this.proceduralSynthActive) return;
      this.playCombatMusicStep(step);
      step = (step + 1) % 32;
    }, stepDurationMs);
  }

  private stopProceduralCombatMusic(): void {
    this.proceduralSynthActive = false;
    if (this.proceduralInterval !== null) {
      window.clearInterval(this.proceduralInterval);
      this.proceduralInterval = null;
    }
  }

  private playCombatMusicStep(step: number): void {
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 1. Heavy Cinematic War Kick
    if (step % 8 === 0 || step === 14 || step === 26 || step === 30) {
      const kickOsc = ctx.createOscillator();
      kickOsc.type = 'sine';
      kickOsc.frequency.setValueAtTime(120, now);
      kickOsc.frequency.exponentialRampToValueAtTime(32, now + 0.18);

      const kickGain = ctx.createGain();
      kickGain.gain.setValueAtTime(0.35, now);
      kickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      kickOsc.connect(kickGain);
      kickGain.connect(this.duckingGainNode);
      kickOsc.start(now);
      kickOsc.stop(now + 0.23);

      kickOsc.onended = () => {
        kickOsc.disconnect();
        kickGain.disconnect();
      };
    }

    // 2. Distorted Industrial 808 Bass Pulse
    if (step % 2 === 0) {
      const bassNotes = [36.7, 36.7, 43.65, 49.0];
      const noteIdx = Math.floor(step / 8) % bassNotes.length;
      const bassFreq = bassNotes[noteIdx];

      const bassOsc = ctx.createOscillator();
      bassOsc.type = 'sawtooth';
      bassOsc.frequency.setValueAtTime(bassFreq, now);

      const bassFilter = ctx.createBiquadFilter();
      bassFilter.type = 'lowpass';
      bassFilter.frequency.setValueAtTime(260, now);
      bassFilter.frequency.exponentialRampToValueAtTime(90, now + 0.11);

      const bassGain = ctx.createGain();
      bassGain.gain.setValueAtTime(0.25, now);
      bassGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

      bassOsc.connect(bassFilter);
      bassFilter.connect(bassGain);
      bassGain.connect(this.duckingGainNode);

      bassOsc.start(now);
      bassOsc.stop(now + 0.13);

      bassOsc.onended = () => {
        bassOsc.disconnect();
        bassFilter.disconnect();
        bassGain.disconnect();
      };
    }

    // 3. Staccato Combat Synth Tension
    if (step % 4 === 2) {
      const synthOsc = ctx.createOscillator();
      synthOsc.type = 'triangle';
      synthOsc.frequency.setValueAtTime(293.66, now);

      const synthFilter = ctx.createBiquadFilter();
      synthFilter.type = 'bandpass';
      synthFilter.frequency.setValueAtTime(1200, now);
      synthFilter.Q.setValueAtTime(3.0, now);

      const synthGain = ctx.createGain();
      synthGain.gain.setValueAtTime(0.12, now);
      synthGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

      synthOsc.connect(synthFilter);
      synthFilter.connect(synthGain);
      synthGain.connect(this.duckingGainNode);

      synthOsc.start(now);
      synthOsc.stop(now + 0.09);

      synthOsc.onended = () => {
        synthOsc.disconnect();
        synthFilter.disconnect();
        synthGain.disconnect();
      };
    }
  }
}
