import { MAX_AUTO_SLICES } from './constants';
import { barDuration } from './grid';
import type { Source } from './types';

const TIME_EPSILON = 1e-6;
const TRAILING_EPSILON = 0.005;

export interface AutoSliceCandidate {
  /** Zero-based position in the generated plan. */
  index: number;
  start: number;
  end: number;
  /** One-based bar numbers relative to the source grid offset. */
  barStart: number;
  barEnd: number;
}

export interface AutoSlicePlan {
  barsPerLoop: number;
  sliceSeconds: number;
  /** Total number of complete slices that fit, before the display limit. */
  fitCount: number;
  candidates: AutoSliceCandidate[];
  /** Audio after the last complete slice, when the full plan is shown. */
  remainderSeconds: number;
  truncated: boolean;
}

/**
 * Build consecutive, bar-aligned loop slices across a source. The source's
 * grid offset is the first beat of bar 1, so slices follow the same origin as
 * the snap grid in Loop Lab.
 */
export function buildAutoSlicePlan(
  source: Pick<Source, 'duration' | 'bpm' | 'gridOffset'>,
  barsPerLoop: number,
  limit = MAX_AUTO_SLICES,
): AutoSlicePlan {
  const bars =
    Number.isFinite(barsPerLoop) && barsPerLoop > 0
      ? Math.max(1, Math.floor(barsPerLoop))
      : 1;
  const duration = Number.isFinite(source.duration) ? Math.max(0, source.duration) : 0;
  const bpm = Number.isFinite(source.bpm) && source.bpm > 0 ? source.bpm : 0;
  const gridOffset = Number.isFinite(source.gridOffset)
    ? Math.min(duration, Math.max(0, source.gridOffset))
    : 0;
  const safeLimit = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 0;
  const sliceSeconds = bpm > 0 ? barDuration(bpm) * bars : 0;
  const emptyPlan: AutoSlicePlan = {
    barsPerLoop: bars,
    sliceSeconds,
    fitCount: 0,
    candidates: [],
    remainderSeconds: 0,
    truncated: false,
  };
  if (sliceSeconds <= 0 || duration <= gridOffset + TIME_EPSILON) {
    return emptyPlan;
  }

  const fitCount = Math.max(
    0,
    Math.floor((duration - gridOffset + TIME_EPSILON) / sliceSeconds),
  );
  if (fitCount === 0) {
    return emptyPlan;
  }

  const shownCount = Math.min(fitCount, safeLimit);
  const candidates: AutoSliceCandidate[] = [];
  for (let index = 0; index < shownCount; index += 1) {
    const start = gridOffset + index * sliceSeconds;
    const end = Math.min(duration, start + sliceSeconds);
    if (end - start <= TIME_EPSILON) break;
    candidates.push({
      index,
      start,
      end,
      barStart: index * bars + 1,
      barEnd: (index + 1) * bars,
    });
  }

  const truncated = fitCount > candidates.length;
  const endOfPlan = gridOffset + fitCount * sliceSeconds;
  const remainderSeconds = truncated ? 0 : Math.max(0, duration - endOfPlan);

  return {
    barsPerLoop: bars,
    sliceSeconds,
    fitCount,
    candidates,
    remainderSeconds: remainderSeconds > TRAILING_EPSILON ? remainderSeconds : 0,
    truncated,
  };
}
