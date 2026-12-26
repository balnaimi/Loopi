import { clamp } from '@shared/util';
import type { AudioBufferLike } from './bpm';

const ANALYSIS_RATE = 11025;
const FRAME_SIZE = 8192;
const HOP_SIZE = 4096;
const MAX_ANALYSIS_SECONDS = 90;
const MIN_KEY_FREQUENCY = 55;
const MAX_KEY_FREQUENCY = 2000;

const PITCH_CLASSES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const;

// Krumhansl-Schmuckler key profiles.
const MAJOR_PROFILE = [
  6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88,
];
const MINOR_PROFILE = [
  6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17,
];

export type KeyMode = 'major' | 'minor';

export interface KeyEstimate {
  key: string;
  tonic: number;
  mode: KeyMode;
  /** 0..1 separation between the best and next-best key candidate. */
  confidence: number;
  correlation: number;
}

export interface KeyDetectionOptions {
  maxSeconds?: number;
}

function fft(re: Float32Array, im: Float32Array): void {
  const length = re.length;
  for (let index = 1, reversed = 0; index < length; index += 1) {
    let bit = length >> 1;
    for (; reversed & bit; bit >>= 1) {
      reversed ^= bit;
    }
    reversed ^= bit;
    if (index < reversed) {
      const real = re[index] ?? 0;
      const imag = im[index] ?? 0;
      re[index] = re[reversed] ?? 0;
      im[index] = im[reversed] ?? 0;
      re[reversed] = real;
      im[reversed] = imag;
    }
  }
  for (let size = 2; size <= length; size <<= 1) {
    const angle = (-2 * Math.PI) / size;
    const stepRe = Math.cos(angle);
    const stepIm = Math.sin(angle);
    for (let offset = 0; offset < length; offset += size) {
      let currentRe = 1;
      let currentIm = 0;
      for (let index = 0; index < size / 2; index += 1) {
        const evenRe = re[offset + index] ?? 0;
        const evenIm = im[offset + index] ?? 0;
        const oddRe = re[offset + index + size / 2] ?? 0;
        const oddIm = im[offset + index + size / 2] ?? 0;
        const rotatedRe = oddRe * currentRe - oddIm * currentIm;
        const rotatedIm = oddRe * currentIm + oddIm * currentRe;
        re[offset + index] = evenRe + rotatedRe;
        im[offset + index] = evenIm + rotatedIm;
        re[offset + index + size / 2] = evenRe - rotatedRe;
        im[offset + index + size / 2] = evenIm - rotatedIm;
        const nextRe = currentRe * stepRe - currentIm * stepIm;
        currentIm = currentRe * stepIm + currentIm * stepRe;
        currentRe = nextRe;
      }
    }
  }
}

function downmix(buffer: AudioBufferLike, maxSeconds: number): { samples: Float32Array; rate: number } {
  const factor = Math.max(1, Math.round(buffer.sampleRate / ANALYSIS_RATE));
  const rate = buffer.sampleRate / factor;
  const total = Math.max(
    0,
    Math.min(buffer.length, Math.ceil(Math.min(buffer.duration, maxSeconds) * buffer.sampleRate)),
  );
  const frames = Math.floor(total / factor);
  const samples = new Float32Array(frames);
  const channels = Math.max(1, buffer.numberOfChannels);
  const data: Float32Array[] = [];
  for (let channel = 0; channel < channels; channel += 1) {
    data.push(buffer.getChannelData(channel));
  }
  for (let frame = 0; frame < frames; frame += 1) {
    let totalSample = 0;
    const base = frame * factor;
    for (let channel = 0; channel < channels; channel += 1) {
      const channelData = data[channel];
      let channelSum = 0;
      for (let offset = 0; offset < factor; offset += 1) {
        channelSum += channelData[base + offset] ?? 0;
      }
      totalSample += channelSum / factor;
    }
    samples[frame] = totalSample / channels;
  }
  return { samples, rate };
}

function pearson(left: number[], right: number[]): number {
  const count = Math.min(left.length, right.length);
  let sumLeft = 0;
  let sumRight = 0;
  for (let index = 0; index < count; index += 1) {
    sumLeft += left[index] ?? 0;
    sumRight += right[index] ?? 0;
  }
  const meanLeft = sumLeft / Math.max(1, count);
  const meanRight = sumRight / Math.max(1, count);
  let covariance = 0;
  let varianceLeft = 0;
  let varianceRight = 0;
  for (let index = 0; index < count; index += 1) {
    const leftValue = (left[index] ?? 0) - meanLeft;
    const rightValue = (right[index] ?? 0) - meanRight;
    covariance += leftValue * rightValue;
    varianceLeft += leftValue * leftValue;
    varianceRight += rightValue * rightValue;
  }
  const denominator = Math.sqrt(varianceLeft * varianceRight);
  return denominator > 1e-12 ? covariance / denominator : 0;
}

function rotateProfile(profile: number[], tonic: number): number[] {
  return profile.map((_, index) => profile[(index - tonic + 12) % 12] ?? 0);
}

export function detectKey(
  buffer: AudioBufferLike,
  options: KeyDetectionOptions = {},
): KeyEstimate | null {
  if (buffer.length === 0 || buffer.duration <= 0) {
    return null;
  }
  const maxSeconds = clamp(options.maxSeconds ?? MAX_ANALYSIS_SECONDS, 1, 300);
  const { samples, rate } = downmix(buffer, maxSeconds);
  if (samples.length < 256) {
    return null;
  }

  const window = new Float32Array(FRAME_SIZE);
  for (let index = 0; index < FRAME_SIZE; index += 1) {
    window[index] = 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / (FRAME_SIZE - 1));
  }
  const re = new Float32Array(FRAME_SIZE);
  const im = new Float32Array(FRAME_SIZE);
  const chroma = new Array<number>(12).fill(0);
  const minBin = Math.max(1, Math.ceil((MIN_KEY_FREQUENCY * FRAME_SIZE) / rate));
  const maxBin = Math.min(
    FRAME_SIZE / 2 - 1,
    Math.floor((MAX_KEY_FREQUENCY * FRAME_SIZE) / rate),
  );
  let contributingFrames = 0;

  for (let start = 0; start + FRAME_SIZE <= samples.length; start += HOP_SIZE) {
    let energy = 0;
    for (let index = 0; index < FRAME_SIZE; index += 1) {
      const sample = samples[start + index] ?? 0;
      energy += sample * sample;
      re[index] = sample * (window[index] ?? 0);
      im[index] = 0;
    }
    if (!Number.isFinite(energy) || energy < 1e-7) {
      continue;
    }
    fft(re, im);
    const frameChroma = new Array<number>(12).fill(0);
    let frameTotal = 0;
    for (let bin = minBin; bin <= maxBin; bin += 1) {
      const magnitude = Math.hypot(re[bin] ?? 0, im[bin] ?? 0);
      if (magnitude <= 1e-9) continue;
      const frequency = (bin * rate) / FRAME_SIZE;
      const midi = 69 + 12 * Math.log2(frequency / 440);
      if (!Number.isFinite(midi)) continue;
      const nearest = Math.round(midi);
      const pitchClass = ((nearest % 12) + 12) % 12;
      const proximity = Math.max(0, 1 - Math.abs(midi - nearest) * 1.6);
      const weight = magnitude * proximity;
      frameChroma[pitchClass] = (frameChroma[pitchClass] ?? 0) + weight;
      frameTotal += weight;
    }
    if (frameTotal <= 1e-8) continue;
    for (let pitchClass = 0; pitchClass < 12; pitchClass += 1) {
      chroma[pitchClass] =
        (chroma[pitchClass] ?? 0) + (frameChroma[pitchClass] ?? 0) / frameTotal;
    }
    contributingFrames += 1;
  }

  if (contributingFrames === 0) {
    return null;
  }

  const candidates: Array<{
    tonic: number;
    mode: KeyMode;
    correlation: number;
  }> = [];
  for (let tonic = 0; tonic < 12; tonic += 1) {
    candidates.push({
      tonic,
      mode: 'major',
      correlation: pearson(chroma, rotateProfile(MAJOR_PROFILE, tonic)),
    });
    candidates.push({
      tonic,
      mode: 'minor',
      correlation: pearson(chroma, rotateProfile(MINOR_PROFILE, tonic)),
    });
  }
  candidates.sort((left, right) => right.correlation - left.correlation);
  const best = candidates[0];
  const second = candidates[1];
  if (!best) {
    return null;
  }
  const confidence = clamp(
    (best.correlation - (second?.correlation ?? 0)) / 0.18,
    0,
    1,
  );
  return {
    key: `${PITCH_CLASSES[best.tonic]} ${best.mode}`,
    tonic: best.tonic,
    mode: best.mode,
    confidence,
    correlation: best.correlation,
  };
}
