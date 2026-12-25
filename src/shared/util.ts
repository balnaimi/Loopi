export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function formatClock(seconds: number, withMilliseconds = true): string {
  if (!Number.isFinite(seconds)) {
    return withMilliseconds ? '0:00.000' : '0:00';
  }
  const sign = seconds < 0 ? '-' : '';
  const totalMs = Math.round(Math.abs(seconds) * 1000);
  const totalSeconds = Math.floor(totalMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const remainder = totalSeconds % 60;
  const millis = totalMs % 1000;
  const base = `${sign}${minutes}:${String(remainder).padStart(2, '0')}`;
  return withMilliseconds ? `${base}.${String(millis).padStart(3, '0')}` : base;
}

export function formatNumber(value: number, maximumFractionDigits = 2): string {
  if (!Number.isFinite(value)) {
    return '0';
  }
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits,
    minimumFractionDigits: 0,
    useGrouping: false,
  }).format(value);
}

export function formatBpm(bpm: number): string {
  if (!Number.isFinite(bpm)) {
    return '0';
  }
  const rounded = Math.round(bpm * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

export function fileBaseName(filePath: string): string {
  const normalized = filePath.replaceAll('\\', '/');
  const name = normalized.slice(normalized.lastIndexOf('/') + 1);
  return name || filePath;
}

export function fileStem(filePath: string): string {
  const name = fileBaseName(filePath);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

export function fileExtension(filePath: string): string {
  const name = fileBaseName(filePath);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

export function isSupportedAudioPath(filePath: string, extensions: readonly string[]): boolean {
  return extensions.includes(fileExtension(filePath));
}

/**
 * Read an explicit tempo from labels such as "Kick_128_BPM.wav" or
 * "loop (140bpm).wav". Only explicit BPM markers are trusted.
 */
export function bpmFromFileName(fileName: string): number | null {
  const name = fileBaseName(fileName);
  const patterns = [
    /(?:^|[^0-9])(\d{2,3}(?:\.\d+)?)[\s_-]*(?:bpm|beats?\s*per\s*minute)(?=$|[^0-9])/i,
    /(?:bpm|tempo)\s*[-_ ]?(\d{2,3}(?:\.\d+)?)(?=$|[^0-9])/i,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(name);
    if (!match) continue;
    const value = Number(match[1]);
    if (Number.isFinite(value) && value >= 30 && value <= 300) {
      return value;
    }
  }
  return null;
}

export function ensureExtension(filePath: string, extension: string): string {
  const suffix = extension.startsWith('.') ? extension : `.${extension}`;
  return filePath.toLowerCase().endsWith(suffix.toLowerCase()) ? filePath : `${filePath}${suffix}`;
}

export function safeFileName(name: string, fallback = 'Untitled'): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '');
  return cleaned || fallback;
}

export function pluralize(value: number, singular: string, plural: string): string {
  return Math.abs(value - 1) < 1e-9 ? singular : plural;
}

export function makeId(prefix: string): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return `${prefix}_${cryptoApi.randomUUID()}`;
  }
  const random = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${random}`;
}

export function uniqueName(base: string, existing: Iterable<string>): string {
  const taken = new Set(existing);
  if (!taken.has(base)) {
    return base;
  }
  let index = 2;
  while (taken.has(`${base} ${index}`)) {
    index += 1;
  }
  return `${base} ${index}`;
}

export function splitList(text: string): string[] {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}
