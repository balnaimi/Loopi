import { useState } from 'react';
import { FolderSearch, LoaderCircle, Unlink } from 'lucide-react';
import type { Source } from '@shared/types';
import { relinkSource } from '@/actions/projectActions';
import { useI18n } from '@/i18n/I18nProvider';
import { useProjectStore } from '@/store/projectStore';
import { useUiStore } from '@/store/uiStore';
import { Modal } from './Modal';

function directoryOf(filePath: string): string | undefined {
  const normalized = filePath.replaceAll('\\', '/');
  const index = normalized.lastIndexOf('/');
  if (index < 0) return undefined;
  return index === 0 ? '/' : normalized.slice(0, index);
}

export function MissingSourcesDialog() {
  const { t } = useI18n();
  const open = useUiStore((state) => state.relinkDialogOpen);
  const missingIds = useUiStore((state) => state.missingSourceIds);
  const setRelinkDialogOpen = useUiStore((state) => state.setRelinkDialogOpen);
  const sources = useProjectStore((state) => state.sources);
  const missing = sources.filter((source) => missingIds.includes(source.id));
  const [busyId, setBusyId] = useState<string | null>(null);

  const locate = async (source: Source) => {
    if (busyId) return;
    let path: string | null = null;
    try {
      const result = await window.loopi.openAudioDialog({
        title: t('relink.chooseTitle', { name: source.name }),
        filterName: t('dialog.openAudio.filter'),
        defaultDir: source.path ? directoryOf(source.path) : undefined,
      });
      path = result.paths[0] ?? null;
    } catch {
      return;
    }
    if (!path) return;
    setBusyId(source.id);
    try {
      await relinkSource(source.id, path);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Modal
      open={open && missing.length > 0}
      title={t('relink.title')}
      onClose={() => setRelinkDialogOpen(false)}
      size="lg"
      icon={<Unlink size={18} />}
      footer={
        <button
          type="button"
          className="button button-ghost"
          onClick={() => setRelinkDialogOpen(false)}
          disabled={busyId !== null}
        >
          {t('common.close')}
        </button>
      }
    >
      <p className="modal-intro">{t('relink.intro')}</p>
      <div className="relink-list">
        {missing.map((source) => (
          <div className="relink-row" key={source.id}>
            <div className="relink-copy">
              <strong dir="auto">{source.name}</strong>
              <span dir="ltr" title={source.path}>
                {source.path || t('relink.noPath')}
              </span>
            </div>
            <button
              type="button"
              className="button button-secondary button-small"
              onClick={() => {
                void locate(source);
              }}
              disabled={busyId !== null}
            >
              {busyId === source.id ? (
                <LoaderCircle size={14} className="spin" />
              ) : (
                <FolderSearch size={14} />
              )}
              {t('relink.locate')}
            </button>
          </div>
        ))}
      </div>
      <p className="form-hint">{t('relink.hint')}</p>
    </Modal>
  );
}
