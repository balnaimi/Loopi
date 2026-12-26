import {
  buildArrangementIndex,
  clipDurationSeconds,
  clipEndBeats,
  loopProjectDuration,
} from '@audio/arrangement';
import { snapToBeatOrBar } from '@shared/grid';
import type { Clip, Loop, ProjectData, Source } from '@shared/types';
import { makeId } from '@shared/util';
import { DEFAULT_CLIP_FADE_MS } from '@shared/constants';
import { useProjectStore } from '@/store/projectStore';
import { useTransportStore } from '@/store/transportStore';
import { useUiStore } from '@/store/uiStore';

interface ClipClipboardItem {
  loopId: string;
  trackOffset: number;
  startOffsetBeats: number;
  repeats: number;
  gainDb: number;
  fadeInMs: number;
  fadeOutMs: number;
  trimStart?: number;
  trimEnd?: number;
}

let clipClipboard: ClipClipboardItem[] | null = null;

function loopParts(project: ProjectData, loopId: string): { loop: Loop; source: Source } | null {
  const index = buildArrangementIndex(project);
  const loop = index.loopById.get(loopId);
  if (!loop) return null;
  const source = index.sourceById.get(loop.sourceId);
  if (!source) return null;
  return { loop, source };
}

export function findFreeStartBeat(
  project: ProjectData,
  trackId: string,
  desiredBeat: number,
  durationBeats: number,
): number {
  const index = buildArrangementIndex(project);
  const clips = project.clips
    .filter((clip) => clip.trackId === trackId)
    .map((clip) => {
      const loop = index.loopById.get(clip.loopId);
      const source = loop ? index.sourceById.get(loop.sourceId) : undefined;
      if (!loop || !source) return null;
      return {
        start: clip.startBeats,
        end: clipEndBeats(clip, loop, source, project.bpm, project.syncToTempo),
      };
    })
    .filter((item): item is { start: number; end: number } => item !== null)
    .sort((a, b) => a.start - b.start);

  let start = Math.max(0, desiredBeat);
  for (const clip of clips) {
    if (start + durationBeats <= clip.start + 1e-6) {
      break;
    }
    if (start < clip.end && start + durationBeats > clip.start) {
      start = clip.end;
    }
  }
  return start;
}

export function addLoopAtPlayhead(loopId: string): Clip | null {
  const project = useProjectStore.getState();
  const parts = loopParts(project, loopId);
  if (!parts) return null;
  const ui = useUiStore.getState();
  const trackId =
    ui.selectedTrackId && project.tracks.some((track) => track.id === ui.selectedTrackId)
      ? ui.selectedTrackId
      : project.tracks[0]?.id;
  if (!trackId) return null;
  const playheadBeats = (useTransportStore.getState().songPosition * project.bpm) / 60;
  const desiredBeat = snapToBeatOrBar(
    playheadBeats,
    ui.snap,
    project.timeSignature,
    project.swing,
  );
  const durationSeconds = loopProjectDuration(
    parts.loop,
    parts.source,
    project.bpm,
    project.syncToTempo,
  );
  const durationBeats = (durationSeconds * project.bpm) / 60;
  const startBeat = findFreeStartBeat(project, trackId, desiredBeat, durationBeats);
  const clip: Clip = {
    id: makeId('clip'),
    loopId,
    trackId,
    startBeats: startBeat,
    repeats: 1,
    gainDb: 0,
    fadeInMs: DEFAULT_CLIP_FADE_MS,
    fadeOutMs: DEFAULT_CLIP_FADE_MS,
  };
  useProjectStore.getState().addClip(clip);
  ui.setSelectedClip(clip.id);
  ui.setSelectedTrack(trackId);
  return clip;
}

export function dropLoopAt(loopId: string, trackId: string, startBeat: number): Clip | null {
  const project = useProjectStore.getState();
  if (!project.tracks.some((track) => track.id === trackId)) return null;
  if (!loopParts(project, loopId)) return null;
  const ui = useUiStore.getState();
  const clip: Clip = {
    id: makeId('clip'),
    loopId,
    trackId,
    startBeats: Math.max(0, startBeat),
    repeats: 1,
    gainDb: 0,
    fadeInMs: DEFAULT_CLIP_FADE_MS,
    fadeOutMs: DEFAULT_CLIP_FADE_MS,
  };
  useProjectStore.getState().addClip(clip);
  ui.setSelectedClip(clip.id);
  ui.setSelectedTrack(trackId);
  return clip;
}

export function duplicateClip(clipId: string): Clip | null {
  const project = useProjectStore.getState();
  const clip = project.clips.find((item) => item.id === clipId);
  if (!clip) return null;
  const parts = loopParts(project, clip.loopId);
  if (!parts) return null;
  const durationBeats =
    (clipDurationSeconds(
      clip,
      parts.loop,
      parts.source,
      project.bpm,
      project.syncToTempo,
    ) *
      project.bpm) /
    60;
  const desired = clip.startBeats + durationBeats;
  const startBeat = findFreeStartBeat(project, clip.trackId, desired, durationBeats);
  const duplicate: Clip = {
    ...clip,
    id: makeId('clip'),
    startBeats: startBeat,
  };
  useProjectStore.getState().addClip(duplicate);
  const ui = useUiStore.getState();
  ui.setSelectedClip(duplicate.id);
  ui.setSelectedTrack(clip.trackId);
  return duplicate;
}

export function deleteClip(clipId: string): void {
  const project = useProjectStore.getState();
  if (!project.clips.some((clip) => clip.id === clipId)) return;
  const ui = useUiStore.getState();
  useProjectStore.getState().removeClip(clipId);
  if (ui.selectedClipIds.includes(clipId)) {
    const remaining = ui.selectedClipIds.filter((id) => id !== clipId);
    ui.setSelectedClips(remaining);
  } else if (ui.selectedClipId === clipId) {
    ui.setSelectedClip(null);
  }
}

export function duplicateSelectedClips(): Clip[] {
  const project = useProjectStore.getState();
  const ui = useUiStore.getState();
  const ids = ui.selectedClipIds.filter((id) =>
    project.clips.some((clip) => clip.id === id),
  );
  if (ids.length === 0) return [];
  if (ids.length === 1) {
    const duplicate = duplicateClip(ids[0]!);
    return duplicate ? [duplicate] : [];
  }
  const index = buildArrangementIndex(project);
  const sourceClips = project.clips.filter((clip) => ids.includes(clip.id));
  const bounds = sourceClips
    .map((clip) => {
      const loop = index.loopById.get(clip.loopId);
      const source = loop ? index.sourceById.get(loop.sourceId) : undefined;
      if (!loop || !source) return null;
      return {
        start: clip.startBeats,
        end: clipEndBeats(clip, loop, source, project.bpm, project.syncToTempo),
      };
    })
    .filter((item): item is { start: number; end: number } => item !== null);
  if (bounds.length === 0) return [];
  const start = Math.min(...bounds.map((item) => item.start));
  const end = Math.max(...bounds.map((item) => item.end));
  const span = end - start;
  if (!Number.isFinite(span) || span <= 0) return [];
  const additions = sourceClips.map((clip) => ({
    ...clip,
    id: makeId('clip'),
    startBeats: clip.startBeats + span,
  }));
  useProjectStore.getState().addClips(additions);
  ui.setSelectedClips(additions.map((clip) => clip.id));
  ui.setSelectedTrack(additions[0]?.trackId ?? ui.selectedTrackId);
  return additions;
}

export function deleteSelectedClips(): void {
  const project = useProjectStore.getState();
  const ui = useUiStore.getState();
  const ids = ui.selectedClipIds.filter((id) =>
    project.clips.some((clip) => clip.id === id),
  );
  if (ids.length === 0) return;
  useProjectStore.getState().removeClips(ids);
  ui.setSelectedClips([]);
}

export function selectAllClips(): void {
  const project = useProjectStore.getState();
  useUiStore
    .getState()
    .setSelectedClips(project.clips.map((clip) => clip.id));
}

/** Clone clips in place, preserving positions and tracks. */
export function duplicateClipsInPlace(
  ids: string[],
  historyKey?: string,
): {
  clips: Clip[];
  byOriginalId: Map<string, string>;
} | null {
  const project = useProjectStore.getState();
  const selected = new Set(ids);
  const originals = project.clips.filter((clip) => selected.has(clip.id));
  if (originals.length === 0) return null;
  const additions = originals.map((clip) => ({
    ...clip,
    id: makeId('clip'),
  }));
  useProjectStore.getState().addClips(additions, historyKey);
  const byOriginalId = new Map<string, string>();
  originals.forEach((clip, index) => {
    const copy = additions[index];
    if (copy) byOriginalId.set(clip.id, copy.id);
  });
  return { clips: additions, byOriginalId };
}

/**
 * Copy selected clips plus their relative track/beat layout. The clipboard is
 * intentionally session-only and is validated again when pasted.
 */
export function copySelectedClips(): boolean {
  const project = useProjectStore.getState();
  const ui = useUiStore.getState();
  const ids = ui.selectedClipIds;
  const selected = project.clips.filter((clip) => ids.includes(clip.id));
  if (selected.length === 0) return false;
  const trackIndexById = new Map(
    project.tracks.map((track, index) => [track.id, index]),
  );
  const positions = selected
    .map((clip) => ({
      clip,
      trackIndex: trackIndexById.get(clip.trackId),
    }))
    .filter(
      (item): item is { clip: Clip; trackIndex: number } =>
        item.trackIndex !== undefined,
    );
  if (positions.length === 0) return false;
  const minTrack = Math.min(...positions.map((item) => item.trackIndex));
  const minStart = Math.min(...positions.map((item) => item.clip.startBeats));
  clipClipboard = positions.map(({ clip, trackIndex }) => ({
    loopId: clip.loopId,
    trackOffset: trackIndex - minTrack,
    startOffsetBeats: clip.startBeats - minStart,
    repeats: clip.repeats,
    gainDb: clip.gainDb,
    fadeInMs: clip.fadeInMs,
    fadeOutMs: clip.fadeOutMs,
    trimStart: clip.trimStart,
    trimEnd: clip.trimEnd,
  }));
  return true;
}

export function cutSelectedClips(): boolean {
  if (!copySelectedClips()) return false;
  deleteSelectedClips();
  return true;
}

export function pasteClipsAtPlayhead(): Clip[] {
  if (!clipClipboard || clipClipboard.length === 0) return [];
  const project = useProjectStore.getState();
  const ui = useUiStore.getState();
  const loopIds = new Set(project.loops.map((loop) => loop.id));
  const targetTrackIndex = project.tracks.findIndex(
    (track) => track.id === ui.selectedTrackId,
  );
  const baseTrackIndex = targetTrackIndex >= 0 ? targetTrackIndex : 0;
  const playheadBeats =
    (useTransportStore.getState().songPosition * project.bpm) / 60;
  const baseBeat = snapToBeatOrBar(
    playheadBeats,
    ui.snap,
    project.timeSignature,
    project.swing,
  );
  const additions: Clip[] = [];
  for (const item of clipClipboard) {
    if (!loopIds.has(item.loopId)) continue;
    const trackIndex = Math.min(
      project.tracks.length - 1,
      baseTrackIndex + item.trackOffset,
    );
    const track = project.tracks[trackIndex];
    if (!track) continue;
    additions.push({
      id: makeId('clip'),
      loopId: item.loopId,
      trackId: track.id,
      startBeats: Math.max(0, baseBeat + item.startOffsetBeats),
      repeats: item.repeats,
      gainDb: item.gainDb,
      fadeInMs: item.fadeInMs,
      fadeOutMs: item.fadeOutMs,
      trimStart: item.trimStart,
      trimEnd: item.trimEnd,
    });
  }
  if (additions.length === 0) return [];
  useProjectStore.getState().addClips(additions);
  ui.setSelectedClips(additions.map((clip) => clip.id));
  ui.setSelectedTrack(additions[0]?.trackId ?? ui.selectedTrackId);
  return additions;
}

export function clearClipClipboard(): void {
  clipClipboard = null;
}
