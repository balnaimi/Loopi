import { describe, expect, it } from 'vitest';
import { computePeaks, peakRangeForSamples } from '@audio/peaks';

describe('waveform peaks', () => {
  const channels = [
    new Float32Array([0.5, -0.5, 0.25, 0.75]),
    new Float32Array([-0.25, 0.25, -0.125, 0.125]),
  ];

  it('builds min/max blocks across all channels', () => {
    const peaks = computePeaks(channels, 2);
    expect(peaks.blockSize).toBe(2);
    expect(peaks.frames).toBe(2);
    expect(Array.from(peaks.min)).toEqual([-0.5, -0.125]);
    expect(Array.from(peaks.max)).toEqual([0.5, 0.75]);
  });

  it('aggregates blocks for large ranges and raw samples for small ranges', () => {
    const peaks = computePeaks(channels, 2);
    expect(peakRangeForSamples(peaks, channels, 0, 2)).toEqual({ min: -0.5, max: 0.5 });
    expect(peakRangeForSamples(peaks, channels, 0, 4)).toEqual({ min: -0.5, max: 0.75 });
    expect(peakRangeForSamples(peaks, channels, 0, 1)).toEqual({ min: -0.25, max: 0.5 });
    expect(peakRangeForSamples(peaks, channels, 3, 4)).toEqual({ min: 0.125, max: 0.75 });
  });

  it('handles empty audio', () => {
    const peaks = computePeaks([new Float32Array()], 4);
    expect(peaks.frames).toBe(0);
    expect(peakRangeForSamples(peaks, [new Float32Array()], 0, 4)).toEqual({ min: 0, max: 0 });
  });
});
