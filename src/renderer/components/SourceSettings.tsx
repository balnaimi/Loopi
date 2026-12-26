import { useEffect, useRef, useState } from 'react';
import { Activity, Hand, LoaderCircle, Music2, Pencil, RefreshCw, Tag, X } from 'lucide-react';
import { analyzeTempo } from '@audio/bpm';
import { audioEngine } from '@audio/engine';
import { detectKey } from '@audio/key';
import { MIN_LOOP_SECONDS } from '@shared/constants';
import { defaultLoopRegion, sourceTrimBounds } from '@shared/grid';
import { bpmFromFileName, clamp, formatBpm } from '@shared/util';
import type { Region, Source } from '@shared/types';
import { useI18n } from '@/i18n/I18nProvider';
import { useProjectStore } from '@/store/projectStore';
import { useToastStore } from '@/store/toastStore';
import { useTransportStore } from '@/store/transportStore';
import { useUiStore } from '@/store/uiStore';
import { bpmFromTaps, recordTap } from '@/utils/tapTempo';
import { NumberField } from './NumberField';

interface SourceSettingsProps {
  source: Source;
  region: Region;
}

export function SourceSettings({ source, region }: SourceSettingsProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [detectingKey, setDetectingKey] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const tapsRef = useRef<number[]>([]);
  const updateSource = useProjectStore((state) => state.updateSource);
  const timeSignature = useProjectStore((state) => state.timeSignature);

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
    const taps = recordTap(tapsRef.current, performance.now());
    tapsRef.current = taps;
    const tappedBpm = bpmFromTaps(taps);
    if (tappedBpm !== null) {
      setBpm(tappedBpm);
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

  const handleDetectKey = async () => {
    const buffer = audioEngine.getSourceBuffer(source.id);
    if (!buffer) return;
    setDetectingKey(true);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    try {
      const estimate = detectKey(buffer);
      if (!estimate || estimate.correlation < 0.45) {
        useToastStore.getState().push({
          messageKey: 'toast.keyNotDetected',
          tone: 'warning',
        });
        return;
      }
      updateSource(
        source.id,
        { key: estimate.key },
        `source-key:${source.id}:${Date.now()}`,
      );
      useToastStore.getState().push({
        messageKey: 'toast.keyDetected',
        params: {
          key: estimate.key,
          confidence: Math.round(estimate.confidence * 100),
        },
        tone: 'success',
      });
    } catch {
      useToastStore.getState().push({
        messageKey: 'toast.keyNotDetected',
        tone: 'warning',
      });
    } finally {
      setDetectingKey(false);
    }
  };

  const commitTrim = (nextStart: number, nextEnd: number) => {
    const start = clamp(nextStart, 0, source.duration);
    const end = clamp(nextEnd, start + MIN_LOOP_SECONDS, source.duration);
    if (end - start < MIN_LOOP_SECONDS) return;
    updateSource(
      source.id,
      { trimStart: start, trimEnd: end },
      `source-trim:${source.id}:${Date.now()}`,
    );
    const ui = useUiStore.getState();
    const nextSource = { ...source, trimStart: start, trimEnd: end };
    const currentRegion = ui.regions[source.id] ?? region;
    let nextRegion: Region;
    if (currentRegion.end <= start || currentRegion.start >= end) {
      nextRegion = defaultLoopRegion(nextSource, timeSignature);
    } else {
      nextRegion = {
        start: clamp(currentRegion.start, start, end - MIN_LOOP_SECONDS),
        end: clamp(currentRegion.end, start + MIN_LOOP_SECONDS, end),
      };
    }
    ui.clearLoopSelection();
    ui.setRegion(source.id, nextRegion);
    useTransportStore.getState().seekLoop(nextRegion.start);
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
            <span className="form-label">{t('source.trim')}</span>
            <div className="trim-fields">
              <label className="trim-field">
                <span>{t('source.trimStart')}</span>
                <NumberField
                  value={sourceTrimBounds(source).start}
                  min={0}
                  max={Math.max(0, sourceTrimBounds(source).end - MIN_LOOP_SECONDS)}
                  step={0.01}
                  format={(value) => value.toFixed(3)}
                  onCommit={(value) =>
                    commitTrim(value, sourceTrimBounds(source).end)
                  }
                  ariaLabel={t('source.trimStart')}
                  className="field-input"
                />
              </label>
              <label className="trim-field">
                <span>{t('source.trimEnd')}</span>
                <NumberField
                  value={sourceTrimBounds(source).end}
                  min={Math.min(source.duration, sourceTrimBounds(source).start + MIN_LOOP_SECONDS)}
                  max={source.duration}
                  step={0.01}
                  format={(value) => value.toFixed(3)}
                  onCommit={(value) =>
                    commitTrim(sourceTrimBounds(source).start, value)
                  }
                  ariaLabel={t('source.trimEnd')}
                  className="field-input"
                />
              </label>
            </div>
            <div className="trim-actions">
              <button
                type="button"
                className="text-button"
                onClick={() => commitTrim(region.start, region.end)}
              >
                {t('source.trimToLoop')}
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => commitTrim(0, source.duration)}
                disabled={
                  sourceTrimBounds(source).start <= 1e-4 &&
                  sourceTrimBounds(source).end >= source.duration - 1e-4
                }
              >
                {t('source.clearTrim')}
              </button>
            </div>
            <p className="form-hint">{t('source.trimHint')}</p>
          </div>

          <div className="form-row">
            <label className="form-label" htmlFor="source-key">
              {t('source.key')}
            </label>
            <div className="key-editor">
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
              <button
                type="button"
                className="button button-secondary"
                onClick={() => {
                  void handleDetectKey();
                }}
                disabled={detectingKey}
              >
                {detectingKey ? (
                  <LoaderCircle size={15} className="spin" />
                ) : (
                  <Music2 size={15} />
                )}
                {detectingKey ? t('source.detectingKey') : t('source.detectKey')}
              </button>
            </div>
            <p className="form-hint">{t('source.keyHint')}</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
