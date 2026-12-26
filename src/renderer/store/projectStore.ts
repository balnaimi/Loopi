import { create } from 'zustand';
import {
  MAX_BPM,
  MAX_CLIP_FADE_MS,
  MAX_CLIP_REPEATS,
  MAX_MARKERS,
  MAX_TRACKS,
  MIN_BPM,
  MIN_LOOP_SECONDS,
  TRACK_COLORS,
} from '@shared/constants';
import { createDefaultProject } from '@shared/projectFile';
import type {
  Clip,
  Loop,
  Marker,
  ProjectData,
  Source,
  Track,
} from '@shared/types';
import type { TimeSignature } from '@shared/types';
import { MAX_SWING } from '@shared/meter';
import { clamp, makeId } from '@shared/util';
import { normalizeTags } from '@shared/tags';

const MAX_HISTORY = 80;
const COALESCE_WINDOW_MS = 700;

type ProjectSnapshot = Pick<
  ProjectData,
  | 'name'
  | 'bpm'
  | 'timeSignature'
  | 'swing'
  | 'syncToTempo'
  | 'sources'
  | 'loops'
  | 'tracks'
  | 'clips'
  | 'markers'
>;

type ClipPatch = Partial<
  Pick<
    Clip,
    | 'trackId'
    | 'startBeats'
    | 'repeats'
    | 'gainDb'
    | 'fadeInMs'
    | 'fadeOutMs'
    | 'trimStart'
    | 'trimEnd'
  >
>;

interface ProjectState extends ProjectData {
  projectPath: string | null;
  dirty: boolean;
  audioRevision: number;
  past: ProjectSnapshot[];
  future: ProjectSnapshot[];
  setProjectName: (name: string) => void;
  setProjectBpm: (bpm: number) => void;
  setTimeSignature: (timeSignature: TimeSignature) => void;
  setSwing: (swing: number) => void;
  setSyncToTempo: (sync: boolean) => void;
  addSource: (source: Source, options?: { setProjectBpm?: boolean }) => void;
  updateSource: (
    id: string,
    patch: Partial<
      Pick<
        Source,
        'bpm' | 'bpmSource' | 'gridOffset' | 'key' | 'trimStart' | 'trimEnd'
      >
    >,
    historyKey?: string,
  ) => void;
  relinkSource: (id: string, path: string) => void;
  removeSource: (id: string) => void;
  addLoop: (loop: Loop) => void;
  addLoops: (loops: Loop[]) => void;
  renameLoop: (id: string, name: string) => void;
  setLoopFavorite: (id: string, favorite: boolean) => void;
  setLoopTags: (id: string, tags: string[]) => void;
  removeLoop: (id: string) => void;
  addTrack: () => string | null;
  updateTrack: (
    id: string,
    patch: Partial<Pick<Track, 'name' | 'volume' | 'muted' | 'solo' | 'color'>>,
    historyKey?: string,
  ) => void;
  removeTrack: (id: string) => void;
  addClip: (clip: Clip) => void;
  addClips: (clips: Clip[], historyKey?: string) => void;
  resetClipTrim: (id: string) => void;
  updateClip: (
    id: string,
    patch: ClipPatch,
    historyKey?: string,
  ) => void;
  updateClips: (
    updates: Array<{ id: string; patch: ClipPatch }>,
    historyKey?: string,
  ) => void;
  removeClip: (id: string) => void;
  removeClips: (ids: string[], historyKey?: string) => void;
  addMarker: (name: string, beat: number) => string | null;
  updateMarker: (
    id: string,
    patch: Partial<Pick<Marker, 'name' | 'beat'>>,
    historyKey?: string,
  ) => void;
  removeMarker: (id: string) => void;
  loadProject: (data: ProjectData, path: string | null) => void;
  newProject: () => void;
  markSaved: (path: string) => void;
  markDirty: () => void;
  undo: () => void;
  redo: () => void;
}

let lastHistoryKey: string | null = null;
let lastHistoryAt = 0;

function snapshotOf(state: ProjectData): ProjectSnapshot {
  return {
    name: state.name,
    bpm: state.bpm,
    timeSignature: state.timeSignature,
    swing: state.swing,
    syncToTempo: state.syncToTempo,
    sources: state.sources,
    loops: state.loops,
    tracks: state.tracks,
    clips: state.clips,
    markers: state.markers,
  };
}

function audioDataChanged(a: ProjectSnapshot, b: ProjectSnapshot): boolean {
  return (
    a.bpm !== b.bpm ||
    a.timeSignature !== b.timeSignature ||
    a.swing !== b.swing ||
    a.syncToTempo !== b.syncToTempo ||
    a.sources !== b.sources ||
    a.loops !== b.loops ||
    a.tracks !== b.tracks ||
    a.clips !== b.clips
  );
}

function clipWithPatch(existing: Clip, patch: ClipPatch): Clip {
  const next: Clip = {
    ...existing,
    ...patch,
    startBeats: Math.max(0, patch.startBeats ?? existing.startBeats),
    repeats: Math.round(
      clamp(patch.repeats ?? existing.repeats, 1, MAX_CLIP_REPEATS),
    ),
    gainDb: clamp(patch.gainDb ?? existing.gainDb, -60, 24),
    fadeInMs: clamp(patch.fadeInMs ?? existing.fadeInMs, 0, MAX_CLIP_FADE_MS),
    fadeOutMs: clamp(patch.fadeOutMs ?? existing.fadeOutMs, 0, MAX_CLIP_FADE_MS),
    trimStart:
      patch.trimStart !== undefined
        ? Math.max(0, patch.trimStart)
        : existing.trimStart,
    trimEnd:
      patch.trimEnd !== undefined ? Math.max(0, patch.trimEnd) : existing.trimEnd,
  };
  return next;
}

function historyFor(
  state: ProjectState,
  key: string | null,
): { past: ProjectSnapshot[]; future: ProjectSnapshot[] } {
  const now = Date.now();
  if (
    key &&
    key === lastHistoryKey &&
    now - lastHistoryAt < COALESCE_WINDOW_MS &&
    state.future.length === 0
  ) {
    lastHistoryAt = now;
    return { past: state.past, future: state.future };
  }
  lastHistoryKey = key;
  lastHistoryAt = now;
  const past = [...state.past, snapshotOf(state)];
  if (past.length > MAX_HISTORY) {
    past.shift();
  }
  return { past, future: [] };
}

function initialProject(): ProjectData {
  return createDefaultProject();
}

export const useProjectStore = create<ProjectState>((set, get) => ({
  ...initialProject(),
  projectPath: null,
  dirty: false,
  audioRevision: 0,
  past: [],
  future: [],

  setProjectName: (name) => {
    const state = get();
    const history = historyFor(state, 'project-name');
    set({
      ...history,
      name,
      dirty: true,
    });
  },

  setProjectBpm: (bpm) => {
    const state = get();
    const next = clamp(bpm, MIN_BPM, MAX_BPM);
    if (!Number.isFinite(next) || next === state.bpm) return;
    const history = historyFor(state, 'project-bpm');
    set({
      ...history,
      bpm: next,
      dirty: true,
      audioRevision: state.audioRevision + 1,
    });
  },

  setTimeSignature: (timeSignature) => {
    const state = get();
    if (state.timeSignature === timeSignature) return;
    const history = historyFor(state, 'project-meter');
    set({
      ...history,
      timeSignature,
      dirty: true,
      audioRevision: state.audioRevision + 1,
    });
  },

  setSwing: (swing) => {
    const state = get();
    const next = clamp(swing, 0, MAX_SWING);
    if (!Number.isFinite(next) || next === state.swing) return;
    const history = historyFor(state, 'project-swing');
    set({
      ...history,
      swing: next,
      dirty: true,
      audioRevision: state.audioRevision + 1,
    });
  },

  setSyncToTempo: (sync) => {
    const state = get();
    if (state.syncToTempo === sync) return;
    const history = historyFor(state, 'project-sync');
    set({
      ...history,
      syncToTempo: sync,
      dirty: true,
      audioRevision: state.audioRevision + 1,
    });
  },

  addSource: (source, options) => {
    const state = get();
    if (state.sources.some((existing) => existing.id === source.id)) {
      return;
    }
    const history = historyFor(state, null);
    set({
      ...history,
      sources: [...state.sources, source],
      bpm: options?.setProjectBpm ? source.bpm : state.bpm,
      dirty: true,
      audioRevision: state.audioRevision + 1,
    });
  },

  updateSource: (id, patch, historyKey) => {
    const state = get();
    const existing = state.sources.find((source) => source.id === id);
    if (!existing) return;
    const nextBpm = clamp(patch.bpm ?? existing.bpm, MIN_BPM, MAX_BPM);
    const nextGridOffset = clamp(
      patch.gridOffset ?? existing.gridOffset,
      0,
      existing.duration,
    );
    const currentTrimStart = clamp(existing.trimStart ?? 0, 0, existing.duration);
    const currentTrimEnd = clamp(
      existing.trimEnd ?? existing.duration,
      currentTrimStart,
      existing.duration,
    );
    let nextTrimStart = currentTrimStart;
    let nextTrimEnd = currentTrimEnd;
    let touchedTrim = false;
    if (patch.trimStart !== undefined || patch.trimEnd !== undefined) {
      touchedTrim = true;
      nextTrimStart = clamp(
        patch.trimStart ?? currentTrimStart,
        0,
        existing.duration,
      );
      nextTrimEnd = clamp(
        patch.trimEnd ?? currentTrimEnd,
        0,
        existing.duration,
      );
      if (nextTrimEnd - nextTrimStart < MIN_LOOP_SECONDS) {
        nextTrimStart = currentTrimStart;
        nextTrimEnd = currentTrimEnd;
      }
    }
    const nextSource: Source = {
      ...existing,
      ...patch,
      bpm: nextBpm,
      gridOffset: nextGridOffset,
      bpmSource: patch.bpmSource ?? (patch.bpm !== undefined ? 'manual' : existing.bpmSource),
      key: patch.key ?? existing.key,
      trimStart: touchedTrim ? nextTrimStart : existing.trimStart,
      trimEnd: touchedTrim ? nextTrimEnd : existing.trimEnd,
    };
    if (
      nextSource.bpm === existing.bpm &&
      nextSource.gridOffset === existing.gridOffset &&
      nextSource.bpmSource === existing.bpmSource &&
      nextSource.key === existing.key &&
      nextSource.trimStart === existing.trimStart &&
      nextSource.trimEnd === existing.trimEnd
    ) {
      return;
    }
    const history = historyFor(state, historyKey ?? `source:${id}`);
    set({
      ...history,
      sources: state.sources.map((source) => (source.id === id ? nextSource : source)),
      dirty: true,
      audioRevision: state.audioRevision + 1,
    });
  },

  relinkSource: (id, path) => {
    const state = get();
    const existing = state.sources.find((source) => source.id === id);
    if (!existing || existing.path === path) return;
    const nextSource: Source = {
      ...existing,
      path,
      embeddedAudio: undefined,
    };
    const history = historyFor(state, `source-relink:${id}`);
    set({
      ...history,
      sources: state.sources.map((source) => (source.id === id ? nextSource : source)),
      dirty: true,
      audioRevision: state.audioRevision + 1,
    });
  },

  removeSource: (id) => {
    const state = get();
    if (!state.sources.some((source) => source.id === id)) return;
    const history = historyFor(state, null);
    const loopsToRemove = new Set(
      state.loops.filter((loop) => loop.sourceId === id).map((loop) => loop.id),
    );
    set({
      ...history,
      sources: state.sources.filter((source) => source.id !== id),
      loops: state.loops.filter((loop) => loop.sourceId !== id),
      clips: state.clips.filter((clip) => !loopsToRemove.has(clip.loopId)),
      dirty: true,
      audioRevision: state.audioRevision + 1,
    });
  },

  addLoop: (loop) => {
    const state = get();
    if (!state.sources.some((source) => source.id === loop.sourceId)) return;
    const history = historyFor(state, null);
    set({
      ...history,
      loops: [...state.loops, loop],
      dirty: true,
    });
  },

  addLoops: (loops) => {
    const state = get();
    const sourceIds = new Set(state.sources.map((source) => source.id));
    const addedIds = new Set(state.loops.map((loop) => loop.id));
    const additions: Loop[] = [];
    for (const loop of loops) {
      if (!sourceIds.has(loop.sourceId)) continue;
      if (addedIds.has(loop.id)) continue;
      if (!(loop.end > loop.start)) continue;
      addedIds.add(loop.id);
      additions.push(loop);
    }
    if (additions.length === 0) return;
    // A batch save is one undo step, so a bulk slice can be reverted at once.
    const history = historyFor(state, null);
    set({
      ...history,
      loops: [...state.loops, ...additions],
      dirty: true,
    });
  },

  renameLoop: (id, name) => {
    const state = get();
    const existing = state.loops.find((loop) => loop.id === id);
    if (!existing || existing.name === name) return;
    const history = historyFor(state, `loop-name:${id}`);
    set({
      ...history,
      loops: state.loops.map((loop) => (loop.id === id ? { ...loop, name } : loop)),
      dirty: true,
    });
  },

  setLoopFavorite: (id, favorite) => {
    const state = get();
    const existing = state.loops.find((loop) => loop.id === id);
    if (!existing) return;
    const nextFavorite = favorite ? true : undefined;
    if (existing.favorite === nextFavorite) return;
    const history = historyFor(state, `loop-favorite:${id}`);
    set({
      ...history,
      loops: state.loops.map((loop) =>
        loop.id === id ? { ...loop, favorite: nextFavorite } : loop,
      ),
      dirty: true,
    });
  },

  setLoopTags: (id, tags) => {
    const state = get();
    const existing = state.loops.find((loop) => loop.id === id);
    if (!existing) return;
    const nextTags = normalizeTags(tags);
    const normalized = nextTags.length > 0 ? nextTags : undefined;
    const current = existing.tags ?? [];
    if (
      current.length === (normalized?.length ?? 0) &&
      current.every((tag, index) => tag === normalized?.[index])
    ) {
      return;
    }
    const history = historyFor(state, `loop-tags:${id}`);
    set({
      ...history,
      loops: state.loops.map((loop) =>
        loop.id === id ? { ...loop, tags: normalized } : loop,
      ),
      dirty: true,
    });
  },

  removeLoop: (id) => {
    const state = get();
    if (!state.loops.some((loop) => loop.id === id)) return;
    const history = historyFor(state, null);
    set({
      ...history,
      loops: state.loops.filter((loop) => loop.id !== id),
      clips: state.clips.filter((clip) => clip.loopId !== id),
      dirty: true,
      audioRevision: state.audioRevision + 1,
    });
  },

  addTrack: () => {
    const state = get();
    if (state.tracks.length >= MAX_TRACKS) return null;
    const history = historyFor(state, null);
    const id = makeId('track');
    const track: Track = {
      id,
      name: '',
      volume: 1,
      muted: false,
      solo: false,
      color: TRACK_COLORS[state.tracks.length % TRACK_COLORS.length],
    };
    set({
      ...history,
      tracks: [...state.tracks, track],
      dirty: true,
    });
    return id;
  },

  updateTrack: (id, patch, historyKey) => {
    const state = get();
    const existing = state.tracks.find((track) => track.id === id);
    if (!existing) return;
    const next: Track = {
      ...existing,
      ...patch,
      volume: clamp(patch.volume ?? existing.volume, 0, 1.5),
    };
    if (
      next.name === existing.name &&
      next.volume === existing.volume &&
      next.muted === existing.muted &&
      next.solo === existing.solo &&
      next.color === existing.color
    ) {
      return;
    }
    const affectsAudio =
      patch.volume !== undefined || patch.muted !== undefined || patch.solo !== undefined;
    const fields = Object.keys(patch).sort().join(',');
    const history = historyFor(state, historyKey ?? `track:${id}:${fields}`);
    set({
      ...history,
      tracks: state.tracks.map((track) => (track.id === id ? next : track)),
      dirty: true,
      audioRevision: affectsAudio ? state.audioRevision + 1 : state.audioRevision,
    });
  },

  removeTrack: (id) => {
    const state = get();
    if (state.tracks.length <= 1) return;
    if (!state.tracks.some((track) => track.id === id)) return;
    const history = historyFor(state, null);
    set({
      ...history,
      tracks: state.tracks.filter((track) => track.id !== id),
      clips: state.clips.filter((clip) => clip.trackId !== id),
      dirty: true,
      audioRevision: state.audioRevision + 1,
    });
  },

  addClip: (clip) => {
    const state = get();
    if (!state.tracks.some((track) => track.id === clip.trackId)) return;
    if (!state.loops.some((loop) => loop.id === clip.loopId)) return;
    const history = historyFor(state, null);
    set({
      ...history,
      clips: [...state.clips, clip],
      dirty: true,
      audioRevision: state.audioRevision + 1,
    });
  },

  addClips: (clips, historyKey) => {
    const state = get();
    const loopIds = new Set(state.loops.map((loop) => loop.id));
    const trackIds = new Set(state.tracks.map((track) => track.id));
    const existingIds = new Set(state.clips.map((clip) => clip.id));
    const additions: Clip[] = [];
    for (const clip of clips) {
      if (existingIds.has(clip.id)) continue;
      if (!loopIds.has(clip.loopId) || !trackIds.has(clip.trackId)) continue;
      existingIds.add(clip.id);
      additions.push({
        ...clip,
        startBeats: Math.max(0, clip.startBeats),
        repeats: Math.round(clamp(clip.repeats, 1, MAX_CLIP_REPEATS)),
        gainDb: clamp(clip.gainDb, -60, 24),
        fadeInMs: clamp(clip.fadeInMs, 0, MAX_CLIP_FADE_MS),
        fadeOutMs: clamp(clip.fadeOutMs, 0, MAX_CLIP_FADE_MS),
      });
    }
    if (additions.length === 0) return;
    const history = historyFor(state, historyKey ?? null);
    set({
      ...history,
      clips: [...state.clips, ...additions],
      dirty: true,
      audioRevision: state.audioRevision + 1,
    });
  },

  resetClipTrim: (id) => {
    const state = get();
    const existing = state.clips.find((clip) => clip.id === id);
    if (!existing || (existing.trimStart === undefined && existing.trimEnd === undefined)) {
      return;
    }
    const history = historyFor(state, `clip-trim-reset:${id}`);
    set({
      ...history,
      clips: state.clips.map((clip) =>
        clip.id === id ? { ...clip, trimStart: undefined, trimEnd: undefined } : clip,
      ),
      dirty: true,
      audioRevision: state.audioRevision + 1,
    });
  },

  updateClip: (id, patch, historyKey) => {
    const state = get();
    const existing = state.clips.find((clip) => clip.id === id);
    if (!existing) return;
    if (patch.trackId && !state.tracks.some((track) => track.id === patch.trackId)) {
      return;
    }
    const next = clipWithPatch(existing, patch);
    if (
      next.trackId === existing.trackId &&
      next.startBeats === existing.startBeats &&
      next.repeats === existing.repeats &&
      next.gainDb === existing.gainDb &&
      next.fadeInMs === existing.fadeInMs &&
      next.fadeOutMs === existing.fadeOutMs &&
      next.trimStart === existing.trimStart &&
      next.trimEnd === existing.trimEnd
    ) {
      return;
    }
    const fields = Object.keys(patch).sort().join(',');
    const history = historyFor(state, historyKey ?? `clip:${id}:${fields}`);
    set({
      ...history,
      clips: state.clips.map((clip) => (clip.id === id ? next : clip)),
      dirty: true,
      audioRevision: state.audioRevision + 1,
    });
  },

  updateClips: (updates, historyKey) => {
    const state = get();
    const byId = new Map(state.clips.map((clip) => [clip.id, clip]));
    const changed = new Map<string, Clip>();
    for (const update of updates) {
      const existing = byId.get(update.id);
      if (!existing) continue;
      if (
        update.patch.trackId &&
        !state.tracks.some((track) => track.id === update.patch.trackId)
      ) {
        continue;
      }
      const next = clipWithPatch(existing, update.patch);
      if (
        next.trackId !== existing.trackId ||
        next.startBeats !== existing.startBeats ||
        next.repeats !== existing.repeats ||
        next.gainDb !== existing.gainDb ||
        next.fadeInMs !== existing.fadeInMs ||
        next.fadeOutMs !== existing.fadeOutMs ||
        next.trimStart !== existing.trimStart ||
        next.trimEnd !== existing.trimEnd
      ) {
        changed.set(update.id, next);
      }
    }
    if (changed.size === 0) return;
    const history = historyFor(state, historyKey ?? null);
    set({
      ...history,
      clips: state.clips.map((clip) => changed.get(clip.id) ?? clip),
      dirty: true,
      audioRevision: state.audioRevision + 1,
    });
  },

  removeClip: (id) => {
    const state = get();
    if (!state.clips.some((clip) => clip.id === id)) return;
    const history = historyFor(state, null);
    set({
      ...history,
      clips: state.clips.filter((clip) => clip.id !== id),
      dirty: true,
      audioRevision: state.audioRevision + 1,
    });
  },

  removeClips: (ids, historyKey) => {
    const state = get();
    const remove = new Set(ids);
    if (!state.clips.some((clip) => remove.has(clip.id))) return;
    const history = historyFor(state, historyKey ?? null);
    set({
      ...history,
      clips: state.clips.filter((clip) => !remove.has(clip.id)),
      dirty: true,
      audioRevision: state.audioRevision + 1,
    });
  },

  addMarker: (name, beat) => {
    const state = get();
    if (state.markers.length >= MAX_MARKERS || !Number.isFinite(beat)) {
      return null;
    }
    const nextBeat = Math.max(0, beat);
    if (state.markers.some((marker) => Math.abs(marker.beat - nextBeat) < 0.001)) {
      return null;
    }
    const id = makeId('marker');
    const marker: Marker = {
      id,
      name: name.trim() || 'Marker',
      beat: nextBeat,
    };
    const history = historyFor(state, null);
    set({
      ...history,
      markers: [...state.markers, marker],
      dirty: true,
    });
    return id;
  },

  updateMarker: (id, patch, historyKey) => {
    const state = get();
    const existing = state.markers.find((marker) => marker.id === id);
    if (!existing) return;
    const next: Marker = {
      ...existing,
      ...patch,
      name: (patch.name ?? existing.name).trim() || existing.name,
      beat: Math.max(0, patch.beat ?? existing.beat),
    };
    if (next.name === existing.name && next.beat === existing.beat) return;
    const history = historyFor(state, historyKey ?? `marker:${id}`);
    set({
      ...history,
      markers: state.markers.map((marker) => (marker.id === id ? next : marker)),
      dirty: true,
    });
  },

  removeMarker: (id) => {
    const state = get();
    if (!state.markers.some((marker) => marker.id === id)) return;
    const history = historyFor(state, null);
    set({
      ...history,
      markers: state.markers.filter((marker) => marker.id !== id),
      dirty: true,
    });
  },

  loadProject: (data, path) => {
    lastHistoryKey = null;
    lastHistoryAt = 0;
    set({
      ...data,
      projectPath: path,
      dirty: false,
      audioRevision: get().audioRevision + 1,
      past: [],
      future: [],
    });
  },

  newProject: () => {
    lastHistoryKey = null;
    lastHistoryAt = 0;
    set({
      ...initialProject(),
      projectPath: null,
      dirty: false,
      audioRevision: get().audioRevision + 1,
      past: [],
      future: [],
    });
  },

  markSaved: (path) => {
    set({ projectPath: path, dirty: false });
  },

  markDirty: () => {
    set({ dirty: true });
  },

  undo: () => {
    const state = get();
    if (state.past.length === 0) return;
    const previous = state.past[state.past.length - 1];
    if (!previous) return;
    const current = snapshotOf(state);
    const past = state.past.slice(0, -1);
    const future = [...state.future, current];
    lastHistoryKey = null;
    lastHistoryAt = 0;
    set({
      ...previous,
      past,
      future,
      dirty: true,
      audioRevision:
        state.audioRevision + (audioDataChanged(current, previous) ? 1 : 0),
    });
  },

  redo: () => {
    const state = get();
    if (state.future.length === 0) return;
    const next = state.future[state.future.length - 1];
    if (!next) return;
    const current = snapshotOf(state);
    const future = state.future.slice(0, -1);
    const past = [...state.past, current];
    lastHistoryKey = null;
    lastHistoryAt = 0;
    set({
      ...next,
      past,
      future,
      dirty: true,
      audioRevision:
        state.audioRevision + (audioDataChanged(current, next) ? 1 : 0),
    });
  },
}));
