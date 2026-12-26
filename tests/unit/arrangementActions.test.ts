import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearClipClipboard,
  copySelectedClips,
  cutSelectedClips,
  deleteSelectedClips,
  duplicateClipsInPlace,
  duplicateSelectedClips,
  pasteClipsAtPlayhead,
  selectAllClips,
} from '@/actions/arrangementActions';
import { useProjectStore } from '@/store/projectStore';
import { useTransportStore } from '@/store/transportStore';
import { useUiStore } from '@/store/uiStore';
import { sourceFixture } from './fixtures';

function setupProject() {
  useProjectStore.getState().newProject();
  const project = useProjectStore.getState();
  project.addSource(sourceFixture({ id: 'source_1', duration: 16 }));
  project.addLoop({
    id: 'loop_1',
    name: 'Loop',
    sourceId: 'source_1',
    start: 0,
    end: 2,
  });
  const tracks = useProjectStore.getState().tracks;
  useProjectStore.getState().addClips([
    {
      id: 'clip_a',
      loopId: 'loop_1',
      trackId: tracks[0]!.id,
      startBeats: 0,
      repeats: 1,
      gainDb: 0,
      fadeInMs: 2,
      fadeOutMs: 2,
    },
    {
      id: 'clip_b',
      loopId: 'loop_1',
      trackId: tracks[1]!.id,
      startBeats: 8,
      repeats: 1,
      gainDb: 0,
      fadeInMs: 2,
      fadeOutMs: 2,
    },
  ]);
  useUiStore.setState({
    selectedTrackId: tracks[0]!.id,
    selectedClipId: 'clip_a',
    selectedClipIds: ['clip_a'],
    snap: 'bar',
  });
  useTransportStore.setState({ songPosition: 4 });
  return { tracks };
}

describe('arrangement clip clipboard and batch selection', () => {
  beforeEach(() => {
    clearClipClipboard();
    setupProject();
  });

  it('copies and pastes a clip at the playhead on the selected track', () => {
    expect(copySelectedClips()).toBe(true);
    const pasted = pasteClipsAtPlayhead();
    expect(pasted).toHaveLength(1);
    expect(pasted[0]).toMatchObject({
      loopId: 'loop_1',
      trackId: useUiStore.getState().selectedTrackId,
      startBeats: 8,
    });
    expect(useUiStore.getState().selectedClipIds).toEqual([pasted[0]!.id]);
  });

  it('cuts selected clips and pastes a copy group with relative track offsets', () => {
    useUiStore.getState().setSelectedClips(['clip_a', 'clip_b']);
    expect(cutSelectedClips()).toBe(true);
    expect(useProjectStore.getState().clips).toHaveLength(0);

    const pasted = pasteClipsAtPlayhead();
    expect(pasted).toHaveLength(2);
    expect(pasted.map((clip) => clip.startBeats)).toEqual([8, 16]);
    const tracks = useProjectStore.getState().tracks;
    expect(pasted.map((clip) => clip.trackId)).toEqual([tracks[0]!.id, tracks[1]!.id]);
  });

  it('duplicates a selected group after its span and can select all clips', () => {
    useUiStore.getState().setSelectedClips(['clip_a', 'clip_b']);
    const copies = duplicateSelectedClips();
    expect(copies).toHaveLength(2);
    expect(copies.map((clip) => clip.startBeats)).toEqual([12, 20]);
    expect(useProjectStore.getState().clips).toHaveLength(4);

    useUiStore.getState().setSelectedClips([]);
    selectAllClips();
    expect(useUiStore.getState().selectedClipIds).toHaveLength(4);
  });

  it('preserves clip loop trims when copying and pasting', () => {
    useProjectStore.getState().updateClip('clip_a', { trimStart: 0.5, trimEnd: 1.5 });
    expect(copySelectedClips()).toBe(true);
    const pasted = pasteClipsAtPlayhead();
    expect(pasted[0]?.trimStart).toBe(0.5);
    expect(pasted[0]?.trimEnd).toBe(1.5);
  });

  it('clones clips in place and deletes the selected batch', () => {
    const result = duplicateClipsInPlace(['clip_a']);
    expect(result).not.toBeNull();
    expect(result!.clips).toHaveLength(1);
    expect(result!.clips[0]!.startBeats).toBe(0);
    expect(result!.byOriginalId.get('clip_a')).toBe(result!.clips[0]!.id);

    useUiStore.getState().setSelectedClips(['clip_a', 'clip_b']);
    deleteSelectedClips();
    expect(useProjectStore.getState().clips).toHaveLength(1);
    expect(useUiStore.getState().selectedClipIds).toEqual([]);
  });
});
