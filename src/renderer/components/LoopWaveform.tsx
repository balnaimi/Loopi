import { memo, useMemo } from 'react';
import { audioEngine } from '@audio/engine';
import { useProjectStore } from '@/store/projectStore';
import { buildClipWaveformPath } from '@/utils/clipWaveform';

interface LoopWaveformProps {
  sourceId: string;
  start: number;
  end: number;
  width?: number;
  height?: number;
}

export const LoopWaveform = memo(function LoopWaveform({
  sourceId,
  start,
  end,
  width = 120,
  height = 20,
}: LoopWaveformProps) {
  const audioRevision = useProjectStore((state) => state.audioRevision);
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
      loopStart: start,
      loopEnd: end,
      width,
      height,
    });
  }, [sourceId, start, end, width, height, audioRevision]);

  if (!path) {
    return <span className="loop-waveform is-empty" aria-hidden="true" />;
  }

  return (
    <svg
      className="loop-waveform"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <path d={path} fill="currentColor" />
    </svg>
  );
});
