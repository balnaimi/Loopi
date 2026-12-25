import { describe, expect, it } from 'vitest';
import {
  defaultLoopRegion,
  durationToBars,
  durationToBeats,
  isWholeBars,
  snapTime,
  snapToBeatOrBar,
} from '@shared/grid';

describe('grid math', () => {
  it('computes beat and bar lengths', () => {
    expect(60 / 120).toBe(0.5);
    expect(durationToBeats(2, 120)).toBe(4);
    expect(durationToBars(8, 120)).toBe(4);
    expect(isWholeBars(8, 120)).toBe(true);
    expect(isWholeBars(7.9, 120)).toBe(false);
  });

  it('snaps to beats and bars from the grid origin', () => {
    expect(snapTime(0.13, 'beat', 120, 0, 10)).toBe(0);
    expect(snapTime(0.26, 'beat', 120, 0, 10)).toBe(0.5);
    expect(snapTime(1.1, 'bar', 120, 0, 10)).toBe(2);
    expect(snapTime(0.31, 'beat', 120, 0.3, 10)).toBeCloseTo(0.3, 6);
    expect(snapTime(0.58, 'beat', 120, 0.3, 10)).toBeCloseTo(0.8, 6);
    expect(snapTime(1, 'off', 120, 0, 10)).toBe(1);
  });

  it('snaps project beats to beat and bar lines', () => {
    expect(snapToBeatOrBar(1.4, 'beat')).toBe(1);
    expect(snapToBeatOrBar(1.9, 'beat')).toBe(2);
    expect(snapToBeatOrBar(3.1, 'bar')).toBe(4);
    expect(snapToBeatOrBar(4.9, 'bar')).toBe(4);
    expect(snapToBeatOrBar(6.1, 'bar')).toBe(8);
    expect(snapToBeatOrBar(5.2, 'bar')).toBe(4);
    expect(snapToBeatOrBar(5.2, 'off')).toBe(5.2);
  });

  it('creates a sensible default region', () => {
    const region = defaultLoopRegion({ duration: 16, bpm: 120, gridOffset: 0 });
    expect(region).toEqual({ start: 0, end: 8 });
    const short = defaultLoopRegion({ duration: 1.8, bpm: 120, gridOffset: 0 });
    expect(short).toEqual({ start: 0, end: 1.8 });
    const lead = defaultLoopRegion({ duration: 12, bpm: 120, gridOffset: 1 });
    expect(lead).toEqual({ start: 1, end: 9 });
    const shorter = defaultLoopRegion({ duration: 5, bpm: 120, gridOffset: 1 });
    expect(shorter).toEqual({ start: 1, end: 5 });
  });
});

import { bpmFromFileName, ensureExtension, safeFileName } from '@shared/util';

describe('filename helpers', () => {
  it('reads explicit tempo labels from file names', () => {
    expect(bpmFromFileName('KickLoop_128_BPM.wav')).toBe(128);
    expect(bpmFromFileName('loop (140bpm).wav')).toBe(140);
    expect(bpmFromFileName('BPM-87.5_snare.flac')).toBe(87.5);
    expect(bpmFromFileName('my_beat_120.wav')).toBeNull();
    expect(bpmFromFileName('kick.wav')).toBeNull();
  });

  it('builds safe file names and keeps extensions', () => {
    expect(safeFileName('My/Song:*?.wav')).toBe('My_Song___.wav');
    expect(ensureExtension('/tmp/song', '.wav')).toBe('/tmp/song.wav');
    expect(ensureExtension('/tmp/song.WAV', 'wav')).toBe('/tmp/song.WAV');
  });
});
