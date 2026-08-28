/**
 * Tactical Radio Announcer & Voice Line Synthesizer
 * Provides authentic military radio communications with squelch bursts,
 * bandpass radio filtering, distortion, and roger beeps.
 */

import { AnnouncerVoiceLine, RadioChatterOptions } from './types';

export class RadioVoiceSynth {
  private ctx: AudioContext;
  private destinationNode: AudioNode;
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private radioDistortionCurve: Float32Array;

  // Standard military voice line transcripts
  private static readonly VOICE_SCRIPTS: Record<AnnouncerVoiceLine, string> = {
    target_down: "Target down.",
    uav_active: "UAV online, radar sweeping AO.",
    precision_airstrike: "Precision airstrike inbound, take cover!",
    low_health: "Warning! Vital signs critical!",
    tactical_nuke: "Tactical nuke ready for launch!",
    reloading: "Cover me, I'm reloading!",
    enemy_spotted: "Hostiles spotted in the area.",
    objective_secured: "Objective secured. Hold your ground.",
    care_package: "Care package standing by for deployment.",
    victory: "Mission accomplished. Good work team.",
    defeat: "Fall back, mission compromised."
  };

  constructor(ctx: AudioContext, destinationNode: AudioNode, whiteNoiseBuffer?: AudioBuffer) {
    this.ctx = ctx;
    this.destinationNode = destinationNode;
    if (whiteNoiseBuffer) {
      this.whiteNoiseBuffer = whiteNoiseBuffer;
    }
    this.radioDistortionCurve = this.createRadioDistortionCurve();
  }

  public setNoiseBuffer(buffer: AudioBuffer): void {
    this.whiteNoiseBuffer = buffer;
  }

  /**
   * Generates a non-linear transfer function to simulate analog radio transmitter clipping
   */
  private createRadioDistortionCurve(): Float32Array {
    const samples = 1024;
    const curve = new Float32Array(samples);
    const k = 4.5; // drive factor
    for (let i = 0; i < samples; ++i) {
      const x = (i * 2) / samples - 1;
      // Asymmetric soft saturation with slight odd harmonic emphasis
      if (x < -0.6) {
        curve[i] = -0.6 + (x + 0.6) * 0.15;
      } else if (x > 0.4) {
        curve[i] = 0.4 + (x - 0.4) * 0.2;
      } else {
        curve[i] = (Math.PI + k) * x / (Math.PI + k * Math.abs(x));
      }
    }
    return curve;
  }

  /**
   * Plays the military radio mic key-in / squelch burst
   */
  public playMicSquelch(time: number, isOpening: boolean = true): number {
    const ctx = this.ctx;
    const duration = isOpening ? 0.055 : 0.080;

    // Squelch noise burst
    if (this.whiteNoiseBuffer) {
      const noiseSource = ctx.createBufferSource();
      noiseSource.buffer = this.whiteNoiseBuffer;
      noiseSource.loop = true;

      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.setValueAtTime(isOpening ? 2400 : 1800, time);
      noiseFilter.Q.setValueAtTime(4.0, time);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0, time);
      noiseGain.gain.linearRampToValueAtTime(0.35, time + 0.005);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, time + duration);

      noiseSource.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(this.destinationNode);

      noiseSource.start(time);
      noiseSource.stop(time + duration);

      noiseSource.onended = () => {
        noiseSource.disconnect();
        noiseFilter.disconnect();
        noiseGain.disconnect();
      };
    }

    // Roger beep / chirp tones
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();

    if (isOpening) {
      // High pitch tactical chirp
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1950, time);
      osc.frequency.exponentialRampToValueAtTime(1400, time + 0.04);
      oscGain.gain.setValueAtTime(0.2, time);
      oscGain.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
    } else {
      // Classic military roger beep (two-tone descending chirp)
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1250, time);
      osc.frequency.setValueAtTime(880, time + 0.035);
      oscGain.gain.setValueAtTime(0.22, time);
      oscGain.gain.setValueAtTime(0.22, time + 0.035);
      oscGain.gain.exponentialRampToValueAtTime(0.001, time + duration);
    }

    osc.connect(oscGain);
    oscGain.connect(this.destinationNode);

    osc.start(time);
    osc.stop(time + duration);

    osc.onended = () => {
      osc.disconnect();
      oscGain.disconnect();
    };

    return duration;
  }

  /**
   * Plays a synthesized tactical announcer line with full radio DSP processing
   */
  public playVoiceLine(options: RadioChatterOptions | AnnouncerVoiceLine | string): void {
    const lineKey = typeof options === 'string' ? options : options.line;
    const volume = (typeof options === 'object' && options.volume !== undefined) ? options.volume : 1.0;
    const text = (typeof options === 'object' && options.customText) 
      ? options.customText 
      : (RadioVoiceSynth.VOICE_SCRIPTS[lineKey as AnnouncerVoiceLine] || lineKey);

    const now = this.ctx.currentTime;

    // 1. Play opening mic squelch
    const squelchDuration = this.playMicSquelch(now, true);

    // 2. Play voice line
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 1.15; // Fast, tactical military delivery
        utterance.pitch = 0.85; // Deep authoritative tone
        utterance.volume = Math.min(1.0, volume);

        // Find military / authoritative English voice if available
        const voices = window.speechSynthesis.getVoices();
        const preferredVoice = voices.find(v => 
          v.lang.startsWith('en') && (v.name.includes('Male') || v.name.includes('David') || v.name.includes('Natural'))
        ) || voices.find(v => v.lang.startsWith('en'));
        
        if (preferredVoice) {
          utterance.voice = preferredVoice;
        }

        utterance.onend = () => {
          this.playMicSquelch(this.ctx.currentTime, false);
        };

        window.speechSynthesis.speak(utterance);
      } catch (e) {
        // SpeechSynthesis failed, trigger procedural radio vocoder fallback
        this.playProceduralRadioTone(now + squelchDuration, lineKey, volume);
      }
    } else {
      // Headless / non-browser fallback: Procedural military communication tone
      this.playProceduralRadioTone(now + squelchDuration, lineKey, volume);
    }
  }

  /**
   * Procedural Formant Vocoder Fallback for headless environments or speech synthesis failure
   */
  private playProceduralRadioTone(startTime: number, lineKey: string, volume: number): void {
    const ctx = this.ctx;
    const duration = 0.85;

    // Radio bandpass filter chain (300Hz - 3200Hz military tactical band)
    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.setValueAtTime(320, startTime);

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(3100, startTime);

    const midResonance = ctx.createBiquadFilter();
    midResonance.type = 'peaking';
    midResonance.frequency.setValueAtTime(1750, startTime);
    midResonance.Q.setValueAtTime(2.8, startTime);
    midResonance.gain.setValueAtTime(6.0, startTime);

    const distortion = ctx.createWaveShaper();
    distortion.curve = this.radioDistortionCurve as Float32Array<ArrayBuffer>;
    distortion.oversample = '2x';

    const voiceGain = ctx.createGain();
    voiceGain.gain.setValueAtTime(0, startTime);
    voiceGain.gain.linearRampToValueAtTime(0.45 * volume, startTime + 0.05);
    voiceGain.gain.setValueAtTime(0.45 * volume, startTime + duration - 0.1);
    voiceGain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    // Formant harmonic generators (F1, F2 formant simulation)
    const f1Osc = ctx.createOscillator();
    f1Osc.type = 'sawtooth';
    f1Osc.frequency.setValueAtTime(145, startTime);
    f1Osc.frequency.linearRampToValueAtTime(125, startTime + duration);

    const f2Osc = ctx.createOscillator();
    f2Osc.type = 'square';
    f2Osc.frequency.setValueAtTime(290, startTime);

    f1Osc.connect(distortion);
    f2Osc.connect(distortion);
    distortion.connect(highpass);
    highpass.connect(midResonance);
    midResonance.connect(lowpass);
    lowpass.connect(voiceGain);
    voiceGain.connect(this.destinationNode);

    f1Osc.start(startTime);
    f2Osc.start(startTime);
    f1Osc.stop(startTime + duration);
    f2Osc.stop(startTime + duration);

    // Play closing squelch at end of radio transmission
    this.playMicSquelch(startTime + duration, false);

    f1Osc.onended = () => {
      f1Osc.disconnect();
      f2Osc.disconnect();
      distortion.disconnect();
      highpass.disconnect();
      midResonance.disconnect();
      lowpass.disconnect();
      voiceGain.disconnect();
    };
  }
}
