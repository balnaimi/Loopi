import { barDuration, regionBars } from '@shared/grid';
import type { Region } from '@shared/types';
import { clamp } from '@shared/util';

export const MIN_ASSISTANT_VIEW_SECONDS = 0.15;

export function availableBarsFrom(start: number, bpm: number, duration: number): number {
  const barSeconds = barDuration(Math.max(1, bpm));
  return Math.max(0, Math.floor((duration - start) / barSeconds + 1e-6));
}

export function defaultBars(
  region: Region,
  start: number,
  bpm: number,
  duration: number,
): number {
  const available = availableBarsFrom(start, bpm, duration);
  if (available < 1) return 1;
  const current = regionBars(region, bpm);
  if (!Number.isFinite(current) || current <= 0) return Math.min(4, available);
  return clamp(Math.round(current), 1, available);
}

export function initialAssistantView(
  start: number,
  duration: number,
  bpm: number,
): { start: number; duration: number } {
  const preferred = clamp(4 * barDuration(bpm), 2, 16);
  const minimum = Math.min(duration, MIN_ASSISTANT_VIEW_SECONDS);
  const viewDuration = clamp(preferred, minimum, duration);
  return {
    duration: viewDuration,
    start: clamp(start - viewDuration * 0.2, 0, Math.max(0, duration - viewDuration)),
  };
}
