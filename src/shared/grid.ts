import { BEATS_PER_BAR, MIN_LOOP_SECONDS } from './constants';
import type { Region, SnapMode, Source } from './types';
import { clamp } from './util';

export function beatDuration(bpm: number): number {
  return 60 / bpm;
}

export function barDuration(bpm: number): number {
  return (60 / bpm) * BEATS_PER_BAR;
}

export function durationToBeats(seconds: number, bpm: number): number {
  return seconds / beatDuration(bpm);
}

export function beatsToDuration(beats: number, bpm: number): number {
  return beats * beatDuration(bpm);
}

export function durationToBars(seconds: number, bpm: number): number {
  return durationToBeats(seconds, bpm) / BEATS_PER_BAR;
}

export function isWholeBars(seconds: number, bpm: number, tolerance = 0.01): boolean {
  const bars = durationToBars(seconds, bpm);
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
): number {
  const clamped = clamp(time, 0, duration);
  if (mode === 'off' || bpm <= 0) {
    return clamped;
  }
  const unit = mode === 'bar' ? barDuration(bpm) : beatDuration(bpm);
  const origin = gridOffset;
  let snapped = origin + Math.round((clamped - origin) / unit) * unit;
  if (snapped < 0) {
    snapped = origin + Math.ceil((0 - origin) / unit) * unit;
  }
  return clamp(snapped, 0, duration);
}

export function snapToBeatOrBar(beat: number, mode: SnapMode): number {
  if (mode === 'off') {
    return Math.max(0, beat);
  }
  const unit = mode === 'bar' ? BEATS_PER_BAR : 1;
  return Math.max(0, Math.round(beat / unit) * unit);
}

export function regionBeats(region: Region, bpm: number): number {
  return durationToBeats(Math.max(0, region.end - region.start), bpm);
}

export function regionBars(region: Region, bpm: number): number {
  return regionBeats(region, bpm) / BEATS_PER_BAR;
}

export function regionIsWholeBars(region: Region, bpm: number, tolerance = 0.01): boolean {
  const bars = regionBars(region, bpm);
  return bars > 0 && Math.abs(bars - Math.round(bars)) <= tolerance;
}

/**
 * Initial selection for a newly imported source: up to four complete bars,
 * starting at the detected grid origin when there is a meaningful lead-in.
 */
export function defaultLoopRegion(source: Pick<Source, 'duration' | 'bpm' | 'gridOffset'>): Region {
  const duration = Math.max(0, source.duration);
  if (duration <= 0) {
    return { start: 0, end: 0 };
  }
  const bar = barDuration(source.bpm);
  const offset = clamp(source.gridOffset, 0, duration);
  const start = offset > 0.04 ? offset : 0;
  const available = duration - start;
  const fittingBars = Math.floor(available / bar + 1e-6);
  const bars = Math.min(4, fittingBars);
  let end = bars >= 1 ? start + bars * bar : duration;
  end = Math.min(duration, end);
  if (end - start < MIN_LOOP_SECONDS) {
    return { start: 0, end: duration };
  }
  return { start, end };
}

export function regionDuration(region: Region): number {
  return Math.max(0, region.end - region.start);
}
