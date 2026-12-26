import { beforeEach, describe, expect, it } from 'vitest';
import type { Loop } from '@shared/types';
import { useProjectStore } from '@/store/projectStore';
import { sourceFixture } from './fixtures';

function loop(id: string, sourceId: string, start: number, end: number): Loop {
  return { id, name: id, sourceId, start, end };
}

describe('batch loop actions', () => {
  beforeEach(() => {
    useProjectStore.getState().newProject();
  });

  it('adds a batch of loops as one undo step', () => {
    useProjectStore.getState().addSource(sourceFixture({ id: 'source_1' }));
    useProjectStore.getState().addLoops([
      loop('loop_1', 'source_1', 0, 2),
      loop('loop_2', 'source_1', 2, 4),
    ]);

    expect(useProjectStore.getState().loops.map((item) => item.id)).toEqual([
      'loop_1',
      'loop_2',
    ]);
    expect(useProjectStore.getState().past).toHaveLength(2);

    useProjectStore.getState().undo();
    expect(useProjectStore.getState().loops).toEqual([]);
    expect(useProjectStore.getState().sources).toHaveLength(1);

    useProjectStore.getState().redo();
    expect(useProjectStore.getState().loops).toHaveLength(2);
  });

  it('skips loops with missing sources and duplicate ids', () => {
    useProjectStore.getState().addSource(sourceFixture({ id: 'source_1' }));
    useProjectStore.getState().addLoops([
      loop('loop_1', 'source_1', 0, 2),
      loop('loop_1', 'source_1', 2, 4),
      loop('loop_missing', 'missing_source', 0, 2),
    ]);

    expect(useProjectStore.getState().loops.map((item) => item.id)).toEqual(['loop_1']);
    expect(useProjectStore.getState().past).toHaveLength(2);
  });
});

describe('batch clip and marker actions', () => {
  beforeEach(() => {
    useProjectStore.getState().newProject();
    const project = useProjectStore.getState();
    project.addSource(sourceFixture({ id: 'source_1' }));
    project.addLoop({ id: 'loop_1', name: 'Loop', sourceId: 'source_1', start: 0, end: 2 });
  });

  it('stores loop favorites and tags with undo support', () => {
    const project = useProjectStore.getState();
    project.setLoopFavorite('loop_1', true);
    project.setLoopTags('loop_1', ['  #drums ', 'hook', 'DRUMS', '', 'a'.repeat(30)]);
    let stored = useProjectStore.getState().loops[0];
    expect(stored?.favorite).toBe(true);
    expect(stored?.tags).toEqual(['drums', 'hook', 'a'.repeat(24)]);
    useProjectStore.getState().undo();
    stored = useProjectStore.getState().loops[0];
    expect(stored?.tags).toBeUndefined();
    expect(stored?.favorite).toBe(true);
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().loops[0]?.favorite).toBeUndefined();
  });

  it('updates and resets clip trims with undo support', () => {
    const project = useProjectStore.getState();
    project.addClip({
      id: 'clip_trim',
      loopId: 'loop_1',
      trackId: project.tracks[0]!.id,
      startBeats: 0,
      repeats: 1,
      gainDb: 0,
      fadeInMs: 2,
      fadeOutMs: 2,
    });
    const clip = useProjectStore.getState().clips[0]!;
    project.updateClip(clip.id, { trimStart: 1, trimEnd: 3 });
    expect(useProjectStore.getState().clips[0]?.trimStart).toBe(1);
    expect(useProjectStore.getState().clips[0]?.trimEnd).toBe(3);
    useProjectStore.getState().resetClipTrim(clip.id);
    expect(useProjectStore.getState().clips[0]?.trimStart).toBeUndefined();
    expect(useProjectStore.getState().clips[0]?.trimEnd).toBeUndefined();
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().clips[0]?.trimStart).toBe(1);
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().clips[0]?.trimStart).toBeUndefined();
  });

  it('adds, updates, and removes clips as single undo steps', () => {
    const project = useProjectStore.getState();
    const track = project.tracks[0]!;
    const clips = [
      {
        id: 'clip_1',
        loopId: 'loop_1',
        trackId: track.id,
        startBeats: 0,
        repeats: 1,
        gainDb: 0,
        fadeInMs: 2,
        fadeOutMs: 2,
      },
      {
        id: 'clip_2',
        loopId: 'loop_1',
        trackId: track.id,
        startBeats: 4,
        repeats: 1,
        gainDb: 0,
        fadeInMs: 2,
        fadeOutMs: 2,
      },
    ];
    const before = useProjectStore.getState().past.length;
    useProjectStore.getState().addClips(clips);
    expect(useProjectStore.getState().clips).toHaveLength(2);
    expect(useProjectStore.getState().past.length).toBe(before + 1);

    useProjectStore
      .getState()
      .updateClips([
        { id: 'clip_1', patch: { startBeats: 8 } },
        { id: 'clip_2', patch: { fadeInMs: 40 } },
      ]);
    expect(useProjectStore.getState().clips[0]?.startBeats).toBe(8);
    expect(useProjectStore.getState().clips[1]?.fadeInMs).toBe(40);

    useProjectStore.getState().removeClips(['clip_1', 'clip_2']);
    expect(useProjectStore.getState().clips).toHaveLength(0);
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().clips).toHaveLength(2);
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().clips[0]?.startBeats).toBe(0);
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().clips).toHaveLength(0);
  });

  it('adds, renames, deletes, and undoes markers', () => {
    const id = useProjectStore.getState().addMarker('Intro', 4);
    expect(id).not.toBeNull();
    expect(useProjectStore.getState().markers[0]).toMatchObject({
      name: 'Intro',
      beat: 4,
    });
    const markerId = id!;
    expect(useProjectStore.getState().addMarker('Duplicate', 4)).toBeNull();
    useProjectStore.getState().updateMarker(markerId, { name: 'Drop', beat: 8 });
    expect(useProjectStore.getState().markers[0]).toMatchObject({
      name: 'Drop',
      beat: 8,
    });
    useProjectStore.getState().removeMarker(markerId);
    expect(useProjectStore.getState().markers).toHaveLength(0);
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().markers[0]?.name).toBe('Drop');
  });

  it('stores and undoes meter and swing edits', () => {
    const store = useProjectStore.getState();
    store.setTimeSignature('3/4');
    store.setSwing(60);
    expect(useProjectStore.getState().timeSignature).toBe('3/4');
    expect(useProjectStore.getState().swing).toBe(60);
    expect(useProjectStore.getState().dirty).toBe(true);
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().swing).toBe(0);
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().timeSignature).toBe('4/4');
  });

  it('stores valid source trims and rejects empty ranges', () => {
    const store = useProjectStore.getState();
    store.addSource(sourceFixture({ id: 'source_trim', duration: 10 }));
    useProjectStore.getState().updateSource('source_trim', { trimStart: 2, trimEnd: 8 });
    let source = useProjectStore.getState().sources.find((item) => item.id === 'source_trim');
    expect(source?.trimStart).toBe(2);
    expect(source?.trimEnd).toBe(8);
    useProjectStore.getState().updateSource('source_trim', { trimEnd: 1 });
    source = useProjectStore.getState().sources.find((item) => item.id === 'source_trim');
    expect(source?.trimStart).toBe(2);
    expect(source?.trimEnd).toBe(8);
  });

  it('relinks a source path and clears any embedded payload', () => {
    useProjectStore.getState().addSource(
      sourceFixture({
        id: 'source_portable',
        path: '/missing/path.wav',
        embeddedAudio: 'QUJD',
      }),
    );
    useProjectStore.getState().relinkSource('source_portable', '/found/path.wav');
    const source = useProjectStore
      .getState()
      .sources.find((item) => item.id === 'source_portable');
    expect(source?.path).toBe('/found/path.wav');
    expect(source?.embeddedAudio).toBeUndefined();
    expect(useProjectStore.getState().dirty).toBe(true);
  });
});
