import { describe, expect, it } from 'vitest';
import { bpmFromTaps, recordTap } from '@/utils/tapTempo';

describe('tap tempo', () => {
  it('starts a fresh measurement after a long pause', () => {
    expect(recordTap([1000], 3500)).toEqual([3500]);
    expect(recordTap([1000, 1500], 2000)).toEqual([1000, 1500, 2000]);
  });

  it('keeps only the most recent taps', () => {
    let taps: number[] = [];
    for (let index = 0; index < 10; index += 1) {
      taps = recordTap(taps, index * 500);
    }
    expect(taps).toEqual([1000, 1500, 2000, 2500, 3000, 3500, 4000, 4500]);
  });

  it('derives BPM from the median interval of the latest taps', () => {
    expect(bpmFromTaps([0, 500, 1000, 1750])).toBeCloseTo(120);
    expect(bpmFromTaps([0, 1000, 2000])).toBeCloseTo(60);
    expect(bpmFromTaps([1000])).toBeNull();
  });
});
