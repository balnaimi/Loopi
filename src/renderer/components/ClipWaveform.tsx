import { useId, useMemo } from 'react';
import { audioEngine } from '@audio/engine';
import { buildClipWaveformPath } from '@/utils/clipWaveform';

interface ClipWaveformProps {
  sourceId: string;
  loopStart: number;
  loopEnd: number;
  repeats: number;
  width: number;
  height: number;
}

export function ClipWaveform({
  sourceId,
  loopStart,
  loopEnd,
  repeats,
  width,
  height,
}: ClipWaveformProps) {
  const rawId = useId();
  const patternId = `clip-wave-${rawId.replace(/[^a-zA-Z0-9_-]/g, '') || 'pattern'}`;
  const repeatCount = Math.max(1, Math.round(repeats));
  // Very high repeat counts are sub-pixel; a small tile still reads as texture.
  const repeatWidth = Math.max(2, width / repeatCount);

  const path = useMemo(() => {
    const buffer = audioEngine.getSourceBuffer(sourceId);
    const peaks = audioEngine.getSourcePeaks(sourceId);
    if (!buffer || !peaks) return '';

    const channels: Float32Array[] = [];
    for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
      channels.push(buffer.getChannelData(channel));
    }

    return buildClipWaveformPath({
      peaks,
      channels,
      sampleRate: buffer.sampleRate,
      loopStart,
      loopEnd,
      width: repeatWidth,
      height,
    });
  }, [sourceId, loopStart, loopEnd, repeatWidth, height]);

  if (!path) return null;

  return (
    <svg
      className="clip-waveform"
      width="100%"
      height="100%"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <pattern
          id={patternId}
          patternUnits="userSpaceOnUse"
          width={repeatWidth}
          height={height}
        >
          <path d={path} fill="rgba(255, 255, 255, 0.34)" />
          <rect
            x="0"
            y={height / 2 - 0.5}
            width={repeatWidth}
            height="1"
            fill="rgba(255, 255, 255, 0.12)"
          />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${patternId})`} />
    </svg>
  );
}
