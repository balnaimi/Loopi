import { describe, expect, it } from 'vitest';
import {
  audibleTrackIdsForRange,
  beatsToSeconds,
  buildArrangementIndex,
  clipDurationSeconds,
  clipEndBeats,
  clipEndSeconds,
  clipLoopProjectDuration,
  clipLoopSegment,
  clipFadeDurations,
  clipLinearGain,
  clipStartSeconds,
  countAudibleClips,
  isTrackAudible,
  loopNativeBeats,
  loopProjectBeatsPerSecond,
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
    fadeInMs: 2,
    fadeOutMs: 2,
  };

  it('measures loops in native beats and project time', () => {
    expect(loopRawDuration(loop)).toBe(8);
    expect(loopNativeBeats(loop, source)).toBe(16);
    expect(loopProjectDuration(loop, source, 100, true)).toBeCloseTo(9.6, 10);
    expect(loopProjectDuration(loop, source, 100, false)).toBe(8);
  });

  it('places clips on the project beat grid and converts to seconds', () => {
    expect(beatsToSeconds(4, 100)).toBeCloseTo(2.4, 10);
    expect(clipStartSeconds(clip, 100)).toBeCloseTo(2.4, 10);
    expect(clipDurationSeconds(clip, loop, source, 100, true)).toBeCloseTo(19.2, 10);
    expect(clipEndSeconds(clip, loop, source, 100, true)).toBeCloseTo(21.6, 10);
    expect(clipEndBeats(clip, loop, source, 100, true)).toBeCloseTo(36, 10);
  });

  it('trims a clip to part of its loop and keeps repeats and sync intact', () => {
    const trimmed = { ...clip, trimStart: 2, trimEnd: 6 };
    expect(clipLoopSegment(trimmed, loop)).toEqual({
      start: 2,
      end: 6,
      duration: 4,
      trimmed: true,
    });
    expect(clipLoopSegment({ trimStart: undefined, trimEnd: undefined }, loop)).toEqual({
      start: 0,
      end: 8,
      duration: 8,
      trimmed: false,
    });
    expect(clipLoopSegment({ trimStart: 4, trimEnd: 4 }, loop)).toEqual({
      start: 0,
      end: 8,
      duration: 8,
      trimmed: false,
    });
    expect(clipLoopProjectDuration(trimmed, loop, source, 100, true)).toBeCloseTo(4.8, 10);
    expect(clipLoopProjectDuration(trimmed, loop, source, 100, false)).toBeCloseTo(4, 10);
    expect(clipDurationSeconds(trimmed, loop, source, 100, true)).toBeCloseTo(9.6, 10);
    expect(clipEndBeats(trimmed, loop, source, 100, true)).toBeCloseTo(20, 10);
    expect(loopProjectBeatsPerSecond(120, 100, true)).toBe(2);
    expect(loopProjectBeatsPerSecond(120, 100, false)).toBeCloseTo(100 / 60, 10);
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
        fadeInMs: 2,
        fadeOutMs: 2,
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
        fadeInMs: 2,
        fadeOutMs: 2,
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

  it('clamps clip fades to the scheduled segment and skips fade-in on seek', () => {
    const fadeClip = { ...clip, fadeInMs: 200, fadeOutMs: 300 };
    expect(clipFadeDurations(fadeClip, 4, true)).toEqual({
      fadeIn: 0.2,
      fadeOut: 0.3,
    });
    expect(clipFadeDurations(fadeClip, 4, false)).toEqual({
      fadeIn: 0,
      fadeOut: 0.3,
    });
    expect(clipFadeDurations(fadeClip, 4, false, false)).toEqual({
      fadeIn: 0,
      fadeOut: 0,
    });
    expect(clipFadeDurations({ ...clip, fadeInMs: 1000, fadeOutMs: 1000 }, 1, true)).toEqual({
      fadeIn: 0.5,
      fadeOut: 0.5,
    });
    expect(clipFadeDurations({ ...clip, fadeInMs: 0, fadeOutMs: 0 }, 2, true)).toEqual({
      fadeIn: 0,
      fadeOut: 0,
    });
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

  it('finds audible tracks overlapping an export range', () => {
    const project = createDefaultProject();
    project.bpm = 120;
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
        fadeInMs: 2,
        fadeOutMs: 2,
      },
    ];
    // At 120 BPM, clip 1 covers 2s..18s and clip 2 starts at 12s.
    expect(audibleTrackIdsForRange(project, 0, 10)).toEqual(['track_1']);
    expect(audibleTrackIdsForRange(project, 15, 17)).toEqual(['track_1', 'track_2']);
    expect(audibleTrackIdsForRange(project, 0, 20)).toEqual(['track_1', 'track_2']);
    expect(audibleTrackIdsForRange(project, 30, 40)).toEqual([]);
    project.tracks[0].muted = true;
    expect(audibleTrackIdsForRange(project, 0, 20)).toEqual(['track_2']);
  });
});
