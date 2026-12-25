import { ensureExtension, fileBaseName } from '@shared/util';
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

export async function chooseWavDestination(
  defaultName: string,
  dialogTitleKey: string,
): Promise<string | null> {
  try {
    const result = await window.loopi.showSaveDialog({
      title: tGlobal(dialogTitleKey),
      filterName: tGlobal('dialog.wavFilter'),
      defaultName: ensureExtension(defaultName, 'wav'),
      defaultDir: getLastExportDir(),
      extensions: ['wav'],
      purpose: 'audio',
    });
    if (!result.path) {
      return null;
    }
    setLastExportDir(result.dir);
    return ensureExtension(result.path, 'wav');
  } catch {
    exportFailureToast();
    return null;
  }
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
