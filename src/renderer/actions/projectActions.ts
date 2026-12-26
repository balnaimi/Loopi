import { audioEngine } from '@audio/engine';
import { buildProjectFile, parseProjectFile } from '@shared/projectFile';
import type { ProjectData, Source } from '@shared/types';
import {
  ensureExtension,
  fileBaseName,
  safeFileName,
} from '@shared/util';
import { clearAutosave, type AutosaveRecord } from '@/actions/autosave';
import { tGlobal } from '@/i18n/I18nProvider';
import { useProjectStore } from '@/store/projectStore';
import { useToastStore } from '@/store/toastStore';
import { useTransportStore } from '@/store/transportStore';
import { useUiStore } from '@/store/uiStore';
import { selectSourceInLibrary } from './selection';

const LAST_PROJECT_DIR = 'loopi.lastProjectDir';

function getLastDir(): string | undefined {
  try {
    return window.localStorage.getItem(LAST_PROJECT_DIR) ?? undefined;
  } catch {
    return undefined;
  }
}

function setLastDir(directory: string | null): void {
  if (!directory) return;
  try {
    window.localStorage.setItem(LAST_PROJECT_DIR, directory);
  } catch {
    // Directory preference could not be stored.
  }
}

function directoryOf(filePath: string): string {
  const normalized = filePath.replaceAll('\\', '/');
  const index = normalized.lastIndexOf('/');
  if (index < 0) return '';
  return index === 0 ? '/' : normalized.slice(0, index);
}

function bytesToArrayBuffer(data: Uint8Array): ArrayBuffer {
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

function bytesToBase64(data: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < data.length; offset += chunkSize) {
    binary += String.fromCharCode(...data.subarray(offset, offset + chunkSize));
  }
  return window.btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = window.atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function toast(
  messageKey: string,
  tone: 'info' | 'success' | 'warning' | 'error',
  params?: Record<string, string | number>,
  action?: { labelKey: string; onClick: () => void },
): void {
  useToastStore.getState().push({ messageKey, tone, params, action });
}

function missingNameList(missing: Source[]): string {
  const shown = missing.slice(0, 3).map((source) => source.name).join(', ');
  return missing.length > 3 ? `${shown}…` : shown;
}

export async function saveProject(saveAs = false): Promise<boolean> {
  const project = useProjectStore.getState();
  let path = saveAs ? null : project.projectPath;
  if (!path) {
    const defaultName = `${safeFileName(
      project.name || tGlobal('project.untitled'),
      tGlobal('project.untitled'),
    )}.loopi`;
    try {
      const result = await window.loopi.showSaveDialog({
        title: tGlobal('dialog.saveProject.title'),
        filterName: tGlobal('dialog.projectFilter'),
        defaultName,
        defaultDir: getLastDir(),
        extensions: ['loopi'],
        purpose: 'project',
      });
      if (!result.path) {
        return false;
      }
      path = ensureExtension(result.path, 'loopi');
      setLastDir(result.dir);
    } catch {
      toast('toast.saveFailed', 'error');
      return false;
    }
  }

  try {
    const current = useProjectStore.getState();
    const file = buildProjectFile(current);
    const text = JSON.stringify(file, null, 2);
    const data = new TextEncoder().encode(text);
    const result = await window.loopi.writeFile(path, data);
    const savedPath = result.path ?? path;
    useProjectStore.getState().markSaved(savedPath);
    clearAutosave();
    useUiStore.getState().addRecentProject(savedPath);
    toast(
      'toast.projectSaved',
      'success',
      { name: fileBaseName(savedPath) },
      {
        labelKey: 'toast.showInFolder',
        onClick: () => {
          void window.loopi.showItemInFolder(savedPath);
        },
      },
    );
    return true;
  } catch (error) {
    console.error('Failed to save project', error);
    toast('toast.saveFailed', 'error');
    return false;
  }
}

/**
 * Save a copy of the project with every source audio file embedded in the
 * JSON. The current working project and its path are not changed.
 */
export async function savePortableProjectCopy(): Promise<boolean> {
  const project = useProjectStore.getState();
  if (project.sources.length === 0) {
    toast('toast.portableNoSources', 'info');
    return false;
  }
  let path = '';
  try {
    const defaultName = `${safeFileName(
      project.name || tGlobal('project.untitled'),
      tGlobal('project.untitled'),
    )}.loopi`;
    const result = await window.loopi.showSaveDialog({
      title: tGlobal('dialog.savePortable.title'),
      filterName: tGlobal('dialog.projectFilter'),
      defaultName,
      defaultDir: getLastDir(),
      extensions: ['loopi'],
      purpose: 'project',
    });
    if (!result.path) return false;
    path = ensureExtension(result.path, 'loopi');
    setLastDir(result.dir);
  } catch {
    toast('toast.saveFailed', 'error');
    return false;
  }

  useUiStore.getState().setBusy({ messageKey: 'busy.packingProject' });
  try {
    const prepared: Source[] = [];
    const failed: string[] = [];
    for (const source of project.sources) {
      if (source.embeddedAudio) {
        prepared.push({ ...source });
        continue;
      }
      if (!source.path) {
        failed.push(source.name);
        continue;
      }
      try {
        const bytes = await window.loopi.readFile(source.path);
        prepared.push({ ...source, embeddedAudio: bytesToBase64(bytes) });
      } catch (error) {
        console.warn(`Could not pack source ${source.name}`, error);
        failed.push(source.name);
      }
    }
    if (failed.length > 0) {
      toast(
        'toast.portableMissingSources',
        'warning',
        { count: failed.length, names: failed.slice(0, 3).join(', ') },
      );
      return false;
    }
    const file = buildProjectFile({ ...project, sources: prepared });
    const data = new TextEncoder().encode(JSON.stringify(file, null, 2));
    const result = await window.loopi.writeFile(path, data);
    const savedPath = result.path ?? path;
    useUiStore.getState().addRecentProject(savedPath);
    toast(
      'toast.portableSaved',
      'success',
      { name: fileBaseName(savedPath) },
      {
        labelKey: 'toast.showInFolder',
        onClick: () => {
          void window.loopi.showItemInFolder(savedPath);
        },
      },
    );
    return true;
  } catch (error) {
    console.error('Failed to save portable project', error);
    toast('toast.saveFailed', 'error');
    return false;
  } finally {
    useUiStore.getState().setBusy(null);
  }
}

async function decodeSourceBytes(bytes: Uint8Array): Promise<AudioBuffer> {
  return audioEngine.decodeAudioBuffer(bytesToArrayBuffer(bytes));
}

async function loadSourceBuffer(source: Source): Promise<AudioBuffer | null> {
  if (source.embeddedAudio) {
    try {
      return await decodeSourceBytes(base64ToBytes(source.embeddedAudio));
    } catch (error) {
      console.warn(`Embedded audio failed for ${source.name}`, error);
    }
  }
  if (source.path) {
    try {
      const bytes = await window.loopi.readFile(source.path);
      return await decodeSourceBytes(bytes);
    } catch (error) {
      console.warn(`Could not load project source ${source.path}`, error);
    }
  }
  return null;
}

async function loadProjectSources(data: ProjectData): Promise<{
  entries: Array<[string, AudioBuffer]>;
  missing: Source[];
}> {
  const entries: Array<[string, AudioBuffer]> = [];
  const missing: Source[] = [];
  const total = data.sources.length;
  for (const [index, source] of data.sources.entries()) {
    useUiStore.getState().setBusy({
      messageKey: 'busy.loadingSources',
      params: { done: index + 1, total },
    });
    const buffer = await loadSourceBuffer(source);
    if (buffer) {
      entries.push([source.id, buffer]);
    } else {
      missing.push(source);
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  return { entries, missing };
}

async function applyLoadedProject(
  data: ProjectData,
  projectPath: string | null,
  options: { dirty?: boolean } = {},
): Promise<Source[]> {
  const { entries, missing } = await loadProjectSources(data);
  audioEngine.replaceSourceBuffers(entries);
  const loadedIds = new Set(entries.map(([id]) => id));
  const firstSource = data.sources.find((source) => loadedIds.has(source.id)) ?? null;
  const firstTrack = data.tracks[0] ?? null;
  const store = useProjectStore.getState();
  store.loadProject(data, projectPath);
  if (options.dirty) {
    store.markDirty();
  }
  const ui = useUiStore.getState();
  ui.resetForProject(firstSource, firstTrack?.id ?? null, data.timeSignature);
  if (missing.length > 0) {
    ui.setMissingSourceIds(missing.map((source) => source.id));
    ui.setRelinkDialogOpen(true);
  }
  const firstRegion = firstSource ? useUiStore.getState().regions[firstSource.id] : null;
  useTransportStore.setState({
    loopPosition: firstRegion?.start ?? 0,
    songPosition: 0,
  });
  return missing;
}

/**
 * Open a project from an explicit path. Used by the Open button, the recent
 * projects menu, and recovery.
 */
export async function openProjectAtPath(selectedPath: string): Promise<boolean> {
  useTransportStore.getState().stopAll();
  useUiStore.getState().setBusy({ messageKey: 'busy.openingProject' });
  try {
    const text = await window.loopi.readTextFile(selectedPath);
    const parsed = parseProjectFile(text);
    const missing = await applyLoadedProject(parsed, selectedPath);
    clearAutosave();
    useUiStore.getState().addRecentProject(selectedPath);
    setLastDir(directoryOf(selectedPath));
    useUiStore.getState().setBusy(null);
    if (missing.length > 0) {
      toast(
        'toast.projectMissingFiles',
        'warning',
        { count: missing.length, names: missingNameList(missing) },
      );
    } else {
      toast('toast.projectOpened', 'success', {
        name: parsed.name || tGlobal('project.untitled'),
      });
    }
    return true;
  } catch (error) {
    console.error('Failed to open project', error);
    useUiStore.getState().removeRecentProject(selectedPath);
    useUiStore.getState().setBusy(null);
    toast('toast.invalidProject', 'error');
    return false;
  }
}

/**
 * Open a built-in demo as a fresh unsaved project. The demo file is never
 * modified; saving always prompts for a new project path.
 */
export async function openDemoProjectAtPath(demoPath: string): Promise<boolean> {
  useTransportStore.getState().stopAll();
  useUiStore.getState().setBusy({ messageKey: 'busy.openingProject' });
  try {
    const text = await window.loopi.readTextFile(demoPath);
    const parsed = parseProjectFile(text);
    const missing = await applyLoadedProject(parsed, null);
    clearAutosave();
    useUiStore.getState().setBusy(null);
    if (missing.length > 0) {
      toast(
        'toast.projectMissingFiles',
        'warning',
        { count: missing.length, names: missingNameList(missing) },
      );
    } else {
      toast('toast.demoOpened', 'success', {
        name: parsed.name || tGlobal('project.untitled'),
      });
    }
    return true;
  } catch (error) {
    console.error('Failed to open demo project', error);
    useUiStore.getState().setBusy(null);
    toast('toast.invalidProject', 'error');
    return false;
  }
}

export async function openProject(): Promise<boolean> {
  let selectedPath: string | null = null;
  try {
    const result = await window.loopi.openProjectDialog({
      title: tGlobal('dialog.openProject.title'),
      filterName: tGlobal('dialog.projectFilter'),
      defaultDir: getLastDir(),
    });
    selectedPath = result.path;
    setLastDir(result.dir);
  } catch {
    toast('toast.openFailed', 'error');
    return false;
  }
  if (!selectedPath) {
    return false;
  }
  return openProjectAtPath(selectedPath);
}

export async function restoreAutosave(record: AutosaveRecord): Promise<boolean> {
  useTransportStore.getState().stopAll();
  useUiStore.getState().setBusy({ messageKey: 'busy.restoringProject' });
  try {
    const missing = await applyLoadedProject(record.project, record.projectPath, {
      dirty: true,
    });
    if (record.projectPath) {
      useUiStore.getState().addRecentProject(record.projectPath);
      setLastDir(directoryOf(record.projectPath));
    }
    useUiStore.getState().setBusy(null);
    toast('toast.projectRecovered', 'success', {
      name: record.project.name || tGlobal('project.untitled'),
    });
    if (missing.length > 0) {
      toast(
        'toast.projectMissingFiles',
        'warning',
        { count: missing.length, names: missingNameList(missing) },
      );
    }
    return true;
  } catch (error) {
    console.error('Failed to restore autosave', error);
    useUiStore.getState().setBusy(null);
    toast('toast.recoveryFailed', 'error');
    return false;
  }
}

export async function relinkSource(sourceId: string, filePath: string): Promise<boolean> {
  const project = useProjectStore.getState();
  const source = project.sources.find((item) => item.id === sourceId);
  if (!source) return false;
  try {
    const bytes = await window.loopi.readFile(filePath);
    const buffer = await decodeSourceBytes(bytes);
    if (Math.abs(buffer.duration - source.duration) > 0.25) {
      toast('toast.relinkLengthMismatch', 'warning');
      return false;
    }
    audioEngine.registerSourceBuffer(source.id, buffer);
    useProjectStore.getState().relinkSource(source.id, filePath);
    const ui = useUiStore.getState();
    ui.removeMissingSourceId(source.id);
    if (!ui.selectedSourceId) {
      const restored = useProjectStore
        .getState()
        .sources.find((item) => item.id === sourceId);
      if (restored) selectSourceInLibrary(restored);
    }
    toast('toast.sourceRelinked', 'success', { name: source.name });
    return true;
  } catch (error) {
    console.error(`Failed to relink source ${source.name}`, error);
    toast('toast.relinkFailed', 'error');
    return false;
  }
}

export function newProject(): void {
  clearAutosave();
  const transport = useTransportStore.getState();
  transport.stopAll();
  audioEngine.clearSourceBuffers();
  useProjectStore.getState().newProject();
  const project = useProjectStore.getState();
  const firstTrack = project.tracks[0] ?? null;
  useUiStore
    .getState()
    .resetForProject(project.sources[0] ?? null, firstTrack?.id ?? null, project.timeSignature);
  useTransportStore.setState({ loopPosition: 0, songPosition: 0 });
}
