import { describe, expect, it } from 'vitest';
import {
  buildArrangementIndex,
  clipDurationSeconds,
  clipEndBeats,
  clipEndSeconds,
  clipLinearGain,
  clipStartSeconds,
  countAudibleClips,
  isTrackAudible,
  loopNativeBeats,
  loopProjectDuration,
  loopRawDuration,
  songEndBeats,
  songEndSeconds,
} from '@audio/arrangement';
import { createDefaultProject } from '@shared/projectFile';
import { sourceFixture, trackFixture } from './fixtures';

describe('arrangement timing', () => {
  const source = sourceFixture({ id: 'source_1', bpm: 120 });
  const loop = { id: 'loop_1', name: 'Loop', sourceId: 'source_1', start: 1, end: 9 };
  const clip = {
    id: 'clip_1',
    loopId: 'loop_1',
    trackId: 'track_1',
    startBeats: 4,
    repeats: 2,
    gainDb: -6,
  };

  it('measures loops in native beats and project time', () => {
    expect(loopRawDuration(loop)).toBe(8);
    expect(loopNativeBeats(loop, source)).toBe(16);
    expect(loopProjectDuration(loop, source, 100, true)).toBeCloseTo(9.6, 10);
    expect(loopProjectDuration(loop, source, 100, false)).toBe(8);
  });

  it('places clips on the project beat grid and converts to seconds', () => {
    expect(clipStartSeconds(clip, 100)).toBeCloseTo(2.4, 10);
    expect(clipDurationSeconds(clip, loop, source, 100, true)).toBeCloseTo(19.2, 10);
    expect(clipEndSeconds(clip, loop, source, 100, true)).toBeCloseTo(21.6, 10);
    expect(clipEndBeats(clip, loop, source, 100, true)).toBeCloseTo(36, 10);
  });

  it('finds the song end from the last clip', () => {
    const project = createDefaultProject();
    project.bpm = 100;
    project.syncToTempo = true;
    project.sources = [source];
    project.loops = [loop];
    project.tracks = [trackFixture({ id: 'track_1' }), trackFixture({ id: 'track_2' })];
    project.clips = [
      clip,
      {
        id: 'clip_2',
        loopId: 'loop_1',
        trackId: 'track_2',
        startBeats: 24,
        repeats: 1,
        gainDb: 0,
      },
    ];
    expect(songEndBeats(project)).toBeCloseTo(40, 10);
    expect(songEndSeconds(project)).toBeCloseTo(24, 10);
  });

  it('respects mute and solo when counting audible clips', () => {
    const project = createDefaultProject();
    project.bpm = 100;
    project.sources = [source];
    project.loops = [loop];
    project.tracks = [trackFixture({ id: 'track_1' }), trackFixture({ id: 'track_2' })];
    project.clips = [
      clip,
      {
        id: 'clip_2',
        loopId: 'loop_1',
        trackId: 'track_2',
        startBeats: 24,
        repeats: 1,
        gainDb: 0,
      },
    ];
    expect(countAudibleClips(project)).toEqual({ total: 2, audible: 2 });
    project.tracks[0].muted = true;
    expect(countAudibleClips(project)).toEqual({ total: 2, audible: 1 });
    project.tracks[0].muted = false;
    project.tracks[1].solo = true;
    const index = buildArrangementIndex(project);
    expect(index.hasSolo).toBe(true);
    expect(isTrackAudible(project.tracks[0], true)).toBe(false);
    expect(isTrackAudible(project.tracks[1], true)).toBe(true);
    expect(countAudibleClips(project)).toEqual({ total: 2, audible: 1 });
  });

  it('computes linear clip gain from clip and track levels', () => {
    const track = trackFixture({ id: 'track_1', volume: 0.5 });
    expect(clipLinearGain(clip, track, false)).toBeCloseTo(0.5 * 10 ** (-6 / 20), 10);
    expect(clipLinearGain(clip, { ...track, muted: true }, false)).toBe(0);
    expect(clipLinearGain(clip, track, true)).toBe(0);
    expect(clipLinearGain(clip, { ...track, solo: true }, true)).toBeCloseTo(
      0.5 * 10 ** (-6 / 20),
      10,
    );
  });
});
