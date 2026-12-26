import type {
  FlacOptions,
  LoadedCodec,
  Mp3Options,
  VorbisOptions,
} from '@cp949/wasm-media-encoders';
import type { AudioExportFormat } from '@shared/export';
import { MP3_EXPORT_KBPS, OGG_EXPORT_VORBIS_QUALITY } from '@shared/export';
import { encodeWav, type WavBitDepth } from './wav';
import mp3WasmUrl from '@cp949/wasm-media-encoders/wasm/mp3.wasm?url';
import flacWasmUrl from '@cp949/wasm-media-encoders/wasm/flac.wasm?url';
import vorbisWasmUrl from '@cp949/wasm-media-encoders/wasm/vorbis.wasm?url';

export interface AudioExportSource {
  channels: Float32Array[];
  sampleRate: number;
}

export interface AudioEncodeOptions {
  format: AudioExportFormat;
  bitDepth: WavBitDepth;
  signal?: AbortSignal;
  onProgress?: (encodedFrames: number) => void;
}

let mp3Codec: Promise<LoadedCodec<Mp3Options>> | null = null;
let flacCodec: Promise<LoadedCodec<FlacOptions>> | null = null;
let vorbisCodec: Promise<LoadedCodec<VorbisOptions>> | null = null;
const wasmBytes = new Map<string, Promise<Uint8Array>>();

async function readWasmBytes(url: string): Promise<Uint8Array> {
  const resolved = new URL(url, window.location.href);
  if (resolved.protocol === 'file:') {
    return window.loopi.readFile(decodeURIComponent(resolved.pathname));
  }
  const response = await fetch(resolved);
  if (!response.ok) {
    throw new Error(`Could not load encoder module (${response.status}).`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

function getWasmBytes(url: string): Promise<Uint8Array> {
  let pending = wasmBytes.get(url);
  if (!pending) {
    pending = readWasmBytes(url);
    wasmBytes.set(url, pending);
    pending.catch(() => {
      wasmBytes.delete(url);
    });
  }
  return pending;
}

async function getMp3Codec(): Promise<LoadedCodec<Mp3Options>> {
  if (!mp3Codec) {
    mp3Codec = Promise.all([
      import('@cp949/wasm-media-encoders/mp3'),
      getWasmBytes(mp3WasmUrl),
    ]).then(([mod, wasm]) => mod.loadCodec({ wasm }));
  }
  try {
    return await mp3Codec;
  } catch (error) {
    mp3Codec = null;
    throw error;
  }
}

async function getFlacCodec(): Promise<LoadedCodec<FlacOptions>> {
  if (!flacCodec) {
    flacCodec = Promise.all([
      import('@cp949/wasm-media-encoders/flac'),
      getWasmBytes(flacWasmUrl),
    ]).then(([mod, wasm]) => mod.loadCodec({ wasm }));
  }
  try {
    return await flacCodec;
  } catch (error) {
    flacCodec = null;
    throw error;
  }
}

async function getVorbisCodec(): Promise<LoadedCodec<VorbisOptions>> {
  if (!vorbisCodec) {
    vorbisCodec = Promise.all([
      import('@cp949/wasm-media-encoders/vorbis'),
      getWasmBytes(vorbisWasmUrl),
    ]).then(([mod, wasm]) => mod.loadCodec({ wasm }));
  }
  try {
    return await vorbisCodec;
  } catch (error) {
    vorbisCodec = null;
    throw error;
  }
}

export async function encodeRenderedAudio(
  audio: AudioExportSource,
  options: AudioEncodeOptions,
): Promise<Uint8Array> {
  const { channels, sampleRate } = audio;
  if (channels.length !== 1 && channels.length !== 2) {
    throw new Error('Audio export supports mono and stereo files.');
  }
  if (options.format === 'wav') {
    return encodeWav({
      sampleRate,
      bitDepth: options.bitDepth,
      channels,
    });
  }
  if (options.format === 'flac') {
    const codec = await getFlacCodec();
    const result = await codec.encodeAudio({
      sampleRate,
      pcm: channels,
      bitDepth: options.bitDepth === 16 ? 16 : 24,
      signal: options.signal,
      onProgress: options.onProgress,
    });
    return result.bytes;
  }
  if (options.format === 'mp3') {
    const codec = await getMp3Codec();
    const result = await codec.encodeAudio({
      sampleRate,
      pcm: channels,
      rateControl: { mode: 'cbr', kbps: MP3_EXPORT_KBPS as 256 },
      signal: options.signal,
      onProgress: options.onProgress,
    });
    return result.bytes;
  }
  const codec = await getVorbisCodec();
  const result = await codec.encodeAudio({
    sampleRate,
    pcm: channels,
    vbrQuality: OGG_EXPORT_VORBIS_QUALITY,
    signal: options.signal,
    onProgress: options.onProgress,
  });
  return result.bytes;
}
