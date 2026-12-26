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
  const desiredBeat = snapToBeatOrBar(playheadBeats, ui.snap);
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
  const ui = useUiStore.getState();
  useProjectStore.getState().removeClip(clipId);
  if (ui.selectedClipId === clipId) {
    ui.setSelectedClip(null);
  }
}
