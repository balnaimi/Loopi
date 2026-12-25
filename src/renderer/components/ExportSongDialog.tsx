import { useEffect, useMemo, useState } from 'react';
import { Download, LoaderCircle } from 'lucide-react';
import { audioEngine } from '@audio/engine';
import { encodeWav, type WavBitDepth } from '@audio/wav';
import {
  buildArrangementIndex,
  clipLinearGain,
  songEndBeats,
  songEndSeconds,
} from '@audio/arrangement';
import {
  formatClock,
  formatNumber,
  safeFileName,
} from '@shared/util';
import { useI18n } from '@/i18n/I18nProvider';
import { useProjectStore } from '@/store/projectStore';
import { chooseWavDestination, exportFailureToast, notifyExported } from '@/actions/exportFile';
import { Modal } from './Modal';
import { SegmentedControl } from './SegmentedControl';

type RenderStage = 'preparing' | 'rendering' | 'writing';

interface ExportSongDialogProps {
  open: boolean;
  onClose: () => void;
}

export function ExportSongDialog({ open, onClose }: ExportSongDialogProps) {
  const { t } = useI18n();
  const project = useProjectStore((state) => state);
  const [sampleRate, setSampleRate] = useState('44100');
  const [bitDepth, setBitDepth] = useState('24');
  const [normalize, setNormalize] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [stage, setStage] = useState<RenderStage | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    setSampleRate('44100');
    setBitDepth('24');
    setNormalize(true);
    setExporting(false);
    setStage(null);
    setProgress(null);
  }, [open]);

  const endSeconds = useMemo(() => songEndSeconds(project), [project]);
  const endBeats = useMemo(() => songEndBeats(project), [project]);
  const audibleClips = useMemo(() => {
    const index = buildArrangementIndex(project);
    return project.clips.filter((clip) => {
      const loop = index.loopById.get(clip.loopId);
      const source = loop ? index.sourceById.get(loop.sourceId) : undefined;
      const track = index.trackById.get(clip.trackId);
      if (!loop || !source || !track) return false;
      return clipLinearGain(clip, track, index.hasSolo) > 0;
    }).length;
  }, [project]);

  const sampleRateOptions = useMemo(
    () => [
      { value: '44100', label: `44.1 ${t('units.khz')}` },
      { value: '48000', label: `48 ${t('units.khz')}` },
    ],
    [t],
  );
  const bitDepthOptions = useMemo(
    () => [
      { value: '16', label: t('export.bit16') },
      { value: '24', label: t('export.bit24') },
      { value: '32', label: t('export.bit32') },
    ],
    [t],
  );

  const handleExport = async () => {
    if (exporting || audibleClips === 0 || endSeconds <= 0.001) return;
    const projectName = project.name || t('project.untitled');
    const path = await chooseWavDestination(
      `${safeFileName(projectName, t('project.untitled'))}.wav`,
      'dialog.exportSong.title',
    );
    if (!path) return;
    setExporting(true);
    setStage('preparing');
    setProgress(null);
    try {
      const rendered = await audioEngine.renderSong(project, {
        normalize,
        sampleRate: Number(sampleRate),
        onStage: (next) => setStage(next),
        onProgress: (done, total) => setProgress({ done, total }),
      });
      setStage('writing');
      const bytes = encodeWav({
        sampleRate: rendered.sampleRate,
        bitDepth: Number(bitDepth) as WavBitDepth,
        channels: rendered.channels,
      });
      await window.loopi.writeFile(path, bytes);
      setExporting(false);
      setStage(null);
      setProgress(null);
      notifyExported('toast.songExported', path);
      onClose();
    } catch (error) {
      console.error('Song export failed', error);
      setExporting(false);
      setStage(null);
      setProgress(null);
      exportFailureToast();
    }
  };

  const stageLabel =
    stage === 'preparing'
      ? progress
        ? t('export.stagePreparingProgress', { done: progress.done, total: progress.total })
        : t('export.stagePreparing')
      : stage === 'rendering'
        ? t('export.stageRendering')
        : stage === 'writing'
          ? t('export.stageWriting')
          : '';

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
            disabled={exporting || audibleClips === 0 || endSeconds <= 0.001}
          >
            {exporting ? <LoaderCircle size={15} className="spin" /> : <Download size={15} />}
            {exporting ? t('export.exporting') : t('export.exportButton')}
          </button>
        </>
      }
    >
      <div className="export-dialog">
        <p className="modal-intro">{t('export.introSong')}</p>

        {audibleClips === 0 ? <p className="inline-warning">{t('export.noAudible')}</p> : null}

        <div className="export-grid">
          <div className="export-main">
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

            <p className="form-hint export-note">{t('export.songNote')}</p>
          </div>

          <aside className="export-summary">
            <div className="summary-card">
              <h3>{t('export.format')}</h3>
              <span className="summary-format">{t('export.wav')}</span>
              <dl>
                <div>
                  <dt>{t('export.outputLength')}</dt>
                  <dd dir="ltr">{formatClock(endSeconds)}</dd>
                </div>
                <div>
                  <dt>{t('loop.bars')}</dt>
                  <dd>{formatNumber(endBeats / 4, 2)}</dd>
                </div>
                <div>
                  <dt>{t('arrangement.tracksHeader')}</dt>
                  <dd>{project.tracks.length}</dd>
                </div>
              </dl>
              <p className="summary-note">{project.name || t('project.untitled')}</p>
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
