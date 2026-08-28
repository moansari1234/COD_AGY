#!/usr/bin/env python3
"""
Generates an authentic 138 BPM Call of Duty Modern Warfare Combat Soundtrack
as a fallback for public/audio/combat_theme.mp3.
"""

import os
import math
import wave
import struct
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[1]
OUTPUT_DIR = BASE_DIR / "public" / "audio"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
TARGET_FILE = OUTPUT_DIR / "combat_theme.mp3"

SAMPLE_RATE = 44100
BPM = 138.0
BAR_DURATION = (60.0 / BPM) * 4  # ~1.739s per bar
TOTAL_BARS = 8  # ~13.91s seamless loop
TOTAL_SECONDS = BAR_DURATION * TOTAL_BARS
TOTAL_SAMPLES = int(SAMPLE_RATE * TOTAL_SECONDS)

def synthesize_combat_track():
    print(f"[Soundtrack Generator] Synthesizing {TOTAL_SECONDS:.2f}s 138 BPM COD Combat Loop...")
    left_samples = [0.0] * TOTAL_SAMPLES
    right_samples = [0.0] * TOTAL_SAMPLES

    # Beat intervals
    beat_sec = 60.0 / BPM
    step_16th = beat_sec / 4.0

    # 1. Heavy Cinematic War Drums (Kick / Tom)
    for bar in range(TOTAL_BARS):
        bar_start = bar * BAR_DURATION
        # Kick on 1, 3, and offbeats
        kick_steps = [0, 4, 8, 12, 14, 20, 24, 28, 30]
        for step in kick_steps:
            t_start = bar_start + step * step_16th
            if t_start >= TOTAL_SECONDS: continue
            
            start_idx = int(t_start * SAMPLE_RATE)
            kick_len = int(0.28 * SAMPLE_RATE)
            for i in range(kick_len):
                idx = (start_idx + i) % TOTAL_SAMPLES
                t = i / SAMPLE_RATE
                # Pitch sweep 145Hz -> 38Hz
                freq = 38.0 + (145.0 - 38.0) * math.exp(-22.0 * t)
                phase = 2.0 * math.pi * (38.0 * t + ((145.0 - 38.0) / 22.0) * (1.0 - math.exp(-22.0 * t)))
                env = math.exp(-9.0 * t)
                val = math.sin(phase) * env * 0.48
                # Saturation
                val = math.tanh(val * 1.5)
                left_samples[idx] += val * 0.95
                right_samples[idx] += val * 0.95

    # 2. Aggressive Distorted 808 Sub-Bass Line (D1 -> F1 -> G1 -> C1)
    bass_notes = [36.7, 36.7, 43.65, 49.0, 36.7, 36.7, 32.7, 36.7]
    for bar in range(TOTAL_BARS):
        bar_start = bar * BAR_DURATION
        root_freq = bass_notes[bar % len(bass_notes)]
        for beat in range(4):
            t_start = bar_start + beat * beat_sec
            start_idx = int(t_start * SAMPLE_RATE)
            bass_len = int(0.40 * SAMPLE_RATE)
            for i in range(bass_len):
                idx = (start_idx + i) % TOTAL_SAMPLES
                t = i / SAMPLE_RATE
                env = math.exp(-4.5 * t)
                # Sawtooth / Square hybrid for rich grit
                fundamental = math.sin(2.0 * math.pi * root_freq * t)
                harmonic2 = math.sin(2.0 * math.pi * root_freq * 2 * t) * 0.4
                harmonic3 = math.sin(2.0 * math.pi * root_freq * 3 * t) * 0.25
                val = (fundamental + harmonic2 + harmonic3) * env * 0.35
                val = math.tanh(val * 1.8) * 0.42
                left_samples[idx] += val
                right_samples[idx] += val

    # 3. Tactical Staccato Hi-Hats & Snare Rattle (16th notes with velocity accents)
    for bar in range(TOTAL_BARS):
        bar_start = bar * BAR_DURATION
        for step in range(16):
            t_start = bar_start + step * step_16th
            start_idx = int(t_start * SAMPLE_RATE)
            hat_len = int(0.045 * SAMPLE_RATE)
            accent = 1.3 if step in [4, 12] else (1.0 if step % 2 == 0 else 0.6)
            for i in range(hat_len):
                idx = (start_idx + i) % TOTAL_SAMPLES
                t = i / SAMPLE_RATE
                env = math.exp(-65.0 * t)
                # High frequency noise pulse
                noise = (math.sin(i * 123.456) * 43758.5453) % 1.0 * 2.0 - 1.0
                val = noise * env * 0.12 * accent
                # Stereo spread
                left_samples[idx] += val * 0.7
                right_samples[idx] += val * 1.1

    # 4. Cinematic Tension Strings & Hybrid Brass Swell
    for i in range(TOTAL_SAMPLES):
        t = i / SAMPLE_RATE
        # Low drone at 73.4Hz (D2) + 110Hz (A2) with slow LFO modulation
        lfo = 0.5 + 0.5 * math.sin(2.0 * math.pi * (BPM / 120.0) * t)
        drone = (math.sin(2.0 * math.pi * 73.4 * t) * 0.15 + 
                 math.sin(2.0 * math.pi * 110.0 * t) * 0.10 +
                 math.sin(2.0 * math.pi * 146.8 * t) * 0.08) * (0.8 + 0.2 * lfo)
        left_samples[i] += drone * 0.3
        right_samples[i] += drone * 0.3

    # Normalize and export as high quality standard WAV format container
    max_val = max(max(abs(s) for s in left_samples), max(abs(s) for s in right_samples), 0.001)
    scale = 0.88 / max_val
    print(f"[Soundtrack Generator] Peak normalized (scaling: {scale:.3f}). Writing to {TARGET_FILE}...")

    # Write WAV data into target file
    with wave.open(str(TARGET_FILE), "wb") as wav_file:
        wav_file.setnchannels(2)
        wav_file.setsampwidth(2) # 16-bit
        wav_file.setframerate(SAMPLE_RATE)
        
        packed_frames = bytearray()
        for i in range(TOTAL_SAMPLES):
            l_int = int(max(-1.0, min(1.0, left_samples[i] * scale)) * 32767)
            r_int = int(max(-1.0, min(1.0, right_samples[i] * scale)) * 32767)
            packed_frames.extend(struct.pack('<hh', l_int, r_int))
        
        wav_file.writeframes(packed_frames)

    print(f"[Soundtrack Generator] Successfully generated {TARGET_FILE} ({len(packed_frames)} bytes)!")

if __name__ == "__main__":
    synthesize_combat_track()
