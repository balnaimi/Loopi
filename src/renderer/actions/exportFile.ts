import {
  EXPORT_FORMAT_FILTER_KEYS,
  type AudioExportFormat,
} from '@shared/export';
import { ensureExtension, fileBaseName, safeFileName } from '@shared/util';
import { tGlobal } from '@/i18n/I18nProvider';
import { useToastStore } from '@/store/toastStore';

const LAST_EXPORT_DIR = 'loopi.lastExportDir';

function getLastExportDir(): string | undefined {
  try {
    return window.localStorage.getItem(LAST_EXPORT_DIR) ?? undefined;
  } catch {
    return undefined;
  }
}

function setLastExportDir(directory: string | null): void {
  if (!directory) return;
  try {
    window.localStorage.setItem(LAST_EXPORT_DIR, directory);
  } catch {
    // Directory preference could not be stored.
  }
}

export function exportFailureToast(): void {
  useToastStore.getState().push({ messageKey: 'toast.exportFailed', tone: 'error' });
}

export async function chooseAudioDestination(
  defaultName: string,
  dialogTitleKey: string,
  format: AudioExportFormat,
): Promise<string | null> {
  try {
    const result = await window.loopi.showSaveDialog({
      title: tGlobal(dialogTitleKey),
      filterName: tGlobal(EXPORT_FORMAT_FILTER_KEYS[format]),
      defaultName: ensureExtension(defaultName, format),
      defaultDir: getLastExportDir(),
      extensions: [format],
      purpose: 'audio',
    });
    if (!result.path) {
      return null;
    }
    setLastExportDir(result.dir);
    return ensureExtension(result.path, format);
  } catch {
    exportFailureToast();
    return null;
  }
}

export async function chooseExportDirectory(
  dialogTitleKey: string,
): Promise<string | null> {
  try {
    const result = await window.loopi.chooseDirectory({
      title: tGlobal(dialogTitleKey),
      defaultDir: getLastExportDir(),
    });
    if (!result.path) {
      return null;
    }
    setLastExportDir(result.dir ?? result.path);
    return result.path;
  } catch {
    exportFailureToast();
    return null;
  }
}

export function joinExportPath(directory: string, fileName: string): string {
  const clean = directory.replace(/[\\/]+$/, '');
  return `${clean}/${fileName}`;
}

export async function uniqueExportPath(
  directory: string,
  baseName: string,
  format: AudioExportFormat,
): Promise<string> {
  const cleaned = safeFileName(baseName, 'audio').slice(0, 140);
  let index = 1;
  let candidate = joinExportPath(directory, `${cleaned}.${format}`);
  while (index < 1000) {
    let exists = false;
    try {
      exists = await window.loopi.fileExists(candidate);
    } catch {
      break;
    }
    if (!exists) {
      return candidate;
    }
    index += 1;
    candidate = joinExportPath(directory, `${cleaned} (${index}).${format}`);
  }
  return joinExportPath(directory, `${cleaned} (${Date.now()}).${format}`);
}

export function notifyExported(messageKey: string, path: string): void {
  useToastStore.getState().push({
    messageKey,
    params: { name: fileBaseName(path) },
    tone: 'success',
    action: {
      labelKey: 'toast.showInFolder',
      onClick: () => {
        void window.loopi.showItemInFolder(path);
      },
    },
  });
}

export function notifyBatchExported(
  messageKey: string,
  firstPath: string,
  count: number,
): void {
  useToastStore.getState().push({
    messageKey,
    params: { count },
    tone: 'success',
    action: {
      labelKey: 'toast.showInFolder',
      onClick: () => {
        void window.loopi.showItemInFolder(firstPath);
      },
    },
  });
}
