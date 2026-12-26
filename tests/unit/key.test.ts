import { describe, expect, it } from 'vitest';
import { detectKey } from '@audio/key';

function chordBuffer(frequencies: number[], seconds = 2, sampleRate = 44100) {
  const length = Math.round(seconds * sampleRate);
  const samples = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const time = index / sampleRate;
    let value = 0;
    for (const frequency of frequencies) {
      value += Math.sin(2 * Math.PI * frequency * time);
    }
    samples[index] = frequencies.length > 0 ? (value / frequencies.length) * 0.4 : 0;
  }
  return {
    sampleRate,
    numberOfChannels: 1,
    length,
    duration: seconds,
    getChannelData: () => samples,
  };
}

describe('key detection', () => {
  it('detects a clear C major triad', () => {
    const result = detectKey(
      chordBuffer([261.63, 329.63, 392.0, 523.25]),
    );
    expect(result?.key).toBe('C major');
    expect(result?.confidence).toBeGreaterThan(0.1);
  });

  it('detects a clear A minor triad', () => {
    const result = detectKey(chordBuffer([220.0, 261.63, 329.63, 440.0]));
    expect(result?.key).toBe('A minor');
    expect(result?.correlation).toBeGreaterThan(0.3);
  });

  it('returns no estimate for silence', () => {
    const silent = chordBuffer([], 1);
    expect(detectKey(silent)).toBeNull();
  });
});
