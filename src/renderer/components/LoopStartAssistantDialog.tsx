import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Hand,
  LoaderCircle,
  Maximize2,
  Metronome,
  Pause,
  Play,
  RefreshCw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import clsx from 'clsx';
import {
  analyzeTempo,
  suggestFirstBeats,
  type FirstBeatSuggestion,
} from '@audio/bpm';
import { audioEngine } from '@audio/engine';
import { MAX_BPM, MIN_BPM, MIN_LOOP_SECONDS } from '@shared/constants';
import { barDuration, sourceTrimBounds } from '@shared/grid';
import { quarterBeatsPerBar } from '@shared/meter';
import type { BpmSource, Region, Source, TimeSignature } from '@shared/types';
import { bpmFromFileName, clamp, formatBpm, formatClock } from '@shared/util';
import { stopPlayback, toggleMetronome } from '@/actions/playback';
import { useI18n } from '@/i18n/I18nProvider';
import { useProjectStore } from '@/store/projectStore';
import { useToastStore } from '@/store/toastStore';
import { useTransportStore } from '@/store/transportStore';
import { useUiStore } from '@/store/uiStore';
import { bpmFromTaps, recordTap } from '@/utils/tapTempo';
import {
  availableBarsFrom,
  defaultBars,
  initialAssistantView,
  MIN_ASSISTANT_VIEW_SECONDS,
} from '@/utils/startAssistant';
import { LoopStartWaveform } from './LoopStartWaveform';
import { Modal } from './Modal';
import { NumberField } from './NumberField';

interface LoopStartAssistantDialogProps {
  open: boolean;
  source: Source;
  region: Region;
  timeSignature: TimeSignature;
  swing: number;
  onClose: () => void;
}

export function LoopStartAssistantDialog({
  open,
  source,
  region,
  timeSignature,
  swing,
  onClose,
}: LoopStartAssistantDialogProps) {
  const { t } = useI18n();
  const updateSource = useProjectStore((state) => state.updateSource);
  const metronome = useUiStore((state) => state.metronome);
  const playingMode = useTransportStore((state) => state.playingMode);
  const isPreviewing = playingMode === 'loop';

  const [startTime, setStartTime] = useState(0);
  const [bpm, setBpm] = useState(120);
  const [bpmSource, setBpmSource] = useState<BpmSource>('manual');
  const [bars, setBars] = useState(1);
  const [viewStart, setViewStart] = useState(0);
  const [viewDuration, setViewDuration] = useState(1);
  const [detecting, setDetecting] = useState(false);
  const [analyzingStarts, setAnalyzingStarts] = useState(false);
  const [startSuggestions, setStartSuggestions] = useState<FirstBeatSuggestion[]>([]);
  const tapsRef = useRef<number[]>([]);
  const wasOpenRef = useRef(false);
  const detectRunRef = useRef(0);

  const trim = sourceTrimBounds(source);
  const barSeconds = barDuration(Math.max(MIN_BPM, bpm), timeSignature);
  const availableBars = availableBarsFrom(startTime, bpm, trim.end, timeSignature);
  const loopEnd = Math.min(trim.end, startTime + bars * barSeconds);
  const canApply =
    availableBars >= 1 &&
    bars >= 1 &&
    bars <= availableBars &&
    loopEnd - startTime >= MIN_LOOP_SECONDS;

  const minimumViewDuration = Math.min(source.duration, MIN_ASSISTANT_VIEW_SECONDS);
  const canZoomIn = viewDuration > minimumViewDuration + 1e-6;
  const canZoomOut = viewDuration < source.duration - 1e-6;

  const stopPreviewPlayback = () => {
    if (useTransportStore.getState().playingMode === 'loop') {
      stopPlayback();
    }
  };

  useLayoutEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    const nextStart = clamp(region.start, trim.start, trim.end);
    const nextView = initialAssistantView(
      nextStart,
      source.duration,
      source.bpm,
      timeSignature,
    );
    tapsRef.current = [];
    setStartTime(nextStart);
    setBpm(source.bpm);
    setBpmSource(source.bpmSource);
    setBars(defaultBars(region, nextStart, source.bpm, source.duration, timeSignature));
    setViewStart(nextView.start);
    setViewDuration(nextView.duration);
    setDetecting(false);
  }, [open, region, source, timeSignature]);

  useEffect(() => {
    if (!open) return;
    stopPlayback();
    return () => {
      detectRunRef.current += 1;
      stopPlayback();
    };
  }, [open]);

  useEffect(() => {
    if (!open || availableBars < 1 || bars <= availableBars) return;
    setBars(availableBars);
  }, [availableBars, bars, open]);

  useEffect(() => {
    if (!open) {
      setAnalyzingStarts(false);
      setStartSuggestions([]);
      return;
    }
    const buffer = audioEngine.getSourceBuffer(source.id);
    if (!buffer) {
      setAnalyzingStarts(false);
      setStartSuggestions([]);
      return;
    }
    let cancelled = false;
    setAnalyzingStarts(true);
    const timer = window.setTimeout(() => {
      try {
        const suggestions = suggestFirstBeats(buffer, bpm, {
          limit: 3,
          beatsPerBar: quarterBeatsPerBar(timeSignature),
        }).filter(
          (suggestion) =>
            suggestion.time >= trim.start - 0.01 &&
            suggestion.time < trim.end - MIN_LOOP_SECONDS,
        );
        if (cancelled) return;
        setStartSuggestions(suggestions);
      } catch {
        if (!cancelled) setStartSuggestions([]);
      } finally {
        if (!cancelled) setAnalyzingStarts(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [bpm, open, source.id, timeSignature]);

  const applyView = (nextStart: number, nextDuration: number) => {
    const duration = clamp(
      nextDuration,
      Math.min(source.duration, MIN_ASSISTANT_VIEW_SECONDS),
      source.duration,
    );
    const maxStart = Math.max(0, source.duration - duration);
    setViewDuration(duration);
    setViewStart(clamp(nextStart, 0, maxStart));
  };

  const zoomView = (factor: number) => {
    const anchor =
      startTime >= viewStart && startTime <= viewStart + viewDuration
        ? startTime
        : viewStart + viewDuration / 2;
    const fraction = viewDuration > 0 ? (anchor - viewStart) / viewDuration : 0.5;
    const nextDuration = viewDuration / factor;
    const nextStart = anchor - fraction * nextDuration;
    applyView(nextStart, nextDuration);
  };

  const applyStartTime = (value: number) => {
    const nextStart = clamp(value, trim.start, trim.end);
    setStartTime(nextStart);
    stopPreviewPlayback();
    if (
      viewDuration < source.duration &&
      (nextStart < viewStart || nextStart > viewStart + viewDuration)
    ) {
      setViewStart(
        clamp(
          nextStart - viewDuration * 0.2,
          0,
          Math.max(0, source.duration - viewDuration),
        ),
      );
    }
  };

  const applyTempo = (value: number, nextSource: BpmSource, stopPreview = true) => {
    setBpm(clamp(value, MIN_BPM, MAX_BPM));
    setBpmSource(nextSource);
    if (stopPreview) {
      stopPreviewPlayback();
    }
  };

  const handleBpmCommit = (value: number) => {
    tapsRef.current = [];
    applyTempo(value, 'manual');
  };

  const handleTap = () => {
    const taps = recordTap(tapsRef.current, performance.now());
    tapsRef.current = taps;
    const tappedBpm = bpmFromTaps(taps);
    if (tappedBpm !== null) {
      applyTempo(tappedBpm, 'manual', false);
    }
  };

  const handleDetect = async () => {
    const buffer = audioEngine.getSourceBuffer(source.id);
    if (!buffer || detecting) return;
    const run = detectRunRef.current + 1;
    detectRunRef.current = run;
    stopPreviewPlayback();
    tapsRef.current = [];
    setDetecting(true);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    try {
      const analysis = analyzeTempo(buffer, {
        tempoHint: bpmFromFileName(source.name) ?? undefined,
      });
      if (detectRunRef.current !== run) return;
      applyTempo(analysis.bpm, 'detected', false);
    } catch {
      if (detectRunRef.current === run) {
        useToastStore.getState().push({
          messageKey: 'toast.tempoDetectionFailed',
          tone: 'warning',
        });
      }
    } finally {
      if (detectRunRef.current === run) {
        setDetecting(false);
      }
    }
  };

  const handlePreview = async () => {
    const transport = useTransportStore.getState();
    if (transport.playingMode === 'loop') {
      stopPlayback();
      return;
    }
    if (!canApply) return;
    await transport.playLoopPreview({
      sourceId: source.id,
      sourceBpm: bpm,
      gridOffset: startTime,
      regionStart: startTime,
      regionEnd: loopEnd,
      fromPosition: startTime,
      loopEnabled: true,
      metronome,
      timeSignature,
      swing,
    });
  };

  const handleBarsCommit = (value: number) => {
    stopPreviewPlayback();
    setBars(clamp(Math.round(value), 1, Math.max(1, availableBars)));
  };

  const handleApply = () => {
    if (!canApply) return;
    stopPreviewPlayback();
    updateSource(
      source.id,
      { bpm, bpmSource, gridOffset: startTime },
      `source-start-assistant:${source.id}:${Date.now()}`,
    );
    const ui = useUiStore.getState();
    ui.setRegion(source.id, { start: startTime, end: loopEnd });
    ui.clearLoopSelection();
    useTransportStore.getState().seekLoop(startTime);
    onClose();
  };

  const handleClose = () => {
    stopPreviewPlayback();
    onClose();
  };

  const bpmStatus = bpmSource === 'detected' ? t('source.detected') : t('source.manual');
  const viewRange = `${formatClock(viewStart, false)} – ${formatClock(
    Math.min(source.duration, viewStart + viewDuration),
    false,
  )}`;
  const waveAriaLabel = useMemo(
    () => t('startAssistant.waveformAria'),
    [t],
  );

  return (
    <Modal
      open={open}
      title={t('startAssistant.title')}
      onClose={handleClose}
      size="xl"
      className="start-assistant-modal"
      icon={<Crosshair size={18} />}
      footer={
        <>
          <button type="button" className="button button-ghost" onClick={handleClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={handleApply}
            disabled={!canApply || detecting}
          >
            <Crosshair size={15} />
            {t('startAssistant.apply')}
          </button>
        </>
      }
    >
      <div className="start-assistant">
        <p className="modal-intro">{t('startAssistant.intro')}</p>

        <section className="start-assistant-section">
          <div className="start-assistant-step">
            <span className="start-assistant-step-number" aria-hidden="true">
              1
            </span>
            <div className="start-assistant-step-copy">
              <h3>{t('startAssistant.stepStart')}</h3>
              <p>{t('startAssistant.startHint')}</p>
            </div>
          </div>

          <div className="start-assistant-wave-card">
            <div className="start-assistant-wave-toolbar" dir="ltr">
              <span className="start-assistant-view-range">{viewRange}</span>
              <div className="zoom-control">
                <button
                  type="button"
                  className="icon-button icon-button-small"
                  title={t('waveform.zoomOut')}
                  aria-label={t('waveform.zoomOut')}
                  disabled={!canZoomOut}
                  onClick={() => zoomView(1 / 1.5)}
                >
                  <ZoomOut size={15} />
                </button>
                <button
                  type="button"
                  className="icon-button icon-button-small"
                  title={t('waveform.zoomIn')}
                  aria-label={t('waveform.zoomIn')}
                  disabled={!canZoomIn}
                  onClick={() => zoomView(1.5)}
                >
                  <ZoomIn size={15} />
                </button>
                <button
                  type="button"
                  className="icon-button icon-button-small"
                  title={t('loop.fullFile')}
                  aria-label={t('loop.fullFile')}
                  disabled={!canZoomOut}
                  onClick={() => applyView(0, source.duration)}
                >
                  <Maximize2 size={15} />
                </button>
              </div>
            </div>
            <LoopStartWaveform
              source={source}
              bpm={bpm}
              loopStart={startTime}
              loopEnd={loopEnd}
              viewStart={viewStart}
              viewDuration={viewDuration}
              timeSignature={timeSignature}
              swing={swing}
              ariaLabel={waveAriaLabel}
              onLoopStartChange={applyStartTime}
              onViewChange={applyView}
            />
          </div>

          <div className="start-assistant-start-row">
            <div className="form-field">
              <label className="form-label" htmlFor="start-assistant-start">
                {t('startAssistant.startTime')}
              </label>
              <div className="field-with-unit">
                <NumberField
                  id="start-assistant-start"
                  value={startTime}
                  min={trim.start}
                  max={trim.end}
                  step={0.01}
                  format={(value) => value.toFixed(3)}
                  onCommit={applyStartTime}
                  ariaLabel={t('startAssistant.startTime')}
                  className="field-input"
                />
                <span className="unit">{t('units.seconds')}</span>
              </div>
            </div>
            <p className="form-hint start-assistant-hint">{t('startAssistant.startFieldHint')}</p>
          </div>

          <div className="start-assistant-suggestions" aria-live="polite">
            <span className="form-label">{t('startAssistant.suggestions')}</span>
            {analyzingStarts ? (
              <span className="start-assistant-suggestion-status">
                <LoaderCircle size={14} className="spin" />
                {t('startAssistant.analyzing')}
              </span>
            ) : startSuggestions.length > 0 ? (
              <div
                className="start-assistant-suggestion-list"
                role="group"
                aria-label={t('startAssistant.suggestions')}
              >
                {startSuggestions.map((suggestion) => (
                  <button
                    key={suggestion.time.toFixed(5)}
                    type="button"
                    className={clsx(
                      'start-assistant-suggestion',
                      Math.abs(suggestion.time - startTime) < 0.001 && 'is-active',
                    )}
                    aria-label={t('startAssistant.useSuggestion', {
                      time: formatClock(suggestion.time),
                      confidence: Math.round(suggestion.confidence * 100),
                    })}
                    title={t('startAssistant.useSuggestion', {
                      time: formatClock(suggestion.time),
                      confidence: Math.round(suggestion.confidence * 100),
                    })}
                    onClick={() => applyStartTime(suggestion.time)}
                  >
                    <span dir="ltr">{formatClock(suggestion.time)}</span>
                    <span className="start-assistant-suggestion-confidence">
                      {Math.round(suggestion.confidence * 100)}%
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <span className="form-hint">{t('startAssistant.noSuggestions')}</span>
            )}
          </div>
        </section>

        <section className="start-assistant-section">
          <div className="start-assistant-step">
            <span className="start-assistant-step-number" aria-hidden="true">
              2
            </span>
            <div className="start-assistant-step-copy">
              <h3>{t('startAssistant.stepTempo')}</h3>
              <p>{t('startAssistant.tempoHint')}</p>
            </div>
          </div>

          <div className="start-assistant-tempo-row">
            <div className="form-field">
              <label className="form-label" htmlFor="start-assistant-bpm">
                {t('source.bpm')}
              </label>
              <div className="bpm-editor">
                <NumberField
                  id="start-assistant-bpm"
                  value={bpm}
                  min={MIN_BPM}
                  max={MAX_BPM}
                  step={1}
                  format={formatBpm}
                  onCommit={handleBpmCommit}
                  ariaLabel={t('source.bpm')}
                  className="field-input bpm-input"
                />
                <button
                  type="button"
                  className="button button-small"
                  title={t('source.halfTitle')}
                  onClick={() => applyTempo(bpm / 2, 'manual')}
                  disabled={bpm / 2 < MIN_BPM}
                >
                  ÷2
                </button>
                <button
                  type="button"
                  className="button button-small"
                  title={t('source.doubleTitle')}
                  onClick={() => applyTempo(bpm * 2, 'manual')}
                  disabled={bpm * 2 > MAX_BPM}
                >
                  ×2
                </button>
              </div>
              <span className="form-hint">{bpmStatus}</span>
            </div>

            <div className="start-assistant-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => {
                  void handleDetect();
                }}
                disabled={detecting}
              >
                {detecting ? (
                  <LoaderCircle size={15} className="spin" />
                ) : (
                  <RefreshCw size={15} />
                )}
                {detecting ? t('source.detecting') : t('source.detect')}
              </button>
              <button type="button" className="button button-secondary tap-button" onClick={handleTap}>
                <Hand size={15} />
                {t('startAssistant.tap')}
              </button>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => {
                  void handlePreview();
                }}
                disabled={!canApply}
              >
                {isPreviewing ? <Pause size={15} /> : <Play size={15} />}
                {isPreviewing ? t('startAssistant.pause') : t('startAssistant.preview')}
              </button>
              <button
                type="button"
                className={clsx('toggle-button', metronome && 'is-active')}
                aria-pressed={metronome}
                title={t('transport.metronome')}
                onClick={toggleMetronome}
              >
                <Metronome size={15} />
                <span>{t('transport.metronome')}</span>
              </button>
            </div>
          </div>
          <p className="form-hint">{t('startAssistant.tapHint')}</p>
        </section>

        <section className="start-assistant-section">
          <div className="start-assistant-step">
            <span className="start-assistant-step-number" aria-hidden="true">
              3
            </span>
            <div className="start-assistant-step-copy">
              <h3>{t('startAssistant.stepLoop')}</h3>
              <p>{t('startAssistant.loopHint')}</p>
            </div>
          </div>

          <div className="start-assistant-loop-row">
            <div className="form-field">
              <label className="form-label" htmlFor="start-assistant-bars">
                {t('startAssistant.loopBars')}
              </label>
              <div className="start-assistant-bars">
                <NumberField
                  id="start-assistant-bars"
                  value={bars}
                  min={1}
                  max={Math.max(1, availableBars)}
                  step={1}
                  format={(value) => String(Math.round(value))}
                  onCommit={handleBarsCommit}
                  ariaLabel={t('startAssistant.loopBars')}
                  className="field-input"
                  disabled={availableBars < 1}
                />
                <button
                  type="button"
                  className="button button-ghost button-small"
                  onClick={() => {
                    stopPreviewPlayback();
                    setBars(Math.max(1, availableBars));
                  }}
                  disabled={availableBars < 1}
                >
                  {t('startAssistant.fitBars')}
                </button>
              </div>
            </div>
            {canApply ? (
              <p className="form-hint start-assistant-loop-note" aria-live="polite">
                {t('startAssistant.loopEndSummary', { time: formatClock(loopEnd) })}
              </p>
            ) : (
              <p className="inline-warning" role="alert">
                {t('startAssistant.noBars')}
              </p>
            )}
          </div>
        </section>
      </div>
    </Modal>
  );
}
