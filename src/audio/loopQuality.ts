import { clamp } from '@shared/util';
import type { Region } from '@shared/types';
import type { AudioBufferLike } from './bpm';

export const LOOP_CLIPPING_LEVEL = 0.999;
export const LOOP_DC_OFFSET_LIMIT = 0.01;
export const LOOP_EDGE_STEP_LIMIT = 0.04;

export type LoopHealthIssue = 'clipping' | 'dc-offset' | 'edge-pop';

export interface LoopHealth {
  peak: number;
  dcOffset: number;
  edgeStep: number;
  issues: LoopHealthIssue[];
}

export interface LoopHealthOptions {
  clippingThreshold?: number;
  dcOffsetThreshold?: number;
  edgeStepThreshold?: number;
}

const EMPTY_HEALTH: LoopHealth = {
  peak: 0,
  dcOffset: 0,
  edgeStep: 0,
  issues: [],
};

/**
 * Inspect the audio that will be looped. The edge measurement compares the
 * first and last samples, which is the step the listener hears on loop-wrap.
 */
export function analyzeLoopHealth(
  buffer: AudioBufferLike,
  region: Region,
  options: LoopHealthOptions = {},
): LoopHealth {
  const sampleRate = buffer.sampleRate;
  if (
    buffer.length === 0 ||
    buffer.numberOfChannels < 1 ||
    sampleRate <= 0 ||
    region.end - region.start <= 0
  ) {
    return EMPTY_HEALTH;
  }
  const start = clamp(region.start, 0, buffer.duration);
  const end = clamp(region.end, 0, buffer.duration);
  const startSample = clamp(Math.round(start * sampleRate), 0, buffer.length - 1);
  const endSample = clamp(Math.round(end * sampleRate), startSample + 1, buffer.length);
  if (endSample - startSample < 1) {
    return EMPTY_HEALTH;
  }
  const clippingThreshold = options.clippingThreshold ?? LOOP_CLIPPING_LEVEL;
  const dcOffsetThreshold = options.dcOffsetThreshold ?? LOOP_DC_OFFSET_LIMIT;
  const edgeStepThreshold = options.edgeStepThreshold ?? LOOP_EDGE_STEP_LIMIT;

  let peak = 0;
  let dcOffset = 0;
  let edgeStep = 0;
  let overFullScale = false;
  let longestClippedRun = 0;
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const data = buffer.getChannelData(channel);
    let sum = 0;
    let channelPeak = 0;
    let run = 0;
    for (let index = startSample; index < endSample; index += 1) {
      const value = data[index] ?? 0;
      sum += value;
      const magnitude = Math.abs(value);
      if (magnitude > channelPeak) channelPeak = magnitude;
      if (magnitude > 1.0001) overFullScale = true;
      if (magnitude >= clippingThreshold) {
        run += 1;
        if (run > longestClippedRun) longestClippedRun = run;
      } else {
        run = 0;
      }
    }
    const first = data[startSample] ?? 0;
    const last = data[endSample - 1] ?? 0;
    peak = Math.max(peak, channelPeak);
    dcOffset = Math.max(dcOffset, Math.abs(sum / (endSample - startSample)));
    edgeStep = Math.max(edgeStep, Math.abs(first - last));
  }

  const issues: LoopHealthIssue[] = [];
  if (overFullScale || longestClippedRun >= 3) issues.push('clipping');
  if (dcOffset > dcOffsetThreshold) issues.push('dc-offset');
  if (edgeStep > edgeStepThreshold) issues.push('edge-pop');
  return { peak, dcOffset, edgeStep, issues };
}

function monoSample(
  buffer: AudioBufferLike,
  channels: Float32Array[],
  index: number,
): number {
  if (index < 0 || index >= buffer.length || channels.length === 0) return 0;
  let sum = 0;
  for (const data of channels) {
    sum += data[index] ?? 0;
  }
  return sum / channels.length;
}

/**
 * Find the closest zero crossing to a target time. A limited search radius
 * keeps the loop grid intact while removing tiny edge discontinuities.
 */
export function nearestZeroCrossing(
  buffer: AudioBufferLike,
  time: number,
  searchSeconds = 0.03,
): number | null {
  if (
    buffer.length < 2 ||
    buffer.numberOfChannels < 1 ||
    buffer.sampleRate <= 0 ||
    !Number.isFinite(time)
  ) {
    return null;
  }
  const channels: Float32Array[] = [];
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    channels.push(buffer.getChannelData(channel));
  }
  const sampleRate = buffer.sampleRate;
  const radius = Math.max(0, searchSeconds);
  const center = Math.round(clamp(time, 0, buffer.duration) * sampleRate);
  const from = Math.max(0, Math.floor((clamp(time, 0, buffer.duration) - radius) * sampleRate));
  const to = Math.min(
    buffer.length - 2,
    Math.ceil((clamp(time, 0, buffer.duration) + radius) * sampleRate),
  );
  if (to < from) {
    return null;
  }
  let best: number | null = null;
  let bestDistance = Infinity;
  for (let index = from; index <= to; index += 1) {
    const left = monoSample(buffer, channels, index);
    const right = monoSample(buffer, channels, index + 1);
    if (left === 0) {
      const distance = Math.abs(index - center);
      if (distance < bestDistance) {
        best = index / sampleRate;
        bestDistance = distance;
      }
      continue;
    }
    if ((left < 0 && right >= 0) || (left > 0 && right <= 0)) {
      const denominator = left - right;
      const offset = Math.abs(denominator) > 1e-12 ? left / denominator : 0;
      const crossing = (index + offset) / sampleRate;
      const distance = Math.abs(crossing - time);
      if (distance < bestDistance) {
        best = crossing;
        bestDistance = distance;
      }
    }
  }
  return best;
}

export function snapRegionToZeroCrossings(
  buffer: AudioBufferLike,
  region: Region,
  options: { searchSeconds?: number; minimumDuration?: number | null } = {},
): Region {
  const searchSeconds = options.searchSeconds ?? 0.03;
  const start = nearestZeroCrossing(buffer, region.start, searchSeconds) ?? region.start;
  const end = nearestZeroCrossing(buffer, region.end, searchSeconds) ?? region.end;
  const minimumDuration = options.minimumDuration ?? 0;
  if (minimumDuration !== null && end - start < minimumDuration) {
    return { ...region };
  }
  return {
    start: clamp(start, 0, region.end - minimumDuration),
    end: clamp(end, region.start + minimumDuration, buffer.duration),
  };
}
