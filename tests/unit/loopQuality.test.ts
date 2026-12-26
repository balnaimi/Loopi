import { describe, expect, it } from 'vitest';
import type { AudioBufferLike } from '@audio/bpm';
import {
  analyzeLoopHealth,
  LOOP_DC_OFFSET_LIMIT,
  nearestZeroCrossing,
  snapRegionToZeroCrossings,
} from '@audio/loopQuality';

function makeBuffer(samples: Float32Array, sampleRate = 1000): AudioBufferLike {
  return {
    sampleRate,
    numberOfChannels: 1,
    length: samples.length,
    duration: samples.length / sampleRate,
    getChannelData: () => samples,
  };
}

function sine(
  seconds: number,
  amplitude: number,
  frequency = 1,
  sampleRate = 1000,
): AudioBufferLike {
  const samples = new Float32Array(Math.round(seconds * sampleRate));
  for (let index = 0; index < samples.length; index += 1) {
    samples[index] =
      Math.sin((2 * Math.PI * frequency * index) / sampleRate) * amplitude;
  }
  return makeBuffer(samples, sampleRate);
}

describe('loop health', () => {
  it('reports a clean zero-crossing loop without issues', () => {
    const buffer = sine(1, 0.5);
    const health = analyzeLoopHealth(buffer, { start: 0, end: buffer.duration });
    expect(health.issues).toEqual([]);
    expect(health.peak).toBeLessThanOrEqual(0.5);
    expect(health.dcOffset).toBeLessThan(0.01);
  });

  it('detects clipping and DC offset', () => {
    const clipped = analyzeLoopHealth(sine(1, 1.2), { start: 0, end: 1 });
    expect(clipped.issues).toContain('clipping');

    const plateau = new Float32Array(1000).fill(0.2);
    for (let index = 100; index < 106; index += 1) plateau[index] = 1;
    expect(
      analyzeLoopHealth(makeBuffer(plateau), { start: 0, end: 1 }).issues,
    ).toContain('clipping');

    const isolatedPeak = new Float32Array(1000);
    isolatedPeak[500] = 1;
    expect(
      analyzeLoopHealth(makeBuffer(isolatedPeak), { start: 0, end: 1 }).issues,
    ).not.toContain('clipping');

    const offset = new Float32Array(1000).fill(0.2);
    const dc = analyzeLoopHealth(makeBuffer(offset), { start: 0, end: 1 });
    expect(dc.issues).toContain('dc-offset');
    expect(dc.dcOffset).toBeCloseTo(0.2, 2);
    expect(LOOP_DC_OFFSET_LIMIT).toBeGreaterThan(0);
  });

  it('detects a loop-wrap edge step', () => {
    const samples = new Float32Array(1000);
    samples[0] = -0.1;
    samples[samples.length - 1] = 0.1;
    const health = analyzeLoopHealth(makeBuffer(samples), {
      start: 0,
      end: samples.length / 1000,
    });
    expect(health.issues).toContain('edge-pop');
    expect(health.edgeStep).toBeCloseTo(0.2, 2);
  });

  it('moves to the nearest zero crossing and can snap a region', () => {
    const buffer = makeBuffer(Float32Array.from([-1, 1, -1, 1, -1, 1, -1, 1, -1, 1]));
    const crossing = nearestZeroCrossing(buffer, 0.0006, 0.005);
    expect(crossing).toBeCloseTo(0.0005, 4);

    const snapped = snapRegionToZeroCrossings(
      buffer,
      { start: 0.001, end: 0.009 },
      { searchSeconds: 0.005 },
    );
    expect(snapped.start).toBeCloseTo(0.0005, 4);
    expect(snapped.end).toBeCloseTo(0.0085, 4);
  });
});
