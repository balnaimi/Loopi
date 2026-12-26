import { barDuration, regionBars } from '@shared/grid';
import { DEFAULT_TIME_SIGNATURE } from '@shared/meter';
import type { Region, TimeSignature } from '@shared/types';
import { clamp } from '@shared/util';

export const MIN_ASSISTANT_VIEW_SECONDS = 0.15;

export function availableBarsFrom(
  start: number,
  bpm: number,
  duration: number,
  timeSignature: TimeSignature = DEFAULT_TIME_SIGNATURE,
): number {
  const barSeconds = barDuration(Math.max(1, bpm), timeSignature);
  return Math.max(0, Math.floor((duration - start) / barSeconds + 1e-6));
}

export function defaultBars(
  region: Region,
  start: number,
  bpm: number,
  duration: number,
  timeSignature: TimeSignature = DEFAULT_TIME_SIGNATURE,
): number {
  const available = availableBarsFrom(start, bpm, duration, timeSignature);
  if (available < 1) return 1;
  const current = regionBars(region, bpm, timeSignature);
  if (!Number.isFinite(current) || current <= 0) return Math.min(4, available);
  return clamp(Math.round(current), 1, available);
}

export function initialAssistantView(
  start: number,
  duration: number,
  bpm: number,
  timeSignature: TimeSignature = DEFAULT_TIME_SIGNATURE,
): { start: number; duration: number } {
  const preferred = clamp(4 * barDuration(bpm, timeSignature), 2, 16);
  const minimum = Math.min(duration, MIN_ASSISTANT_VIEW_SECONDS);
  const viewDuration = clamp(preferred, minimum, duration);
  return {
    duration: viewDuration,
    start: clamp(start - viewDuration * 0.2, 0, Math.max(0, duration - viewDuration)),
  };
}
