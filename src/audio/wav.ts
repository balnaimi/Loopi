export type WavBitDepth = 16 | 24 | 32;

export interface WavEncodeOptions {
  sampleRate: number;
  bitDepth: WavBitDepth;
  /** Channel samples, all with the same length. */
  channels: Float32Array[];
}

function clampSample(value: number): number {
  return Math.max(-1, Math.min(1, Number.isFinite(value) ? value : 0));
}

export function encodeWav({ sampleRate, bitDepth, channels }: WavEncodeOptions): Uint8Array {
  if (channels.length === 0) {
    throw new Error('Cannot encode WAV without channels.');
  }
  const frameCount = channels[0]?.length ?? 0;
  const channelCount = channels.length;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = channelCount * bytesPerSample;
  const dataSize = frameCount * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, bitDepth === 32 ? 3 : 1, true);
  view.setUint16(22, channelCount, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  const bytes = new Uint8Array(buffer);
  for (let frame = 0; frame < frameCount; frame += 1) {
    for (let channel = 0; channel < channelCount; channel += 1) {
      const rawSample = channels[channel]?.[frame] ?? 0;
      const sample = bitDepth === 32 ? (Number.isFinite(rawSample) ? rawSample : 0) : clampSample(rawSample);
      if (bitDepth === 16) {
        const value = Math.max(-32768, Math.min(32767, Math.round(sample * 32767)));
        view.setInt16(offset, value, true);
        offset += 2;
      } else if (bitDepth === 24) {
        const value = Math.max(-8388608, Math.min(8388607, Math.round(sample * 8388607)));
        bytes[offset] = value & 0xff;
        bytes[offset + 1] = (value >> 8) & 0xff;
        bytes[offset + 2] = (value >> 16) & 0xff;
        offset += 3;
      } else {
        view.setFloat32(offset, sample, true);
        offset += 4;
      }
    }
  }
  return bytes;
}

export function peakLevel(channels: Float32Array[]): number {
  let peak = 0;
  for (const channel of channels) {
    for (let i = 0; i < channel.length; i += 1) {
      const value = Math.abs(channel[i] ?? 0);
      if (value > peak) {
        peak = value;
      }
    }
  }
  return peak;
}

export function normalizeChannels(
  channels: Float32Array[],
  targetPeak = 10 ** (-0.1 / 20),
): { channels: Float32Array[]; peakBefore: number; gain: number } {
  const peakBefore = peakLevel(channels);
  if (!Number.isFinite(peakBefore) || peakBefore <= 0) {
    return { channels, peakBefore, gain: 1 };
  }
  const gain = targetPeak / peakBefore;
  const scaled = channels.map((channel) => {
    const output = new Float32Array(channel.length);
    for (let i = 0; i < channel.length; i += 1) {
      output[i] = (channel[i] ?? 0) * gain;
    }
    return output;
  });
  return { channels: scaled, peakBefore, gain };
}

export function scaleChannels(
  channels: Float32Array[],
  gain: number,
): Float32Array[] {
  if (!Number.isFinite(gain) || gain === 1) {
    return channels;
  }
  return channels.map((channel) => {
    const output = new Float32Array(channel.length);
    for (let index = 0; index < channel.length; index += 1) {
      output[index] = (channel[index] ?? 0) * gain;
    }
    return output;
  });
}
