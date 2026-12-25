import { clamp } from '@shared/util';

export interface AudioBufferLike {
  sampleRate: number;
  numberOfChannels: number;
  length: number;
  duration: number;
  getChannelData(channel: number): Float32Array;
}

export interface TempoAnalysis {
  bpm: number;
  gridOffset: number;
  confidence: number;
}

export interface TempoAnalysisOptions {
  /**
   * Optional tempo read from a file name or folder. It is only used to resolve
   * half/double-time ambiguity; it never replaces an unrelated detection.
   */
  tempoHint?: number;
}

const ANALYSIS_RATE = 11025;
const FRAME_SIZE = 256;
const HOP_SIZE = 64;
const MIN_DETECT_BPM = 55;
const MAX_DETECT_BPM = 210;
const MAX_ANALYSIS_SECONDS = 120;
const MAX_BPM_PRIOR_CENTER = 118;
const BPM_PRIOR_OCTAVE_SIGMA = 0.55;

interface TempoFeatures {
  rate: number;
  hopSeconds: number;
  onset: Float32Array;
  rms: Float32Array;
  mono: Float32Array;
  peak: number;
}

function mixDownAtRate(buffer: AudioBufferLike): { mono: Float32Array; rate: number; peak: number } {
  const channels = Math.max(1, buffer.numberOfChannels);
  const factor = Math.max(1, Math.round(buffer.sampleRate / ANALYSIS_RATE));
  const rate = buffer.sampleRate / factor;
  const total = Math.max(0, Math.min(buffer.length, Math.ceil(MAX_ANALYSIS_SECONDS * buffer.sampleRate)));
  const frames = Math.floor(total / factor);
  const mono = new Float32Array(frames);
  const channelData: Float32Array[] = [];
  for (let channel = 0; channel < channels; channel += 1) {
    channelData.push(buffer.getChannelData(channel));
  }
  let peak = 0;
  for (let i = 0; i < frames; i += 1) {
    let sum = 0;
    const base = i * factor;
    for (let channel = 0; channel < channels; channel += 1) {
      const data = channelData[channel];
      for (let k = 0; k < factor; k += 1) {
        sum += data[base + k] ?? 0;
      }
    }
    const sample = sum / (channels * factor);
    mono[i] = sample;
    const magnitude = Math.abs(sample);
    if (magnitude > peak) {
      peak = magnitude;
    }
  }
  return { mono, rate, peak };
}

function computeFeatures(buffer: AudioBufferLike): TempoFeatures {
  const { mono, rate, peak } = mixDownAtRate(buffer);
  const hopSeconds = HOP_SIZE / rate;
  const frameCount = Math.max(0, Math.floor((mono.length - FRAME_SIZE) / HOP_SIZE) + 1);
  const rms = new Float32Array(frameCount);
  for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) {
    const start = frameIndex * HOP_SIZE;
    let sum = 0;
    for (let i = 0; i < FRAME_SIZE; i += 1) {
      const value = mono[start + i] ?? 0;
      sum += value * value;
    }
    rms[frameIndex] = Math.sqrt(sum / FRAME_SIZE);
  }
  // A log-energy rise is a simple, robust onset detector for rhythmic material.
  const onset = new Float32Array(frameCount);
  let previous = Math.log((rms[0] ?? 0) + 1e-6);
  for (let frameIndex = 1; frameIndex < frameCount; frameIndex += 1) {
    const current = Math.log((rms[frameIndex] ?? 0) + 1e-6);
    onset[frameIndex] = Math.max(0, current - previous);
    previous = current;
  }
  return { rate, hopSeconds, onset, rms, mono, peak };
}

function movingAverage(values: Float32Array, radius: number): Float32Array {
  const result = new Float32Array(values.length);
  const prefix = new Float64Array(values.length + 1);
  for (let i = 0; i < values.length; i += 1) {
    prefix[i + 1] = prefix[i] + values[i];
  }
  for (let i = 0; i < values.length; i += 1) {
    const from = Math.max(0, i - radius);
    const to = Math.min(values.length, i + radius + 1);
    result[i] = (prefix[to] - prefix[from]) / (to - from);
  }
  return result;
}

function buildAutocorrelation(novelty: Float32Array, maxLag: number): Float32Array {
  const acf = new Float32Array(maxLag + 1);
  const prefix = new Float64Array(novelty.length + 1);
  for (let i = 0; i < novelty.length; i += 1) {
    prefix[i + 1] = prefix[i] + novelty[i] * novelty[i];
  }
  const total = prefix[novelty.length];
  for (let lag = 1; lag <= maxLag; lag += 1) {
    const limit = novelty.length - lag;
    if (limit <= 0) {
      break;
    }
    let sum = 0;
    for (let i = 0; i < limit; i += 1) {
      sum += novelty[i] * novelty[i + lag];
    }
    const energyA = prefix[limit];
    const energyB = total - prefix[lag];
    const denominator = Math.sqrt(energyA * energyB);
    acf[lag] = denominator > 1e-12 ? sum / denominator : 0;
  }
  return acf;
}

function interpolate(array: Float32Array, position: number): number {
  if (position <= 0 || position >= array.length - 1) {
    return 0;
  }
  const left = Math.floor(position);
  const fraction = position - left;
  return (array[left] ?? 0) * (1 - fraction) + (array[left + 1] ?? 0) * fraction;
}

function tempoPrior(bpm: number): number {
  const octaves = Math.log2(bpm / MAX_BPM_PRIOR_CENTER);
  return Math.exp(-0.5 * (octaves / BPM_PRIOR_OCTAVE_SIGMA) ** 2);
}

function combScore(acf: Float32Array, periodFrames: number, maxLag: number): number {
  const weights = [1, 0.8, 0.55, 0.35];
  let weighted = 0;
  let weightSum = 0;
  for (let harmonic = 1; harmonic <= weights.length; harmonic += 1) {
    const lag = periodFrames * harmonic;
    if (lag >= maxLag) {
      break;
    }
    weighted += interpolate(acf, lag) * weights[harmonic - 1];
    weightSum += weights[harmonic - 1];
  }
  return weightSum > 0 ? weighted / weightSum : 0;
}

function findBestTempo(
  acf: Float32Array,
  hopSeconds: number,
  maxLag: number,
): { bpm: number; confidence: number } {
  let bestBpm = 120;
  let bestScore = -Infinity;
  let secondScore = -Infinity;
  // Fine log-spaced candidates give even resolution across the tempo range.
  const steps = 900;
  for (let step = 0; step <= steps; step += 1) {
    const ratio = step / steps;
    const bpm = MIN_DETECT_BPM * (MAX_DETECT_BPM / MIN_DETECT_BPM) ** ratio;
    const periodFrames = 60 / bpm / hopSeconds;
    const score = combScore(acf, periodFrames, maxLag) * tempoPrior(bpm);
    if (score > bestScore) {
      secondScore = bestScore;
      bestScore = score;
      bestBpm = bpm;
    } else if (score > secondScore) {
      secondScore = score;
    }
  }
  const confidence = clamp(
    bestScore > 0 ? (bestScore - Math.max(0, secondScore)) / bestScore : 0,
    0,
    1,
  );
  return { bpm: bestBpm, confidence };
}

interface BeatPeak {
  index: number;
  position: number;
  strength: number;
}

function refineTempoFromBeats(
  onset: Float32Array,
  hopSeconds: number,
  candidateBpm: number,
): number | null {
  if (onset.length < 16) {
    return null;
  }
  const periodFrames = 60 / candidateBpm / hopSeconds;
  let phase = 0;
  let phaseScore = -Infinity;
  const phaseSteps = Math.ceil(periodFrames);
  for (let step = 0; step < phaseSteps; step += 1) {
    let score = 0;
    for (let position = step; position < onset.length; position += periodFrames) {
      score += interpolate(onset, position);
    }
    if (score > phaseScore) {
      phaseScore = score;
      phase = step;
    }
  }

  let maxOnset = 0;
  for (const value of onset) {
    if (value > maxOnset) {
      maxOnset = value;
    }
  }
  if (maxOnset <= 0) {
    return null;
  }

  const peaks: BeatPeak[] = [];
  const searchRadius = Math.max(2, Math.floor(periodFrames * 0.2));
  let index = 0;
  for (let position = phase; position < onset.length - 1; position += periodFrames) {
    const center = Math.round(position);
    const from = Math.max(1, center - searchRadius);
    const to = Math.min(onset.length - 2, center + searchRadius);
    let bestIndex = center;
    let bestValue = 0;
    for (let i = from; i <= to; i += 1) {
      const value = onset[i] ?? 0;
      if (value > bestValue) {
        bestValue = value;
        bestIndex = i;
      }
    }
    if (bestValue < maxOnset * 0.18) {
      index += 1;
      continue;
    }
    const left = onset[bestIndex - 1] ?? 0;
    const middle = onset[bestIndex] ?? 0;
    const right = onset[bestIndex + 1] ?? 0;
    const denominator = left - 2 * middle + right;
    const offset = Math.abs(denominator) > 1e-12 ? (0.5 * (left - right)) / denominator : 0;
    peaks.push({
      index,
      position: bestIndex + clamp(offset, -0.5, 0.5),
      strength: bestValue,
    });
    index += 1;
  }

  if (peaks.length < 4) {
    return null;
  }
  let sumX = 0;
  let sumY = 0;
  let sumXX = 0;
  let sumXY = 0;
  let sumYY = 0;
  for (const peak of peaks) {
    sumX += peak.index;
    sumY += peak.position;
    sumXX += peak.index * peak.index;
    sumXY += peak.index * peak.position;
    sumYY += peak.position * peak.position;
  }
  const count = peaks.length;
  const denominator = count * sumXX - sumX * sumX;
  if (Math.abs(denominator) < 1e-9) {
    return null;
  }
  const slope = (count * sumXY - sumX * sumY) / denominator;
  const intercept = (sumY - slope * sumX) / count;
  if (!Number.isFinite(slope) || slope <= 0) {
    return null;
  }
  if (Math.abs(slope - periodFrames) / periodFrames > 0.25) {
    return null;
  }
  const meanY = sumY / count;
  const ssTot = peaks.reduce((acc, peak) => acc + (peak.position - meanY) ** 2, 0);
  const ssRes = peaks.reduce(
    (acc, peak) => acc + (peak.position - (intercept + slope * peak.index)) ** 2,
    0,
  );
  const rSquared = ssTot > 0 ? 1 - ssRes / ssTot : 0;
  if (rSquared < 0.35) {
    return null;
  }
  return 60 / (slope * hopSeconds);
}

function firstSignificantOnset(
  mono: Float32Array,
  rate: number,
  peak: number,
): number {
  if (peak <= 0) {
    return 0;
  }
  const hop = Math.max(1, Math.round(rate * 0.0015));
  const window = Math.max(1, Math.round(rate * 0.006));
  const threshold = peak * 0.025;
  let frame = 0;
  while ((frame + 2) * hop + window <= mono.length) {
    let loudFrames = 0;
    for (let offset = 0; offset < 3; offset += 1) {
      const start = (frame + offset) * hop;
      let sum = 0;
      for (let i = 0; i < window; i += 1) {
        const value = mono[start + i] ?? 0;
        sum += value * value;
      }
      if (Math.sqrt(sum / window) > threshold) {
        loudFrames += 1;
      }
    }
    if (loudFrames >= 2) {
      return Math.max(0, frame * hop / rate - 0.004);
    }
    frame += 1;
  }
  return 0;
}

function cleanBpm(bpm: number): number {
  const rounded = Math.round(bpm * 100) / 100;
  if (Math.abs(rounded - Math.round(rounded)) < 0.015) {
    return Math.round(rounded);
  }
  return rounded;
}

function resolveTempoHint(bpm: number, tempoHint?: number): number {
  if (!Number.isFinite(tempoHint) || !tempoHint || tempoHint < 30 || tempoHint > 300) {
    return bpm;
  }
  const ratio = tempoHint / bpm;
  const octaveRelated =
    Math.abs(ratio - 1) < 0.03 ||
    Math.abs(ratio - 0.5) < 0.02 ||
    Math.abs(ratio - 2) < 0.04;
  return octaveRelated ? tempoHint : bpm;
}

export function analyzeTempo(
  buffer: AudioBufferLike,
  options: TempoAnalysisOptions = {},
): TempoAnalysis {
  if (buffer.length === 0 || buffer.duration <= 0) {
    return { bpm: 120, gridOffset: 0, confidence: 0 };
  }
  const features = computeFeatures(buffer);
  const gridOffset = firstSignificantOnset(features.mono, features.rate, features.peak);
  if (features.onset.length < 32) {
    return { bpm: 120, gridOffset: clamp(gridOffset, 0, buffer.duration), confidence: 0 };
  }

  const localMean = movingAverage(features.onset, Math.max(1, Math.round(0.25 / features.hopSeconds)));
  const novelty = new Float32Array(features.onset.length);
  let maxNovelty = 0;
  for (let i = 0; i < novelty.length; i += 1) {
    const value = Math.max(0, (features.onset[i] ?? 0) - (localMean[i] ?? 0));
    novelty[i] = value;
    if (value > maxNovelty) {
      maxNovelty = value;
    }
  }
  if (maxNovelty <= 1e-9) {
    return { bpm: 120, gridOffset: clamp(gridOffset, 0, buffer.duration), confidence: 0 };
  }
  for (let i = 0; i < novelty.length; i += 1) {
    novelty[i] = (novelty[i] ?? 0) / maxNovelty;
  }

  const maxLag = Math.min(
    Math.floor(novelty.length / 2),
    Math.ceil(4.5 / features.hopSeconds),
  );
  const acf = buildAutocorrelation(novelty, maxLag);
  const { bpm: candidateBpm, confidence } = findBestTempo(acf, features.hopSeconds, maxLag);
  const refined = refineTempoFromBeats(features.onset, features.hopSeconds, candidateBpm);
  const bpm = clamp(refined ?? candidateBpm, MIN_DETECT_BPM, MAX_DETECT_BPM);
  const resolved = resolveTempoHint(cleanBpm(bpm), options.tempoHint);
  return {
    bpm: resolved,
    gridOffset: clamp(gridOffset, 0, buffer.duration),
    confidence,
  };
}
