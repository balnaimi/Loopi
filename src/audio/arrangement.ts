import { CLIP_EDGE_FADE_SECONDS, MIN_CLIP_TRIM_SECONDS } from '@shared/constants';
import type { Clip, Loop, ProjectData, Source, Track } from '@shared/types';
import { clamp } from '@shared/util';

export function loopRawDuration(loop: Pick<Loop, 'start' | 'end'>): number {
  return Math.max(0, loop.end - loop.start);
}

/** Beat length of a loop at its source tempo. */
export function loopNativeBeats(loop: Loop, source: Source): number {
  return loopRawDuration(loop) * (source.bpm / 60);
}

/**
 * Duration of a section of source audio once it has been prepared for the song.
 * With sync enabled the loop is time-stretched to the project tempo; otherwise
 * it keeps its original playback speed.
 */
export function loopProjectDuration(
  loop: Loop,
  source: Source,
  projectBpm: number,
  syncToTempo: boolean,
): number {
  const raw = loopRawDuration(loop);
  if (!syncToTempo) {
    return raw;
  }
  return raw * (source.bpm / projectBpm);
}

export interface ClipLoopSegment {
  /** Seconds from loop.start. */
  start: number;
  /** Seconds from loop.start. */
  end: number;
  duration: number;
  trimmed: boolean;
}

/** Resolve a clip's loop-relative trim window, falling back to the whole loop. */
export function clipLoopSegment(
  clip: Pick<Clip, 'trimStart' | 'trimEnd'>,
  loop: Pick<Loop, 'start' | 'end'>,
): ClipLoopSegment {
  const raw = loopRawDuration(loop);
  if (raw <= 0) {
    return { start: 0, end: 0, duration: 0, trimmed: false };
  }
  const start = clamp(clip.trimStart ?? 0, 0, raw);
  const end = clamp(clip.trimEnd ?? raw, 0, raw);
  if (end - start < MIN_CLIP_TRIM_SECONDS) {
    return { start: 0, end: raw, duration: raw, trimmed: false };
  }
  return {
    start,
    end,
    duration: end - start,
    trimmed: start > 0.0001 || end < raw - 0.0001,
  };
}

/** Project-tempo beats produced by one source-second of loop time. */
export function loopProjectBeatsPerSecond(
  sourceBpm: number,
  projectBpm: number,
  syncToTempo: boolean,
): number {
  if (syncToTempo) {
    return sourceBpm > 0 ? sourceBpm / 60 : 0;
  }
  return projectBpm > 0 ? projectBpm / 60 : 0;
}

export function clipLoopProjectDuration(
  clip: Pick<Clip, 'trimStart' | 'trimEnd'>,
  loop: Loop,
  source: Source,
  projectBpm: number,
  syncToTempo: boolean,
): number {
  const raw = loopRawDuration(loop);
  if (raw <= 0) return 0;
  const segment = clipLoopSegment(clip, loop).duration;
  return loopProjectDuration(loop, source, projectBpm, syncToTempo) * (segment / raw);
}

export function clipStartSeconds(clip: Clip, projectBpm: number): number {
  return (clip.startBeats * 60) / projectBpm;
}

export function beatsToSeconds(beats: number, projectBpm: number): number {
  return (beats * 60) / projectBpm;
}

export function clipDurationSeconds(
  clip: Clip,
  loop: Loop,
  source: Source,
  projectBpm: number,
  syncToTempo: boolean,
): number {
  return (
    Math.max(0, clip.repeats) *
    clipLoopProjectDuration(clip, loop, source, projectBpm, syncToTempo)
  );
}

export function clipEndSeconds(
  clip: Clip,
  loop: Loop,
  source: Source,
  projectBpm: number,
  syncToTempo: boolean,
): number {
  return clipStartSeconds(clip, projectBpm) + clipDurationSeconds(clip, loop, source, projectBpm, syncToTempo);
}

/** End of a clip on the project beat grid, including any off-grid portion. */
export function clipEndBeats(
  clip: Clip,
  loop: Loop,
  source: Source,
  projectBpm: number,
  syncToTempo: boolean,
): number {
  const durationBeats =
    clipDurationSeconds(clip, loop, source, projectBpm, syncToTempo) * (projectBpm / 60);
  return clip.startBeats + durationBeats;
}

export interface ArrangementIndex {
  sourceById: Map<string, Source>;
  loopById: Map<string, Loop>;
  trackById: Map<string, Track>;
  hasSolo: boolean;
}

export function buildArrangementIndex(project: ProjectData): ArrangementIndex {
  return {
    sourceById: new Map(project.sources.map((source) => [source.id, source])),
    loopById: new Map(project.loops.map((loop) => [loop.id, loop])),
    trackById: new Map(project.tracks.map((track) => [track.id, track])),
    hasSolo: project.tracks.some((track) => track.solo),
  };
}

export function isTrackAudible(track: Track, hasSolo: boolean): boolean {
  if (track.muted) {
    return false;
  }
  return !hasSolo || track.solo;
}

export function clipMatchesAudibleTrack(
  clip: Clip,
  index: ArrangementIndex,
): { track: Track; loop: Loop; source: Source } | null {
  const track = index.trackById.get(clip.trackId);
  const loop = index.loopById.get(clip.loopId);
  if (!track || !loop) {
    return null;
  }
  if (!isTrackAudible(track, index.hasSolo)) {
    return null;
  }
  const source = index.sourceById.get(loop.sourceId);
  if (!source) {
    return null;
  }
  return { track, loop, source };
}

export function songEndSeconds(project: ProjectData): number {
  let end = 0;
  const index = buildArrangementIndex(project);
  for (const clip of project.clips) {
    const loop = index.loopById.get(clip.loopId);
    const source = loop ? index.sourceById.get(loop.sourceId) : undefined;
    if (!loop || !source) continue;
    const clipEnd = clipEndSeconds(
      clip,
      loop,
      source,
      project.bpm,
      project.syncToTempo,
    );
    if (clipEnd > end) end = clipEnd;
  }
  return end;
}

export function songEndBeats(project: ProjectData): number {
  let end = 0;
  const index = buildArrangementIndex(project);
  for (const clip of project.clips) {
    const loop = index.loopById.get(clip.loopId);
    const source = loop ? index.sourceById.get(loop.sourceId) : undefined;
    if (!loop || !source) continue;
    const clipEnd = clipEndBeats(clip, loop, source, project.bpm, project.syncToTempo);
    if (clipEnd > end) end = clipEnd;
  }
  return end;
}

/** Gain applied to a clip, in linear units, including the track chain. */
export function clipLinearGain(clip: Clip, track: Track, hasSolo: boolean): number {
  if (!isTrackAudible(track, hasSolo)) {
    return 0;
  }
  const clipGain = 10 ** (clip.gainDb / 20);
  return Math.max(0, track.volume) * clipGain;
}

/**
 * Effective fade times for a scheduled clip segment. Fades are clamped so
 * fade-in and fade-out can never overlap beyond the segment's duration.
 */
export function clipFadeDurations(
  clip: Pick<Clip, 'fadeInMs' | 'fadeOutMs'>,
  playDuration: number,
  startsAtClipStart: boolean,
  endsAtClipEnd = true,
): { fadeIn: number; fadeOut: number } {
  const duration = Math.max(0, playDuration);
  const requestedIn = startsAtClipStart ? clip.fadeInMs / 1000 : 0;
  const fadeIn = Math.min(clamp(requestedIn, 0, duration), duration / 2);
  const requestedOut = endsAtClipEnd ? clip.fadeOutMs / 1000 : 0;
  const fadeOut = Math.min(clamp(requestedOut, 0, duration), duration - fadeIn);
  return { fadeIn, fadeOut };
}

/**
 * Tracks that contribute audible clips within a time range, preserving the
 * project's track order. Used for stem export and export availability checks.
 */
export function audibleTrackIdsForRange(
  project: ProjectData,
  rangeStartSeconds = 0,
  rangeEndSeconds = Number.POSITIVE_INFINITY,
): string[] {
  const index = buildArrangementIndex(project);
  const trackIds: string[] = [];
  for (const track of project.tracks) {
    if (!isTrackAudible(track, index.hasSolo)) continue;
    const audible = project.clips.some((clip) => {
      if (clip.trackId !== track.id) return false;
      const loop = index.loopById.get(clip.loopId);
      const source = loop ? index.sourceById.get(loop.sourceId) : undefined;
      if (!loop || !source) return false;
      if (clipLinearGain(clip, track, index.hasSolo) <= 0) return false;
      const start = clipStartSeconds(clip, project.bpm);
      const end = start + clipDurationSeconds(
        clip,
        loop,
        source,
        project.bpm,
        project.syncToTempo,
      );
      return (
        end > rangeStartSeconds + 0.0001 &&
        start < rangeEndSeconds - 0.0001
      );
    });
    if (audible) trackIds.push(track.id);
  }
  return trackIds;
}

/** Scene-equivalent tail: loops are repeated by Web Audio, only clip ends fade. */
export const CLIP_FADE_SECONDS = CLIP_EDGE_FADE_SECONDS;

export interface AudibleClipCount {
  total: number;
  audible: number;
}

export function countAudibleClips(project: ProjectData): AudibleClipCount {
  const index = buildArrangementIndex(project);
  let audible = 0;
  let total = 0;
  for (const clip of project.clips) {
    const loop = index.loopById.get(clip.loopId);
    const source = loop ? index.sourceById.get(loop.sourceId) : undefined;
    const track = index.trackById.get(clip.trackId);
    if (!loop || !source || !track) continue;
    total += 1;
    if (clipLinearGain(clip, track, index.hasSolo) > 0) audible += 1;
  }
  return { total, audible };
}
