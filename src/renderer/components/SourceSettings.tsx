import { useEffect, useRef, useState } from 'react';
import { Activity, Hand, LoaderCircle, Pencil, RefreshCw, Tag, X } from 'lucide-react';
import { analyzeTempo } from '@audio/bpm';
import { audioEngine } from '@audio/engine';
import { bpmFromFileName, clamp, formatBpm } from '@shared/util';
import type { Region, Source } from '@shared/types';
import { useI18n } from '@/i18n/I18nProvider';
import { useProjectStore } from '@/store/projectStore';
import { useToastStore } from '@/store/toastStore';
import { NumberField } from './NumberField';

interface SourceSettingsProps {
  source: Source;
  region: Region;
}

export function SourceSettings({ source, region }: SourceSettingsProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const tapsRef = useRef<number[]>([]);
  const updateSource = useProjectStore((state) => state.updateSource);

  useEffect(() => {
    setOpen(false);
    tapsRef.current = [];
  }, [source.id]);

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

  const setBpm = (bpm: number, historyKey?: string) => {
    const next = clamp(bpm, 30, 300);
    updateSource(
      source.id,
      { bpm: next, bpmSource: 'manual' },
      historyKey ?? `source-bpm:${source.id}`,
    );
  };

  const handleTap = () => {
    const now = performance.now();
    const taps = tapsRef.current;
    if (taps.length > 0 && now - (taps[taps.length - 1] ?? 0) > 2000) {
      taps.length = 0;
    }
    taps.push(now);
    if (taps.length > 8) {
      taps.shift();
    }
    if (taps.length >= 2) {
      const intervals: number[] = [];
      for (let index = Math.max(1, taps.length - 5); index < taps.length; index += 1) {
        intervals.push(taps[index] - taps[index - 1]);
      }
      intervals.sort((a, b) => a - b);
      const median = intervals[Math.floor(intervals.length / 2)] ?? 0;
      if (median > 0) {
        setBpm(60000 / median);
      }
    }
  };

  const handleDetect = async () => {
    const buffer = audioEngine.getSourceBuffer(source.id);
    if (!buffer) return;
    setDetecting(true);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    try {
      const analysis = analyzeTempo(buffer, {
        tempoHint: bpmFromFileName(source.name) ?? undefined,
      });
      updateSource(
        source.id,
        {
          bpm: analysis.bpm,
          bpmSource: 'detected',
          gridOffset: clamp(analysis.gridOffset, 0, source.duration),
        },
        `source-detect:${source.id}:${Date.now()}`,
      );
    } catch {
      useToastStore.getState().push({
        messageKey: 'toast.tempoDetectionFailed',
        tone: 'warning',
      });
    } finally {
      setDetecting(false);
    }
  };

  return (
    <div className="source-settings" ref={containerRef}>
      <button
        type="button"
        className={`chip chip-button${open ? ' is-active' : ''}`}
        aria-label={t('source.editTempoAria', { name: source.name })}
        title={t('source.editTempo')}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Activity size={13} />
        <span className="chip-value">
          {formatBpm(source.bpm)} {t('units.bpm')}
        </span>
        {source.key ? (
          <>
            <span className="chip-separator" aria-hidden="true" />
            <Tag size={12} />
            <span className="chip-value chip-key-value">{source.key}</span>
          </>
        ) : null}
        <Pencil size={12} className="chip-edit-icon" />
      </button>
      {open ? (
        <div className="popover source-settings-popover" role="dialog" aria-label={t('source.tempoGrid')}>
          <div className="popover-header">
            <div>
              <h3>{t('source.tempoGrid')}</h3>
              <span className="popover-subtitle">
                {source.bpmSource === 'detected' ? t('source.detected') : t('source.manual')}
              </span>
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
            <label className="form-label" htmlFor="source-bpm">
              {t('source.bpm')}
            </label>
            <div className="bpm-editor">
              <NumberField
                id="source-bpm"
                value={source.bpm}
                min={30}
                max={300}
                step={1}
                format={formatBpm}
                onCommit={(value) => setBpm(value, `source-bpm:${source.id}:${Date.now()}`)}
                ariaLabel={t('source.bpm')}
                className="field-input bpm-input"
              />
              <button
                type="button"
                className="button button-small"
                title={t('source.halfTitle')}
                onClick={() => setBpm(source.bpm / 2)}
                disabled={source.bpm / 2 < 30}
              >
                ÷2
              </button>
              <button
                type="button"
                className="button button-small"
                title={t('source.doubleTitle')}
                onClick={() => setBpm(source.bpm * 2)}
                disabled={source.bpm * 2 > 300}
              >
                ×2
              </button>
            </div>
          </div>

          <div className="form-row">
            <button type="button" className="button button-secondary tap-button" onClick={handleTap}>
              <Hand size={15} />
              {t('source.tap')}
            </button>
            <span className="form-hint">{t('source.tapHint')}</span>
          </div>

          <div className="form-row">
            <button
              type="button"
              className="button button-secondary"
              onClick={() => {
                void handleDetect();
              }}
              disabled={detecting}
            >
              {detecting ? <LoaderCircle size={15} className="spin" /> : <RefreshCw size={15} />}
              {detecting ? t('source.detecting') : t('source.detect')}
            </button>
          </div>

          <div className="form-row">
            <label className="form-label" htmlFor="source-grid-offset">
              {t('source.gridOffset')}
            </label>
            <div className="field-with-unit">
              <NumberField
                id="source-grid-offset"
                value={source.gridOffset}
                min={0}
                max={source.duration}
                step={0.01}
                format={(value) => value.toFixed(3)}
                onCommit={(value) => updateSource(source.id, { gridOffset: value }, `source-grid:${source.id}`)}
                ariaLabel={t('source.gridOffset')}
                className="field-input"
              />
              <span className="unit">{t('units.seconds')}</span>
            </div>
            <p className="form-hint">{t('source.gridOffsetHint')}</p>
            <button
              type="button"
              className="text-button"
              onClick={() =>
                updateSource(
                  source.id,
                  { gridOffset: region.start },
                  `source-grid:${source.id}:${Date.now()}`,
                )
              }
            >
              {t('source.alignToLoop')}
            </button>
          </div>

          <div className="form-row">
            <label className="form-label" htmlFor="source-key">
              {t('source.key')}
            </label>
            <input
              id="source-key"
              className="field-input text-field"
              value={source.key}
              dir="auto"
              placeholder={t('source.keyPlaceholder')}
              maxLength={24}
              onChange={(event) =>
                updateSource(source.id, { key: event.target.value }, `source-key:${source.id}`)
              }
              spellCheck={false}
              autoComplete="off"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
