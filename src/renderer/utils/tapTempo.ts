const TAP_RESET_MS = 2000;
const MAX_TAPS = 8;

/** Add a tap, starting a fresh measurement after a long pause. */
export function recordTap(timestamps: number[], now: number): number[] {
  const previous = timestamps[timestamps.length - 1];
  const fresh = previous !== undefined && now - previous > TAP_RESET_MS;
  const next = fresh ? [now] : [...timestamps, now];
  return next.length > MAX_TAPS ? next.slice(next.length - MAX_TAPS) : next;
}

/** Median of the most recent tap intervals, expressed as BPM. */
export function bpmFromTaps(timestamps: number[]): number | null {
  if (timestamps.length < 2) return null;
  const intervals: number[] = [];
  for (let index = Math.max(1, timestamps.length - 5); index < timestamps.length; index += 1) {
    intervals.push((timestamps[index] ?? 0) - (timestamps[index - 1] ?? 0));
  }
  intervals.sort((a, b) => a - b);
  const median = intervals[Math.floor(intervals.length / 2)] ?? 0;
  return median > 0 ? 60000 / median : null;
}
