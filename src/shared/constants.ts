export const APP_NAME = 'Loopi';
export const PROJECT_FILE_VERSION = 5;
export const PROJECT_FILE_EXTENSION = 'loopi';

export const MIN_BPM = 30;
export const MAX_BPM = 300;
export const BEATS_PER_BAR = 4;
export const MIN_LOOP_SECONDS = 0.02;
export const MIN_CLIP_TRIM_SECONDS = 0.02;
export const MAX_TRACKS = 8;
export const MAX_MARKERS = 64;
export const MAX_AUTO_SLICES = 64;
export const DEFAULT_TRACKS = 4;
export const MAX_CLIP_REPEATS = 999;

export const AUDIO_SAMPLE_RATE = 44100;

export const MIN_LOOP_ZOOM = 1;
export const MAX_LOOP_ZOOM = 48;
export const MIN_TIMELINE_ZOOM = 12;
export const MAX_TIMELINE_ZOOM = 96;
export const WHEEL_ZOOM_SENSITIVITY = 0.0015;

export const SUPPORTED_AUDIO_EXTENSIONS = [
  'wav',
  'mp3',
  'flac',
  'ogg',
  'oga',
  'opus',
  'm4a',
  'aac',
  'webm',
] as const;

export const TRACK_COLORS = [
  '#63b3ed',
  '#5eead4',
  '#fbbf24',
  '#fb7185',
  '#a78bfa',
  '#a3e635',
  '#fb923c',
  '#f472b6',
] as const;

export const CLIP_EDGE_FADE_SECONDS = 0.002;
export const DEFAULT_CLIP_FADE_MS = CLIP_EDGE_FADE_SECONDS * 1000;
export const MAX_CLIP_FADE_MS = 1000;

/** Custom MIME type used while dragging a saved loop from the library. */
export const LOOP_DRAG_MIME = 'application/x-loopi-loop';
