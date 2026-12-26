import type { SnapMode, TimeSignature } from './types';
import { clamp } from './util';

export const TIME_SIGNATURES: readonly TimeSignature[] = ['4/4', '3/4', '6/8'];
export const DEFAULT_TIME_SIGNATURE: TimeSignature = '4/4';
export const MAX_SWING = 100;

export interface MeterInfo {
  numerator: number;
  denominator: number;
  /** Quarter-note beats in one bar. */
  quarterBeatsPerBar: number;
  /** Quarter-note beats in one meter beat (the time signature denominator). */
  quarterBeatsPerGridBeat: number;
}

const METER_INFO: Record<TimeSignature, MeterInfo> = {
  '4/4': {
    numerator: 4,
    denominator: 4,
    quarterBeatsPerBar: 4,
    quarterBeatsPerGridBeat: 1,
  },
  '3/4': {
    numerator: 3,
    denominator: 4,
    quarterBeatsPerBar: 3,
    quarterBeatsPerGridBeat: 1,
  },
  '6/8': {
    numerator: 6,
    denominator: 8,
    quarterBeatsPerBar: 3,
    quarterBeatsPerGridBeat: 0.5,
  },
};

export function isTimeSignature(value: unknown): value is TimeSignature {
  return value === '4/4' || value === '3/4' || value === '6/8';
}

export function parseTimeSignature(value: unknown): TimeSignature {
  return isTimeSignature(value) ? value : DEFAULT_TIME_SIGNATURE;
}

export function meterInfo(timeSignature: TimeSignature): MeterInfo {
  return METER_INFO[timeSignature];
}

export function quarterBeatsPerBar(timeSignature: TimeSignature): number {
  return METER_INFO[timeSignature].quarterBeatsPerBar;
}

export function meterBeatQuarterBeats(timeSignature: TimeSignature): number {
  return METER_INFO[timeSignature].quarterBeatsPerGridBeat;
}

/** The time offset of an off-beat eighth note for the current swing amount. */
export function swingOffsetQuarterBeats(swing: number): number {
  return (clamp(swing, 0, MAX_SWING) / MAX_SWING) * 0.25;
}

function shiftedPosition(quarterBeats: number, swing: number): number {
  const fraction = quarterBeats - Math.floor(quarterBeats);
  if (Math.abs(fraction - 0.5) < 1e-6) {
    return quarterBeats + swingOffsetQuarterBeats(swing);
  }
  return quarterBeats;
}

/**
 * Snap a quarter-note beat position to the project groove. Swing shifts the
 * off-beat eighth positions used by the grid; the grid beat comes from the
 * denominator of the time signature.
 */
export function snapGroovePosition(
  beat: number,
  mode: SnapMode,
  timeSignature: TimeSignature,
  swing: number,
): number {
  if (mode === 'off' || !Number.isFinite(beat)) {
    return Math.max(0, beat);
  }
  const info = meterInfo(timeSignature);
  const unit =
    mode === 'bar'
      ? info.quarterBeatsPerBar
      : mode === 'beat'
        ? info.quarterBeatsPerGridBeat
        : info.quarterBeatsPerGridBeat / 2;
  const center = Math.floor(beat / unit);
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let index = center - 2; index <= center + 3; index += 1) {
    const base = index * unit;
    const candidate = mode === 'bar' ? base : shiftedPosition(base, swing);
    const distance = Math.abs(candidate - beat);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = candidate;
    }
  }
  return Math.max(0, best);
}
