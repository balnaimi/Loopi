import { analyzeTempo } from '@audio/bpm';
import { audioEngine } from '@audio/engine';
import { detectKey } from '@audio/key';
import { SUPPORTED_AUDIO_EXTENSIONS } from '@shared/constants';
import type { Source } from '@shared/types';
import { bpmFromFileName, fileBaseName, fileExtension, makeId } from '@shared/util';
import { tGlobal } from '@/i18n/I18nProvider';
import { selectSourceInLibrary } from './selection';
import { useProjectStore } from '@/store/projectStore';
import { useToastStore } from '@/store/toastStore';
import { useUiStore } from '@/store/uiStore';

interface IncomingAudio {
  name: string;
  path: string;
  load: () => Promise<ArrayBuffer>;
}

let importInFlight = false;
const LAST_AUDIO_DIR = 'loopi.lastAudioDir';

function bufferFromUint8(data: Uint8Array): ArrayBuffer {
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

function reportFailed(name: string): void {
  useToastStore.getState().push({
    messageKey: 'toast.importFailed',
    params: { name },
    tone: 'error',
  });
}

function reportFailedSummary(count: number): void {
  useToastStore.getState().push({
    messageKey: 'toast.importFailedSummary',
    params: { count },
    tone: 'error',
  });
}

async function importIncoming(items: IncomingAudio[]): Promise<void> {
  if (items.length === 0 || importInFlight) {
    return;
  }
  const currentSources = useProjectStore.getState().sources;
  const existingPaths = new Set(currentSources.map((source) => source.path).filter(Boolean));
  const unique: IncomingAudio[] = [];
  const seenInBatch = new Set<string>();
  for (const item of items) {
    if (!item.path) {
      unique.push(item);
      continue;
    }
    const extension = fileExtension(item.path).toLowerCase();
    if (!SUPPORTED_AUDIO_EXTENSIONS.includes(extension as (typeof SUPPORTED_AUDIO_EXTENSIONS)[number])) {
      continue;
    }
    if (existingPaths.has(item.path) || seenInBatch.has(item.path)) {
      continue;
    }
    seenInBatch.add(item.path);
    unique.push(item);
  }
  if (unique.length === 0) {
    useToastStore.getState().push({
      messageKey: 'toast.alreadyImported',
      tone: 'info',
    });
    return;
  }

  importInFlight = true;
  const ui = useUiStore.getState();
  ui.setImporting({ done: 0, total: unique.length });
  let imported = 0;
  let failed = 0;
  try {
    for (let index = 0; index < unique.length; index += 1) {
      const item = unique[index];
      try {
        const bytes = await item.load();
        const buffer = await audioEngine.decodeAudioBuffer(bytes);
        const hint = bpmFromFileName(item.name);
        let bpm = hint ?? 120;
        let gridOffset = 0;
        let bpmSource: Source['bpmSource'] = 'manual';
        let key = '';
        try {
          const analysis = analyzeTempo(buffer, { tempoHint: hint ?? undefined });
          bpm = analysis.bpm;
          gridOffset = analysis.gridOffset;
          bpmSource = 'detected';
          const keyEstimate = detectKey(buffer);
          if (
            keyEstimate &&
            keyEstimate.correlation >= 0.45 &&
            keyEstimate.confidence >= 0.05
          ) {
            key = keyEstimate.key;
          }
        } catch {
          // Fall back to the file-name hint or 120 BPM; the user can edit it.
        }
        const source: Source = {
          id: makeId('source'),
          name: item.name,
          path: item.path,
          duration: buffer.duration,
          channels: buffer.numberOfChannels,
          bpm,
          bpmSource,
          gridOffset,
          key,
        };
        const project = useProjectStore.getState();
        const isFirstSource = project.sources.length === 0;
        audioEngine.registerSourceBuffer(source.id, buffer);
        project.addSource(source, { setProjectBpm: isFirstSource });
        useUiStore.getState().ensureRegion(source, project.timeSignature);
        if (!useUiStore.getState().selectedSourceId) {
          selectSourceInLibrary(source);
        } else {
          useUiStore.getState().setSidebarTab('sources');
        }
        imported += 1;
      } catch (error) {
        failed += 1;
        console.error(`Failed to import ${item.name}`, error);
        reportFailed(item.name);
      }
      useUiStore.getState().setImporting({ done: index + 1, total: unique.length });
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  } finally {
    importInFlight = false;
    useUiStore.getState().setImporting(null);
  }
  if (imported > 0) {
    useToastStore.getState().push({
      messageKey: 'toast.imported',
      params: { count: imported },
      tone: 'success',
    });
  }
  if (failed > 0) {
    reportFailedSummary(failed);
  }
}

export async function importAudioPaths(paths: string[]): Promise<void> {
  const items: IncomingAudio[] = paths.map((path) => ({
    name: fileBaseName(path),
    path,
    load: async () => {
      const data = await window.loopi.readFile(path);
      return bufferFromUint8(data);
    },
  }));
  await importIncoming(items);
}

export async function importDroppedFiles(files: File[]): Promise<void> {
  const items: IncomingAudio[] = [];
  for (const file of files) {
    const extension = fileExtension(file.name);
    if (
      !SUPPORTED_AUDIO_EXTENSIONS.includes(
        extension as (typeof SUPPORTED_AUDIO_EXTENSIONS)[number],
      )
    ) {
      reportFailed(file.name);
      continue;
    }
    let path = '';
    try {
      path = window.loopi.getPathForFile(file);
    } catch {
      path = '';
    }
    items.push({
      name: file.name,
      path,
      load: () => file.arrayBuffer(),
    });
  }
  await importIncoming(items);
}

export async function importAudioWithDialog(): Promise<void> {
  if (importInFlight || useUiStore.getState().importing) {
    return;
  }
  let defaultDir: string | undefined;
  try {
    defaultDir = window.localStorage.getItem(LAST_AUDIO_DIR) ?? undefined;
  } catch {
    defaultDir = undefined;
  }
  let result;
  try {
    result = await window.loopi.openAudioDialog({
      title: tGlobal('dialog.openAudio.title'),
      filterName: tGlobal('dialog.openAudio.filter'),
      defaultDir,
    });
  } catch {
    useToastStore.getState().push({
      messageKey: 'toast.importDialogError',
      tone: 'error',
    });
    return;
  }
  if (result.dir) {
    try {
      window.localStorage.setItem(LAST_AUDIO_DIR, result.dir);
    } catch {
      // The directory preference is optional.
    }
  }
  if (result.paths.length === 0) {
    return;
  }
  await importAudioPaths(result.paths);
}
