import { History, LoaderCircle } from 'lucide-react';
import type { AutosaveRecord } from '@/actions/autosave';
import { useI18n } from '@/i18n/I18nProvider';
import { Modal } from './Modal';

interface RecoveryDialogProps {
  open: boolean;
  record: AutosaveRecord | null;
  busy: boolean;
  onRestore: () => void;
  onDiscard: () => void;
}

export function RecoveryDialog({
  open,
  record,
  busy,
  onRestore,
  onDiscard,
}: RecoveryDialogProps) {
  const { t, language } = useI18n();
  const time = record
    ? new Intl.DateTimeFormat(language, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(record.savedAt))
    : '';
  const name = record?.project.name || t('project.untitled');
  return (
    <Modal
      open={open}
      title={t('recovery.title')}
      onClose={() => undefined}
      dismissible={false}
      size="sm"
      icon={<History size={18} />}
      footer={
        <>
          <button
            type="button"
            className="button button-ghost unsaved-discard"
            onClick={onDiscard}
            disabled={busy}
          >
            {t('recovery.discard')}
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={onRestore}
            disabled={busy}
            data-autofocus
          >
            {busy ? <LoaderCircle size={15} className="spin" /> : null}
            {t('recovery.restore')}
          </button>
        </>
      }
    >
      <p className="dialog-message">
        {record ? t('recovery.message', { name, time }) : ''}
      </p>
      {record ? (
        <p className="form-hint">
          {t('recovery.details', {
            sources: record.project.sources.length,
            loops: record.project.loops.length,
            clips: record.project.clips.length,
          })}
        </p>
      ) : null}
    </Modal>
  );
}
