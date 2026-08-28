/**
 * Procedural Convolution Reverb Impulse Response Generator
 * Synthesizes photorealistic acoustic environments (Indoor Room vs Outdoor Open Field)
 * entirely in memory without requiring external audio files.
 */

/**
 * Generates an Indoor Acoustic Profile Impulse Response:
 * - Shorter duration (approx 0.45s)
 * - Dense early reflections (walls, ceiling, floor)
 * - Moderate decay rate with high frequency absorption
 */
export function generateIndoorImpulseResponse(ctx: BaseAudioContext): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const duration = 0.45; // 450ms RT60
  const length = Math.floor(sampleRate * duration);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  const leftChannel = buffer.getChannelData(0);
  const rightChannel = buffer.getChannelData(1);

  // Early reflection tap delays in seconds
  const earlyTaps = [
    { delay: 0.007, gain: 0.85, pan: -0.3 },
    { delay: 0.013, gain: 0.70, pan: 0.4 },
    { delay: 0.021, gain: 0.55, pan: -0.6 },
    { delay: 0.032, gain: 0.42, pan: 0.5 },
    { delay: 0.048, gain: 0.32, pan: -0.2 },
    { delay: 0.065, gain: 0.22, pan: 0.3 }
  ];

  // Set early reflections
  for (const tap of earlyTaps) {
    const idx = Math.floor(tap.delay * sampleRate);
    if (idx < length) {
      const leftGain = tap.gain * (1 - tap.pan) * 0.5;
      const rightGain = tap.gain * (1 + tap.pan) * 0.5;
      leftChannel[idx] += leftGain;
      rightChannel[idx] += rightGain;
    }
  }

  // Generate dense diffuse decay tail with room acoustic absorption
  const decayRate = 8.5; // decay exponent
  let prevL = 0;
  let prevR = 0;

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const envelope = Math.exp(-decayRate * t);
    
    // Raw noise
    const rawNoiseL = (Math.random() * 2 - 1);
    const rawNoiseR = (Math.random() * 2 - 1);

    // Simple one-pole lowpass filter for wall material absorption (dampening highs over time)
    const damping = Math.min(0.85, 0.2 + t * 1.5);
    prevL = prevL * damping + rawNoiseL * (1 - damping);
    prevR = prevR * damping + rawNoiseR * (1 - damping);

    leftChannel[i] += prevL * envelope * 0.45;
    rightChannel[i] += prevR * envelope * 0.45;
  }

  return buffer;
}

/**
 * Generates an Outdoor Acoustic Profile Impulse Response:
 * - Longer duration (approx 1.8s)
 * - Slapback reflections from distant structures / terrain
 * - Wide diffuse tail with atmospheric air absorption
 */
export function generateOutdoorImpulseResponse(ctx: BaseAudioContext): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const duration = 1.75; // 1.75s RT60
  const length = Math.floor(sampleRate * duration);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  const leftChannel = buffer.getChannelData(0);
  const rightChannel = buffer.getChannelData(1);

  // Slapback distant echoes (distant buildings, hills, canyon walls)
  const slapbackTaps = [
    { delay: 0.085, gain: 0.65, pan: -0.7 },
    { delay: 0.120, gain: 0.50, pan: 0.8 },
    { delay: 0.165, gain: 0.38, pan: -0.4 },
    { delay: 0.230, gain: 0.25, pan: 0.6 },
    { delay: 0.310, gain: 0.18, pan: -0.5 },
  ];

  for (const tap of slapbackTaps) {
    const idx = Math.floor(tap.delay * sampleRate);
    if (idx < length) {
      // Add a small cluster around each tap for diffusion
      for (let c = -4; c <= 4; c++) {
        const cIdx = idx + c;
        if (cIdx >= 0 && cIdx < length) {
          const clusterFactor = Math.exp(-Math.abs(c) * 0.5);
          leftChannel[cIdx] += tap.gain * clusterFactor * (1 - tap.pan) * 0.35;
          rightChannel[cIdx] += tap.gain * clusterFactor * (1 + tap.pan) * 0.35;
        }
      }
    }
  }

  // Diffuse long outdoor tail with atmospheric high-frequency rolloff
  const decayRate = 3.2; // Slower decay in open field
  let prevL = 0;
  let prevR = 0;

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const envelope = Math.exp(-decayRate * t);
    
    // Slight pre-delay before full diffuse tail builds
    const diffuseOnset = Math.min(1.0, t / 0.05);

    const rawNoiseL = (Math.random() * 2 - 1);
    const rawNoiseR = (Math.random() * 2 - 1);

    // Atmospheric high-frequency attenuation over distance/time
    const airDamping = Math.min(0.92, 0.45 + t * 0.8);
    prevL = prevL * airDamping + rawNoiseL * (1 - airDamping);
    prevR = prevR * airDamping + rawNoiseR * (1 - airDamping);

    leftChannel[i] += prevL * envelope * diffuseOnset * 0.32;
    rightChannel[i] += prevR * envelope * diffuseOnset * 0.32;
  }

  return buffer;
}
