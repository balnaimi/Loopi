import { describe, expect, it } from 'vitest';
import {
  analyzeTempo,
  detectOnsetPeaks,
  suggestFirstBeats,
  type AudioBufferLike,
} from '@audio/bpm';

function makeBuffer(samples: Float32Array, sampleRate = 44100): AudioBufferLike {
  return {
    sampleRate,
    numberOfChannels: 1,
    length: samples.length,
    duration: samples.length / sampleRate,
    getChannelData: () => samples,
  };
}

function addBurst(
  samples: Float32Array,
  sampleRate: number,
  time: number,
  frequency: number,
  gain: number,
  lengthMs = 45,
) {
  const start = Math.max(0, Math.round(time * sampleRate));
  const length = Math.round((lengthMs / 1000) * sampleRate);
  for (let i = 0; i < length && start + i < samples.length; i += 1) {
    const t = i / sampleRate;
    const envelope = Math.exp(-t * 45);
    samples[start + i] += Math.sin(2 * Math.PI * frequency * t) * envelope * gain;
  }
}

function makeClickTrack(
  bpm: number,
  seconds = 24,
  sampleRate = 44100,
  withOffbeats = false,
): AudioBufferLike {
  const samples = new Float32Array(Math.ceil(seconds * sampleRate));
  const beat = 60 / bpm;
  let index = 0;
  for (let time = 0; time < seconds; time += beat) {
    const accent = index % 4 === 0;
    addBurst(samples, sampleRate, time, accent ? 1500 : 1000, accent ? 0.9 : 0.65);
    if (index % 4 === 2) {
      addBurst(samples, sampleRate, time, 220, 0.8, 80);
    }
    if (withOffbeats) {
      addBurst(samples, sampleRate, time + beat / 2, 6000, 0.15, 15);
    }
    index += 1;
  }
  return makeBuffer(samples, sampleRate);
}

function isTempoOrOctave(result: number, expected: number): boolean {
  return [1, 2, 0.5].some((factor) => {
    const candidate = expected * factor;
    return result > candidate * 0.98 && result < candidate * 1.02;
  });
}

describe('analyzeTempo', () => {
  for (const bpm of [70, 90, 100, 120, 128, 140, 174]) {
    it(`detects ${bpm} BPM on a simple click track`, () => {
      const result = analyzeTempo(makeClickTrack(bpm));
      expect(isTempoOrOctave(result.bpm, bpm)).toBe(true);
    });
  }

  it('resolves octave ambiguity with an explicit file-name tempo hint', () => {
    const result = analyzeTempo(makeClickTrack(174), { tempoHint: 174 });
    expect(result.bpm).toBeGreaterThan(174 * 0.98);
    expect(result.bpm).toBeLessThan(174 * 1.02);
  });

  for (const bpm of [90, 120, 140]) {
    it(`detects ${bpm} BPM when quiet offbeat clicks are present`, () => {
      const result = analyzeTempo(makeClickTrack(bpm, 24, 44100, true));
      expect(isTempoOrOctave(result.bpm, bpm)).toBe(true);
    });
  }

  it('finds a grid offset after leading silence', () => {
    const sampleRate = 44100;
    const samples = new Float32Array(Math.ceil(12 * sampleRate));
    const lead = 0.75;
    const beat = 0.5;
    let index = 0;
    for (let t = lead; t < 11.5; t += beat) {
      addBurst(samples, sampleRate, t, 1200, 0.9);
      index += 1;
    }
    const result = analyzeTempo(makeBuffer(samples, sampleRate));
    expect(result.bpm).toBeCloseTo(120, 1);
    expect(result.gridOffset).toBeGreaterThan(lead - 0.04);
    expect(result.gridOffset).toBeLessThan(lead + 0.02);
    expect(index).toBeGreaterThan(10);
  });
});

describe('onset analysis', () => {
  it('reports rhythmic onset peaks in time order', () => {
    const peaks = detectOnsetPeaks(makeClickTrack(120, 8));
    expect(peaks.length).toBeGreaterThan(8);
    expect(peaks).toEqual(
      [...peaks].sort((a, b) => a.time - b.time),
    );
    expect(peaks.every((peak) => peak.strength > 0 && peak.strength <= 1)).toBe(true);
  });

  it('suggests the first beat of a loop and downbeat accents', () => {
    const suggestions = suggestFirstBeats(makeClickTrack(120, 16), 120, {
      maxSeconds: 2.5,
    });
    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions[0]?.time).toBeLessThan(0.06);
    expect(suggestions[0]?.confidence).toBeGreaterThan(0.35);
    expect(
      suggestions.every(
        (suggestion) =>
          suggestion.confidence >= 0 &&
          suggestion.confidence <= 1 &&
          suggestion.time >= 0,
      ),
    ).toBe(true);
  });

  it('finds a first beat after leading silence', () => {
    const sampleRate = 44100;
    const samples = new Float32Array(Math.ceil(12 * sampleRate));
    const lead = 0.75;
    for (let time = lead; time < 11.5; time += 0.5) {
      addBurst(samples, sampleRate, time, 1200, 0.9);
    }
    const suggestions = suggestFirstBeats(makeBuffer(samples, sampleRate), 120);
    expect(suggestions.length).toBeGreaterThan(0);
    expect(
      suggestions.some((suggestion) => Math.abs(suggestion.time - lead) < 0.08),
    ).toBe(true);
  });
});
