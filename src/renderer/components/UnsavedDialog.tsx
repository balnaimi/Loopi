import { AlertTriangle, LoaderCircle } from 'lucide-react';
import { useI18n } from '@/i18n/I18nProvider';
import { Modal } from './Modal';

interface UnsavedDialogProps {
  open: boolean;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onCancel: () => void;
}

export function UnsavedDialog({ open, saving, onSave, onDiscard, onCancel }: UnsavedDialogProps) {
  const { t } = useI18n();
  return (
    <Modal
      open={open}
      title={t('unsaved.title')}
      onClose={onCancel}
      dismissible={!saving}
      size="sm"
      icon={<AlertTriangle size={18} />}
      footer={
        <>
          <button type="button" className="button button-ghost" onClick={onCancel} disabled={saving}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="button button-ghost unsaved-discard"
            onClick={onDiscard}
            disabled={saving}
          >
            {t('common.discard')}
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={onSave}
            disabled={saving}
            data-autofocus
          >
            {saving ? <LoaderCircle size={15} className="spin" /> : null}
            {t('common.save')}
          </button>
        </>
      }
    >
      <p className="dialog-message">{t('unsaved.message')}</p>
    </Modal>
  );
}
