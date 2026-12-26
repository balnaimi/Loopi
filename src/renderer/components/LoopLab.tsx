import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  AudioLines,
  BookOpen,
  Check,
  Compass,
  Clock,
  Crosshair,
  Download,
  LayoutGrid,
  LoaderCircle,
  Metronome,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Save,
  Scissors,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import clsx from 'clsx';
import { audioEngine } from '@audio/engine';
import {
  analyzeLoopHealth,
  nearestZeroCrossing,
  snapRegionToZeroCrossings,
  type LoopHealth,
  type LoopHealthIssue,
} from '@audio/loopQuality';
import { BrandMark } from './BrandMark';
import { AutoSliceDialog } from './AutoSliceDialog';
import { ExportLoopDialog } from './ExportLoopDialog';
import { LoopStartAssistantDialog } from './LoopStartAssistantDialog';
import { NumberField } from './NumberField';
import { SegmentedControl } from './SegmentedControl';
import { SourceSettings } from './SourceSettings';
import { TransientSliceDialog } from './TransientSliceDialog';
import { WaveformEditor } from './WaveformEditor';
import {
  barDuration,
  defaultLoopRegion,
  regionBars,
  regionBeats,
  regionIsWholeBars,
  sourceTrimBounds,
} from '@shared/grid';
import { MAX_LOOP_ZOOM, MIN_LOOP_SECONDS, MIN_LOOP_ZOOM } from '@shared/constants';
import type { DemoProjectSummary, Region, SnapMode } from '@shared/types';
import {
  clamp,
  fileStem,
  formatClock,
  formatNumber,
  makeId,
  uniqueName,
} from '@shared/util';
import { importAudioWithDialog } from '@/actions/importAudio';
import { stopPlayback, toggleLoopPlayback, toggleLoopRepeat, toggleMetronome } from '@/actions/playback';
import { useI18n } from '@/i18n/I18nProvider';
import { useProjectStore } from '@/store/projectStore';
import { useTransportStore } from '@/store/transportStore';
import { useUiStore } from '@/store/uiStore';

interface LoopLabProps {
  onOpenGuide: () => void;
  onOpenTour: () => void;
  demos: DemoProjectSummary[];
  onOpenDemo: (demo: DemoProjectSummary) => void;
}

function LoopClock() {
  const loopPosition = useTransportStore((state) => state.loopPosition);
  return (
    <div className="transport-clock" dir="ltr" aria-hidden="true">
      {formatClock(loopPosition)}
    </div>
  );
}

export function LoopLab({ onOpenGuide, onOpenTour, demos, onOpenDemo }: LoopLabProps) {
  const { t } = useI18n();
  const selectedSourceId = useUiStore((state) => state.selectedSourceId);
  const selectedLoopId = useUiStore((state) => state.selectedLoopId);
  const regions = useUiStore((state) => state.regions);
  const snap = useUiStore((state) => state.snap);
  const loopZoom = useUiStore((state) => state.loopZoom);
  const loopPreview = useUiStore((state) => state.loopPreview);
  const metronome = useUiStore((state) => state.metronome);
  const importing = useUiStore((state) => state.importing);
  const sources = useProjectStore((state) => state.sources);
  const loops = useProjectStore((state) => state.loops);
  const timeSignature = useProjectStore((state) => state.timeSignature);
  const swing = useProjectStore((state) => state.swing);
  const playingMode = useTransportStore((state) => state.playingMode);
  const [exportOpen, setExportOpen] = useState(false);
  const [autoSliceOpen, setAutoSliceOpen] = useState(false);
  const [startAssistantOpen, setStartAssistantOpen] = useState(false);
  const [transientSliceOpen, setTransientSliceOpen] = useState(false);

  const selectedSource = useMemo(
    () => sources.find((source) => source.id === selectedSourceId) ?? null,
    [sources, selectedSourceId],
  );
  const region = useMemo<Region | null>(() => {
    if (!selectedSource) return null;
    return regions[selectedSource.id] ?? defaultLoopRegion(selectedSource, timeSignature);
  }, [regions, selectedSource, timeSignature]);
  const selectedLoop = useMemo(
    () => loops.find((loop) => loop.id === selectedLoopId) ?? null,
    [loops, selectedLoopId],
  );
  const [health, setHealth] = useState<LoopHealth | null>(null);
  const [zeroSnapAvailable, setZeroSnapAvailable] = useState(false);

  useEffect(() => {
    if (!selectedSource || !region || region.end - region.start <= 0.001) {
      setHealth(null);
      setZeroSnapAvailable(false);
      return;
    }
    const buffer = audioEngine.getSourceBuffer(selectedSource.id);
    if (!buffer) {
      setHealth(null);
      setZeroSnapAvailable(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setHealth(analyzeLoopHealth(buffer, region));
      const startCrossing = nearestZeroCrossing(buffer, region.start);
      const endCrossing = nearestZeroCrossing(buffer, region.end);
      setZeroSnapAvailable(
        (startCrossing !== null && Math.abs(startCrossing - region.start) > 0.0005) ||
          (endCrossing !== null && Math.abs(endCrossing - region.end) > 0.0005),
      );
    }, 180);
    return () => window.clearTimeout(timer);
  }, [selectedSource, region]);

  if (!selectedSource || !region || region.end - region.start <= 0.001) {
    return (
      <div className="workspace loop-lab">
        {sources.length > 0 ? (
          <div className="empty-stage">
            <span className="empty-stage-icon">
              <AudioLines size={26} />
            </span>
            <h2>{t('loop.noSourceTitle')}</h2>
            <p>{t('loop.noSourceBody')}</p>
          </div>
        ) : (
          <div className="empty-stage onboarding">
            <BrandMark size={68} />
            <h2>{t('loop.emptyTitle')}</h2>
            <p>{t('loop.emptyBody')}</p>
            <div className="onboarding-actions">
              <button
                type="button"
                className="button button-primary button-large"
                onClick={() => {
                  void importAudioWithDialog();
                }}
                disabled={importing !== null}
              >
                {importing ? <LoaderCircle size={17} className="spin" /> : <Upload size={17} />}
                {importing ? t('import.importing') : t('loop.emptyImport')}
              </button>
              <button
                type="button"
                className="button button-ghost button-large"
                onClick={onOpenGuide}
                disabled={importing !== null}
              >
                <BookOpen size={17} />
                {t('guide.open')}
              </button>
              <button
                type="button"
                className="button button-ghost button-large"
                onClick={onOpenTour}
                disabled={importing !== null}
              >
                <Compass size={17} />
                {t('tour.open')}
              </button>
            </div>
            {demos.length > 0 ? (
              <section className="onboarding-demos" aria-labelledby="onboarding-demos-title">
                <div className="onboarding-demos-head">
                  <h3 id="onboarding-demos-title">{t('tour.demosTitle')}</h3>
                  <p>{t('tour.demosIntro')}</p>
                </div>
                <div className="demo-grid">
                  {demos.map((demo) => (
                    <button
                      key={demo.id}
                      type="button"
                      className="demo-card"
                      onClick={() => onOpenDemo(demo)}
                      disabled={importing !== null}
                    >
                      <span className="demo-card-head">
                        <strong>{demo.name}</strong>
                        <Play size={15} />
                      </span>
                      <span className="demo-card-meta">
                        {t('tour.demoMeta', {
                          bpm: demo.bpm,
                          meter: demo.timeSignature,
                          loops: demo.loopCount,
                        })}
                      </span>
                      <span className="demo-card-description">
                        {t(demo.descriptionKey)}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            ) : null}
            <div className="onboarding-steps">
              <div className="onboarding-step">
                <span className="onboarding-number">1</span>
                <div>
                  <strong>{t('help.step1Title')}</strong>
                  <p>{t('help.step1')}</p>
                </div>
                <Scissors size={18} aria-hidden="true" />
              </div>
              <div className="onboarding-step">
                <span className="onboarding-number">2</span>
                <div>
                  <strong>{t('help.step2Title')}</strong>
                  <p>{t('help.step2')}</p>
                </div>
                <Save size={18} aria-hidden="true" />
              </div>
              <div className="onboarding-step">
                <span className="onboarding-number">3</span>
                <div>
                  <strong>{t('help.step3Title')}</strong>
                  <p>{t('help.step3')}</p>
                </div>
                <LayoutGrid size={18} aria-hidden="true" />
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  const trim = sourceTrimBounds(selectedSource);
  const isTrimmed = trim.start > 1e-4 || trim.end < selectedSource.duration - 1e-4;
  const length = region.end - region.start;
  const beats = regionBeats(region, selectedSource.bpm);
  const bars = regionBars(region, selectedSource.bpm, timeSignature);
  const wholeBars = regionIsWholeBars(region, selectedSource.bpm, 0.01, timeSignature);
  const isPlayingLoop = playingMode === 'loop';
  const barValues = [1, 2, 4, 8] as const;
  const snapOptions: { value: SnapMode; label: string }[] = [
    { value: 'off', label: t('loop.snapOff') },
    { value: 'half', label: t('loop.snapHalf') },
    { value: 'beat', label: t('loop.snapBeat') },
    { value: 'bar', label: t('loop.snapBar') },
  ];

  const commitRegion = (next: Region, onlyIfChanged = true) => {
    const start = clamp(next.start, trim.start, trim.end);
    const end = clamp(next.end, trim.start, trim.end);
    if (end - start < MIN_LOOP_SECONDS) return;
    if (
      onlyIfChanged &&
      Math.abs(start - region.start) < 1e-6 &&
      Math.abs(end - region.end) < 1e-6
    ) {
      return;
    }
    stopPlayback();
    const ui = useUiStore.getState();
    ui.clearLoopSelection();
    ui.setRegion(selectedSource.id, { start, end });
    useTransportStore.getState().seekLoop(start);
  };

  const snapEdgesToZeroCrossings = () => {
    const buffer = audioEngine.getSourceBuffer(selectedSource.id);
    if (!buffer) return;
    const next = snapRegionToZeroCrossings(buffer, region, {
      searchSeconds: 0.03,
      minimumDuration: MIN_LOOP_SECONDS,
    });
    commitRegion(next);
  };

  const setBarLength = (count: number) => {
    const end = trim.end;
    const nextEnd = Math.min(end, region.start + count * barDuration(selectedSource.bpm, timeSignature));
    commitRegion({ start: region.start, end: nextEnd });
  };

  const saveLoop = () => {
    if (length < MIN_LOOP_SECONDS) return;
    const existing = useProjectStore.getState().loops;
    const index = existing.filter((loop) => loop.sourceId === selectedSource.id).length + 1;
    const baseName = t('loop.defaultName', {
      name: fileStem(selectedSource.name),
      index,
    });
    const name = uniqueName(baseName, existing.map((loop) => loop.name));
    const loop = {
      id: makeId('loop'),
      name,
      sourceId: selectedSource.id,
      start: region.start,
      end: region.end,
    };
    useProjectStore.getState().addLoop(loop);
    const ui = useUiStore.getState();
    ui.setSelectedLoopId(loop.id);
    ui.setSidebarTab('loops');
    ui.setSearch('');
  };

  const openExport = () => {
    stopPlayback();
    setExportOpen(true);
  };

  return (
    <div className="workspace loop-lab">
      <div className="workspace-header">
        <div className="source-heading">
          <h1 className="source-title" title={selectedSource.name} dir="auto">
            {selectedSource.name}
          </h1>
          <div className="meta-row">
            <span className="chip">
              <Clock size={13} />
              {formatClock(selectedSource.duration, false)}
            </span>
            <span className="chip">
              <AudioLines size={13} />
              {selectedSource.channels === 1
                ? t('source.channelsMono')
                : t('source.channelsStereo')}
            </span>
            <SourceSettings source={selectedSource} region={region} />
            <button
              type="button"
              className="chip chip-button source-start-assistant"
              title={t('startAssistant.openAria')}
              onClick={() => setStartAssistantOpen(true)}
            >
              <Crosshair size={13} />
              <span className="chip-value">{t('startAssistant.open')}</span>
            </button>
            {selectedLoop ? (
              <span
                className="chip chip-saved"
                title={t('loop.editingSaved', { name: selectedLoop.name })}
              >
                <Save size={12} />
                <span dir="auto">{t('loop.editingSaved', { name: selectedLoop.name })}</span>
              </span>
            ) : null}
          </div>
        </div>

        <div className="transport-bar">
          <button
            type="button"
            className="icon-button"
            onClick={() => useTransportStore.getState().seekLoop(region.start)}
            title={t('transport.returnToStart')}
            aria-label={t('transport.returnToStart')}
          >
            <RotateCcw size={16} />
          </button>
          <button
            type="button"
            className={clsx('button button-primary transport-play', isPlayingLoop && 'is-playing')}
            onClick={() => {
              void toggleLoopPlayback();
            }}
            title={isPlayingLoop ? t('transport.pause') : t('transport.previewTitle')}
            aria-pressed={isPlayingLoop}
          >
            {isPlayingLoop ? <Pause size={17} /> : <Play size={17} />}
            {isPlayingLoop ? t('transport.pause') : t('transport.preview')}
          </button>
          <LoopClock />
          <button
            type="button"
            className={clsx('toggle-button', loopPreview && 'is-active')}
            aria-pressed={loopPreview}
            title={t('transport.loopRepeatTitle')}
            onClick={toggleLoopRepeat}
          >
            <Repeat size={15} />
            <span>{t('transport.loopRepeat')}</span>
          </button>
          <button
            type="button"
            className={clsx('toggle-button', metronome && 'is-active')}
            aria-pressed={metronome}
            title={t('transport.metronome')}
            onClick={toggleMetronome}
          >
            <Metronome size={16} />
            <span>{t('transport.metronome')}</span>
          </button>
        </div>
      </div>

      <div className="panel waveform-card">
        <WaveformEditor
          source={selectedSource}
          region={region}
          snap={snap}
          zoom={loopZoom}
          timeSignature={timeSignature}
          swing={swing}
          onZoom={(zoom) => useUiStore.getState().setLoopZoom(zoom)}
        />
        <div className="waveform-footer">
          <span className="waveform-hint" title={t('waveform.hint')}>
            {t('waveform.hint')}
          </span>
          <div className="zoom-control">
            <button
              type="button"
              className="icon-button icon-button-small"
              disabled={loopZoom <= MIN_LOOP_ZOOM}
              onClick={() =>
                useUiStore
                  .getState()
                  .setLoopZoom(Math.max(MIN_LOOP_ZOOM, loopZoom / 1.5))
              }
              title={t('waveform.zoomOut')}
              aria-label={t('waveform.zoomOut')}
            >
              <ZoomOut size={15} />
            </button>
            <input
              type="range"
              min={MIN_LOOP_ZOOM}
              max={MAX_LOOP_ZOOM}
              step={0.5}
              value={loopZoom}
              aria-label={t('waveform.zoomAria')}
              onChange={(event) => useUiStore.getState().setLoopZoom(Number(event.target.value))}
            />
            <button
              type="button"
              className="icon-button icon-button-small"
              disabled={loopZoom >= MAX_LOOP_ZOOM}
              onClick={() =>
                useUiStore
                  .getState()
                  .setLoopZoom(Math.min(MAX_LOOP_ZOOM, loopZoom * 1.5))
              }
              title={t('waveform.zoomIn')}
              aria-label={t('waveform.zoomIn')}
            >
              <ZoomIn size={15} />
            </button>
            <span className="zoom-readout" dir="ltr">
              {Math.round(loopZoom * 100)}%
            </span>
          </div>
        </div>
      </div>

      <div className="panel loop-controls">
        <div className="loop-controls-row">
          <div className="form-field">
            <label className="form-label" htmlFor="loop-start">
              {t('loop.start')}
            </label>
            <NumberField
              id="loop-start"
              value={region.start}
              min={trim.start}
              max={Math.max(trim.start, region.end - MIN_LOOP_SECONDS)}
              step={0.05}
              format={(value) => value.toFixed(3)}
              onCommit={(value) => {
                const nextStart = clamp(
                  value,
                  trim.start,
                  Math.max(trim.start, region.end - MIN_LOOP_SECONDS),
                );
                commitRegion({ start: nextStart, end: region.end });
              }}
              ariaLabel={t('loop.start')}
              className="field-input"
              disabled={length < MIN_LOOP_SECONDS}
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="loop-end">
              {t('loop.end')}
            </label>
            <NumberField
              id="loop-end"
              value={region.end}
              min={Math.min(trim.end, region.start + MIN_LOOP_SECONDS)}
              max={trim.end}
              step={0.05}
              format={(value) => value.toFixed(3)}
              onCommit={(value) => {
                const nextEnd = clamp(
                  value,
                  Math.min(trim.end, region.start + MIN_LOOP_SECONDS),
                  trim.end,
                );
                commitRegion({ start: region.start, end: nextEnd });
              }}
              ariaLabel={t('loop.end')}
              className="field-input"
              disabled={length < MIN_LOOP_SECONDS}
            />
          </div>

          <div className="form-field">
            <span className="form-label">{t('loop.snap')}</span>
            <SegmentedControl<SnapMode>
              options={snapOptions}
              value={snap}
              onChange={(value) => useUiStore.getState().setSnap(value)}
              ariaLabel={t('loop.snap')}
              size="sm"
            />
          </div>

          <div className="form-field form-field-grow">
            <span className="form-label">
              {t('loop.barLength')}{' '}
              <span className="form-label-unit">({t('units.bars')})</span>
            </span>
            <div className="bar-presets">
              {barValues.map((count) => {
                const fits =
                  region.start +
                    count * barDuration(selectedSource.bpm, timeSignature) <=
                  trim.end + 1e-6;
                return (
                  <button
                    key={count}
                    type="button"
                    className="bar-preset"
                    disabled={!fits}
                    title={t('loop.barPresetTitle', { count })}
                    onClick={() => setBarLength(count)}
                  >
                    {count}
                  </button>
                );
              })}
              <button
                type="button"
                className="bar-preset bar-preset-full"
                title={
                  isTrimmed
                    ? t('loop.fullTrimTitle')
                    : t('loop.fullFileTitle')
                }
                onClick={() =>
                  commitRegion({ start: trim.start, end: trim.end })
                }
              >
                {isTrimmed ? t('loop.fullTrim') : t('loop.fullFile')}
              </button>
            </div>
          </div>
        </div>

        {health ? (
          <div
            className={clsx(
              'loop-controls-row loop-health-row',
              health.issues.length > 0 && 'has-issues',
            )}
            aria-live="polite"
          >
            <span className="loop-health-title">
              <Activity size={14} aria-hidden="true" />
              {t('loop.health')}
            </span>
            <div className="loop-health-issues">
              {health.issues.length === 0 ? (
                <span className="loop-health-chip is-clean">
                  <Check size={12} aria-hidden="true" />
                  {t('loop.healthOk')}
                </span>
              ) : (
                health.issues.map((issue: LoopHealthIssue) => (
                  <span className="loop-health-chip is-warn" key={issue}>
                    <AlertTriangle size={12} aria-hidden="true" />
                    {t(
                      issue === 'clipping'
                        ? 'loop.healthClipping'
                        : issue === 'dc-offset'
                          ? 'loop.healthDcOffset'
                          : 'loop.healthEdgePop',
                    )}
                  </span>
                ))
              )}
            </div>
            <button
              type="button"
              className="button button-ghost button-small loop-health-action"
              onClick={snapEdgesToZeroCrossings}
              disabled={!zeroSnapAvailable}
              title={t('loop.zeroSnapTitle')}
            >
              {t('loop.zeroSnap')}
            </button>
          </div>
        ) : null}

        <div className="loop-controls-row loop-controls-footer">
          <div className="loop-stats">
            <div className="stat">
              <span className="stat-label">{t('loop.duration')}</span>
              <span className="stat-value" dir="ltr">
                {formatNumber(length, 3)} {t('units.seconds')}
              </span>
            </div>
            <div className="stat">
              <span className="stat-label">{t('loop.beats')}</span>
              <span className="stat-value">{formatNumber(beats, 2)}</span>
            </div>
            <div className="stat">
              <span className="stat-label">{t('loop.bars')}</span>
              <span className="stat-value">{formatNumber(bars, 2)}</span>
            </div>
            <span
              className={clsx('bar-badge', wholeBars ? 'is-good' : 'is-warn')}
              title={wholeBars ? undefined : t('loop.partialBarsHint')}
            >
              {wholeBars ? <Check size={13} /> : <AlertTriangle size={13} />}
              {wholeBars ? t('loop.wholeBars') : t('loop.partialBars')}
            </span>
          </div>

          <div className="loop-actions">
            <button
              type="button"
              className="button button-secondary"
              title={t('autoSlice.title')}
              onClick={() => {
                stopPlayback();
                setAutoSliceOpen(true);
              }}
            >
              <Scissors size={15} />
              {t('loop.autoSlice')}
            </button>
            <button
              type="button"
              className="button button-secondary"
              title={t('transientSlice.title')}
              onClick={() => {
                stopPlayback();
                setTransientSliceOpen(true);
              }}
            >
              <AudioLines size={15} />
              {t('loop.transientSlice')}
            </button>
            <button
              type="button"
              className="button button-secondary"
              onClick={openExport}
              disabled={length < MIN_LOOP_SECONDS}
            >
              <Download size={15} />
              {t('loop.export')}
            </button>
            <button
              type="button"
              className="button button-primary"
              onClick={saveLoop}
              disabled={length < MIN_LOOP_SECONDS}
            >
              <Save size={15} />
              {t('loop.save')}
            </button>
          </div>
        </div>
      </div>

      <AutoSliceDialog
        open={autoSliceOpen}
        source={selectedSource}
        timeSignature={timeSignature}
        onClose={() => setAutoSliceOpen(false)}
      />
      <TransientSliceDialog
        open={transientSliceOpen}
        source={selectedSource}
        region={region}
        onClose={() => setTransientSliceOpen(false)}
      />
      <ExportLoopDialog open={exportOpen} onClose={() => setExportOpen(false)} />
      <LoopStartAssistantDialog
        open={startAssistantOpen}
        source={selectedSource}
        region={region}
        timeSignature={timeSignature}
        swing={swing}
        onClose={() => setStartAssistantOpen(false)}
      />
    </div>
  );
}
