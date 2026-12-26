import { clamp } from '@shared/util';
import { detectOnsetPeaks, type AudioBufferLike } from './bpm';

const MIN_SWING_RATIO = 0.48;
const MAX_SWING_RATIO = 0.7;
const SWING_STEP = 0.005;
const MAX_ANALYSIS_SECONDS = 120;

export interface SwingEstimate {
  /** Swing amount, 0 (straight) to 100 (triplet swing). */
  swing: number;
  confidence: number;
  /** Fraction of a beat at which the strongest off-beat cluster sits. */
  offbeatRatio: number;
  onsetCount: number;
}

export interface SwingDetectionOptions {
  maxSeconds?: number;
}

function circularDistance(value: number, target: number): number {
  let distance = value - target;
  while (distance < -0.5) distance += 1;
  while (distance > 0.5) distance -= 1;
  return Math.abs(distance);
}

/**
 * Estimate the eighth-note swing in a source. The analysis scores onset
 * clusters at recurring fractional beat positions between 0.47 and 0.75 of each
 * beat and compares the winning cluster with the on-beat energy.
 */
export function detectSwing(
  buffer: AudioBufferLike,
  bpm: number,
  gridOffset: number,
  options: SwingDetectionOptions = {},
): SwingEstimate | null {
  if (
    buffer.length === 0 ||
    buffer.duration <= 0 ||
    !Number.isFinite(bpm) ||
    bpm <= 0
  ) {
    return null;
  }
  const beatSeconds = 60 / bpm;
  const maxSeconds = clamp(
    options.maxSeconds ?? MAX_ANALYSIS_SECONDS,
    1,
    MAX_ANALYSIS_SECONDS,
  );
  const end = Math.min(buffer.duration, gridOffset + maxSeconds);
  if (end <= gridOffset + beatSeconds * 2) {
    return null;
  }
  const peaks = detectOnsetPeaks(buffer, {
    sensitivity: 0.13,
    minSeparationSeconds: Math.max(0.03, Math.min(0.08, beatSeconds * 0.14)),
    fromSeconds: Math.max(0, gridOffset - beatSeconds * 0.25),
    toSeconds: end,
  });
  if (peaks.length < 4) {
    return null;
  }

  const tolerance = 0.06;
  const scoreAt = (ratio: number): number => {
    let score = 0;
    for (const peak of peaks) {
      const beatPosition = (peak.time - gridOffset) / beatSeconds;
      const fractional = beatPosition - Math.floor(beatPosition);
      const distance = circularDistance(fractional, ratio);
      if (distance <= tolerance) {
        score += peak.strength * (1 - distance / tolerance);
      }
    }
    return score;
  };

  let bestRatio = 0.5;
  let bestScore = -1;
  const candidates: number[] = [];
  for (
    let ratio = MIN_SWING_RATIO;
    ratio <= MAX_SWING_RATIO + 1e-9;
    ratio += SWING_STEP
  ) {
    const score = scoreAt(ratio);
    candidates.push(score);
    if (score > bestScore) {
      bestScore = score;
      bestRatio = ratio;
    }
  }
  if (bestScore <= 0) {
    return null;
  }

  const onBeatScore = scoreAt(0);
  const sorted = [...candidates].sort((left, right) => left - right);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const prominence = clamp(
    (bestScore - median) / Math.max(bestScore, 1e-9),
    0,
    1,
  );
  const relative = clamp(
    bestScore / Math.max(onBeatScore, bestScore, 1e-9),
    0,
    1,
  );
  const confidence = clamp(relative * (0.55 + 0.45 * prominence), 0, 1);
  const swing = clamp(
    ((bestRatio - 0.5) / 0.25) * 100,
    0,
    100,
  );
  return {
    swing: Math.round(swing),
    confidence,
    offbeatRatio: bestRatio,
    onsetCount: peaks.length,
  };
}
