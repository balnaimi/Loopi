import { audioEngine } from '@audio/engine';
import { parseProjectFile, buildProjectFile } from '@shared/projectFile';
import type { ProjectData } from '@shared/types';
import { ensureExtension, fileBaseName, safeFileName } from '@shared/util';
import { tGlobal } from '@/i18n/I18nProvider';
import { useProjectStore } from '@/store/projectStore';
import { useToastStore } from '@/store/toastStore';
import { useTransportStore } from '@/store/transportStore';
import { useUiStore } from '@/store/uiStore';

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

function bytesToArrayBuffer(data: Uint8Array): ArrayBuffer {
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

function toast(
  messageKey: string,
  tone: 'info' | 'success' | 'warning' | 'error',
  params?: Record<string, string | number>,
  action?: { labelKey: string; onClick: () => void },
): void {
  useToastStore.getState().push({ messageKey, tone, params, action });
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

async function loadProjectSources(data: ProjectData): Promise<{
  filtered: ProjectData;
  entries: Array<[string, AudioBuffer]>;
  missing: string[];
}> {
  const entries: Array<[string, AudioBuffer]> = [];
  const missing: string[] = [];
  const okSourceIds = new Set<string>();
  const total = data.sources.length;
  for (const [index, source] of data.sources.entries()) {
    useUiStore.getState().setBusy({
      messageKey: 'busy.loadingSources',
      params: { done: index + 1, total },
    });
    if (!source.path) {
      missing.push(source.name);
      continue;
    }
    try {
      const dataBytes = await window.loopi.readFile(source.path);
      const buffer = await audioEngine.decodeAudioBuffer(bytesToArrayBuffer(dataBytes));
      entries.push([source.id, buffer]);
      okSourceIds.add(source.id);
    } catch (error) {
      console.warn(`Could not load project source ${source.path}`, error);
      missing.push(source.name);
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  if (missing.length === 0) {
    return { filtered: data, entries, missing };
  }
  const sources = data.sources.filter((source) => okSourceIds.has(source.id));
  const loops = data.loops.filter((loop) => okSourceIds.has(loop.sourceId));
  const loopIds = new Set(loops.map((loop) => loop.id));
  const clips = data.clips.filter((clip) => loopIds.has(clip.loopId));
  return {
    filtered: { ...data, sources, loops, clips },
    entries,
    missing,
  };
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
  useTransportStore.getState().stopAll();
  useUiStore.getState().setBusy({ messageKey: 'busy.openingProject' });
  try {
    const text = await window.loopi.readTextFile(selectedPath);
    const parsed = parseProjectFile(text);
    const { filtered, entries, missing } = await loadProjectSources(parsed);
    audioEngine.replaceSourceBuffers(entries);
    const store = useProjectStore.getState();
    store.loadProject(filtered, selectedPath);
    const firstSource = filtered.sources[0] ?? null;
    const firstTrack = filtered.tracks[0] ?? null;
    useUiStore.getState().resetForProject(firstSource, firstTrack?.id ?? null);
    const firstRegion = firstSource ? useUiStore.getState().regions[firstSource.id] : null;
    useTransportStore.setState({
      loopPosition: firstRegion?.start ?? 0,
      songPosition: 0,
    });
    useUiStore.getState().setBusy(null);
    if (missing.length > 0) {
      useProjectStore.getState().markDirty();
      const shown = missing.slice(0, 3).join(', ');
      const suffix = missing.length > 3 ? '…' : '';
      toast(
        'toast.projectMissingFiles',
        'warning',
        { count: missing.length, names: `${shown}${suffix}` },
      );
    } else {
      toast('toast.projectOpened', 'success', {
        name: filtered.name || tGlobal('project.untitled'),
      });
    }
    return true;
  } catch (error) {
    console.error('Failed to open project', error);
    useUiStore.getState().setBusy(null);
    toast('toast.invalidProject', 'error');
    return false;
  }
}

export function newProject(): void {
  const transport = useTransportStore.getState();
  transport.stopAll();
  audioEngine.clearSourceBuffers();
  useProjectStore.getState().newProject();
  const project = useProjectStore.getState();
  const firstTrack = project.tracks[0] ?? null;
  useUiStore.getState().resetForProject(project.sources[0] ?? null, firstTrack?.id ?? null);
  useTransportStore.setState({ loopPosition: 0, songPosition: 0 });
}
