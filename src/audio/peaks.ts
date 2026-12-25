export interface PeakData {
  blockSize: number;
  frames: number;
  min: Float32Array;
  max: Float32Array;
}

/**
 * Build a compact min/max peak pyramid for waveform drawing. Peaks combine all
 * channels so the UI can render one waveform that represents the whole file.
 */
export function computePeaks(channels: Float32Array[], blockSize = 64): PeakData {
  const frameCount = channels[0]?.length ?? 0;
  const blockCount = Math.ceil(frameCount / blockSize);
  const min = new Float32Array(blockCount);
  const max = new Float32Array(blockCount);
  for (let block = 0; block < blockCount; block += 1) {
    const from = block * blockSize;
    const to = Math.min(frameCount, from + blockSize);
    let low = Infinity;
    let high = -Infinity;
    for (const channel of channels) {
      for (let i = from; i < to; i += 1) {
        const value = channel[i] ?? 0;
        if (value < low) low = value;
        if (value > high) high = value;
      }
    }
    if (!Number.isFinite(low)) low = 0;
    if (!Number.isFinite(high)) high = 0;
    min[block] = low;
    max[block] = high;
  }
  return { blockSize, frames: blockCount, min, max };
}

export interface PeakRange {
  min: number;
  max: number;
}

/**
 * Aggregate peaks for an arbitrary sample range. When zoomed in beyond the
 * pyramid resolution, falls back to scanning raw samples.
 */
export function peakRangeForSamples(
  peaks: PeakData,
  channels: Float32Array[],
  fromSample: number,
  toSample: number,
): PeakRange {
  const frameCount = channels[0]?.length ?? 0;
  const from = Math.max(0, Math.min(frameCount, Math.floor(fromSample)));
  const to = Math.max(from + 1, Math.min(frameCount, Math.ceil(toSample)));
  if (to - from < peaks.blockSize) {
    let low = Infinity;
    let high = -Infinity;
    for (const channel of channels) {
      for (let i = from; i < to; i += 1) {
        const value = channel[i] ?? 0;
        if (value < low) low = value;
        if (value > high) high = value;
      }
    }
    return {
      min: Number.isFinite(low) ? low : 0,
      max: Number.isFinite(high) ? high : 0,
    };
  }
  const firstBlock = Math.floor(from / peaks.blockSize);
  const lastBlock = Math.min(peaks.frames - 1, Math.floor((to - 1) / peaks.blockSize));
  let low = Infinity;
  let high = -Infinity;
  for (let block = firstBlock; block <= lastBlock; block += 1) {
    const minValue = peaks.min[block] ?? 0;
    const maxValue = peaks.max[block] ?? 0;
    if (minValue < low) low = minValue;
    if (maxValue > high) high = maxValue;
  }
  return {
    min: Number.isFinite(low) ? low : 0,
    max: Number.isFinite(high) ? high : 0,
  };
}
