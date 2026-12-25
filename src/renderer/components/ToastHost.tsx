import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import clsx from 'clsx';
import { useI18n } from '@/i18n/I18nProvider';
import { useToastStore, type ToastEntry } from '@/store/toastStore';

const ICONS = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: XCircle,
} as const;

function ToastCard({ toast }: { toast: ToastEntry }) {
  const { t } = useI18n();
  const dismiss = useToastStore((state) => state.dismiss);
  const Icon = ICONS[toast.tone];
  const duration = toast.action ? 10000 : toast.tone === 'error' || toast.tone === 'warning' ? 8500 : 5500;

  useEffect(() => {
    const timer = window.setTimeout(() => dismiss(toast.id), duration);
    return () => window.clearTimeout(timer);
  }, [dismiss, duration, toast.id]);

  return (
    <div className={clsx('toast', `toast-${toast.tone}`)} role="status">
      <span className="toast-icon" aria-hidden="true">
        <Icon size={18} />
      </span>
      <div className="toast-content">
        <span className="toast-message">{t(toast.messageKey, toast.params)}</span>
        {toast.action ? (
          <button
            type="button"
            className="toast-action"
            onClick={() => {
              toast.action?.onClick();
              dismiss(toast.id);
            }}
          >
            {t(toast.action.labelKey)}
          </button>
        ) : null}
      </div>
      <button
        type="button"
        className="toast-close"
        aria-label={t('common.close')}
        title={t('common.close')}
        onClick={() => dismiss(toast.id)}
      >
        <X size={15} />
      </button>
    </div>
  );
}

export function ToastHost() {
  const toasts = useToastStore((state) => state.toasts);
  if (toasts.length === 0) return null;
  return createPortal(
    <div className="toast-viewport" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <ToastCard key={toast.id} toast={toast} />
      ))}
    </div>,
    document.body,
  );
}
