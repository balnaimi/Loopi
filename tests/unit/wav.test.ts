import { describe, expect, it } from 'vitest';
import { encodeWav, normalizeChannels, peakLevel } from '@audio/wav';

function header(text: Uint8Array, offset: number, length: number): string {
  return new TextDecoder().decode(text.subarray(offset, offset + length));
}

describe('encodeWav', () => {
  it('writes a valid 16-bit stereo header and samples', () => {
    const left = new Float32Array([0, 0.5, -0.5]);
    const right = new Float32Array([1, -1, 0.25]);
    const bytes = encodeWav({ sampleRate: 44100, bitDepth: 16, channels: [left, right] });
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(header(bytes, 0, 4)).toBe('RIFF');
    expect(header(bytes, 8, 4)).toBe('WAVE');
    expect(header(bytes, 12, 4)).toBe('fmt ');
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(2);
    expect(view.getUint32(24, true)).toBe(44100);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(3 * 2 * 2);
    expect(view.getInt16(44, true)).toBe(0);
    expect(view.getInt16(46, true)).toBe(32767);
    expect(view.getInt16(48, true)).toBe(Math.round(0.5 * 32767));
    expect(view.getInt16(50, true)).toBe(-32767);
  });

  it('encodes 24-bit PCM at the right size', () => {
    const channel = new Float32Array([0, 1, -1]);
    const bytes = encodeWav({ sampleRate: 48000, bitDepth: 24, channels: [channel] });
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(34, true)).toBe(24);
    expect(view.getUint32(40, true)).toBe(9);
    expect(bytes.length).toBe(53);
    expect(view.getUint8(47)).toBe(255);
    expect(view.getUint8(48)).toBe(255);
    expect(view.getUint8(49)).toBe(127);
  });

  it('writes IEEE float format for 32-bit', () => {
    const channel = new Float32Array([0.1, -0.2]);
    const bytes = encodeWav({ sampleRate: 44100, bitDepth: 32, channels: [channel] });
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getUint16(20, true)).toBe(3);
    expect(view.getUint16(34, true)).toBe(32);
    expect(view.getFloat32(44, true)).toBeCloseTo(0.1, 5);
    expect(view.getFloat32(48, true)).toBeCloseTo(-0.2, 5);
  });

  it('keeps out-of-range values in 32-bit float files', () => {
    const channel = new Float32Array([1.5, -2]);
    const bytes = encodeWav({ sampleRate: 44100, bitDepth: 32, channels: [channel] });
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getFloat32(44, true)).toBeCloseTo(1.5, 5);
    expect(view.getFloat32(48, true)).toBeCloseTo(-2, 5);
  });
});

describe('normalizeChannels', () => {
  it('scales peaks to the target without changing relative balance', () => {
    const left = new Float32Array([0.25, -0.5]);
    const right = new Float32Array([0.125, 0]);
    expect(peakLevel([left, right])).toBe(0.5);
    const normalized = normalizeChannels([left, right], 0.5);
    expect(normalized.peakBefore).toBe(0.5);
    expect(normalized.gain).toBeCloseTo(1, 6);
    expect(normalized.channels[0][1]).toBeCloseTo(-0.5, 6);
    const louder = normalizeChannels([left], 0.25);
    expect(peakLevel(louder.channels)).toBeCloseTo(0.25, 6);
  });
});
