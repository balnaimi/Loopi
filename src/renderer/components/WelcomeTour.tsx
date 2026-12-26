import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import clsx from 'clsx';
import { useI18n } from '@/i18n/I18nProvider';

interface WelcomeTourProps {
  open: boolean;
  onClose: () => void;
}

interface TourStep {
  target: string | null;
  titleKey: string;
  bodyKey: string;
}

const STEPS: TourStep[] = [
  {
    target: null,
    titleKey: 'tour.steps.welcome.title',
    bodyKey: 'tour.steps.welcome.body',
  },
  {
    target: '[data-tour="library"]',
    titleKey: 'tour.steps.library.title',
    bodyKey: 'tour.steps.library.body',
  },
  {
    target: '[data-tour="workspace"]',
    titleKey: 'tour.steps.workspace.title',
    bodyKey: 'tour.steps.workspace.body',
  },
  {
    target: '[data-tour="groove"]',
    titleKey: 'tour.steps.groove.title',
    bodyKey: 'tour.steps.groove.body',
  },
  {
    target: '[data-tour="views"]',
    titleKey: 'tour.steps.views.title',
    bodyKey: 'tour.steps.views.body',
  },
  {
    target: '[data-tour="actions"]',
    titleKey: 'tour.steps.actions.title',
    bodyKey: 'tour.steps.actions.body',
  },
];

interface SpotlightRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function WelcomeTour({ open, onClose }: WelcomeTourProps) {
  const { t } = useI18n();
  const [step, setStep] = useState(0);
  const [spotlight, setSpotlight] = useState<SpotlightRect | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) setStep(0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        setStep((value) => Math.min(STEPS.length - 1, value + 1));
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setStep((value) => Math.max(0, value - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useLayoutEffect(() => {
    if (!open) return;
    const measure = () => {
      const target = STEPS[step]?.target;
      if (!target) {
        setSpotlight(null);
        return;
      }
      const element = document.querySelector<HTMLElement>(target);
      if (!element) {
        setSpotlight(null);
        return;
      }
      const rect = element.getBoundingClientRect();
      setSpotlight({
        left: Math.max(0, rect.left - 6),
        top: Math.max(0, rect.top - 6),
        width: Math.min(window.innerWidth, rect.width + 12),
        height: Math.min(window.innerHeight, rect.height + 12),
      });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [open, step]);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => cardRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open, step]);

  if (!open) return null;

  const current = STEPS[step] ?? STEPS[0];
  if (!current) return null;
  const first = step === 0;
  const last = step === STEPS.length - 1;

  return (
    <div
      className={clsx('modal-backdrop tour-layer', spotlight && 'has-target')}
    >
      {spotlight ? (
        <div
          className="tour-spotlight"
          style={{
            left: `${spotlight.left}px`,
            top: `${spotlight.top}px`,
            width: `${spotlight.width}px`,
            height: `${spotlight.height}px`,
          }}
          aria-hidden="true"
        />
      ) : null}
      <div
        ref={cardRef}
        className={clsx('tour-card', !spotlight && 'is-centered')}
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-tour-title"
        tabIndex={-1}
      >
        <button
          type="button"
          className="icon-button tour-close"
          aria-label={t('common.close')}
          title={t('common.close')}
          onClick={onClose}
        >
          <X size={16} />
        </button>
        <span className="tour-count">{t('tour.step', { current: step + 1, total: STEPS.length })}</span>
        <h2 id="welcome-tour-title">{t(current.titleKey)}</h2>
        <p>{t(current.bodyKey)}</p>
        <div className="tour-dots" aria-hidden="true">
          {STEPS.map((item, index) => (
            <span key={item.titleKey} className={clsx(index === step && 'is-active')} />
          ))}
        </div>
        <div className="tour-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            {t('tour.skip')}
          </button>
          <div className="tour-nav">
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setStep((value) => Math.max(0, value - 1))}
              disabled={first}
            >
              <ChevronLeft size={15} />
              {t('tour.back')}
            </button>
            {last ? (
              <button type="button" className="button button-primary" onClick={onClose}>
                {t('tour.finish')}
              </button>
            ) : (
              <button
                type="button"
                className="button button-primary"
                onClick={() => setStep((value) => Math.min(STEPS.length - 1, value + 1))}
              >
                {t('tour.next')}
                <ChevronRight size={15} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
