import { MIN_LOOP_SECONDS } from './constants';
import {
  DEFAULT_TIME_SIGNATURE,
  meterInfo,
  quarterBeatsPerBar,
  snapGroovePosition,
  swingOffsetQuarterBeats,
} from './meter';
import type { Region, SnapMode, Source } from './types';
import { clamp } from './util';

export function beatDuration(bpm: number): number {
  return 60 / bpm;
}

export function meterBeatDuration(
  bpm: number,
  timeSignature = DEFAULT_TIME_SIGNATURE,
): number {
  return beatDuration(bpm) * meterInfo(timeSignature).quarterBeatsPerGridBeat;
}

export function barDuration(
  bpm: number,
  timeSignature = DEFAULT_TIME_SIGNATURE,
): number {
  return beatDuration(bpm) * quarterBeatsPerBar(timeSignature);
}

export function durationToBeats(seconds: number, bpm: number): number {
  return seconds / beatDuration(bpm);
}

export function beatsToDuration(beats: number, bpm: number): number {
  return beats * beatDuration(bpm);
}

export function durationToBars(
  seconds: number,
  bpm: number,
  timeSignature = DEFAULT_TIME_SIGNATURE,
): number {
  return durationToBeats(seconds, bpm) / quarterBeatsPerBar(timeSignature);
}

export function isWholeBars(
  seconds: number,
  bpm: number,
  tolerance = 0.01,
  timeSignature = DEFAULT_TIME_SIGNATURE,
): boolean {
  const bars = durationToBars(seconds, bpm, timeSignature);
  return bars > 0 && Math.abs(bars - Math.round(bars)) <= tolerance;
}

/**
 * Snap a time value to the source grid. The grid origin is the detected first
 * beat; lines continue at a constant beat or bar interval from that origin.
 */
export function snapTime(
  time: number,
  mode: SnapMode,
  bpm: number,
  gridOffset: number,
  duration: number,
  timeSignature = DEFAULT_TIME_SIGNATURE,
  swing = 0,
): number {
  const clamped = clamp(time, 0, duration);
  if (mode === 'off' || bpm <= 0) {
    return clamped;
  }
  const info = meterInfo(timeSignature);
  const unitQuarterBeats =
    mode === 'bar'
      ? info.quarterBeatsPerBar
      : mode === 'beat'
        ? info.quarterBeatsPerGridBeat
        : info.quarterBeatsPerGridBeat / 2;
  const relativeBeats = (clamped - gridOffset) / beatDuration(bpm);
  const center = Math.floor(relativeBeats / unitQuarterBeats);
  let bestTime = clamped;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let index = center - 2; index <= center + 3; index += 1) {
    const base = index * unitQuarterBeats;
    let shifted = base;
    if (mode !== 'bar') {
      const fractional = base - Math.floor(base);
      if (Math.abs(fractional - 0.5) < 1e-6) {
        shifted += swingOffsetQuarterBeats(swing);
      }
    }
    const candidate = gridOffset + shifted * beatDuration(bpm);
    if (candidate < -1e-7) continue;
    const distance = Math.abs(candidate - clamped);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestTime = candidate;
    }
  }
  return clamp(bestTime, 0, duration);
}

export function snapToBeatOrBar(
  beat: number,
  mode: SnapMode,
  timeSignature = DEFAULT_TIME_SIGNATURE,
  swing = 0,
): number {
  return snapGroovePosition(beat, mode, timeSignature, swing);
}

export function regionBeats(region: Region, bpm: number): number {
  return durationToBeats(Math.max(0, region.end - region.start), bpm);
}

export function regionBars(
  region: Region,
  bpm: number,
  timeSignature = DEFAULT_TIME_SIGNATURE,
): number {
  return regionBeats(region, bpm) / quarterBeatsPerBar(timeSignature);
}

export function regionIsWholeBars(
  region: Region,
  bpm: number,
  tolerance = 0.01,
  timeSignature = DEFAULT_TIME_SIGNATURE,
): boolean {
  const bars = regionBars(region, bpm, timeSignature);
  return bars > 0 && Math.abs(bars - Math.round(bars)) <= tolerance;
}

/**
 * Initial selection for a newly imported source: up to four complete bars,
 * starting at the detected grid origin when there is a meaningful lead-in.
 */
export function defaultLoopRegion(
  source: Pick<Source, 'duration' | 'bpm' | 'gridOffset' | 'trimStart' | 'trimEnd'>,
  timeSignature = DEFAULT_TIME_SIGNATURE,
): Region {
  const duration = Math.max(0, source.duration);
  if (duration <= 0) {
    return { start: 0, end: 0 };
  }
  const { start: trimStart, end: trimEnd } = sourceTrimBounds(source);
  const bar = barDuration(source.bpm, timeSignature);
  const offset = clamp(source.gridOffset, 0, duration);
  const start = clamp(offset > trimStart ? offset : trimStart, trimStart, trimEnd);
  const available = trimEnd - start;
  const fittingBars = Math.floor(available / bar + 1e-6);
  const bars = Math.min(4, fittingBars);
  let end = bars >= 1 ? start + bars * bar : trimEnd;
  end = Math.min(trimEnd, end);
  if (end - start < MIN_LOOP_SECONDS) {
    return { start: trimStart, end: trimEnd };
  }
  return { start, end };
}

/** The editable range of a source after its non-destructive trim window. */
export function sourceTrimBounds(
  source: Pick<Source, 'duration' | 'trimStart' | 'trimEnd'>,
): { start: number; end: number } {
  const duration = Math.max(0, Number.isFinite(source.duration) ? source.duration : 0);
  const start = clamp(source.trimStart ?? 0, 0, duration);
  const end = clamp(source.trimEnd ?? duration, start, duration);
  return { start, end };
}

export function regionDuration(region: Region): number {
  return Math.max(0, region.end - region.start);
}
