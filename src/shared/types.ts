export type SnapMode = 'off' | 'half' | 'beat' | 'bar';
export type TimeSignature = '4/4' | '3/4' | '6/8';
export type BpmSource = 'detected' | 'manual';
export type ViewMode = 'loop' | 'arrange';

export interface Source {
  id: string;
  name: string;
  /** Absolute path on disk. Empty when a dropped file could not be resolved to a path. */
  path: string;
  duration: number;
  channels: number;
  bpm: number;
  bpmSource: BpmSource;
  gridOffset: number;
  key: string;
  /** Optional non-destructive editing window inside the source file. */
  trimStart?: number;
  trimEnd?: number;
  /** Optional base64 audio payload for a self-contained project copy. */
  embeddedAudio?: string;
}

export interface Loop {
  id: string;
  name: string;
  sourceId: string;
  start: number;
  end: number;
  favorite?: boolean;
  tags?: string[];
}

export interface Track {
  id: string;
  name: string;
  volume: number;
  muted: boolean;
  solo: boolean;
  color: string;
}

export interface Clip {
  id: string;
  loopId: string;
  trackId: string;
  /** Start position on the arrangement grid, measured in project beats. */
  startBeats: number;
  repeats: number;
  gainDb: number;
  /** Clip-edge fade-in in milliseconds. */
  fadeInMs: number;
  /** Clip-edge fade-out in milliseconds. */
  fadeOutMs: number;
  /**
   * Optional loop-relative trim window in source seconds. Both values are
   * offsets from the referenced loop's start; absent means the whole loop.
   */
  trimStart?: number;
  trimEnd?: number;
}

export interface Marker {
  id: string;
  name: string;
  /** Position on the project beat grid. */
  beat: number;
}

export interface ProjectData {
  name: string;
  bpm: number;
  timeSignature: TimeSignature;
  /** Eighth-note swing grid percentage, 0 (straight) to 100 (triplet). */
  swing: number;
  syncToTempo: boolean;
  sources: Source[];
  loops: Loop[];
  tracks: Track[];
  clips: Clip[];
  markers: Marker[];
}

export interface LoopiProjectFile extends ProjectData {
  app: 'Loopi';
  version: number;
  savedAt: string;
}

export interface Region {
  start: number;
  end: number;
}

export interface LocaleMeta {
  languageName: string;
  direction: 'ltr' | 'rtl';
}

export interface LoadedLocale {
  code: string;
  messages: Record<string, unknown>;
}

export interface FileDialogArgs {
  title?: string;
  filterName?: string;
  defaultDir?: string;
}

export interface DirectoryDialogArgs {
  title?: string;
  defaultDir?: string;
}

export interface AudioOpenResult {
  paths: string[];
  dir: string | null;
}

export interface SinglePathResult {
  path: string | null;
  dir: string | null;
}

export interface SaveDialogArgs extends FileDialogArgs {
  defaultName: string;
  extensions: string[];
  purpose?: 'project' | 'audio';
}

export interface DemoProjectSummary {
  id: string;
  name: string;
  path: string;
  bpm: number;
  timeSignature: TimeSignature;
  swing: number;
  sourceCount: number;
  loopCount: number;
  clipCount: number;
  favoriteCount: number;
  descriptionKey: string;
}

export interface LoopiApi {
  openAudioDialog(args: FileDialogArgs): Promise<AudioOpenResult>;
  openProjectDialog(args: FileDialogArgs): Promise<SinglePathResult>;
  chooseDirectory(args: DirectoryDialogArgs): Promise<SinglePathResult>;
  showSaveDialog(args: SaveDialogArgs): Promise<SinglePathResult>;
  readFile(path: string): Promise<Uint8Array>;
  readTextFile(path: string): Promise<string>;
  writeFile(path: string, data: Uint8Array): Promise<SinglePathResult>;
  fileExists(path: string): Promise<boolean>;
  showItemInFolder(path: string): Promise<void>;
  loadLocales(): Promise<LoadedLocale[]>;
  listDemoProjects(): Promise<DemoProjectSummary[]>;
  onCloseRequested(callback: () => void): () => void;
  confirmClose(): void;
  getPathForFile(file: File): string;
  getVersion(): Promise<string>;
}

export interface ExportLoopRequest {
  sampleRate: number;
  bitDepth: 16 | 24 | 32;
  repeats: number;
  fadeMs: number;
  normalize: boolean;
  tempoMode: 'source' | 'project';
}

export interface ExportSongRequest {
  sampleRate: number;
  bitDepth: 16 | 24 | 32;
  normalize: boolean;
}

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastMessage {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  action?: ToastAction;
}
