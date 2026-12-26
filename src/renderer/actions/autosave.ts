import { buildProjectFile, parseProjectFile } from '@shared/projectFile';
import type { LoopiProjectFile, ProjectData } from '@shared/types';

const STORAGE_KEY = 'loopi.autosave.v1';
const AUTOSAVE_VERSION = 1;
const MAX_AUTOSAVE_EMBEDDED_CHARS = 2_500_000;

export interface AutosaveRecord {
  savedAt: number;
  projectPath: string | null;
  project: ProjectData;
}

interface StoredAutosave {
  version: number;
  savedAt: number;
  projectPath: string | null;
  file: LoopiProjectFile;
}

function stripEmbeddedAudio(file: LoopiProjectFile): LoopiProjectFile {
  return {
    ...file,
    sources: file.sources.map((source) => ({
      ...source,
      embeddedAudio: undefined,
    })),
  };
}

function autosaveFile(project: ProjectData): LoopiProjectFile {
  const file = buildProjectFile(project);
  const embeddedChars = file.sources.reduce(
    (total, source) => total + (source.embeddedAudio?.length ?? 0),
    0,
  );
  return embeddedChars <= MAX_AUTOSAVE_EMBEDDED_CHARS
    ? file
    : stripEmbeddedAudio(file);
}

export function writeAutosave(
  project: ProjectData,
  projectPath: string | null,
): boolean {
  const meaningful =
    project.sources.length > 0 ||
    project.loops.length > 0 ||
    project.clips.length > 0 ||
    project.markers.length > 0 ||
    project.name.trim().length > 0;
  if (!meaningful) {
    clearAutosave();
    return false;
  }
  try {
    const stored: StoredAutosave = {
      version: AUTOSAVE_VERSION,
      savedAt: Date.now(),
      projectPath,
      file: autosaveFile(project),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    return true;
  } catch {
    // Storage can be full or unavailable; writing is best-effort.
    return false;
  }
}

export function readAutosave(): AutosaveRecord | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAutosave>;
    if (
      parsed.version !== AUTOSAVE_VERSION ||
      !Number.isFinite(parsed.savedAt) ||
      !parsed.file ||
      typeof parsed.file !== 'object'
    ) {
      return null;
    }
    const project = parseProjectFile(JSON.stringify(parsed.file));
    return {
      savedAt: parsed.savedAt as number,
      projectPath:
        typeof parsed.projectPath === 'string' ? parsed.projectPath : null,
      project,
    };
  } catch {
    return null;
  }
}

export function clearAutosave(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage may be unavailable; nothing else to clean.
  }
}
