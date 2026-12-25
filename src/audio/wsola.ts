/**
 * Pitch-preserving time stretching for seamless audio loops.
 *
 * The loop is treated as circular: its tail is prepended and its head is
 * appended before WSOLA overlap-add processing. The extra material absorbs the
 * windowed fade-in and fade-out of the first and last frames, so the returned
 * loop has full level and continuous content at both boundaries.
 */

export interface StretchResult {
  channels: Float32Array[];
}

export const WSOLA_CONSTANTS = {
  WINDOW_SIZE: 2048,
  SYNTHESIS_HOP: 1024,
  SEARCH_RADIUS_SECONDS: 0.01,
  COARSE_STEP: 4,
} as const;

function hannWindow(size: number): Float32Array {
  const window = new Float32Array(size);
  for (let i = 0; i < size; i += 1) {
    window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1));
  }
  return window;
}

function circularSource(channels: Float32Array[], pre: number, post: number): Float32Array[] {
  const inputLength = channels[0]?.length ?? 0;
  const extendedLength = inputLength + pre + post;
  return channels.map((channel) => {
    const extended = new Float32Array(extendedLength);
    for (let i = 0; i < extendedLength; i += 1) {
      let sourceIndex = (i - pre) % inputLength;
      if (sourceIndex < 0) {
        sourceIndex += inputLength;
      }
      extended[i] = channel[sourceIndex] ?? 0;
    }
    return extended;
  });
}

function monoMix(channels: Float32Array[]): Float32Array {
  const length = channels[0]?.length ?? 0;
  const mono = new Float32Array(length);
  if (channels.length === 0) {
    return mono;
  }
  for (const channel of channels) {
    for (let i = 0; i < length; i += 1) {
      mono[i] += channel[i] ?? 0;
    }
  }
  const scale = 1 / channels.length;
  for (let i = 0; i < length; i += 1) {
    mono[i] *= scale;
  }
  return mono;
}

function correlate(
  template: Float32Array,
  source: Float32Array,
  candidate: number,
  length: number,
  step: number,
): number {
  let dot = 0;
  let energy = 0;
  for (let i = 0; i < length; i += step) {
    const a = template[i] ?? 0;
    const b = source[candidate + i] ?? 0;
    dot += a * b;
    energy += b * b;
  }
  return energy > 1e-12 ? dot / Math.sqrt(energy) : -Infinity;
}

function findBestMatch(
  mono: Float32Array,
  template: Float32Array,
  ideal: number,
  searchRadius: number,
  templateLength: number,
  maxStart: number,
): number {
  const coarseFrom = Math.max(0, ideal - searchRadius);
  const coarseTo = Math.min(maxStart, ideal + searchRadius);
  let bestStart = Math.max(0, Math.min(maxStart, ideal));
  let bestScore = -Infinity;
  for (let candidate = coarseFrom; candidate <= coarseTo; candidate += WSOLA_CONSTANTS.COARSE_STEP) {
    const score = correlate(template, mono, candidate, templateLength, WSOLA_CONSTANTS.COARSE_STEP);
    if (score > bestScore) {
      bestScore = score;
      bestStart = candidate;
    }
  }
  const fineFrom = Math.max(0, bestStart - WSOLA_CONSTANTS.COARSE_STEP);
  const fineTo = Math.min(maxStart, bestStart + WSOLA_CONSTANTS.COARSE_STEP);
  for (let candidate = fineFrom; candidate <= fineTo; candidate += 1) {
    const score = correlate(template, mono, candidate, templateLength, 1);
    if (score > bestScore) {
      bestScore = score;
      bestStart = candidate;
    }
  }
  return bestStart;
}

export interface StretchOptions {
  windowSize?: number;
  searchRadiusSeconds?: number;
  yieldMs?: number;
  onProgress?: (progress: number) => void;
}

interface CircularParams {
  outputLength: number;
  pre: number;
  preTarget: number;
  searchRadius: number;
  windowSize: number;
  hop: number;
}

function prepareCircularParams(
  inputLength: number,
  targetLength: number,
  sampleRate: number,
  options: StretchOptions,
): CircularParams {
  const windowSize = options.windowSize ?? WSOLA_CONSTANTS.WINDOW_SIZE;
  const hop = Math.floor(windowSize / 2);
  const ratio = targetLength / Math.max(1, inputLength);
  // A generous circular pre-roll lets the overlap-add settle into its steady
  // state before the trimmed loop begins, so loop boundaries keep full level
  // and transients are not split between the first and second synthesis frames.
  const pre = Math.max(1, Math.ceil((windowSize * 4) / ratio));
  const preTarget = Math.round(pre * ratio);
  const searchRadius = Math.max(
    2,
    Math.round((options.searchRadiusSeconds ?? WSOLA_CONSTANTS.SEARCH_RADIUS_SECONDS) * sampleRate),
  );
  return {
    outputLength: targetLength + preTarget * 2,
    pre,
    preTarget,
    searchRadius,
    windowSize,
    hop,
  };
}

export async function stretchLoop(
  inputChannels: Float32Array[],
  targetLength: number,
  sampleRate: number,
  options: StretchOptions = {},
): Promise<StretchResult> {
  if (inputChannels.length === 0) {
    return { channels: [] };
  }
  const inputLength = inputChannels[0]?.length ?? 0;
  const wantedLength = Math.max(1, Math.round(targetLength));
  if (inputLength === 0) {
    return {
      channels: inputChannels.map(() => new Float32Array(wantedLength)),
    };
  }

  // Avoid processing when the requested duration is effectively identical.
  if (Math.abs(wantedLength - inputLength) <= Math.max(2, Math.round(inputLength * 0.00005))) {
    return {
      channels: inputChannels.map((channel) => {
        const output = new Float32Array(wantedLength);
        output.set(channel.subarray(0, Math.min(inputLength, wantedLength)));
        return output;
      }),
    };
  }

  const params = prepareCircularParams(inputLength, wantedLength, sampleRate, options);
  const { outputLength, pre, preTarget, searchRadius, windowSize, hop } = params;
  const extended = circularSource(inputChannels, pre, pre);
  const mono = monoMix(extended);
  const window = hannWindow(windowSize);
  const templateLength = hop;
  const channelCount = extended.length;
  const extendedLength = extended[0]?.length ?? 0;
  const maxStart = Math.max(0, extendedLength - windowSize);
  const frameCount =
    outputLength > windowSize ? Math.ceil((outputLength - windowSize) / hop) + 1 : 1;
  const outputs = Array.from({ length: channelCount }, () => new Float32Array(outputLength));
  const template = new Float32Array(templateLength);
  const yieldMs = options.yieldMs ?? 10;
  let lastYield = globalThis.performance?.now?.() ?? Date.now();

  let previousStart = 0;
  for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) {
    const outputStart = frameIndex * hop;
    const ideal = frameCount <= 1
      ? 0
      : Math.round((frameIndex * (extendedLength - windowSize)) / (frameCount - 1));
    const idealStart = Math.max(0, Math.min(maxStart, ideal));

    let analysisStart: number;
    if (frameIndex === 0) {
      analysisStart = 0;
    } else {
      const templateStart = Math.max(0, previousStart + hop);
      for (let i = 0; i < templateLength; i += 1) {
        template[i] = mono[templateStart + i] ?? 0;
      }
      analysisStart = findBestMatch(
        mono,
        template,
        idealStart,
        searchRadius,
        templateLength,
        maxStart,
      );
    }
    previousStart = analysisStart;

    for (let i = 0; i < windowSize; i += 1) {
      const position = outputStart + i;
      if (position >= outputLength) {
        break;
      }
      const gain = window[i] ?? 0;
      for (let channel = 0; channel < channelCount; channel += 1) {
        outputs[channel][position] += (extended[channel][analysisStart + i] ?? 0) * gain;
      }
    }

    if (options.onProgress) {
      options.onProgress((frameIndex + 1) / frameCount);
    }
    const now = globalThis.performance?.now?.() ?? Date.now();
    if (now - lastYield >= yieldMs) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      lastYield = globalThis.performance?.now?.() ?? Date.now();
    }
  }

  const result = outputs.map((output) => {
    const trimmed = new Float32Array(wantedLength);
    for (let i = 0; i < wantedLength; i += 1) {
      trimmed[i] = output[preTarget + i] ?? 0;
    }
    return trimmed;
  });
  return { channels: result };
}
