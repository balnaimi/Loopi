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
        fadeInMs: 12,
        fadeOutMs: 24,
      },
    ];
    project.markers = [{ id: 'marker_1', name: 'Drop', beat: 8 }];
    const file = buildProjectFile(project);
    const parsed = parseProjectFile(JSON.stringify(file));
    expect(parsed.name).toBe('Test Song');
    expect(parsed.bpm).toBe(128);
    expect(parsed.timeSignature).toBe('4/4');
    expect(parsed.swing).toBe(0);
    expect(parsed.sources).toEqual(project.sources);
    expect(parsed.loops).toEqual(project.loops);
    expect(parsed.clips).toEqual(project.clips);
    expect(parsed.tracks).toEqual(project.tracks);
    expect(parsed.markers).toEqual(project.markers);
  });

  it('round trips loop favorites and tags', () => {
    const project = createDefaultProject();
    project.sources = [sourceFixture()];
    project.loops = [
      {
        id: 'loop_1',
        name: 'Favourite',
        sourceId: 'source_1',
        start: 0,
        end: 2,
        favorite: true,
        tags: ['drums', 'hook'],
      },
    ];
    const parsed = parseProjectFile(JSON.stringify(buildProjectFile(project)));
    expect(parsed.loops[0]?.favorite).toBe(true);
    expect(parsed.loops[0]?.tags).toEqual(['drums', 'hook']);
  });

  it('round trips clip trim windows and accepts version 4 files', () => {
    const project = createDefaultProject();
    project.sources = [sourceFixture()];
    project.loops = [{ id: 'loop_1', name: 'Loop', sourceId: 'source_1', start: 0, end: 8 }];
    project.clips = [
      {
        id: 'clip_1',
        loopId: 'loop_1',
        trackId: project.tracks[0].id,
        startBeats: 0,
        repeats: 2,
        gainDb: 0,
        fadeInMs: 2,
        fadeOutMs: 2,
        trimStart: 1.5,
        trimEnd: 6,
      },
      {
        id: 'clip_2',
        loopId: 'loop_1',
        trackId: project.tracks[0].id,
        startBeats: 8,
        repeats: 1,
        gainDb: 0,
        fadeInMs: 2,
        fadeOutMs: 2,
      },
    ];
    const parsed = parseProjectFile(JSON.stringify(buildProjectFile(project)));
    expect(parsed.clips[0]?.trimStart).toBe(1.5);
    expect(parsed.clips[0]?.trimEnd).toBe(6);
    expect(parsed.clips[1]?.trimStart).toBeUndefined();
    expect(parsed.clips[1]?.trimEnd).toBeUndefined();

    const legacy = buildProjectFile(project) as unknown as Record<string, unknown>;
    legacy.version = 4;
    const parsedLegacy = parseProjectFile(JSON.stringify(legacy));
    expect(parsedLegacy.clips[0]?.trimStart).toBe(1.5);
  });

  it('opens version 3 project files with untagged loops and 4/4 defaults', () => {
    const project = createDefaultProject();
    project.sources = [sourceFixture()];
    project.loops = [{ id: 'loop_1', name: 'Loop', sourceId: 'source_1', start: 0, end: 2 }];
    const raw = buildProjectFile(project) as unknown as Record<string, unknown>;
    raw.version = 3;
    const parsed = parseProjectFile(JSON.stringify(raw));
    expect(parsed.loops[0]?.favorite).toBeUndefined();
    expect(parsed.loops[0]?.tags).toBeUndefined();
  });

  it('round trips meter, swing, and a source trim window', () => {
    const project = createDefaultProject();
    project.timeSignature = '6/8';
    project.swing = 62;
    project.sources = [sourceFixture({ trimStart: 1.5, trimEnd: 8 })];
    const parsed = parseProjectFile(JSON.stringify(buildProjectFile(project)));
    expect(parsed.timeSignature).toBe('6/8');
    expect(parsed.swing).toBe(62);
    expect(parsed.sources[0]?.trimStart).toBe(1.5);
    expect(parsed.sources[0]?.trimEnd).toBe(8);
  });

  it('defaults missing meter, swing, and trim fields for legacy files', () => {
    const project = createDefaultProject();
    project.sources = [sourceFixture()];
    const raw = buildProjectFile(project) as unknown as Record<string, unknown>;
    delete raw.timeSignature;
    delete raw.swing;
    const parsed = parseProjectFile(JSON.stringify(raw));
    expect(parsed.timeSignature).toBe('4/4');
    expect(parsed.swing).toBe(0);
    expect(parsed.sources[0]?.trimStart).toBeUndefined();
    expect(parsed.sources[0]?.trimEnd).toBeUndefined();
  });

  it('opens version 2 project files with new defaults', () => {
    const project = createDefaultProject();
    project.sources = [sourceFixture()];
    const raw = buildProjectFile(project) as unknown as Record<string, unknown>;
    raw.version = 2;
    delete raw.timeSignature;
    delete raw.swing;
    const parsed = parseProjectFile(JSON.stringify(raw));
    expect(parsed.timeSignature).toBe('4/4');
    expect(parsed.swing).toBe(0);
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
        fadeInMs: 2,
        fadeOutMs: 2,
      },
      {
        id: 'clip_bad',
        loopId: 'bad',
        trackId: project.tracks[0].id,
        startBeats: 0,
        repeats: 1,
        gainDb: 0,
        fadeInMs: 2,
        fadeOutMs: 2,
      },
      {
        id: 'clip_bad2',
        loopId: 'ok',
        trackId: 'missing_track',
        startBeats: 0,
        repeats: 1,
        gainDb: 0,
        fadeInMs: 2,
        fadeOutMs: 2,
      },
    ];
    const parsed = parseProjectFile(JSON.stringify(buildProjectFile(project)));
    expect(parsed.loops.map((loop) => loop.id)).toEqual(['ok']);
    expect(parsed.clips.map((clip) => clip.id)).toEqual(['clip_ok']);
  });

  it('loads legacy version 1 clips with the default edge fades', () => {
    const raw = {
      app: 'Loopi',
      version: 1,
      name: 'Legacy',
      bpm: 120,
      syncToTempo: true,
      sources: [sourceFixture()],
      loops: [{ id: 'loop_1', name: 'Loop', sourceId: 'source_1', start: 0, end: 2 }],
      tracks: [trackFixture()],
      clips: [
        {
          id: 'clip_legacy',
          loopId: 'loop_1',
          trackId: 'track_1',
          startBeats: 0,
          repeats: 1,
          gainDb: 0,
        },
      ],
    };
    const parsed = parseProjectFile(JSON.stringify(raw));
    expect(parsed.clips[0]?.fadeInMs).toBe(2);
    expect(parsed.clips[0]?.fadeOutMs).toBe(2);
    expect(parsed.markers).toEqual([]);
  });

  it('preserves embedded audio payloads in portable projects', () => {
    const project = createDefaultProject();
    project.sources = [sourceFixture({ embeddedAudio: 'QUJDREVG' })];
    const parsed = parseProjectFile(JSON.stringify(buildProjectFile(project)));
    expect(parsed.sources[0]?.embeddedAudio).toBe('QUJDREVG');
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
