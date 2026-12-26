import { MAX_AUTO_SLICES, MIN_LOOP_SECONDS } from './constants';
import type { Region } from './types';
import { clamp } from './util';

export interface TransientSlice {
  index: number;
  start: number;
  end: number;
}

export interface TransientSlicePlan {
  boundaries: number[];
  slices: TransientSlice[];
  /** Number of slices before the display limit was applied. */
  totalSlices: number;
  truncated: boolean;
}

export interface TransientSliceOptions {
  minimumDuration?: number;
  limit?: number;
}

/**
 * Turn detected transient times into consecutive slices covering a loop
 * region. Markers too close to an edge or to each other are ignored so every
 * resulting slice is still a usable loop.
 */
export function buildTransientSlices(
  region: Region,
  transientTimes: number[],
  options: TransientSliceOptions = {},
): TransientSlicePlan {
  const start = clamp(region.start, 0, Math.max(region.start, region.end));
  const end = Math.max(start, region.end);
  const minimumDuration = Math.max(
    MIN_LOOP_SECONDS,
    options.minimumDuration ?? MIN_LOOP_SECONDS,
  );
  const limit = Math.max(1, Math.floor(options.limit ?? MAX_AUTO_SLICES));
  if (end - start <= minimumDuration) {
    return { boundaries: [], slices: [], totalSlices: 0, truncated: false };
  }
  const sorted = transientTimes
    .filter((time) => Number.isFinite(time) && time > start && time < end)
    .sort((a, b) => a - b);
  const boundaries: number[] = [];
  let previous = start;
  for (const time of sorted) {
    if (time - previous < minimumDuration) continue;
    if (end - time < minimumDuration) continue;
    if (time - previous < 1e-6) continue;
    boundaries.push(time);
    previous = time;
  }
  const totalSlices = boundaries.length + 1;
  const shownBoundaryCount = Math.min(boundaries.length, limit - 1);
  const shownBoundaries = boundaries.slice(0, shownBoundaryCount);
  const slices: TransientSlice[] = [];
  let sliceStart = start;
  for (const boundary of shownBoundaries) {
    slices.push({ index: slices.length, start: sliceStart, end: boundary });
    sliceStart = boundary;
  }
  slices.push({ index: slices.length, start: sliceStart, end });
  return {
    boundaries: shownBoundaries,
    slices,
    totalSlices,
    truncated: totalSlices > slices.length,
  };
}
