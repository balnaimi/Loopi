import { describe, expect, it } from 'vitest';
import { buildAutoSlicePlan } from '@shared/autoSlice';
import { MAX_AUTO_SLICES } from '@shared/constants';

describe('auto-slice planner', () => {
  const source = { duration: 8, bpm: 120, gridOffset: 0 };

  it('creates consecutive one-bar slices across a four-bar source', () => {
    const plan = buildAutoSlicePlan(source, 1);
    expect(plan.fitCount).toBe(4);
    expect(plan.truncated).toBe(false);
    expect(plan.candidates.map((candidate) => candidate.start)).toEqual([0, 2, 4, 6]);
    expect(plan.candidates.map((candidate) => candidate.end)).toEqual([2, 4, 6, 8]);
    expect(plan.candidates.map((candidate) => [candidate.barStart, candidate.barEnd])).toEqual([
      [1, 1],
      [2, 2],
      [3, 3],
      [4, 4],
    ]);
    expect(plan.remainderSeconds).toBe(0);
  });

  it('groups bars and reports when too few bars fit', () => {
    expect(buildAutoSlicePlan(source, 2).candidates).toHaveLength(2);
    expect(buildAutoSlicePlan(source, 2).candidates[1]?.barStart).toBe(3);
    expect(buildAutoSlicePlan(source, 4).candidates).toHaveLength(1);
    const tooLong = buildAutoSlicePlan(source, 8);
    expect(tooLong.fitCount).toBe(0);
    expect(tooLong.candidates).toEqual([]);
  });

  it('starts at the grid offset and ignores a partial trailing bar', () => {
    const plan = buildAutoSlicePlan({ duration: 9, bpm: 120, gridOffset: 0.5 }, 2);
    expect(plan.fitCount).toBe(2);
    expect(plan.candidates[0]?.start).toBeCloseTo(0.5, 10);
    expect(plan.candidates[0]?.end).toBeCloseTo(4.5, 10);
    expect(plan.candidates[1]?.start).toBeCloseTo(4.5, 10);
    expect(plan.candidates[1]?.end).toBeCloseTo(8.5, 10);
    expect(plan.remainderSeconds).toBeCloseTo(0.5, 10);
  });

  it('handles tempo and count limits', () => {
    const sourceAt100 = buildAutoSlicePlan({ duration: 9.6, bpm: 100, gridOffset: 0 }, 1);
    expect(sourceAt100.fitCount).toBe(4);
    expect(sourceAt100.sliceSeconds).toBeCloseTo(2.4, 10);

    const many = buildAutoSlicePlan({ duration: 1000, bpm: 120, gridOffset: 0 }, 1);
    expect(many.fitCount).toBeGreaterThan(MAX_AUTO_SLICES);
    expect(many.truncated).toBe(true);
    expect(many.candidates).toHaveLength(MAX_AUTO_SLICES);
    expect(many.remainderSeconds).toBe(0);

    const short = buildAutoSlicePlan({ duration: 1, bpm: 120, gridOffset: 0 }, 1);
    expect(short.fitCount).toBe(0);
    expect(short.candidates).toEqual([]);
  });

  it('fits slices inside a trim window and advances bar numbers', () => {
    const plan = buildAutoSlicePlan(
      { duration: 10, bpm: 120, gridOffset: 1, trimStart: 3, trimEnd: 9 },
      1,
    );
    expect(plan.fitCount).toBe(3);
    expect(plan.candidates.map((candidate) => candidate.start)).toEqual([3, 5, 7]);
    expect(plan.candidates.map((candidate) => candidate.end)).toEqual([5, 7, 9]);
    expect(plan.candidates.map((candidate) => candidate.barStart)).toEqual([2, 3, 4]);
    expect(plan.remainderSeconds).toBe(0);
    const meterPlan = buildAutoSlicePlan(
      { duration: 9, bpm: 120, gridOffset: 0, trimStart: 0, trimEnd: 9 },
      1,
      undefined,
      '6/8',
    );
    expect(meterPlan.fitCount).toBe(6);
    expect(meterPlan.sliceSeconds).toBeCloseTo(1.5, 10);
    expect(buildAutoSlicePlan({ duration: 8, bpm: 120, gridOffset: 0, trimStart: 0, trimEnd: 8 }, 1, undefined, '3/4').fitCount).toBe(5);
  });

  it('returns an empty plan for invalid input', () => {
    expect(buildAutoSlicePlan({ duration: 8, bpm: 0, gridOffset: 0 }, 1).candidates).toEqual([]);
    expect(buildAutoSlicePlan({ duration: 0, bpm: 120, gridOffset: 0 }, 1).candidates).toEqual([]);
    expect(buildAutoSlicePlan(source, 0).barsPerLoop).toBe(1);
  });
});
