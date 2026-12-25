import { AlertTriangle, Info } from 'lucide-react';
import { Modal } from './Modal';
import { useI18n } from '@/i18n/I18nProvider';

interface ConfirmDialogProps {
  open: boolean;
  titleKey: string;
  messageKey: string;
  params?: Record<string, string | number>;
  confirmLabelKey?: string;
  cancelLabelKey?: string;
  tone?: 'danger' | 'info';
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog({
  open,
  titleKey,
  messageKey,
  params,
  confirmLabelKey = 'common.delete',
  cancelLabelKey = 'common.cancel',
  tone = 'danger',
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const { t } = useI18n();
  return (
    <Modal
      open={open}
      title={t(titleKey)}
      onClose={onClose}
      size="sm"
      icon={tone === 'danger' ? <AlertTriangle size={18} /> : <Info size={18} />}
      footer={
        <>
          <button type="button" className="button button-ghost" onClick={onClose}>
            {t(cancelLabelKey)}
          </button>
          <button
            type="button"
            className={tone === 'danger' ? 'button button-danger' : 'button button-primary'}
            onClick={onConfirm}
            data-autofocus
          >
            {t(confirmLabelKey)}
          </button>
        </>
      }
    >
      <p className="dialog-message">{t(messageKey, params)}</p>
    </Modal>
  );
}
