import { describe, expect, it } from 'vitest';
import { buildTransientSlices } from '@shared/transientSlice';

describe('transient slicing', () => {
  it('creates consecutive slices from transient boundaries', () => {
    const plan = buildTransientSlices(
      { start: 0, end: 4 },
      [2, 0.5, 1, 1.01, 3.99],
      { minimumDuration: 0.2 },
    );
    expect(plan.boundaries).toEqual([0.5, 1, 2]);
    expect(plan.slices).toEqual([
      { index: 0, start: 0, end: 0.5 },
      { index: 1, start: 0.5, end: 1 },
      { index: 2, start: 1, end: 2 },
      { index: 3, start: 2, end: 4 },
    ]);
    expect(plan.truncated).toBe(false);
  });

  it('ignores markers that leave a too-short slice at an edge', () => {
    const plan = buildTransientSlices(
      { start: 0, end: 2 },
      [0.01, 0.5, 1.99],
      { minimumDuration: 0.2 },
    );
    expect(plan.boundaries).toEqual([0.5]);
    expect(plan.slices).toEqual([
      { index: 0, start: 0, end: 0.5 },
      { index: 1, start: 0.5, end: 2 },
    ]);
  });

  it('limits the number of displayed slices and reports truncation', () => {
    const plan = buildTransientSlices(
      { start: 0, end: 5 },
      [1, 2, 3, 4],
      { minimumDuration: 0.1, limit: 2 },
    );
    expect(plan.slices).toHaveLength(2);
    expect(plan.totalSlices).toBe(5);
    expect(plan.truncated).toBe(true);
  });

  it('returns no slices for a region too short to split', () => {
    expect(
      buildTransientSlices({ start: 0, end: 0.02 }, [0.01], {
        minimumDuration: 0.05,
      }),
    ).toEqual({ boundaries: [], slices: [], totalSlices: 0, truncated: false });
  });
});
