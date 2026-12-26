import { describe, expect, it } from 'vitest';
import { detectSwing } from '@audio/swing';

function clickTrack(swingRatio: number, beats = 12, bpm = 120) {
  const sampleRate = 44100;
  const beatSeconds = 60 / bpm;
  const duration = beatSeconds * beats + 0.4;
  const samples = new Float32Array(Math.ceil(duration * sampleRate));
  const addClick = (time: number, amplitude: number) => {
    const start = Math.round(time * sampleRate);
    const length = Math.round(0.035 * sampleRate);
    for (let i = 0; i < length && start + i < samples.length; i += 1) {
      const local = i / sampleRate;
      const envelope = Math.exp(-local * 90) * Math.min(1, local / 0.0007);
      samples[start + i] +=
        Math.sin(2 * Math.PI * 1150 * local) * envelope * amplitude;
    }
  };
  for (let beat = 0; beat < beats; beat += 1) {
    addClick(beat * beatSeconds, 0.8);
    addClick((beat + swingRatio) * beatSeconds, 0.55);
  }
  return {
    sampleRate,
    numberOfChannels: 1,
    length: samples.length,
    duration,
    getChannelData: () => samples,
  };
}

describe('swing detection', () => {
  it('reports near-zero swing for straight eighth notes', () => {
    const result = detectSwing(clickTrack(0.5), 120, 0);
    expect(result).not.toBeNull();
    expect(result?.swing).toBeLessThan(12);
    expect(result?.confidence).toBeGreaterThan(0.3);
  });

  it('detects a swung eighth-note cluster', () => {
    const result = detectSwing(clickTrack(0.65), 120, 0);
    expect(result).not.toBeNull();
    expect(result?.swing).toBeGreaterThan(45);
    expect(result?.swing).toBeLessThan(75);
    expect(result?.confidence).toBeGreaterThan(0.3);
  });

  it('returns no estimate for silence', () => {
    const silent = clickTrack(0.5, 0);
    expect(detectSwing(silent, 120, 0)).toBeNull();
  });
});
