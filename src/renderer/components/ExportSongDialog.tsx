import { useEffect, useMemo, useState } from 'react';
import { Download, LoaderCircle } from 'lucide-react';
import { audioEngine } from '@audio/engine';
import { encodeRenderedAudio } from '@audio/encode';
import { scaleChannels, type WavBitDepth } from '@audio/wav';
import {
  audibleTrackIdsForRange,
  beatsToSeconds,
  songEndSeconds,
} from '@audio/arrangement';
import {
  AUDIO_EXPORT_FORMATS,
  EXPORT_FORMAT_LABEL_KEYS,
  type AudioExportFormat,
} from '@shared/export';
import { quarterBeatsPerBar } from '@shared/meter';
import {
  formatClock,
  formatNumber,
  safeFileName,
} from '@shared/util';
import { useI18n } from '@/i18n/I18nProvider';
import { useProjectStore } from '@/store/projectStore';
import {
  chooseAudioDestination,
  chooseExportDirectory,
  exportFailureToast,
  notifyBatchExported,
  notifyExported,
  uniqueExportPath,
} from '@/actions/exportFile';
import { Modal } from './Modal';
import { SegmentedControl } from './SegmentedControl';

type OutputMode = 'song' | 'stems' | 'both';
type RangeMode = 'whole' | 'markers';
type RenderStage = 'preparing' | 'rendering' | 'encoding' | 'writing';

interface ExportSongDialogProps {
  open: boolean;
  onClose: () => void;
}

function markerLabel(name: string, beat: number, bpm: number): string {
  return `${name} · ${formatClock(beatsToSeconds(beat, bpm), false)}`;
}

export function ExportSongDialog({ open, onClose }: ExportSongDialogProps) {
  const { t } = useI18n();
  const project = useProjectStore((state) => state);
  const [sampleRate, setSampleRate] = useState('44100');
  const [bitDepth, setBitDepth] = useState('24');
  const [format, setFormat] = useState<AudioExportFormat>('wav');
  const [normalize, setNormalize] = useState(true);
  const [outputMode, setOutputMode] = useState<OutputMode>('song');
  const [rangeMode, setRangeMode] = useState<RangeMode>('whole');
  const [startMarkerId, setStartMarkerId] = useState('');
  const [endMarkerId, setEndMarkerId] = useState('');
  const [exporting, setExporting] = useState(false);
  const [stage, setStage] = useState<RenderStage | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [fileProgress, setFileProgress] = useState<{ done: number; total: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    setSampleRate('44100');
    setBitDepth('24');
    setFormat('wav');
    setNormalize(true);
    setOutputMode('song');
    setRangeMode('whole');
    const sorted = [...useProjectStore.getState().markers].sort(
      (left, right) => left.beat - right.beat,
    );
    setStartMarkerId(sorted[0]?.id ?? '');
    setEndMarkerId(sorted[sorted.length - 1]?.id ?? '');
    setExporting(false);
    setStage(null);
    setProgress(null);
    setFileProgress(null);
  }, [open]);

  const endSeconds = useMemo(() => songEndSeconds(project), [project]);
  const sortedMarkers = useMemo(
    () => [...project.markers].sort((left, right) => left.beat - right.beat),
    [project.markers],
  );
  const startCandidates = sortedMarkers.slice(0, -1);
  const markerStart =
    startCandidates.find((marker) => marker.id === startMarkerId) ??
    startCandidates[0] ??
    null;
  const endCandidates = markerStart
    ? sortedMarkers.filter((marker) => marker.beat > markerStart.beat)
    : [];
  const markerEnd =
    endCandidates.find((marker) => marker.id === endMarkerId) ??
    endCandidates[0] ??
    null;
  const markersAvailable = sortedMarkers.length >= 2;
  const rangeStartSeconds =
    rangeMode === 'markers' && markerStart
      ? beatsToSeconds(markerStart.beat, project.bpm)
      : 0;
  const rangeEndSeconds =
    rangeMode === 'markers' && markerEnd
      ? beatsToSeconds(markerEnd.beat, project.bpm)
      : endSeconds;
  const rangeValid =
    rangeMode === 'whole' ||
    (markerStart !== null && markerEnd !== null && rangeEndSeconds > rangeStartSeconds + 0.001);
  const rangeDuration = rangeValid ? Math.max(0, rangeEndSeconds - rangeStartSeconds) : 0;
  const audibleTrackIds = useMemo(
    () => audibleTrackIdsForRange(project, rangeStartSeconds, rangeEndSeconds),
    [project, rangeStartSeconds, rangeEndSeconds],
  );
  const fileCount =
    outputMode === 'song'
      ? 1
      : audibleTrackIds.length + (outputMode === 'both' ? 1 : 0);
  const canExport =
    !exporting &&
    rangeValid &&
    rangeDuration > 0.001 &&
    audibleTrackIds.length > 0;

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
  const formatLabel = t(EXPORT_FORMAT_LABEL_KEYS[format]);
  const lossyHint =
    format === 'mp3'
      ? t('export.mp3QualityHint')
      : format === 'ogg'
        ? t('export.oggQualityHint')
        : '';
  const projectName = project.name || t('project.untitled');
  const markerSuffix =
    rangeMode === 'markers' && markerStart && markerEnd
      ? `_${safeFileName(markerStart.name, 'start')}-${safeFileName(markerEnd.name, 'end')}`
      : '';
  const exportBase = safeFileName(`${projectName}${markerSuffix}`, 'audio');

  const handleFormatChange = (next: AudioExportFormat) => {
    setFormat(next);
    if (next === 'flac' && bitDepth === '32') {
      setBitDepth('24');
    }
  };

  const handleStartMarkerChange = (id: string) => {
    setStartMarkerId(id);
    const nextStart = sortedMarkers.find((marker) => marker.id === id);
    const nextEnd = sortedMarkers.find(
      (marker) => marker.beat > (nextStart?.beat ?? Number.NEGATIVE_INFINITY),
    );
    if (nextEnd) setEndMarkerId(nextEnd.id);
  };

  const handleExport = async () => {
    if (!canExport) return;
    const bitDepthValue = Number(bitDepth) as WavBitDepth;
    const controller = new AbortController();

    if (outputMode === 'song') {
      const path = await chooseAudioDestination(
        `${exportBase}.${format}`,
        'dialog.exportSong.title',
        format,
      );
      if (!path) return;
      setExporting(true);
      setStage('preparing');
      setProgress(null);
      setFileProgress(null);
      try {
        const rendered = await audioEngine.renderSong(project, {
          normalize,
          sampleRate: Number(sampleRate),
          startSeconds: rangeStartSeconds,
          endSeconds: rangeEndSeconds,
          onStage: (next) => setStage(next),
          onProgress: (done, total) => setProgress({ done, total }),
        });
        setStage('encoding');
        const bytes = await encodeRenderedAudio(rendered, {
          format,
          bitDepth: bitDepthValue,
          signal: controller.signal,
        });
        setStage('writing');
        await window.loopi.writeFile(path, bytes);
        setExporting(false);
        setStage(null);
        setProgress(null);
        setFileProgress(null);
        notifyExported('toast.songExported', path);
        onClose();
      } catch (error) {
        console.error('Song export failed', error);
        setExporting(false);
        setStage(null);
        setProgress(null);
        setFileProgress(null);
        exportFailureToast();
      }
      return;
    }

    const directory = await chooseExportDirectory('dialog.exportFolder.title');
    if (!directory) return;
    setExporting(true);
    setStage('preparing');
    setProgress(null);
    setFileProgress(null);

    try {
      let firstPath = '';
      let done = 0;
      const total = fileCount;
      let mixGain = 1;
      let mixRendered: Awaited<ReturnType<typeof audioEngine.renderSong>> | null = null;

      if (outputMode === 'both' || normalize) {
        if (outputMode === 'both') {
          setFileProgress({ done: 0, total });
        }
        setProgress(null);
        const rendered = await audioEngine.renderSong(project, {
          normalize,
          sampleRate: Number(sampleRate),
          startSeconds: rangeStartSeconds,
          endSeconds: rangeEndSeconds,
          onStage: (next) => setStage(next),
          onProgress: (completed, count) => setProgress({ done: completed, total: count }),
        });
        mixGain = rendered.gain;
        if (outputMode === 'both') {
          mixRendered = rendered;
        }
      }

      if (outputMode === 'both' && mixRendered) {
        setFileProgress({ done, total });
        setStage('encoding');
        const bytes = await encodeRenderedAudio(mixRendered, {
          format,
          bitDepth: bitDepthValue,
          signal: controller.signal,
        });
        setStage('writing');
        const mixPath = await uniqueExportPath(directory, exportBase, format);
        await window.loopi.writeFile(mixPath, bytes);
        firstPath = mixPath;
        done += 1;
        setFileProgress({ done, total });
      }

      for (const trackId of audibleTrackIds) {
        const track = project.tracks.find((item) => item.id === trackId);
        const trackNumber =
          project.tracks.findIndex((item) => item.id === trackId) + 1;
        const trackName =
          track?.name.trim() ||
          t('arrangement.trackDefault', { number: trackNumber });
        setFileProgress({ done, total });
        setProgress(null);
        setStage('rendering');
        const rendered = await audioEngine.renderSong(project, {
          normalize: false,
          sampleRate: Number(sampleRate),
          trackId,
          startSeconds: rangeStartSeconds,
          endSeconds: rangeEndSeconds,
          onStage: (next) => setStage(next),
          onProgress: (completed, count) => setProgress({ done: completed, total: count }),
        });
        const channels =
          mixGain !== 1 ? scaleChannels(rendered.channels, mixGain) : rendered.channels;
        setStage('encoding');
        const bytes = await encodeRenderedAudio(
          { channels, sampleRate: rendered.sampleRate },
          { format, bitDepth: bitDepthValue, signal: controller.signal },
        );
        setStage('writing');
        const stemPath = await uniqueExportPath(
          directory,
          `${exportBase}_${safeFileName(trackName, 'track')}`,
          format,
        );
        await window.loopi.writeFile(stemPath, bytes);
        if (!firstPath) firstPath = stemPath;
        done += 1;
        setFileProgress({ done, total });
      }

      setExporting(false);
      setStage(null);
      setProgress(null);
      setFileProgress(null);
      notifyBatchExported('toast.filesExported', firstPath, done);
      onClose();
    } catch (error) {
      console.error('Stem export failed', error);
      setExporting(false);
      setStage(null);
      setProgress(null);
      setFileProgress(null);
      exportFailureToast();
    }
  };

  const stageLabel =
    stage === 'preparing'
      ? progress
        ? t('export.stagePreparingProgress', { done: progress.done, total: progress.total })
        : t('export.stagePreparing')
      : stage === 'rendering'
        ? outputMode !== 'song' && fileProgress
          ? t('export.stageRenderingFiles', {
              done: Math.min(fileProgress.done + 1, fileProgress.total),
              total: fileProgress.total,
            })
          : t('export.stageRendering')
        : stage === 'encoding'
          ? outputMode !== 'song' && fileProgress
            ? t('export.stageEncodingFiles', {
                done: Math.min(fileProgress.done + 1, fileProgress.total),
                total: fileProgress.total,
              })
            : t('export.stageEncoding')
          : stage === 'writing'
            ? t('export.stageWriting')
            : '';

  const outputModeOptions: Array<{ value: OutputMode; label: string; title: string }> = [
    {
      value: 'song',
      label: t('export.outputSong'),
      title: t('export.outputSongHint'),
    },
    {
      value: 'stems',
      label: t('export.outputStems'),
      title: t('export.outputStemsHint'),
    },
    {
      value: 'both',
      label: t('export.outputBoth'),
      title: t('export.outputBothHint'),
    },
  ];

  const rangeOptions: Array<{ value: RangeMode; label: string; title: string; disabled?: boolean }> = [
    {
      value: 'whole',
      label: t('export.rangeWhole'),
      title: t('export.rangeWholeHint'),
    },
    {
      value: 'markers',
      label: t('export.rangeMarkers'),
      title: markersAvailable
        ? t('export.rangeMarkersHint')
        : t('export.rangeNeedMarkers'),
      disabled: !markersAvailable,
    },
  ];

  const outputNote =
    outputMode === 'song'
      ? t('export.songNote')
      : outputMode === 'stems'
        ? t('export.stemsNote')
        : t('export.bothNote');
  const normalizeHint =
    outputMode === 'song' ? t('export.normalizeHint') : t('export.normalizeStemsHint');

  return (
    <Modal
      open={open}
      title={t('export.songTitle')}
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
              : outputMode === 'song'
                ? t('export.exportButtonFormat', { format: formatLabel })
                : t('export.exportFilesButton', { count: fileCount })}
          </button>
        </>
      }
    >
      <div className="export-dialog">
        <p className="modal-intro">{t('export.introSong')}</p>

        {!rangeValid || audibleTrackIds.length === 0 ? (
          <p className="inline-warning">
            {!rangeValid
              ? t('export.rangeInvalid')
              : rangeMode === 'markers'
                ? t('export.noRangeAudio')
                : t('export.noAudible')}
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

            <div className="form-row">
              <span className="form-label">{t('export.output')}</span>
              <SegmentedControl<OutputMode>
                options={outputModeOptions}
                value={outputMode}
                onChange={setOutputMode}
                ariaLabel={t('export.output')}
                fullWidth
                size="sm"
              />
            </div>

            <div className="form-row">
              <span className="form-label">{t('export.range')}</span>
              <SegmentedControl<RangeMode>
                options={rangeOptions}
                value={rangeMode}
                onChange={setRangeMode}
                ariaLabel={t('export.range')}
                fullWidth
                size="sm"
              />
              {!markersAvailable ? (
                <p className="form-hint">{t('export.rangeNeedMarkers')}</p>
              ) : null}
              {rangeMode === 'markers' && markerStart && markerEnd ? (
                <div className="export-range-selects">
                  <label className="export-select-field">
                    <span>{t('export.rangeStart')}</span>
                    <select
                      value={markerStart.id}
                      onChange={(event) => handleStartMarkerChange(event.target.value)}
                      disabled={exporting}
                      aria-label={t('export.rangeStart')}
                    >
                      {startCandidates.map((marker) => (
                        <option key={marker.id} value={marker.id}>
                          {markerLabel(marker.name, marker.beat, project.bpm)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="export-select-field">
                    <span>{t('export.rangeEnd')}</span>
                    <select
                      value={markerEnd.id}
                      onChange={(event) => setEndMarkerId(event.target.value)}
                      disabled={exporting}
                      aria-label={t('export.rangeEnd')}
                    >
                      {endCandidates.map((marker) => (
                        <option key={marker.id} value={marker.id}>
                          {markerLabel(marker.name, marker.beat, project.bpm)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              ) : null}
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
                <small>{normalizeHint}</small>
              </span>
            </label>

            <p className="form-hint export-note">{outputNote}</p>
          </div>

          <aside className="export-summary">
            <div className="summary-card">
              <h3>{t('export.format')}</h3>
              <span className="summary-format">{formatLabel}</span>
              <dl>
                <div>
                  <dt>{t('export.outputLength')}</dt>
                  <dd dir="ltr">{formatClock(rangeDuration)}</dd>
                </div>
                <div>
                  <dt>{t('loop.bars')}</dt>
                  <dd>
                    {formatNumber(
                      (rangeDuration * project.bpm) /
                        60 /
                        quarterBeatsPerBar(project.timeSignature),
                      2,
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{t('export.tracksCount')}</dt>
                  <dd>
                    {outputMode === 'song'
                      ? project.tracks.length
                      : audibleTrackIds.length}
                  </dd>
                </div>
                {outputMode !== 'song' ? (
                  <div>
                    <dt>{t('export.filesCount')}</dt>
                    <dd>{fileCount}</dd>
                  </div>
                ) : null}
                {rangeMode === 'markers' && markerStart && markerEnd ? (
                  <div>
                    <dt>{t('export.range')}</dt>
                    <dd dir="auto">
                      {markerStart.name} – {markerEnd.name}
                    </dd>
                  </div>
                ) : null}
              </dl>
              <p className="summary-note">{projectName}</p>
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
