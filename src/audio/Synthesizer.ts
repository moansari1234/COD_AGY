/**
 * Procedural Sound Synthesizer for AAA Call of Duty FPS
 * High-fidelity zero-latency procedural synthesis for gunshots, hitmarkers,
 * footsteps, bullet flybys, explosions, tinnitus, weapon handling, and heartbeat.
 */

import { 
  AcousticProfile, 
  SurfaceType, 
  ReloadSoundPart, 
  HitmarkerType,
  GunshotOptions, 
  ExplosionOptions, 
  FootstepOptions, 
  BulletWhizByOptions,
  Position3D
} from './types';

export class Synthesizer {
  private ctx: AudioContext;
  private sfxDestination: AudioNode;
  private uiDestination: AudioNode;
  private indoorReverbNode: ConvolverNode | null = null;
  private outdoorReverbNode: ConvolverNode | null = null;

  // Cached Noise Buffers
  private whiteNoiseBuffer!: AudioBuffer;
  private pinkNoiseBuffer!: AudioBuffer;
  private brownNoiseBuffer!: AudioBuffer;

  // Cached WaveShaper Distortion Curves
  private softSaturationCurve!: Float32Array;
  private hardDistortionCurve!: Float32Array;
  private explosionDistortionCurve!: Float32Array;

  // Tinnitus Active State
  private tinnitusOsc: OscillatorNode | null = null;
  private tinnitusGain: GainNode | null = null;

  // Heartbeat State
  private heartbeatInterval: number | null = null;
  private currentHeartbeatBpm: number = 75;

  constructor(
    ctx: AudioContext, 
    sfxDestination: AudioNode, 
    uiDestination: AudioNode,
    indoorReverbNode?: ConvolverNode,
    outdoorReverbNode?: ConvolverNode
  ) {
    this.ctx = ctx;
    this.sfxDestination = sfxDestination;
    this.uiDestination = uiDestination;
    if (indoorReverbNode) this.indoorReverbNode = indoorReverbNode;
    if (outdoorReverbNode) this.outdoorReverbNode = outdoorReverbNode;

    this.initNoiseBuffers();
    this.initDistortionCurves();
  }

  public setReverbNodes(indoor: ConvolverNode, outdoor: ConvolverNode): void {
    this.indoorReverbNode = indoor;
    this.outdoorReverbNode = outdoor;
  }

  public getWhiteNoiseBuffer(): AudioBuffer {
    return this.whiteNoiseBuffer;
  }

  /**
   * Generates reusable noise buffers in memory
   */
  private initNoiseBuffers(): void {
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 3; // 3 seconds buffer

    // 1. White Noise Buffer
    this.whiteNoiseBuffer = this.ctx.createBuffer(1, length, sampleRate);
    const whiteData = this.whiteNoiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      whiteData[i] = Math.random() * 2 - 1;
    }

    // 2. Pink Noise Buffer (Paul Kellet's Voss-McCartney filter)
    this.pinkNoiseBuffer = this.ctx.createBuffer(1, length, sampleRate);
    const pinkData = this.pinkNoiseBuffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      pinkData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }

    // 3. Brown Noise Buffer (Integrated Brownian / red noise for deep rumbles)
    this.brownNoiseBuffer = this.ctx.createBuffer(1, length, sampleRate);
    const brownData = this.brownNoiseBuffer.getChannelData(0);
    let lastBrown = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastBrown = (lastBrown + (0.02 * white)) / 1.02;
      brownData[i] = lastBrown * 3.5;
    }
  }

  /**
   * Pre-calculates non-linear transfer curves for waveshaping
   */
  private initDistortionCurves(): void {
    const samples = 1024;
    
    // Soft Saturation (Tanh-style compression for punch)
    this.softSaturationCurve = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      this.softSaturationCurve[i] = Math.tanh(x * 2.2);
    }

    // Hard Distortion (Clipped harmonics)
    this.hardDistortionCurve = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      this.hardDistortionCurve[i] = Math.max(-0.85, Math.min(0.85, x * 3.0));
    }

    // Heavy Explosion Blast Crunch
    this.explosionDistortionCurve = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      this.explosionDistortionCurve[i] = Math.sin(x * Math.PI * 0.95);
    }
  }

  /**
   * Helper to create 3D Panner or Stereo Panner based on position input
   */
  private createSpatialPanner(position?: Position3D): { pannerNode: AudioNode; connectTo: (dest: AudioNode) => void } {
    const ctx = this.ctx;
    if (!position) {
      const direct = ctx.createGain();
      return {
        pannerNode: direct,
        connectTo: (dest: AudioNode) => direct.connect(dest)
      };
    }

    const pos = Array.isArray(position) ? { x: position[0], y: position[1], z: position[2] } : position;
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'exponential';
    panner.refDistance = 1.5;
    panner.maxDistance = 100;
    panner.rolloffFactor = 1.0;
    panner.coneInnerAngle = 360;

    if (panner.positionX) {
      panner.positionX.setValueAtTime(pos.x, ctx.currentTime);
      panner.positionY.setValueAtTime(pos.y, ctx.currentTime);
      panner.positionZ.setValueAtTime(pos.z, ctx.currentTime);
    } else {
      panner.setPosition(pos.x, pos.y, pos.z);
    }

    return {
      pannerNode: panner,
      connectTo: (dest: AudioNode) => panner.connect(dest)
    };
  }

  // ==========================================
  // 1. M4A1 5.56mm ASSAULT RIFLE SYNTHESIS
  // ==========================================
  public synthesizeM4A1Shot(options: GunshotOptions = {}): void {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const volume = options.volume ?? 1.0;
    const profile = options.acousticProfile || 'outdoor';
    const isSuppressed = options.isSuppressed || false;

    // Master shot gain and spatial panner
    const shotMasterGain = ctx.createGain();
    shotMasterGain.gain.setValueAtTime(volume * (isSuppressed ? 0.6 : 1.0), now);

    const spatial = this.createSpatialPanner(options.position);
    shotMasterGain.connect(spatial.pannerNode);
    spatial.connectTo(this.sfxDestination);

    // ----------------------------------------------------
    // Layer 1: Sharp Punch Attack Transient (0 - 15ms)
    // ----------------------------------------------------
    const transientOsc = ctx.createOscillator();
    transientOsc.type = 'triangle';
    transientOsc.frequency.setValueAtTime(isSuppressed ? 900 : 1900, now);
    transientOsc.frequency.exponentialRampToValueAtTime(75, now + 0.014);

    const transientGain = ctx.createGain();
    transientGain.gain.setValueAtTime(0.9, now);
    transientGain.gain.exponentialRampToValueAtTime(0.001, now + 0.018);

    transientOsc.connect(transientGain);
    transientGain.connect(shotMasterGain);
    transientOsc.start(now);
    transientOsc.stop(now + 0.02);

    // ----------------------------------------------------
    // Layer 2: Sub-Bass Explosive Body Punch (15 - 180ms)
    // ----------------------------------------------------
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(isSuppressed ? 110 : 175, now);
    subOsc.frequency.exponentialRampToValueAtTime(36, now + 0.16);

    const subSaturation = ctx.createWaveShaper();
    subSaturation.curve = this.softSaturationCurve as Float32Array<ArrayBuffer>;

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0, now);
    subGain.gain.linearRampToValueAtTime(1.1, now + 0.004);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    subOsc.connect(subSaturation);
    subSaturation.connect(subGain);
    subGain.connect(shotMasterGain);
    subOsc.start(now);
    subOsc.stop(now + 0.19);

    // ----------------------------------------------------
    // Layer 3: Filtered White Noise Barrel Crack & Gas Blast
    // ----------------------------------------------------
    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = this.whiteNoiseBuffer;
    noiseSource.loop = true;

    const noiseBandpass = ctx.createBiquadFilter();
    noiseBandpass.type = 'bandpass';
    noiseBandpass.frequency.setValueAtTime(isSuppressed ? 1100 : 2500, now);
    noiseBandpass.Q.setValueAtTime(isSuppressed ? 3.5 : 2.2, now);

    const noiseHighpass = ctx.createBiquadFilter();
    noiseHighpass.type = 'highpass';
    noiseHighpass.frequency.setValueAtTime(isSuppressed ? 400 : 700, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0, now);
    noiseGain.gain.linearRampToValueAtTime(isSuppressed ? 0.45 : 0.85, now + 0.002);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + (isSuppressed ? 0.07 : 0.13));

    noiseSource.connect(noiseBandpass);
    noiseBandpass.connect(noiseHighpass);
    noiseHighpass.connect(noiseGain);
    noiseGain.connect(shotMasterGain);

    const noiseDuration = isSuppressed ? 0.08 : 0.14;
    noiseSource.start(now);
    noiseSource.stop(now + noiseDuration);

    // ----------------------------------------------------
    // Layer 4: Mechanical Bolt Cycling & Breech Slap (+32ms)
    // ----------------------------------------------------
    const boltTime = now + 0.032;
    const boltOsc = ctx.createOscillator();
    boltOsc.type = 'sawtooth';
    boltOsc.frequency.setValueAtTime(1450, boltTime);
    boltOsc.frequency.exponentialRampToValueAtTime(320, boltTime + 0.028);

    const boltFilter = ctx.createBiquadFilter();
    boltFilter.type = 'bandpass';
    boltFilter.frequency.setValueAtTime(2800, boltTime);
    boltFilter.Q.setValueAtTime(5.0, boltTime);

    const boltGain = ctx.createGain();
    boltGain.gain.setValueAtTime(0.28, boltTime);
    boltGain.gain.exponentialRampToValueAtTime(0.001, boltTime + 0.032);

    boltOsc.connect(boltFilter);
    boltFilter.connect(boltGain);
    boltGain.connect(shotMasterGain);
    boltOsc.start(boltTime);
    boltOsc.stop(boltTime + 0.035);

    // ----------------------------------------------------
    // Layer 5: Convolution Reverb Send (Indoor / Outdoor)
    // ----------------------------------------------------
    const reverbNode = (profile === 'indoor') ? this.indoorReverbNode : this.outdoorReverbNode;
    if (reverbNode && !isSuppressed) {
      const reverbSendGain = ctx.createGain();
      reverbSendGain.gain.setValueAtTime(profile === 'indoor' ? 0.22 : 0.38, now);
      reverbSendGain.gain.exponentialRampToValueAtTime(0.001, now + (profile === 'indoor' ? 0.5 : 1.6));

      shotMasterGain.connect(reverbSendGain);
      reverbSendGain.connect(reverbNode);
    }

    // Auto-cleanup
    subOsc.onended = () => {
      transientOsc.disconnect();
      transientGain.disconnect();
      subOsc.disconnect();
      subSaturation.disconnect();
      subGain.disconnect();
      noiseSource.disconnect();
      noiseBandpass.disconnect();
      noiseHighpass.disconnect();
      noiseGain.disconnect();
      boltOsc.disconnect();
      boltFilter.disconnect();
      boltGain.disconnect();
      shotMasterGain.disconnect();
    };
  }

  // ==========================================
  // 2. 9MM PISTOL SYNTHESIS
  // ==========================================
  public synthesizePistolShot(options: GunshotOptions = {}): void {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const volume = options.volume ?? 1.0;
    const isSuppressed = options.isSuppressed || false;

    const shotMasterGain = ctx.createGain();
    shotMasterGain.gain.setValueAtTime(volume * (isSuppressed ? 0.55 : 0.9), now);

    const spatial = this.createSpatialPanner(options.position);
    shotMasterGain.connect(spatial.pannerNode);
    spatial.connectTo(this.sfxDestination);

    // Snappy High Transient Crack
    const transientOsc = ctx.createOscillator();
    transientOsc.type = 'triangle';
    transientOsc.frequency.setValueAtTime(isSuppressed ? 1200 : 2700, now);
    transientOsc.frequency.exponentialRampToValueAtTime(110, now + 0.009);

    const transientGain = ctx.createGain();
    transientGain.gain.setValueAtTime(0.95, now);
    transientGain.gain.exponentialRampToValueAtTime(0.001, now + 0.012);

    transientOsc.connect(transientGain);
    transientGain.connect(shotMasterGain);
    transientOsc.start(now);
    transientOsc.stop(now + 0.015);

    // Punch Body (Tighter sub, 135Hz -> 50Hz)
    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = 'sine';
    bodyOsc.frequency.setValueAtTime(140, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(48, now + 0.075);

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0, now);
    bodyGain.gain.linearRampToValueAtTime(0.85, now + 0.003);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(shotMasterGain);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.085);

    // Highpass Crack Noise
    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = this.whiteNoiseBuffer;
    noiseSource.loop = true;

    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'highpass';
    noiseFilter.frequency.setValueAtTime(isSuppressed ? 800 : 3200, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0, now);
    noiseGain.gain.linearRampToValueAtTime(isSuppressed ? 0.35 : 0.75, now + 0.002);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(shotMasterGain);
    noiseSource.start(now);
    noiseSource.stop(now + 0.05);

    // Mechanical Slide Click
    const slideTime = now + 0.018;
    const slideOsc = ctx.createOscillator();
    slideOsc.type = 'sine';
    slideOsc.frequency.setValueAtTime(1850, slideTime);
    slideOsc.frequency.exponentialRampToValueAtTime(650, slideTime + 0.015);

    const slideGain = ctx.createGain();
    slideGain.gain.setValueAtTime(0.2, slideTime);
    slideGain.gain.exponentialRampToValueAtTime(0.001, slideTime + 0.018);

    slideOsc.connect(slideGain);
    slideGain.connect(shotMasterGain);
    slideOsc.start(slideTime);
    slideOsc.stop(slideTime + 0.02);

    bodyOsc.onended = () => {
      transientOsc.disconnect();
      transientGain.disconnect();
      bodyOsc.disconnect();
      bodyGain.disconnect();
      noiseSource.disconnect();
      noiseFilter.disconnect();
      noiseGain.disconnect();
      slideOsc.disconnect();
      slideGain.disconnect();
      shotMasterGain.disconnect();
    };
  }

  // ==========================================
  // 3. HITMARKER SYNTHESIS (Iconic COD Crunch)
  // ==========================================
  public synthesizeHitmarker(type: HitmarkerType = 'standard', volume: number = 1.0): void {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const isHeadshot = type === 'headshot';
    const isLethal = type === 'lethal';

    const hitMasterGain = ctx.createGain();
    hitMasterGain.gain.setValueAtTime(volume, now);
    hitMasterGain.connect(this.uiDestination);

    if (isHeadshot || isLethal) {
      // ----------------------------------------------------
      // Lethal / Headshot Double-Crunch & High Metallic Dink
      // ----------------------------------------------------
      // Click 1 (t = 0)
      this.playHitmarkerCrunchLayer(now, 2600, 4800, 0.9, hitMasterGain);
      // Click 2 (t = 16ms) - Double Crunch
      this.playHitmarkerCrunchLayer(now + 0.016, 2100, 4200, 1.1, hitMasterGain);

      // Skull Impact Sub Thump
      const thumpOsc = ctx.createOscillator();
      thumpOsc.type = 'sine';
      thumpOsc.frequency.setValueAtTime(240, now);
      thumpOsc.frequency.exponentialRampToValueAtTime(45, now + 0.09);

      const thumpGain = ctx.createGain();
      thumpGain.gain.setValueAtTime(0.8, now);
      thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

      thumpOsc.connect(thumpGain);
      thumpGain.connect(hitMasterGain);
      thumpOsc.start(now);
      thumpOsc.stop(now + 0.1);

      // Resonant Metallic "Dink" Overtones
      const dinkOsc = ctx.createOscillator();
      dinkOsc.type = 'sine';
      dinkOsc.frequency.setValueAtTime(4400, now);

      const dinkOsc2 = ctx.createOscillator();
      dinkOsc2.type = 'sine';
      dinkOsc2.frequency.setValueAtTime(5850, now);

      const dinkGain = ctx.createGain();
      dinkGain.gain.setValueAtTime(0.35, now);
      dinkGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

      dinkOsc.connect(dinkGain);
      dinkOsc2.connect(dinkGain);
      dinkGain.connect(hitMasterGain);

      dinkOsc.start(now);
      dinkOsc2.start(now);
      dinkOsc.stop(now + 0.07);
      dinkOsc2.stop(now + 0.07);

      thumpOsc.onended = () => {
        thumpOsc.disconnect();
        thumpGain.disconnect();
        dinkOsc.disconnect();
        dinkOsc2.disconnect();
        dinkGain.disconnect();
        hitMasterGain.disconnect();
      };
    } else {
      // ----------------------------------------------------
      // Standard COD Hitmarker (Crisp High Tick / Metallic Crunch)
      // ----------------------------------------------------
      this.playHitmarkerCrunchLayer(now, 2400, 3600, 0.8, hitMasterGain);

      // High-Frequency Sine Marker Tones
      const pingOsc1 = ctx.createOscillator();
      pingOsc1.type = 'sine';
      pingOsc1.frequency.setValueAtTime(2350, now);

      const pingOsc2 = ctx.createOscillator();
      pingOsc2.type = 'sine';
      pingOsc2.frequency.setValueAtTime(3250, now);

      const pingGain = ctx.createGain();
      pingGain.gain.setValueAtTime(0.45, now);
      pingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.026);

      pingOsc1.connect(pingGain);
      pingOsc2.connect(pingGain);
      pingGain.connect(hitMasterGain);

      pingOsc1.start(now);
      pingOsc2.start(now);
      pingOsc1.stop(now + 0.03);
      pingOsc2.stop(now + 0.03);

      pingOsc1.onended = () => {
        pingOsc1.disconnect();
        pingOsc2.disconnect();
        pingGain.disconnect();
        hitMasterGain.disconnect();
      };
    }
  }

  private playHitmarkerCrunchLayer(time: number, freq1: number, freq2: number, gainLevel: number, dest: AudioNode): void {
    const ctx = this.ctx;
    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = this.whiteNoiseBuffer;
    noiseSource.loop = true;

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.setValueAtTime((freq1 + freq2) / 2, time);
    bandpass.Q.setValueAtTime(3.8, time);

    const crunchGain = ctx.createGain();
    crunchGain.gain.setValueAtTime(0, time);
    crunchGain.gain.linearRampToValueAtTime(0.65 * gainLevel, time + 0.003);
    crunchGain.gain.exponentialRampToValueAtTime(0.001, time + 0.024);

    noiseSource.connect(bandpass);
    bandpass.connect(crunchGain);
    crunchGain.connect(dest);

    noiseSource.start(time);
    noiseSource.stop(time + 0.028);

    noiseSource.onended = () => {
      noiseSource.disconnect();
      bandpass.disconnect();
      crunchGain.disconnect();
    };
  }

  // ==========================================
  // 4. BULLET WHIZ-BY (Supersonic Doppler Zip)
  // ==========================================
  public synthesizeBulletWhizBy(options: BulletWhizByOptions = {}): void {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const volume = options.volume ?? 1.0;
    const duration = 0.075; // 75ms supersonic flyby
    const side = options.side || (Math.random() > 0.5 ? 'left' : 'right');

    const stereoPanner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const masterWhizGain = ctx.createGain();
    masterWhizGain.gain.setValueAtTime(volume, now);

    if (stereoPanner) {
      const panStart = side === 'left' ? -0.9 : 0.9;
      const panEnd = side === 'left' ? 0.7 : -0.7;
      stereoPanner.pan.setValueAtTime(panStart, now);
      stereoPanner.pan.linearRampToValueAtTime(panEnd, now + duration);

      masterWhizGain.connect(stereoPanner);
      stereoPanner.connect(this.sfxDestination);
    } else {
      masterWhizGain.connect(this.sfxDestination);
    }

    // 1. Doppler Frequency Drop Noise Whip
    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = this.whiteNoiseBuffer;
    noiseSource.loop = true;

    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.setValueAtTime(4500, now);
    noiseFilter.frequency.exponentialRampToValueAtTime(420, now + duration);
    noiseFilter.Q.setValueAtTime(5.5, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.01, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.9, now + duration * 0.4);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(masterWhizGain);

    // 2. Shockwave Whip Crack (Sine Zip)
    const whipOsc = ctx.createOscillator();
    whipOsc.type = 'sine';
    whipOsc.frequency.setValueAtTime(3600, now);
    whipOsc.frequency.exponentialRampToValueAtTime(320, now + duration);

    const whipGain = ctx.createGain();
    whipGain.gain.setValueAtTime(0.01, now);
    whipGain.gain.linearRampToValueAtTime(0.4, now + duration * 0.35);
    whipGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    whipOsc.connect(whipGain);
    whipGain.connect(masterWhizGain);

    noiseSource.start(now);
    noiseSource.stop(now + duration + 0.01);
    whipOsc.start(now);
    whipOsc.stop(now + duration + 0.01);

    whipOsc.onended = () => {
      noiseSource.disconnect();
      noiseFilter.disconnect();
      noiseGain.disconnect();
      whipOsc.disconnect();
      whipGain.disconnect();
      if (stereoPanner) stereoPanner.disconnect();
      masterWhizGain.disconnect();
    };
  }

  // ==========================================
  // 5. FOOTSTEPS (Surface-Differentiated)
  // ==========================================
  public synthesizeFootstep(options: FootstepOptions = {}): void {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const surface = options.surface || 'concrete';
    const volume = options.volume ?? 1.0;
    
    // Slight pitch randomization (+/- 12%)
    const pitchJitter = 1.0 + (Math.random() * 0.24 - 0.12);

    const stepMasterGain = ctx.createGain();
    stepMasterGain.gain.setValueAtTime(volume * 0.75, now);

    const spatial = this.createSpatialPanner(options.position);
    stepMasterGain.connect(spatial.pannerNode);
    spatial.connectTo(this.sfxDestination);

    switch (surface) {
      case 'metal': {
        // Metallic Catwalk Footstep (Dual resonant ring + tap)
        const ringOsc1 = ctx.createOscillator();
        ringOsc1.type = 'sine';
        ringOsc1.frequency.setValueAtTime(490 * pitchJitter, now);

        const ringOsc2 = ctx.createOscillator();
        ringOsc2.type = 'sine';
        ringOsc2.frequency.setValueAtTime(1440 * pitchJitter, now);

        const ringGain = ctx.createGain();
        ringGain.gain.setValueAtTime(0.35, now);
        ringGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

        ringOsc1.connect(ringGain);
        ringOsc2.connect(ringGain);
        ringGain.connect(stepMasterGain);

        ringOsc1.start(now);
        ringOsc2.start(now);
        ringOsc1.stop(now + 0.095);
        ringOsc2.stop(now + 0.095);

        // Metal scuff noise
        this.playFootstepNoiseLayer(now, 1900 * pitchJitter, 4.0, 0.045, 0.45, stepMasterGain);
        break;
      }
      case 'gravel': {
        // Gritty Gravel / Dirt Footstep (Scattered grain pulses + soft thud)
        const thudOsc = ctx.createOscillator();
        thudOsc.type = 'sine';
        thudOsc.frequency.setValueAtTime(70 * pitchJitter, now);
        thudOsc.frequency.exponentialRampToValueAtTime(35, now + 0.045);

        const thudGain = ctx.createGain();
        thudGain.gain.setValueAtTime(0.4, now);
        thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

        thudOsc.connect(thudGain);
        thudGain.connect(stepMasterGain);
        thudOsc.start(now);
        thudOsc.stop(now + 0.055);

        // 3 Micro-grains for crunch
        for (let g = 0; g < 3; g++) {
          const grainTime = now + g * 0.009;
          this.playFootstepNoiseLayer(grainTime, (2400 + Math.random() * 800) * pitchJitter, 2.5, 0.025, 0.35, stepMasterGain);
        }
        break;
      }
      case 'wood': {
        // Hollow Wood Impact
        const woodOsc = ctx.createOscillator();
        woodOsc.type = 'triangle';
        woodOsc.frequency.setValueAtTime(145 * pitchJitter, now);
        woodOsc.frequency.exponentialRampToValueAtTime(55, now + 0.055);

        const woodGain = ctx.createGain();
        woodGain.gain.setValueAtTime(0.55, now);
        woodGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

        woodOsc.connect(woodGain);
        woodGain.connect(stepMasterGain);
        woodOsc.start(now);
        woodOsc.stop(now + 0.065);

        this.playFootstepNoiseLayer(now, 650 * pitchJitter, 2.0, 0.04, 0.25, stepMasterGain);
        break;
      }
      case 'concrete':
      default: {
        // Concrete Solid Impact + Shoe Scuff
        const impactOsc = ctx.createOscillator();
        impactOsc.type = 'sine';
        impactOsc.frequency.setValueAtTime(95 * pitchJitter, now);
        impactOsc.frequency.exponentialRampToValueAtTime(40, now + 0.035);

        const impactGain = ctx.createGain();
        impactGain.gain.setValueAtTime(0.65, now);
        impactGain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

        impactOsc.connect(impactGain);
        impactGain.connect(stepMasterGain);
        impactOsc.start(now);
        impactOsc.stop(now + 0.045);

        this.playFootstepNoiseLayer(now, 1200 * pitchJitter, 1.8, 0.038, 0.3, stepMasterGain);
        break;
      }
    }
  }

  private playFootstepNoiseLayer(time: number, freq: number, q: number, duration: number, gainLevel: number, dest: AudioNode): void {
    const ctx = this.ctx;
    const noise = ctx.createBufferSource();
    noise.buffer = this.pinkNoiseBuffer;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, time);
    filter.Q.setValueAtTime(q, time);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(gainLevel, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    noise.start(time);
    noise.stop(time + duration + 0.01);

    noise.onended = () => {
      noise.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  // ==========================================
  // 6. EXPLOSIONS & GRENADES (+ TINNITUS)
  // ==========================================
  public synthesizeExplosion(options: ExplosionOptions = {}): void {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const volume = options.volume ?? 1.0;
    const isIndoor = options.isIndoor || false;
    const causeTinnitus = options.causeTinnitus ?? ((options.distance !== undefined && options.distance < 12) || false);

    const expMasterGain = ctx.createGain();
    expMasterGain.gain.setValueAtTime(volume * 1.3, now);

    const spatial = this.createSpatialPanner(options.position);
    expMasterGain.connect(spatial.pannerNode);
    spatial.connectTo(this.sfxDestination);

    // 1. Massive Sub-Rumble Drop (65Hz -> 18Hz)
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(75, now);
    subOsc.frequency.exponentialRampToValueAtTime(18, now + 1.6);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(1.4, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.8);

    subOsc.connect(subGain);
    subGain.connect(expMasterGain);
    subOsc.start(now);
    subOsc.stop(now + 1.85);

    // 2. Distorted Blast Transient & Lowpass Sweep
    const blastNoise = ctx.createBufferSource();
    blastNoise.buffer = this.brownNoiseBuffer;
    blastNoise.loop = true;

    const blastFilter = ctx.createBiquadFilter();
    blastFilter.type = 'lowpass';
    blastFilter.frequency.setValueAtTime(8000, now);
    blastFilter.frequency.exponentialRampToValueAtTime(160, now + 0.7);

    const blastDistortion = ctx.createWaveShaper();
    blastDistortion.curve = this.explosionDistortionCurve as Float32Array<ArrayBuffer>;

    const blastGain = ctx.createGain();
    blastGain.gain.setValueAtTime(1.2, now);
    blastGain.gain.exponentialRampToValueAtTime(0.001, now + 1.4);

    blastNoise.connect(blastDistortion);
    blastDistortion.connect(blastFilter);
    blastFilter.connect(blastGain);
    blastGain.connect(expMasterGain);

    blastNoise.start(now);
    blastNoise.stop(now + 1.45);

    // 3. Debris Clatter Scatter (Delayed Micro-Pings & Shrapnel Clicks)
    const debrisCount = isIndoor ? 10 : 6;
    for (let d = 0; d < debrisCount; d++) {
      const debrisDelay = 0.15 + Math.random() * 0.65;
      const debrisTime = now + debrisDelay;
      this.playDebrisClick(debrisTime, expMasterGain);
    }

    // 4. Reverb Tail Send
    const reverb = isIndoor ? this.indoorReverbNode : this.outdoorReverbNode;
    if (reverb) {
      const reverbSend = ctx.createGain();
      reverbSend.gain.setValueAtTime(0.45, now);
      reverbSend.gain.exponentialRampToValueAtTime(0.001, now + (isIndoor ? 0.7 : 2.2));
      expMasterGain.connect(reverbSend);
      reverbSend.connect(reverb);
    }

    // 5. Ear-Ringing Tinnitus Trigger
    if (causeTinnitus) {
      this.triggerTinnitusEffect(3.8);
    }

    subOsc.onended = () => {
      subOsc.disconnect();
      subGain.disconnect();
      blastNoise.disconnect();
      blastDistortion.disconnect();
      blastFilter.disconnect();
      blastGain.disconnect();
      expMasterGain.disconnect();
    };
  }

  private playDebrisClick(time: number, dest: AudioNode): void {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(2200 + Math.random() * 2600, time);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.18 + Math.random() * 0.15, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.015);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + 0.02);

    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }

  /**
   * Triggers acute ear-ringing tinnitus tone (4000Hz pure tone)
   */
  public triggerTinnitusEffect(durationSeconds: number = 3.5): void {
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Stop existing tinnitus if active
    if (this.tinnitusOsc) {
      try {
        this.tinnitusOsc.stop(now);
        this.tinnitusOsc.disconnect();
      } catch (e) {}
    }

    this.tinnitusOsc = ctx.createOscillator();
    this.tinnitusOsc.type = 'sine';
    this.tinnitusOsc.frequency.setValueAtTime(4050, now);

    this.tinnitusGain = ctx.createGain();
    this.tinnitusGain.gain.setValueAtTime(0, now);
    this.tinnitusGain.gain.linearRampToValueAtTime(0.28, now + 0.04);
    this.tinnitusGain.gain.exponentialRampToValueAtTime(0.001, now + durationSeconds);

    this.tinnitusOsc.connect(this.tinnitusGain);
    this.tinnitusGain.connect(this.uiDestination);

    this.tinnitusOsc.start(now);
    this.tinnitusOsc.stop(now + durationSeconds + 0.05);

    this.tinnitusOsc.onended = () => {
      this.tinnitusOsc?.disconnect();
      this.tinnitusGain?.disconnect();
      this.tinnitusOsc = null;
      this.tinnitusGain = null;
    };
  }

  // ==========================================
  // 7. WEAPON HANDLING & RELOAD SFX
  // ==========================================
  public synthesizeReloadPart(part: ReloadSoundPart, volume: number = 1.0): void {
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const handlingGain = ctx.createGain();
    handlingGain.gain.setValueAtTime(volume * 0.85, now);
    handlingGain.connect(this.sfxDestination);

    switch (part) {
      case 'magOut': {
        // Plastic slide friction + latch release click
        this.playFootstepNoiseLayer(now, 1600, 2.5, 0.09, 0.22, handlingGain);

        const clickOsc = ctx.createOscillator();
        clickOsc.type = 'sine';
        clickOsc.frequency.setValueAtTime(1850, now + 0.03);
        clickOsc.frequency.exponentialRampToValueAtTime(600, now + 0.045);

        const clickGain = ctx.createGain();
        clickGain.gain.setValueAtTime(0.35, now + 0.03);
        clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

        clickOsc.connect(clickGain);
        clickGain.connect(handlingGain);
        clickOsc.start(now + 0.03);
        clickOsc.stop(now + 0.055);
        break;
      }
      case 'magIn': {
        // Solid mechanical insertion thump + latch snap
        const thumpOsc = ctx.createOscillator();
        thumpOsc.type = 'sine';
        thumpOsc.frequency.setValueAtTime(130, now);
        thumpOsc.frequency.exponentialRampToValueAtTime(50, now + 0.05);

        const thumpGain = ctx.createGain();
        thumpGain.gain.setValueAtTime(0.65, now);
        thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

        thumpOsc.connect(thumpGain);
        thumpGain.connect(handlingGain);
        thumpOsc.start(now);
        thumpOsc.stop(now + 0.06);

        // Double locking latch snap
        const snapOsc = ctx.createOscillator();
        snapOsc.type = 'triangle';
        snapOsc.frequency.setValueAtTime(2400, now + 0.012);
        snapOsc.frequency.exponentialRampToValueAtTime(800, now + 0.035);

        const snapGain = ctx.createGain();
        snapGain.gain.setValueAtTime(0.4, now + 0.012);
        snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

        snapOsc.connect(snapGain);
        snapGain.connect(handlingGain);
        snapOsc.start(now + 0.012);
        snapOsc.stop(now + 0.045);
        break;
      }
      case 'boltSlap': {
        // Heavy charging handle release snap & spring ping
        const boltOsc = ctx.createOscillator();
        boltOsc.type = 'sawtooth';
        boltOsc.frequency.setValueAtTime(1600, now);
        boltOsc.frequency.exponentialRampToValueAtTime(280, now + 0.055);

        const boltFilter = ctx.createBiquadFilter();
        boltFilter.type = 'bandpass';
        boltFilter.frequency.setValueAtTime(3200, now);
        boltFilter.Q.setValueAtTime(4.0, now);

        const boltGain = ctx.createGain();
        boltGain.gain.setValueAtTime(0.7, now);
        boltGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

        boltOsc.connect(boltFilter);
        boltFilter.connect(boltGain);
        boltGain.connect(handlingGain);
        boltOsc.start(now);
        boltOsc.stop(now + 0.065);
        break;
      }
      case 'dryFire': {
        // Light hollow metallic hammer click (no powder blast)
        const click1 = ctx.createOscillator();
        click1.type = 'sine';
        click1.frequency.setValueAtTime(1450, now);
        click1.frequency.exponentialRampToValueAtTime(300, now + 0.014);

        const click2 = ctx.createOscillator();
        click2.type = 'triangle';
        click2.frequency.setValueAtTime(2900, now);
        click2.frequency.exponentialRampToValueAtTime(900, now + 0.012);

        const dryGain = ctx.createGain();
        dryGain.gain.setValueAtTime(0.5, now);
        dryGain.gain.exponentialRampToValueAtTime(0.001, now + 0.018);

        click1.connect(dryGain);
        click2.connect(dryGain);
        dryGain.connect(handlingGain);

        click1.start(now);
        click2.start(now);
        click1.stop(now + 0.02);
        click2.stop(now + 0.02);
        break;
      }
      case 'adsIn':
      case 'adsOut': {
        // Tactical vest fabric rustle
        this.playFootstepNoiseLayer(now, 1400, 1.5, 0.075, 0.18, handlingGain);
        break;
      }
    }
  }

  // ==========================================
  // 8. LOW-HEALTH HEARTBEAT THUMP
  // ==========================================
  public playHeartbeatThump(intensity: number = 1.0): void {
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const hbMasterGain = ctx.createGain();
    hbMasterGain.gain.setValueAtTime(0.85 * intensity, now);
    hbMasterGain.connect(this.uiDestination);

    // Lub (First thump)
    this.playSingleHeartThump(now, 52, 0.11, 0.9, hbMasterGain);

    // Dub (Second thump, ~140ms later)
    this.playSingleHeartThump(now + 0.135, 46, 0.09, 0.65, hbMasterGain);
  }

  private playSingleHeartThump(time: number, baseFreq: number, duration: number, gainLevel: number, dest: AudioNode): void {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq * 1.5, time);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.7, time + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(gainLevel, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + duration + 0.01);

    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }

  public startHeartbeatLoop(bpm: number = 85): void {
    this.stopHeartbeatLoop();
    this.currentHeartbeatBpm = bpm;
    const intervalMs = (60 / bpm) * 1000;
    this.playHeartbeatThump();
    this.heartbeatInterval = window.setInterval(() => {
      this.playHeartbeatThump();
    }, intervalMs);
  }

  public updateHeartbeatBpm(bpm: number): void {
    if (Math.abs(this.currentHeartbeatBpm - bpm) > 4) {
      this.startHeartbeatLoop(bpm);
    }
  }

  public stopHeartbeatLoop(): void {
    if (this.heartbeatInterval !== null) {
      window.clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }
}
