import {
  APP_NAME,
  CLIP_EDGE_FADE_SECONDS,
  DEFAULT_TRACKS,
  MAX_BPM,
  MAX_CLIP_FADE_MS,
  MAX_CLIP_REPEATS,
  MAX_MARKERS,
  MAX_TRACKS,
  MIN_BPM,
  MIN_CLIP_TRIM_SECONDS,
  MIN_LOOP_SECONDS,
  PROJECT_FILE_VERSION,
  TRACK_COLORS,
} from './constants';
import {
  MAX_SWING,
  parseTimeSignature,
} from './meter';
import { normalizeTags } from './tags';
import type {
  Clip,
  Loop,
  LoopiProjectFile,
  Marker,
  ProjectData,
  Source,
  Track,
} from './types';
import { clamp, isFiniteNumber, makeId } from './util';

type RawRecord = Record<string, unknown>;

function asRecord(value: unknown): RawRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as RawRecord)
    : null;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asBoolean(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function asNumber(value: unknown, fallback: number): number {
  return isFiniteNumber(value) ? value : fallback;
}

function asId(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function parseSources(value: unknown): Source[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const seen = new Set<string>();
  const sources: Source[] = [];
  for (const item of value) {
    const raw = asRecord(item);
    if (!raw) continue;
    const id = asId(raw.id);
    if (!id || seen.has(id)) continue;
    const duration = asNumber(raw.duration, 0);
    if (duration <= 0) continue;
    const bpm = clamp(asNumber(raw.bpm, 120), MIN_BPM, MAX_BPM);
    const gridOffset = clamp(asNumber(raw.gridOffset, 0), 0, duration);
    let trimStart: number | undefined;
    let trimEnd: number | undefined;
    if (raw.trimStart !== undefined || raw.trimEnd !== undefined) {
      const parsedStart = clamp(asNumber(raw.trimStart, 0), 0, duration);
      const parsedEnd = clamp(asNumber(raw.trimEnd, duration), parsedStart, duration);
      if (parsedEnd > parsedStart + MIN_LOOP_SECONDS) {
        trimStart = parsedStart;
        trimEnd = parsedEnd;
      }
    }
    seen.add(id);
    sources.push({
      id,
      name: asString(raw.name, 'Audio'),
      path: asString(raw.path, ''),
      duration,
      channels: Math.max(1, Math.round(asNumber(raw.channels, 2))),
      bpm,
      bpmSource: raw.bpmSource === 'manual' ? 'manual' : 'detected',
      gridOffset,
      key: asString(raw.key, ''),
      trimStart,
      trimEnd,
      embeddedAudio:
        typeof raw.embeddedAudio === 'string' && raw.embeddedAudio.length > 0
          ? raw.embeddedAudio
          : undefined,
    });
  }
  return sources;
}

function parseLoops(value: unknown, sourceById: Map<string, Source>): Loop[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const seen = new Set<string>();
  const loops: Loop[] = [];
  for (const item of value) {
    const raw = asRecord(item);
    if (!raw) continue;
    const id = asId(raw.id);
    const sourceId = asId(raw.sourceId);
    if (!id || !sourceId || seen.has(id)) continue;
    const source = sourceById.get(sourceId);
    if (!source) continue;
    const start = clamp(asNumber(raw.start, 0), 0, source.duration);
    const end = clamp(asNumber(raw.end, 0), 0, source.duration);
    if (end - start < MIN_LOOP_SECONDS) continue;
    seen.add(id);
    const tags = normalizeTags(Array.isArray(raw.tags) ? raw.tags : []);
    loops.push({
      id,
      name: asString(raw.name, 'Loop'),
      sourceId,
      start,
      end,
      favorite: raw.favorite === true ? true : undefined,
      tags: tags.length > 0 ? tags : undefined,
    });
  }
  return loops;
}

function parseTracks(value: unknown): Track[] {
  const tracks: Track[] = [];
  const seen = new Set<string>();
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      const raw = asRecord(item);
      if (!raw) continue;
      const id = asId(raw.id);
      if (!id || seen.has(id)) continue;
      const color = asString(raw.color, '');
      seen.add(id);
      tracks.push({
        id,
        name: asString(raw.name, ''),
        volume: clamp(asNumber(raw.volume, 1), 0, 1.5),
        muted: asBoolean(raw.muted, false),
        solo: asBoolean(raw.solo, false),
        color: /^#[0-9a-f]{6}$/i.test(color)
          ? color
          : TRACK_COLORS[index % TRACK_COLORS.length],
      });
      if (tracks.length >= MAX_TRACKS) break;
    }
  }
  if (tracks.length === 0) {
    tracks.push({
      id: makeId('track'),
      name: '',
      volume: 1,
      muted: false,
      solo: false,
      color: TRACK_COLORS[0],
    });
  }
  return tracks;
}

function parseClips(
  value: unknown,
  loopById: Map<string, Loop>,
  trackIds: Set<string>,
): Clip[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const seen = new Set<string>();
  const clips: Clip[] = [];
  for (const item of value) {
    const raw = asRecord(item);
    if (!raw) continue;
    const id = asId(raw.id);
    const loopId = asId(raw.loopId);
    const trackId = asId(raw.trackId);
    if (!id || !loopId || !trackId || seen.has(id)) continue;
    const loop = loopById.get(loopId);
    if (!loop || !trackIds.has(trackId)) continue;
    const startBeats = asNumber(raw.startBeats, 0);
    if (startBeats < 0) continue;
    const repeats = Math.round(clamp(asNumber(raw.repeats, 1), 1, MAX_CLIP_REPEATS));
    const rawLoop = Math.max(0, loop.end - loop.start);
    let trimStart: number | undefined;
    let trimEnd: number | undefined;
    if (raw.trimStart !== undefined || raw.trimEnd !== undefined) {
      const start = clamp(asNumber(raw.trimStart, 0), 0, rawLoop);
      const end = clamp(asNumber(raw.trimEnd, rawLoop), 0, rawLoop);
      if (
        end - start >= MIN_CLIP_TRIM_SECONDS &&
        (start > 0.0001 || end < rawLoop - 0.0001)
      ) {
        trimStart = start;
        trimEnd = end;
      }
    }
    seen.add(id);
    clips.push({
      id,
      loopId,
      trackId,
      startBeats,
      repeats,
      gainDb: clamp(asNumber(raw.gainDb, 0), -60, 24),
      fadeInMs: clamp(
        asNumber(raw.fadeInMs, CLIP_EDGE_FADE_SECONDS * 1000),
        0,
        MAX_CLIP_FADE_MS,
      ),
      fadeOutMs: clamp(
        asNumber(raw.fadeOutMs, CLIP_EDGE_FADE_SECONDS * 1000),
        0,
        MAX_CLIP_FADE_MS,
      ),
      trimStart,
      trimEnd,
    });
  }
  return clips;
}

function parseMarkers(value: unknown): Marker[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const seen = new Set<string>();
  const markers: Marker[] = [];
  for (const item of value) {
    const raw = asRecord(item);
    if (!raw) continue;
    const id = asId(raw.id);
    if (!id || seen.has(id)) continue;
    const beat = Math.max(0, asNumber(raw.beat, 0));
    if (!Number.isFinite(beat)) continue;
    seen.add(id);
    markers.push({
      id,
      name: asString(raw.name, ''),
      beat,
    });
    if (markers.length >= MAX_MARKERS) break;
  }
  return markers;
}

export function parseProjectFile(text: string): ProjectData {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('The project file is not valid JSON.');
  }
  const root = asRecord(raw);
  if (!root) {
    throw new Error('The project file is not valid.');
  }
  if (root.app !== APP_NAME) {
    throw new Error('This file is not a Loopi project.');
  }
  if (
    root.version !== 1 &&
    root.version !== 2 &&
    root.version !== 3 &&
    root.version !== 4 &&
    root.version !== PROJECT_FILE_VERSION
  ) {
    throw new Error('This project uses an unsupported format version.');
  }

  const sources = parseSources(root.sources);
  const sourceById = new Map(sources.map((source) => [source.id, source]));
  const loops = parseLoops(root.loops, sourceById);
  const tracks = parseTracks(root.tracks);
  const loopById = new Map(loops.map((loop) => [loop.id, loop]));
  const trackIds = new Set(tracks.map((track) => track.id));
  const clips = parseClips(root.clips, loopById, trackIds);
  const markers = parseMarkers(root.markers);

  return {
    name: asString(root.name, ''),
    bpm: clamp(asNumber(root.bpm, 120), MIN_BPM, MAX_BPM),
    timeSignature: parseTimeSignature(root.timeSignature),
    swing: clamp(asNumber(root.swing, 0), 0, MAX_SWING),
    syncToTempo: asBoolean(root.syncToTempo, true),
    sources,
    loops,
    tracks,
    clips,
    markers,
  };
}

export function buildProjectFile(project: ProjectData): LoopiProjectFile {
  return {
    app: APP_NAME,
    version: PROJECT_FILE_VERSION,
    savedAt: new Date().toISOString(),
    name: project.name,
    bpm: project.bpm,
    timeSignature: project.timeSignature,
    swing: project.swing,
    syncToTempo: project.syncToTempo,
    sources: project.sources,
    loops: project.loops,
    tracks: project.tracks,
    clips: project.clips,
    markers: project.markers,
  };
}

export function createDefaultProject(): ProjectData {
  const tracks: Track[] = Array.from({ length: DEFAULT_TRACKS }, (_, index) => ({
    id: makeId('track'),
    name: '',
    volume: 1,
    muted: false,
    solo: false,
    color: TRACK_COLORS[index % TRACK_COLORS.length],
  }));
  return {
    name: '',
    bpm: 120,
    timeSignature: '4/4',
    swing: 0,
    syncToTempo: true,
    sources: [],
    loops: [],
    tracks,
    clips: [],
    markers: [],
  };
}
