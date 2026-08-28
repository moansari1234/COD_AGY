import * as THREE from 'three';
import { TacticalCalloutType } from '../types/combat';

/**
 * Procedural military voice radio synthesizer and 3D spatial tactical audio engine.
 * Generates walkie-talkie squelch clicks, tactical voice callout speech synthesis,
 * rifle gunshot acoustics, and hit/headshot feedback sounds with zero external audio dependencies.
 */
export class TacticalVoiceAudio {
  private static instance: TacticalVoiceAudio | null = null;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private radioFilter: BiquadFilterNode | null = null;
  private radioDistortion: WaveShaperNode | null = null;
  private listenerPos: THREE.Vector3 = new THREE.Vector3();
  private lastCalloutTimes = new Map<string, number>();

  constructor() {
    // Lazy AudioContext initialization on first user interaction or call
  }

  public static getInstance(): TacticalVoiceAudio {
    if (!this.instance) {
      this.instance = new TacticalVoiceAudio();
    }
    return this.instance;
  }

  private initAudioContext(): boolean {
    if (this.ctx && this.ctx.state !== 'closed') {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return true;
    }

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      // Master output
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;

      // Military Radio Comms Bandpass Filter (350Hz - 3800Hz)
      this.radioFilter = this.ctx.createBiquadFilter();
      this.radioFilter.type = 'bandpass';
      this.radioFilter.frequency.value = 1600;
      this.radioFilter.Q.value = 1.2;

      // Slight tactical radio saturation
      this.radioDistortion = this.ctx.createWaveShaper();
      this.radioDistortion.curve = this.makeDistortionCurve(18) as unknown as Float32Array<ArrayBuffer>;

      this.radioFilter.connect(this.radioDistortion);
      this.radioDistortion.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      return true;
    } catch (e) {
      console.warn('[TacticalVoiceAudio] Web Audio initialization deferred until user interaction.', e);
      return false;
    }
  }

  private makeDistortionCurve(amount: number): Float32Array {
    const k = amount;
    const n_samples = 44100;
    const curve = new Float32Array(n_samples);
    const deg = Math.PI / 180;
    for (let i = 0; i < n_samples; ++i) {
      const x = (i * 2) / n_samples - 1;
      curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
    }
    return curve;
  }

  public updateListenerPosition(pos: THREE.Vector3, forward: THREE.Vector3, up: THREE.Vector3): void {
    this.listenerPos.copy(pos);
    if (!this.ctx || !this.ctx.listener) return;

    try {
      if (this.ctx.listener.positionX) {
        this.ctx.listener.positionX.value = pos.x;
        this.ctx.listener.positionY.value = pos.y;
        this.ctx.listener.positionZ.value = pos.z;
        this.ctx.listener.forwardX.value = forward.x;
        this.ctx.listener.forwardY.value = forward.y;
        this.ctx.listener.forwardZ.value = forward.z;
        this.ctx.listener.upX.value = up.x;
        this.ctx.listener.upY.value = up.y;
        this.ctx.listener.upZ.value = up.z;
      } else {
        // Fallback for older browsers
        this.ctx.listener.setPosition(pos.x, pos.y, pos.z);
        this.ctx.listener.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
      }
    } catch {
      // Ignore audio listener updates if unsupported
    }
  }

  /**
   * Plays realistic radio squelch burst (tactical walkie-talkie chirp)
   */
  private playRadioSquelch(panner: PannerNode, isEnd: boolean = false): void {
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const bufferSize = Math.floor(this.ctx.sampleRate * (isEnd ? 0.045 : 0.035));
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      output[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.4));
    }

    const whiteNoise = this.ctx.createBufferSource();
    whiteNoise.buffer = noiseBuffer;

    const squelchGain = this.ctx.createGain();
    squelchGain.gain.setValueAtTime(0.35, now);
    squelchGain.gain.exponentialRampToValueAtTime(0.01, now + (isEnd ? 0.045 : 0.035));

    whiteNoise.connect(squelchGain);
    squelchGain.connect(panner);

    whiteNoise.start(now);
  }

  /**
   * Plays tactical voice callout bark with radio filter and 3D spatialization
   */
  public playCallout(type: TacticalCalloutType, worldPos: THREE.Vector3, soldierId: string = 'soldier'): void {
    if (!this.initAudioContext() || !this.ctx || !this.masterGain) return;

    // Throttle duplicate callouts from same squad/soldier within 2.5s
    const key = `${type}_${soldierId}`;
    const now = performance.now();
    const last = this.lastCalloutTimes.get(key) || 0;
    if (now - last < 2500) return;
    this.lastCalloutTimes.set(key, now);

    // Create 3D Spatial Panner Node
    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 3.0;
    panner.maxDistance = 60.0;
    panner.rolloffFactor = 1.2;
    panner.coneInnerAngle = 360;

    if (panner.positionX) {
      panner.positionX.value = worldPos.x;
      panner.positionY.value = worldPos.y;
      panner.positionZ.value = worldPos.z;
    } else {
      panner.setPosition(worldPos.x, worldPos.y, worldPos.z);
    }

    panner.connect(this.radioFilter!);

    // Play leading radio click
    this.playRadioSquelch(panner, false);

    // Callout text script
    const calloutPhonemes: Record<TacticalCalloutType, { text: string; pitch: number; rate: number }[]> = {
      CONTACT: [
        { text: 'Contact front! Target spotted!', pitch: 1.1, rate: 1.2 },
        { text: 'Visual on hostile! Engaging!', pitch: 0.95, rate: 1.25 },
        { text: 'Contact! Sector two!', pitch: 1.05, rate: 1.3 }
      ],
      TAKING_FIRE: [
        { text: 'Taking fire! Taking fire!', pitch: 1.2, rate: 1.35 },
        { text: 'Under fire! I am pinned down!', pitch: 1.15, rate: 1.3 },
        { text: 'I am taking heavy fire!', pitch: 1.25, rate: 1.3 }
      ],
      FLANKING_LEFT: [
        { text: 'Moving left flank! Cover me!', pitch: 1.0, rate: 1.25 },
        { text: 'Flanking left side!', pitch: 1.05, rate: 1.2 }
      ],
      FLANKING_RIGHT: [
        { text: 'Moving right flank! Watch my back!', pitch: 1.0, rate: 1.25 },
        { text: 'Flanking right sector!', pitch: 1.05, rate: 1.2 }
      ],
      SUPPRESSING: [
        { text: 'Laying down suppressive fire!', pitch: 1.0, rate: 1.3 },
        { text: 'Keep him pinned down!', pitch: 1.1, rate: 1.25 }
      ],
      PUSHING: [
        { text: 'Pushing forward! Move in!', pitch: 1.15, rate: 1.3 },
        { text: 'Advancing on target! Sweep the area!', pitch: 1.05, rate: 1.25 }
      ],
      MAN_DOWN: [
        { text: 'Man down! We lost one!', pitch: 1.3, rate: 1.3 },
        { text: 'Soldier down! Check your sectors!', pitch: 1.25, rate: 1.35 }
      ],
      RETREATING: [
        { text: 'Fall back! Pull back to cover!', pitch: 1.2, rate: 1.3 },
        { text: 'Retreating to secondary position!', pitch: 1.1, rate: 1.25 }
      ],
      TARGET_DOWN: [
        { text: 'Target neutralized! Sector clear.', pitch: 0.9, rate: 1.15 },
        { text: 'Hostile down!', pitch: 0.95, rate: 1.2 }
      ]
    };

    const variants = calloutPhonemes[type];
    const chosen = variants[Math.floor(Math.random() * variants.length)];

    // Use Web Speech API with radio filter emulation if available
    if ('speechSynthesis' in window) {
      try {
        const utter = new SpeechSynthesisUtterance(chosen.text);
        utter.pitch = chosen.pitch;
        utter.rate = chosen.rate;
        utter.volume = Math.max(0.2, Math.min(1.0, 1.0 - worldPos.distanceTo(this.listenerPos) / 50.0));

        // Random military voice variation
        const voices = window.speechSynthesis.getVoices().filter(v => v.lang.startsWith('en'));
        if (voices.length > 0) {
          utter.voice = voices[Math.floor(Math.random() * voices.length)];
        }

        window.speechSynthesis.speak(utter);
      } catch {
        this.synthesizeRadioBeepVoice(panner, chosen.pitch);
      }
    } else {
      this.synthesizeRadioBeepVoice(panner, chosen.pitch);
    }
  }

  /**
   * Procedural voice formant tone synthesizer fallback
   */
  private synthesizeRadioBeepVoice(panner: PannerNode, pitchMult: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220 * pitchMult, now);
    osc.frequency.exponentialRampToValueAtTime(140 * pitchMult, now + 0.35);

    gain.gain.setValueAtTime(0.25, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.35);

    osc.connect(gain);
    gain.connect(panner);

    osc.start(now);
    osc.stop(now + 0.36);
  }

  /**
   * Procedural Assault Rifle Gunshot SFX with 3D spatial acoustics
   */
  public playGunshot(worldPos: THREE.Vector3, isEnemy: boolean = true): void {
    if (!this.initAudioContext() || !this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    const dist = worldPos.distanceTo(this.listenerPos);

    // Spatial Panner
    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'exponential';
    panner.refDistance = 2.0;
    panner.maxDistance = 120.0;
    panner.rolloffFactor = 1.0;

    if (panner.positionX) {
      panner.positionX.value = worldPos.x;
      panner.positionY.value = worldPos.y;
      panner.positionZ.value = worldPos.z;
    } else {
      panner.setPosition(worldPos.x, worldPos.y, worldPos.z);
    }

    // 1. Sharp Supersonic Muzzle Crack (High transient noise)
    const crackSize = Math.floor(this.ctx.sampleRate * 0.04);
    const crackBuf = this.ctx.createBuffer(1, crackSize, this.ctx.sampleRate);
    const crackData = crackBuf.getChannelData(0);
    for (let i = 0; i < crackSize; i++) {
      crackData[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / crackSize, 2);
    }
    const crackNode = this.ctx.createBufferSource();
    crackNode.buffer = crackBuf;

    const crackFilter = this.ctx.createBiquadFilter();
    crackFilter.type = 'highpass';
    crackFilter.frequency.value = 1400;

    const crackGain = this.ctx.createGain();
    crackGain.gain.setValueAtTime(isEnemy ? 0.6 : 0.85, now);
    crackGain.gain.exponentialRampToValueAtTime(0.01, now + 0.04);

    crackNode.connect(crackFilter);
    crackFilter.connect(crackGain);
    crackGain.connect(panner);

    crackNode.start(now);

    // 2. Punchy Low-End Chest Thump (50Hz - 180Hz transient punch)
    const subOsc = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();

    subOsc.type = 'triangle';
    subOsc.frequency.setValueAtTime(160, now);
    subOsc.frequency.exponentialRampToValueAtTime(45, now + 0.12);

    subGain.gain.setValueAtTime(isEnemy ? 0.7 : 0.9, now);
    subGain.gain.exponentialRampToValueAtTime(0.01, now + 0.12);

    subOsc.connect(subGain);
    subGain.connect(panner);

    subOsc.start(now);
    subOsc.stop(now + 0.13);

    // 3. Environmental Reverb Tail (distance-dependent low rumble)
    if (dist > 5.0) {
      const tailSize = Math.floor(this.ctx.sampleRate * 0.35);
      const tailBuf = this.ctx.createBuffer(1, tailSize, this.ctx.sampleRate);
      const tailData = tailBuf.getChannelData(0);
      for (let i = 0; i < tailSize; i++) {
        tailData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (tailSize * 0.25));
      }
      const tailNode = this.ctx.createBufferSource();
      tailNode.buffer = tailBuf;

      const tailFilter = this.ctx.createBiquadFilter();
      tailFilter.type = 'lowpass';
      tailFilter.frequency.value = Math.max(300, 2000 - dist * 30);

      const tailGain = this.ctx.createGain();
      tailGain.gain.setValueAtTime(0.3, now + 0.03);
      tailGain.gain.exponentialRampToValueAtTime(0.01, now + 0.35);

      tailNode.connect(tailFilter);
      tailFilter.connect(tailGain);
      tailGain.connect(panner);

      tailNode.start(now + 0.03);
    }

    panner.connect(this.masterGain);
  }

  /**
   * Hit confirmation sound (White hitmarker thud or Red Headshot crunch)
   */
  public playHitmarkerSound(isHeadshot: boolean, isKill: boolean): void {
    if (!this.initAudioContext() || !this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;

    if (isHeadshot) {
      // High pitched crisp 'CRUNCH' & kill ding
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(1400, now);
      osc.frequency.exponentialRampToValueAtTime(800, now + 0.15);

      gain.gain.setValueAtTime(0.7, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);

      osc.connect(gain);
      gain.connect(this.masterGain);

      osc.start(now);
      osc.stop(now + 0.16);
    } else {
      // Standard COD hitmarker 'Tick'
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(950, now);
      osc.frequency.exponentialRampToValueAtTime(550, now + 0.06);

      gain.gain.setValueAtTime(0.4, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.06);

      osc.connect(gain);
      gain.connect(this.masterGain);

      osc.start(now);
      osc.stop(now + 0.07);
    }
  }

  public dispose(): void {
    if (this.ctx && this.ctx.state !== 'closed') {
      this.ctx.close().catch(() => {});
    }
    TactVoiceAudioInstance: TacticalVoiceAudio.instance = null;
  }
}
