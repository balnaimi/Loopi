import { useEffect, useMemo, useState } from 'react';
import { Download, LoaderCircle } from 'lucide-react';
import { audioEngine } from '@audio/engine';
import { encodeRenderedAudio } from '@audio/encode';
import type { WavBitDepth } from '@audio/wav';
import { loopRawDuration } from '@audio/arrangement';
import {
  AUDIO_EXPORT_FORMATS,
  EXPORT_FORMAT_LABEL_KEYS,
  type AudioExportFormat,
} from '@shared/export';
import {
  formatBpm,
  formatClock,
  formatNumber,
  fileStem,
  safeFileName,
  clamp,
} from '@shared/util';
import { regionBars, regionIsWholeBars } from '@shared/grid';
import type { Region, Source, TimeSignature } from '@shared/types';
import { useI18n } from '@/i18n/I18nProvider';
import { useProjectStore } from '@/store/projectStore';
import { useUiStore } from '@/store/uiStore';
import { chooseAudioDestination, exportFailureToast, notifyExported } from '@/actions/exportFile';
import { Modal } from './Modal';
import { NumberField } from './NumberField';
import { SegmentedControl } from './SegmentedControl';

type TempoMode = 'source' | 'project';
type RenderStage = 'preparing' | 'rendering' | 'encoding' | 'writing';

interface ExportLoopDialogProps {
  open: boolean;
  onClose: () => void;
}

function loopExportFileName(
  source: Source,
  region: Region,
  effectiveBpm: number,
  repeats: number,
  extension: string,
  timeSignature: TimeSignature,
): string {
  const raw = loopRawDuration(region);
  const wholeBars = regionIsWholeBars(region, source.bpm, 0.01, timeSignature);
  const bars = Math.max(0, Math.round(regionBars(region, source.bpm, timeSignature)));
  const barsPart = wholeBars ? `${bars}bars` : `${formatNumber(region.start, 2)}s-${formatNumber(region.end, 2)}s`;
  const repeatPart = repeats > 1 ? `_x${repeats}` : '';
  const base = `${fileStem(source.name)}_${formatBpm(effectiveBpm)}bpm_${barsPart}_${raw.toFixed(2)}s${repeatPart}_loop`;
  return `${safeFileName(base, 'loop')}.${extension}`;
}

export function ExportLoopDialog({ open, onClose }: ExportLoopDialogProps) {
  const { t } = useI18n();
  const sourceId = useUiStore((state) => state.selectedSourceId);
  const region = useUiStore((state) => (state.selectedSourceId ? state.regions[state.selectedSourceId] : undefined));
  const source = useProjectStore((state) => state.sources.find((item) => item.id === sourceId));
  const projectBpm = useProjectStore((state) => state.bpm);
  const projectTimeSignature = useProjectStore((state) => state.timeSignature);
  const [sampleRate, setSampleRate] = useState('44100');
  const [bitDepth, setBitDepth] = useState('24');
  const [format, setFormat] = useState<AudioExportFormat>('wav');
  const [tempoMode, setTempoMode] = useState<TempoMode>('source');
  const [repeats, setRepeats] = useState(1);
  const [fadeMs, setFadeMs] = useState(3);
  const [normalize, setNormalize] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [stage, setStage] = useState<RenderStage | null>(null);

  useEffect(() => {
    if (!open) return;
    setSampleRate('44100');
    setBitDepth('24');
    setFormat('wav');
    setTempoMode('source');
    setRepeats(1);
    setFadeMs(3);
    setNormalize(false);
    setExporting(false);
    setStage(null);
  }, [open]);

  const effectiveBpm = tempoMode === 'project' ? projectBpm : (source?.bpm ?? 120);
  const rawDuration = region ? loopRawDuration(region) : 0;
  const stretchRatio = source && effectiveBpm > 0 ? source.bpm / effectiveBpm : 1;
  const outputLength = rawDuration * (tempoMode === 'project' ? stretchRatio : 1) * Math.max(1, repeats);
  const outputBars =
    region && source ? regionBars(region, source.bpm, projectTimeSignature) : 0;
  const canExport = Boolean(source && region && rawDuration >= 0.02) && !exporting;
  const formatLabel = t(EXPORT_FORMAT_LABEL_KEYS[format]);
  const lossyHint =
    format === 'mp3'
      ? t('export.mp3QualityHint')
      : format === 'ogg'
        ? t('export.oggQualityHint')
        : '';

  const sampleRateOptions = useMemo(
    () => [
      { value: '44100', label: `44.1 ${t('units.khz')}` },
      { value: '48000', label: `48 ${t('units.khz')}` },
    ],
    [t],
  );
  const bitDepthOptions = useMemo(
    () =>
      format === 'flac'
        ? [
            { value: '16', label: t('export.bit16') },
            { value: '24', label: t('export.bit24') },
          ]
        : [
            { value: '16', label: t('export.bit16') },
            { value: '24', label: t('export.bit24') },
            { value: '32', label: t('export.bit32') },
          ],
    [format, t],
  );
  const formatOptions = useMemo(
    () =>
      AUDIO_EXPORT_FORMATS.map((value) => ({
        value,
        label: t(EXPORT_FORMAT_LABEL_KEYS[value]),
      })),
    [t],
  );

  const handleFormatChange = (next: AudioExportFormat) => {
    setFormat(next);
    if (next === 'flac' && bitDepth === '32') {
      setBitDepth('24');
    }
  };

  const handleExport = async () => {
    if (!source || !region || rawDuration < 0.02 || exporting) return;
    const targetBpm = tempoMode === 'project' ? projectBpm : null;
    const fileName = loopExportFileName(
      source,
      region,
      effectiveBpm,
      repeats,
      format,
      projectTimeSignature,
    );
    const path = await chooseAudioDestination(
      fileName,
      'dialog.exportLoop.title',
      format,
    );
    if (!path) return;
    setExporting(true);
    setStage('preparing');
    try {
      const rendered = await audioEngine.renderLoop({
        sourceId: source.id,
        sourceBpm: source.bpm,
        start: region.start,
        end: region.end,
        targetBpm,
        repeats: Math.max(1, Math.round(repeats)),
        fadeMs: clamp(fadeMs, 0, 100),
        normalize,
        sampleRate: Number(sampleRate),
        onStage: (next) => setStage(next),
      });
      setStage('encoding');
      const bytes = await encodeRenderedAudio(rendered, {
        format,
        bitDepth: Number(bitDepth) as WavBitDepth,
        signal: new AbortController().signal,
      });
      setStage('writing');
      await window.loopi.writeFile(path, bytes);
      setExporting(false);
      setStage(null);
      notifyExported('toast.loopExported', path);
      onClose();
    } catch (error) {
      console.error('Loop export failed', error);
      setExporting(false);
      setStage(null);
      exportFailureToast();
    }
  };

  const stageLabel =
    stage === 'preparing'
      ? t('export.stagePreparing')
      : stage === 'rendering'
        ? t('export.stageRendering')
        : stage === 'encoding'
          ? t('export.stageEncoding')
          : stage === 'writing'
            ? t('export.stageWriting')
            : '';

  return (
    <Modal
      open={open}
      title={t('export.loopTitle')}
      onClose={onClose}
      dismissible={!exporting}
      size="lg"
      icon={<Download size={18} />}
      footer={
        <>
          <button type="button" className="button button-ghost" onClick={onClose} disabled={exporting}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={() => {
              void handleExport();
            }}
            disabled={!canExport}
          >
            {exporting ? <LoaderCircle size={15} className="spin" /> : <Download size={15} />}
            {exporting
              ? t('export.exporting')
              : t('export.exportButtonFormat', { format: formatLabel })}
          </button>
        </>
      }
    >
      <div className="export-dialog">
        <p className="modal-intro">{t('export.introLoop')}</p>

        <div className="export-grid">
          <div className="export-main">
            <div className="form-row">
              <span className="form-label">{t('export.format')}</span>
              <SegmentedControl<AudioExportFormat>
                options={formatOptions}
                value={format}
                onChange={handleFormatChange}
                ariaLabel={t('export.format')}
                fullWidth
                size="sm"
              />
              {lossyHint ? <p className="form-hint">{lossyHint}</p> : null}
            </div>

            <div className="form-row">
              <span className="form-label">{t('export.tempo')}</span>
              <SegmentedControl<TempoMode>
                options={[
                  { value: 'source', label: t('export.tempoSource'), title: t('export.tempoSourceHint') },
                  { value: 'project', label: t('export.tempoProject'), title: t('export.tempoProjectHint') },
                ]}
                value={tempoMode}
                onChange={setTempoMode}
                ariaLabel={t('export.tempo')}
                fullWidth
              />
              <p className="form-hint">
                {tempoMode === 'source' ? t('export.tempoSourceHint') : t('export.tempoProjectHint')}
              </p>
            </div>

            <div className="export-two-columns">
              <div className="form-row">
                <label className="form-label" htmlFor="export-loop-repeats">
                  {t('export.repeats')}
                </label>
                <NumberField
                  id="export-loop-repeats"
                  value={repeats}
                  min={1}
                  max={64}
                  step={1}
                  format={(value) => String(Math.round(value))}
                  onCommit={(value) => setRepeats(Math.round(value))}
                  ariaLabel={t('export.repeats')}
                  className="field-input"
                  disabled={exporting}
                />
                <p className="form-hint">{t('export.repeatsHint')}</p>
              </div>
              <div className="form-row">
                <label className="form-label" htmlFor="export-loop-fade">
                  {t('export.edgeFade')}
                </label>
                <div className="field-with-unit">
                  <NumberField
                    id="export-loop-fade"
                    value={fadeMs}
                    min={0}
                    max={100}
                    step={1}
                    format={(value) => String(Math.round(value))}
                    onCommit={(value) => setFadeMs(Math.round(value))}
                    ariaLabel={t('export.edgeFade')}
                    className="field-input"
                    disabled={exporting}
                  />
                  <span className="unit">{t('units.milliseconds')}</span>
                </div>
                <p className="form-hint">{t('export.edgeFadeHint')}</p>
              </div>
            </div>

            <div className="form-row">
              <span className="form-label">{t('export.sampleRate')}</span>
              <SegmentedControl<string>
                options={sampleRateOptions}
                value={sampleRate}
                onChange={setSampleRate}
                ariaLabel={t('export.sampleRate')}
                fullWidth
                size="sm"
              />
            </div>

            {format === 'wav' || format === 'flac' ? (
              <div className="form-row">
                <span className="form-label">{t('export.bitDepth')}</span>
                <SegmentedControl<string>
                  options={bitDepthOptions}
                  value={bitDepth}
                  onChange={setBitDepth}
                  ariaLabel={t('export.bitDepth')}
                  fullWidth
                  size="sm"
                />
              </div>
            ) : null}

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={normalize}
                onChange={(event) => setNormalize(event.target.checked)}
                disabled={exporting}
              />
              <span>
                <strong>{t('export.normalize')}</strong>
                <small>{t('export.normalizeHint')}</small>
              </span>
            </label>
          </div>

          <aside className="export-summary">
            <div className="summary-card">
              <h3>{t('export.format')}</h3>
              <span className="summary-format">{formatLabel}</span>
              <dl>
                <div>
                  <dt>{t('export.outputLength')}</dt>
                  <dd dir="ltr">{formatClock(outputLength)}</dd>
                </div>
                <div>
                  <dt>{t('loop.bars')}</dt>
                  <dd>{formatNumber(outputBars, 2)}</dd>
                </div>
                <div>
                  <dt>{t('export.tempo')}</dt>
                  <dd>
                    {formatBpm(effectiveBpm)} {t('units.bpm')}
                  </dd>
                </div>
              </dl>
              <p className="summary-note">{t('export.loopNote')}</p>
            </div>
          </aside>
        </div>

        {stageLabel ? (
          <div className="export-progress" role="status" aria-live="polite">
            <LoaderCircle size={16} className="spin" />
            <span>{stageLabel}</span>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
