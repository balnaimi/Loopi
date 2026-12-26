export type AudioExportFormat = 'wav' | 'flac' | 'mp3' | 'ogg';

export const AUDIO_EXPORT_FORMATS: readonly AudioExportFormat[] = [
  'wav',
  'flac',
  'mp3',
  'ogg',
];

export const MP3_EXPORT_KBPS = 256;
export const OGG_EXPORT_VORBIS_QUALITY = 6;

export const EXPORT_FORMAT_LABEL_KEYS: Record<AudioExportFormat, string> = {
  wav: 'export.formats.wav',
  flac: 'export.formats.flac',
  mp3: 'export.formats.mp3',
  ogg: 'export.formats.ogg',
};

export const EXPORT_FORMAT_FILTER_KEYS: Record<AudioExportFormat, string> = {
  wav: 'dialog.wavFilter',
  flac: 'dialog.flacFilter',
  mp3: 'dialog.mp3Filter',
  ogg: 'dialog.oggFilter',
};

export const DEFAULT_LOOP_EXPORT_TEMPLATE = '{source}_{bpm}bpm_{index}';

export const LOOP_EXPORT_TEMPLATE_TOKENS = [
  'project',
  'source',
  'loop',
  'bpm',
  'bars',
  'index',
] as const;

export interface LoopExportTemplateValues {
  project: string;
  source: string;
  loop: string;
  bpm: string;
  bars: string;
  index: string;
}

export function renderLoopExportTemplate(
  template: string,
  values: LoopExportTemplateValues,
): string {
  return template.replace(/\{([a-zA-Z]+)\}/g, (match, key: string) => {
    if (key in values) {
      return values[key as keyof LoopExportTemplateValues];
    }
    return match;
  });
}

export function unknownLoopExportTemplateTokens(template: string): string[] {
  const known = new Set<string>(LOOP_EXPORT_TEMPLATE_TOKENS);
  const unknown = new Set<string>();
  for (const match of template.matchAll(/\{([a-zA-Z]+)\}/g)) {
    const token = match[1];
    if (token && !known.has(token)) unknown.add(token);
  }
  return [...unknown];
}
