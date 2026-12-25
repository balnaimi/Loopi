import { describe, expect, it } from 'vitest';
import { stretchLoop } from '@audio/wsola';

function sine(frequency: number, seconds: number, sampleRate: number): Float32Array {
  const samples = new Float32Array(Math.round(seconds * sampleRate));
  for (let i = 0; i < samples.length; i += 1) {
    samples[i] = Math.sin((2 * Math.PI * frequency * i) / sampleRate) * 0.8;
  }
  return samples;
}

function rms(samples: Float32Array): number {
  let sum = 0;
  for (const value of samples) sum += value * value;
  return Math.sqrt(sum / samples.length);
}

describe('stretchLoop', () => {
  it('returns a copy at the same length', async () => {
    const input = sine(440, 1, 44100);
    const result = await stretchLoop([input], input.length, 44100, { yieldMs: 1000 });
    expect(result.channels[0].length).toBe(input.length);
    expect(result.channels[0]).toEqual(input);
  });

  it('produces the requested duration without NaNs', async () => {
    const input = sine(440, 2, 44100);
    const target = 3.2 * 44100;
    const result = await stretchLoop([input], target, 44100, { yieldMs: 1000 });
    const channel = result.channels[0];
    expect(channel.length).toBe(Math.round(target));
    expect(channel.some(Number.isNaN)).toBe(false);
    const frame = rms(channel.subarray(20000, channel.length - 20000));
    expect(frame).toBeGreaterThan(0.4);
    expect(frame).toBeLessThan(1.0);
  });

  it('keeps loop boundaries at full level', async () => {
    const input = sine(220, 1.5, 44100);
    const target = 2.5 * 44100;
    const result = await stretchLoop([input], target, 44100, { yieldMs: 1000 });
    const channel = result.channels[0];
    const head = rms(channel.subarray(0, 4096));
    const tail = rms(channel.subarray(channel.length - 4096));
    expect(head).toBeGreaterThan(0.35);
    expect(tail).toBeGreaterThan(0.35);
  });

  it('scales rhythmic pulse spacing with target length', async () => {
    const sampleRate = 44100;
    const input = new Float32Array(sampleRate * 2);
    for (let time = 0; time < 2; time += 0.5) {
      const start = Math.round(time * sampleRate);
      for (let i = 0; i < 80; i += 1) {
        input[start + i] = Math.sin((2 * Math.PI * 1400 * i) / sampleRate) * Math.exp(-i / 20);
      }
    }
    const target = sampleRate * 3;
    const { channels } = await stretchLoop([input], target, sampleRate, { yieldMs: 1000 });
    const channel = channels[0];
    const peaks: number[] = [];
    let i = 0;
    while (i < channel.length) {
      if (Math.abs(channel[i]) > 0.45) {
        peaks.push(i / sampleRate);
        while (i < channel.length && Math.abs(channel[i]) > 0.3) i += 1;
        i += Math.round(sampleRate * 0.1);
      } else {
        i += 1;
      }
    }
    expect(peaks.length).toBeGreaterThanOrEqual(4);
    for (let p = 1; p < Math.min(peaks.length, 4); p += 1) {
      expect(peaks[p] - peaks[p - 1]).toBeGreaterThan(0.62);
      expect(peaks[p] - peaks[p - 1]).toBeLessThan(0.9);
    }
  });
});
