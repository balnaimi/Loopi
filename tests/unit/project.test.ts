import { describe, expect, it } from 'vitest';
import { buildProjectFile, createDefaultProject, parseProjectFile } from '@shared/projectFile';
import { sourceFixture, trackFixture } from './fixtures';

describe('project file', () => {
  it('round trips project data', () => {
    const project = createDefaultProject();
    project.name = 'Test Song';
    project.bpm = 128;
    project.sources = [sourceFixture()];
    project.loops = [{ id: 'loop_1', name: 'Loop 1', sourceId: 'source_1', start: 0, end: 2 }];
    project.tracks[0].name = 'Drums';
    project.clips = [
      {
        id: 'clip_1',
        loopId: 'loop_1',
        trackId: project.tracks[0].id,
        startBeats: 4,
        repeats: 2,
        gainDb: -3,
      },
    ];
    const file = buildProjectFile(project);
    const parsed = parseProjectFile(JSON.stringify(file));
    expect(parsed.name).toBe('Test Song');
    expect(parsed.bpm).toBe(128);
    expect(parsed.sources).toEqual(project.sources);
    expect(parsed.loops).toEqual(project.loops);
    expect(parsed.clips).toEqual(project.clips);
    expect(parsed.tracks).toEqual(project.tracks);
  });

  it('drops references to missing sources, loops, and tracks', () => {
    const project = createDefaultProject();
    project.sources = [sourceFixture()];
    project.loops = [
      { id: 'ok', name: 'Ok', sourceId: 'source_1', start: 0, end: 2 },
      { id: 'bad', name: 'Bad', sourceId: 'missing', start: 0, end: 2 },
    ];
    project.clips = [
      {
        id: 'clip_ok',
        loopId: 'ok',
        trackId: project.tracks[0].id,
        startBeats: 0,
        repeats: 1,
        gainDb: 0,
      },
      {
        id: 'clip_bad',
        loopId: 'bad',
        trackId: project.tracks[0].id,
        startBeats: 0,
        repeats: 1,
        gainDb: 0,
      },
      {
        id: 'clip_bad2',
        loopId: 'ok',
        trackId: 'missing_track',
        startBeats: 0,
        repeats: 1,
        gainDb: 0,
      },
    ];
    const parsed = parseProjectFile(JSON.stringify(buildProjectFile(project)));
    expect(parsed.loops.map((loop) => loop.id)).toEqual(['ok']);
    expect(parsed.clips.map((clip) => clip.id)).toEqual(['clip_ok']);
  });

  it('rejects unrelated or corrupt files', () => {
    expect(() => parseProjectFile('not json')).toThrow();
    expect(() => parseProjectFile(JSON.stringify({ app: 'Other', version: 1 }))).toThrow();
    expect(() => parseProjectFile(JSON.stringify({ app: 'Loopi', version: 99 }))).toThrow();
  });

  it('creates one fallback track for empty projects', () => {
    const parsed = parseProjectFile(JSON.stringify({ app: 'Loopi', version: 1, tracks: [] }));
    expect(parsed.tracks).toHaveLength(1);
    expect(parsed.tracks[0].muted).toBe(false);
    expect(trackFixture().color).toMatch(/^#/);
  });
});
