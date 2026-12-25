import { peakRangeForSamples, type PeakData } from '@audio/peaks';

export interface ClipWaveformPathOptions {
  peaks: PeakData;
  channels: Float32Array[];
  sampleRate: number;
  loopStart: number;
  loopEnd: number;
  width: number;
  height: number;
}

/**
 * Build one loop's SVG waveform tile. Arrangement clips repeat this tile with
 * an SVG pattern so large repeat counts never require a huge canvas buffer.
 */
export function buildClipWaveformPath({
  peaks,
  channels,
  sampleRate,
  loopStart,
  loopEnd,
  width,
  height,
}: ClipWaveformPathOptions): string {
  if (
    width <= 0 ||
    height <= 0 ||
    sampleRate <= 0 ||
    loopEnd <= loopStart ||
    channels.length === 0
  ) {
    return '';
  }

  const barCount = Math.max(12, Math.min(512, Math.ceil(width)));
  const barWidth = width / barCount;
  const loopDuration = loopEnd - loopStart;
  const centerY = height / 2;
  const amplitude = Math.max(1, height / 2 - 2);
  const commands: string[] = [];

  for (let bar = 0; bar < barCount; bar += 1) {
    const fromSample = (loopStart + (bar / barCount) * loopDuration) * sampleRate;
    const toSample = (loopStart + ((bar + 1) / barCount) * loopDuration) * sampleRate;
    const range = peakRangeForSamples(peaks, channels, fromSample, toSample);
    const x = bar * barWidth;
    const top = centerY - range.max * amplitude;
    const bottom = centerY - range.min * amplitude;
    commands.push(
      `M${x.toFixed(2)} ${top.toFixed(2)}h${barWidth.toFixed(2)}v${Math.max(1, bottom - top).toFixed(2)}h-${barWidth.toFixed(2)}Z`,
    );
  }

  return commands.join('');
}
