import { useEffect, useMemo, useState } from 'react';
import { Download, LoaderCircle } from 'lucide-react';
import { audioEngine } from '@audio/engine';
import { encodeRenderedAudio } from '@audio/encode';
import { loopNativeBeats } from '@audio/arrangement';
import { quarterBeatsPerBar } from '@shared/meter';
import type { WavBitDepth } from '@audio/wav';
import {
  AUDIO_EXPORT_FORMATS,
  DEFAULT_LOOP_EXPORT_TEMPLATE,
  EXPORT_FORMAT_LABEL_KEYS,
  LOOP_EXPORT_TEMPLATE_TOKENS,
  renderLoopExportTemplate,
  unknownLoopExportTemplateTokens,
  type AudioExportFormat,
} from '@shared/export';
import type { Loop, Source } from '@shared/types';
import {
  fileStem,
  formatBpm,
  formatNumber,
  safeFileName,
} from '@shared/util';
import { useI18n } from '@/i18n/I18nProvider';
import { useProjectStore } from '@/store/projectStore';
import { useUiStore } from '@/store/uiStore';
import {
  chooseExportDirectory,
  exportFailureToast,
  notifyBatchExported,
  uniqueExportPath,
} from '@/actions/exportFile';
import { Modal } from './Modal';
import { SegmentedControl } from './SegmentedControl';

type TempoMode = 'source' | 'project';
type RenderStage = 'rendering' | 'encoding' | 'writing';

interface ExportLibraryDialogProps {
  open: boolean;
  onClose: () => void;
}

interface BatchRow {
  loop: Loop;
  source: Source;
  targetBpm: number | null;
  baseName: string;
  previewName: string;
}

export function ExportLibraryDialog({ open, onClose }: ExportLibraryDialogProps) {
  const { t } = useI18n();
  const loops = useProjectStore((state) => state.loops);
  const sources = useProjectStore((state) => state.sources);
  const projectNameValue = useProjectStore((state) => state.name);
  const projectBpm = useProjectStore((state) => state.bpm);
  const projectTimeSignature = useProjectStore((state) => state.timeSignature);
  const missingSourceIds = useUiStore((state) => state.missingSourceIds);
  const [format, setFormat] = useState<AudioExportFormat>('wav');
  const [sampleRate, setSampleRate] = useState('44100');
  const [bitDepth, setBitDepth] = useState('24');
  const [tempoMode, setTempoMode] = useState<TempoMode>('source');
  const [template, setTemplate] = useState(DEFAULT_LOOP_EXPORT_TEMPLATE);
  const [exporting, setExporting] = useState(false);
  const [stage, setStage] = useState<RenderStage | null>(null);
  const [fileProgress, setFileProgress] = useState<{ done: number; total: number } | null>(
    null,
  );

  useEffect(() => {
    if (!open) return;
    setFormat('wav');
    setSampleRate('44100');
    setBitDepth('24');
    setTempoMode('source');
    setTemplate(DEFAULT_LOOP_EXPORT_TEMPLATE);
    setExporting(false);
    setStage(null);
    setFileProgress(null);
  }, [open]);

  const sourceById = useMemo(
    () => new Map(sources.map((source) => [source.id, source])),
    [sources],
  );
  const missingIds = useMemo(() => new Set(missingSourceIds), [missingSourceIds]);
  const eligibleLoops = useMemo(
    () =>
      loops.filter((loop) => {
        const source = sourceById.get(loop.sourceId);
        return source !== undefined && !missingIds.has(loop.sourceId);
      }),
    [loops, missingIds, sourceById],
  );
  const skippedLoops = loops.length - eligibleLoops.length;
  const projectName = projectNameValue || t('project.untitled');
  const unknownTokens = unknownLoopExportTemplateTokens(template);

  const rows = useMemo<BatchRow[]>(() => {
    const output: BatchRow[] = [];
    eligibleLoops.forEach((loop, index) => {
      const source = sourceById.get(loop.sourceId);
      if (!source) return;
      const effectiveBpm = tempoMode === 'project' ? projectBpm : source.bpm;
      const bars = formatNumber(
        loopNativeBeats(loop, source) / quarterBeatsPerBar(projectTimeSignature),
        2,
      );
      const rendered = renderLoopExportTemplate(template, {
        project: projectName,
        source: fileStem(source.name),
        loop: loop.name,
        bpm: formatBpm(effectiveBpm),
        bars,
        index: String(index + 1),
      });
      const baseName = safeFileName(rendered, 'loop');
      output.push({
        loop,
        source,
        targetBpm: tempoMode === 'project' ? projectBpm : null,
        baseName,
        previewName: `${baseName}.${format}`,
      });
    });
    return output;
  }, [
    eligibleLoops,
    format,
    projectBpm,
    projectName,
    projectTimeSignature,
    sourceById,
    template,
    tempoMode,
  ]);

  const duplicatePreviewCount =
    rows.length - new Set(rows.map((row) => row.baseName)).size;
  const templateValid =
    template.trim().length > 0 && unknownTokens.length === 0 && rows.length > 0;
  const formatLabel = t(EXPORT_FORMAT_LABEL_KEYS[format]);
  const lossyHint =
    format === 'mp3'
      ? t('export.mp3QualityHint')
      : format === 'ogg'
        ? t('export.oggQualityHint')
        : '';
  const formatOptions = useMemo(
    () =>
      AUDIO_EXPORT_FORMATS.map((value) => ({
        value,
        label: t(EXPORT_FORMAT_LABEL_KEYS[value]),
      })),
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
  const sampleRateOptions = useMemo(
    () => [
      { value: '44100', label: `44.1 ${t('units.khz')}` },
      { value: '48000', label: `48 ${t('units.khz')}` },
    ],
    [t],
  );
  const formatHasBitDepth = format === 'wav' || format === 'flac';

  const handleFormatChange = (next: AudioExportFormat) => {
    setFormat(next);
    if (next === 'flac' && bitDepth === '32') {
      setBitDepth('24');
    }
  };

  const handleExport = async () => {
    if (!templateValid || exporting) return;
    const queue = rows;
    const exportFormat = format;
    const exportBitDepth = Number(bitDepth) as WavBitDepth;
    const exportSampleRate = Number(sampleRate);
    const directory = await chooseExportDirectory('dialog.exportFolder.title');
    if (!directory) return;

    setExporting(true);
    setStage('rendering');
    setFileProgress({ done: 0, total: queue.length });
    const controller = new AbortController();
    let firstPath = '';
    let done = 0;
    try {
      for (const row of queue) {
        setStage('rendering');
        setFileProgress({ done, total: queue.length });
        const rendered = await audioEngine.renderLoop({
          sourceId: row.source.id,
          sourceBpm: row.source.bpm,
          start: row.loop.start,
          end: row.loop.end,
          targetBpm: row.targetBpm,
          repeats: 1,
          fadeMs: 3,
          normalize: false,
          sampleRate: exportSampleRate,
        });
        setStage('encoding');
        const bytes = await encodeRenderedAudio(rendered, {
          format: exportFormat,
          bitDepth: exportBitDepth,
          signal: controller.signal,
        });
        setStage('writing');
        const path = await uniqueExportPath(
          directory,
          row.baseName,
          exportFormat,
        );
        await window.loopi.writeFile(path, bytes);
        if (!firstPath) firstPath = path;
        done += 1;
        setFileProgress({ done, total: queue.length });
      }
      setExporting(false);
      setStage(null);
      setFileProgress(null);
      notifyBatchExported('toast.loopsExported', firstPath, done);
      onClose();
    } catch (error) {
      console.error('Loop library export failed', error);
      setExporting(false);
      setStage(null);
      setFileProgress(null);
      exportFailureToast();
    }
  };

  const stageLabel =
    stage === 'rendering' && fileProgress
      ? t('export.stageRenderingFiles', {
          done: Math.min(fileProgress.done + 1, fileProgress.total),
          total: fileProgress.total,
        })
      : stage === 'encoding' && fileProgress
        ? t('export.stageEncodingFiles', {
            done: Math.min(fileProgress.done + 1, fileProgress.total),
            total: fileProgress.total,
          })
        : stage === 'writing'
          ? t('export.stageWriting')
          : '';

  const tokenHints = LOOP_EXPORT_TEMPLATE_TOKENS.map((token) => `{${token}}`).join(', ');

  return (
    <Modal
      open={open}
      title={t('export.libraryTitle')}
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
            disabled={exporting || !templateValid}
          >
            {exporting ? <LoaderCircle size={15} className="spin" /> : <Download size={15} />}
            {exporting
              ? t('export.exporting')
              : t('export.exportLibraryButton', { count: rows.length })}
          </button>
        </>
      }
    >
      <div className="export-dialog">
        <p className="modal-intro">{t('export.libraryIntro')}</p>

        {skippedLoops > 0 ? (
          <p className="inline-warning">
            {t('export.librarySkipped', { count: skippedLoops })}
          </p>
        ) : null}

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

            <div className="export-two-columns">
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
              {formatHasBitDepth ? (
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
            </div>

            <div className="form-row">
              <span className="form-label">{t('export.tempo')}</span>
              <SegmentedControl<TempoMode>
                options={[
                  {
                    value: 'source',
                    label: t('export.tempoSource'),
                    title: t('export.tempoSourceHint'),
                  },
                  {
                    value: 'project',
                    label: t('export.tempoProject'),
                    title: t('export.tempoProjectHint'),
                  },
                ]}
                value={tempoMode}
                onChange={setTempoMode}
                ariaLabel={t('export.tempo')}
                fullWidth
                size="sm"
              />
            </div>

            <div className="form-row">
              <label className="form-label" htmlFor="loop-export-template">
                {t('export.filenameTemplate')}
              </label>
              <input
                id="loop-export-template"
                className="field-input"
                value={template}
                onChange={(event) => setTemplate(event.target.value)}
                placeholder={DEFAULT_LOOP_EXPORT_TEMPLATE}
                disabled={exporting}
                spellCheck={false}
                autoComplete="off"
              />
              <p className="form-hint">
                {t('export.filenameTemplateHint', { tokens: tokenHints })}
              </p>
              {unknownTokens.length > 0 ? (
                <p className="inline-warning">
                  {t('export.templateUnknownTokens', {
                    tokens: unknownTokens.map((token) => `{${token}}`).join(', '),
                  })}
                </p>
              ) : null}
              {duplicatePreviewCount > 0 ? (
                <p className="form-hint">{t('export.templateDuplicates')}</p>
              ) : null}
            </div>

            <div className="batch-preview">
              <span className="form-label">{t('export.filenamePreview')}</span>
              <ul>
                {rows.map((row, index) => (
                  <li key={`${row.loop.id}-${index}`} dir="auto">
                    {row.previewName}
                  </li>
                ))}
              </ul>
            </div>

            <p className="form-hint export-note">{t('export.libraryNote')}</p>
          </div>

          <aside className="export-summary">
            <div className="summary-card">
              <h3>{t('export.format')}</h3>
              <span className="summary-format">{formatLabel}</span>
              <dl>
                <div>
                  <dt>{t('export.filesCount')}</dt>
                  <dd>{rows.length}</dd>
                </div>
                <div>
                  <dt>{t('export.tempo')}</dt>
                  <dd>
                    {tempoMode === 'project'
                      ? `${formatBpm(projectBpm)} ${t('units.bpm')}`
                      : t('export.tempoSource')}
                  </dd>
                </div>
              </dl>
              <p className="summary-note">{projectName}</p>
              <p className="form-hint">{t('export.libraryExistingNote')}</p>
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
