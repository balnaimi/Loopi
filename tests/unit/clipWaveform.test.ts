import { describe, expect, it } from 'vitest';
import { computePeaks } from '@audio/peaks';
import { buildClipWaveformPath } from '@/utils/clipWaveform';

const sampleRate = 8000;
const samples = new Float32Array(sampleRate);
for (let index = 0; index < samples.length; index += 1) {
  const envelope = Math.sin((index / sampleRate) * Math.PI);
  samples[index] = Math.sin((index / sampleRate) * Math.PI * 2 * 6) * 0.7 * envelope;
}
const channels = [samples];
const peaks = computePeaks(channels);

describe('clip waveform path', () => {
  it('builds a waveform tile for a loop range', () => {
    const path = buildClipWaveformPath({
      peaks,
      channels,
      sampleRate,
      loopStart: 0,
      loopEnd: 1,
      width: 200,
      height: 36,
    });
    expect(path).toMatch(/^M/);
    expect(path).toContain('Z');
    expect(path.length).toBeGreaterThan(500);
  });

  it('caps the bar count for very wide thumbnails', () => {
    const path = buildClipWaveformPath({
      peaks,
      channels,
      sampleRate,
      loopStart: 0,
      loopEnd: 1,
      width: 4000,
      height: 36,
    });
    expect(path.match(/M/g)?.length).toBe(512);
  });

  it('returns no path for an empty range or an empty channel set', () => {
    expect(
      buildClipWaveformPath({
        peaks,
        channels,
        sampleRate,
        loopStart: 1,
        loopEnd: 1,
        width: 200,
        height: 36,
      }),
    ).toBe('');
    expect(
      buildClipWaveformPath({
        peaks,
        channels: [],
        sampleRate,
        loopStart: 0,
        loopEnd: 1,
        width: 200,
        height: 36,
      }),
    ).toBe('');
  });
});
