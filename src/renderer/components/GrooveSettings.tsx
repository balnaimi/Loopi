import { useEffect, useRef, useState } from 'react';
import { Music2, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { audioEngine } from '@audio/engine';
import { detectSwing } from '@audio/swing';
import {
  TIME_SIGNATURES,
  MAX_SWING,
} from '@shared/meter';
import type { TimeSignature } from '@shared/types';
import { useI18n } from '@/i18n/I18nProvider';
import { useProjectStore } from '@/store/projectStore';
import { useToastStore } from '@/store/toastStore';
import { useUiStore } from '@/store/uiStore';
import { SegmentedControl } from './SegmentedControl';

export function GrooveSettings() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const timeSignature = useProjectStore((state) => state.timeSignature);
  const swing = useProjectStore((state) => state.swing);
  const setTimeSignature = useProjectStore((state) => state.setTimeSignature);
  const setSwing = useProjectStore((state) => state.setSwing);
  const selectedSourceId = useUiStore((state) => state.selectedSourceId);
  const sources = useProjectStore((state) => state.sources);
  const selectedSource =
    selectedSourceId !== null
      ? sources.find((source) => source.id === selectedSourceId) ?? null
      : null;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const detectFromSource = async () => {
    if (!selectedSource || detecting) return;
    const buffer = audioEngine.getSourceBuffer(selectedSource.id);
    if (!buffer) {
      useToastStore.getState().push({
        messageKey: 'toast.sourceAudioUnavailable',
        tone: 'warning',
      });
      return;
    }
    setDetecting(true);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    try {
      const estimate = detectSwing(
        buffer,
        selectedSource.bpm,
        selectedSource.gridOffset,
      );
      if (!estimate || estimate.confidence < 0.2) {
        useToastStore.getState().push({
          messageKey: 'toast.swingUnclear',
          tone: 'warning',
        });
        return;
      }
      setSwing(estimate.swing);
      useToastStore.getState().push({
        messageKey: 'toast.swingDetected',
        params: {
          swing: estimate.swing,
          confidence: Math.round(estimate.confidence * 100),
        },
        tone: 'success',
      });
    } catch {
      useToastStore.getState().push({
        messageKey: 'toast.swingUnclear',
        tone: 'warning',
      });
    } finally {
      setDetecting(false);
    }
  };

  const meterOptions = TIME_SIGNATURES.map((value) => ({
    value,
    label: value,
  }));

  return (
    <div className="groove-settings" ref={containerRef} data-tour="groove">
      <button
        type="button"
        className={`chip chip-button groove-chip${open ? ' is-active' : ''}`}
        aria-label={t('groove.aria', { meter: timeSignature, swing })}
        title={t('groove.title')}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <SlidersHorizontal size={13} />
        <span className="chip-value">{timeSignature}</span>
        {swing > 0 ? (
          <>
            <span className="chip-separator" aria-hidden="true" />
            <span className="chip-value">{swing}%</span>
          </>
        ) : null}
      </button>
      {open ? (
        <div
          className="popover groove-settings-popover"
          role="dialog"
          aria-label={t('groove.title')}
        >
          <div className="popover-header">
            <div>
              <h3>{t('groove.title')}</h3>
              <span className="popover-subtitle">{t('groove.subtitle')}</span>
            </div>
            <button
              type="button"
              className="icon-button"
              aria-label={t('common.close')}
              title={t('common.close')}
              onClick={() => setOpen(false)}
            >
              <X size={16} />
            </button>
          </div>

          <div className="form-row">
            <span className="form-label">{t('groove.timeSignature')}</span>
            <SegmentedControl<TimeSignature>
              options={meterOptions}
              value={timeSignature}
              onChange={setTimeSignature}
              ariaLabel={t('groove.timeSignature')}
              fullWidth
              size="sm"
            />
            <p className="form-hint">{t('groove.meterHint')}</p>
          </div>

          <div className="form-row">
            <div className="groove-swing-heading">
              <label className="form-label" htmlFor="project-swing">
                {t('groove.swing')}
              </label>
              <span className="groove-swing-value">{swing}%</span>
            </div>
            <input
              id="project-swing"
              className="groove-swing-range"
              type="range"
              min={0}
              max={MAX_SWING}
              step={1}
              value={swing}
              onChange={(event) => setSwing(Number(event.target.value))}
              aria-label={t('groove.swing')}
            />
            <div className="groove-swing-actions">
              <p className="form-hint">{t('groove.swingHint')}</p>
              <button
                type="button"
                className="text-button"
                onClick={() => setSwing(0)}
                disabled={swing === 0}
              >
                <RotateCcw size={12} />
                {t('groove.resetSwing')}
              </button>
            </div>
          </div>

          <div className="form-row">
            <button
              type="button"
              className="button button-secondary groove-detect"
              onClick={() => {
                void detectFromSource();
              }}
              disabled={!selectedSource || detecting}
              title={
                selectedSource
                  ? t('groove.detectHint', { name: selectedSource.name })
                  : t('groove.selectSourceHint')
              }
            >
              <Music2 size={15} />
              {detecting ? t('groove.detecting') : t('groove.detect')}
            </button>
            <p className="form-hint">
              {selectedSource
                ? t('groove.detectHint', { name: selectedSource.name })
                : t('groove.selectSourceHint')}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
