import { MAX_AUTO_SLICES } from './constants';
import { barDuration, sourceTrimBounds } from './grid';
import { DEFAULT_TIME_SIGNATURE } from './meter';
import type { Source, TimeSignature } from './types';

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
  source: Pick<Source, 'duration' | 'bpm' | 'gridOffset' | 'trimStart' | 'trimEnd'>,
  barsPerLoop: number,
  limit = MAX_AUTO_SLICES,
  timeSignature: TimeSignature = DEFAULT_TIME_SIGNATURE,
): AutoSlicePlan {
  const bars =
    Number.isFinite(barsPerLoop) && barsPerLoop > 0
      ? Math.max(1, Math.floor(barsPerLoop))
      : 1;
  const duration = Number.isFinite(source.duration) ? Math.max(0, source.duration) : 0;
  const bpm = Number.isFinite(source.bpm) && source.bpm > 0 ? source.bpm : 0;
  const trim = sourceTrimBounds({ ...source, duration });
  const gridOffset = Number.isFinite(source.gridOffset)
    ? Math.min(duration, Math.max(0, source.gridOffset))
    : 0;
  const safeLimit = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 0;
  const sliceSeconds = bpm > 0 ? barDuration(bpm, timeSignature) * bars : 0;
  const emptyPlan: AutoSlicePlan = {
    barsPerLoop: bars,
    sliceSeconds,
    fitCount: 0,
    candidates: [],
    remainderSeconds: 0,
    truncated: false,
  };
  if (sliceSeconds <= 0 || trim.end <= trim.start + TIME_EPSILON) {
    return emptyPlan;
  }
  // Start at the first bar line of the source grid at or after the trim start.
  const skippedBars =
    trim.start > gridOffset + TIME_EPSILON
      ? Math.ceil((trim.start - gridOffset) / sliceSeconds - 1e-9) * bars
      : 0;
  const startOffset = gridOffset + Math.max(0, skippedBars) * barDuration(bpm, timeSignature);
  if (startOffset >= trim.end - TIME_EPSILON) {
    return emptyPlan;
  }

  const fitCount = Math.max(
    0,
    Math.floor((trim.end - startOffset + TIME_EPSILON) / sliceSeconds),
  );
  if (fitCount === 0) {
    return emptyPlan;
  }

  const shownCount = Math.min(fitCount, safeLimit);
  const candidates: AutoSliceCandidate[] = [];
  for (let index = 0; index < shownCount; index += 1) {
    const start = startOffset + index * sliceSeconds;
    const end = Math.min(trim.end, start + sliceSeconds);
    if (end - start <= TIME_EPSILON) break;
    candidates.push({
      index,
      start,
      end,
      barStart: skippedBars + index * bars + 1,
      barEnd: skippedBars + (index + 1) * bars,
    });
  }

  const truncated = fitCount > candidates.length;
  const endOfPlan = startOffset + fitCount * sliceSeconds;
  const remainderSeconds = truncated ? 0 : Math.max(0, trim.end - endOfPlan);

  return {
    barsPerLoop: bars,
    sliceSeconds,
    fitCount,
    candidates,
    remainderSeconds: remainderSeconds > TRAILING_EPSILON ? remainderSeconds : 0,
    truncated,
  };
}
