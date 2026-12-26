import { Copy, Minus, Plus, Trash2 } from 'lucide-react';
import { MAX_CLIP_FADE_MS } from '@shared/constants';
import { formatNumber } from '@shared/util';
import { useI18n } from '@/i18n/I18nProvider';
import { useProjectStore } from '@/store/projectStore';
import { quarterBeatsPerBar } from '@shared/meter';
import { useUiStore } from '@/store/uiStore';
import {
  deleteClip,
  deleteSelectedClips,
  duplicateClip,
  duplicateSelectedClips,
} from '@/actions/arrangementActions';

export function ClipInspector() {
  const { t } = useI18n();
  const selectedClipId = useUiStore((state) => state.selectedClipId);
  const selectedClipIds = useUiStore((state) => state.selectedClipIds);
  const clips = useProjectStore((state) => state.clips);
  const loops = useProjectStore((state) => state.loops);
  const sources = useProjectStore((state) => state.sources);
  const tracks = useProjectStore((state) => state.tracks);
  const timeSignature = useProjectStore((state) => state.timeSignature);
  const updateClip = useProjectStore((state) => state.updateClip);
  const clip = clips.find((item) => item.id === selectedClipId);
  const selectedClips = clips.filter((item) => selectedClipIds.includes(item.id));
  if (selectedClips.length > 1) {
    return (
      <div
        className="clip-inspector is-multi"
        role="region"
        aria-label={t('clip.selectedMultipleLabel')}
        style={{ '--track-color': 'var(--accent)' } as React.CSSProperties}
      >
        <div className="clip-inspector-info">
          <div className="clip-inspector-title">
            <span className="clip-color-dot" aria-hidden="true" />
            <div>
              <span className="clip-inspector-label">
                {t('clip.selectedMultipleLabel')}
              </span>
              <span className="clip-inspector-name">
                {t('clip.selectedMultiple', { count: selectedClips.length })}
              </span>
            </div>
          </div>
        </div>
        <div className="clip-inspector-buttons">
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={() => duplicateSelectedClips()}
            title={t('clip.duplicateMultiple')}
          >
            <Copy size={14} />
            {t('clip.duplicateMultiple')}
          </button>
          <button
            type="button"
            className="button button-ghost button-small clip-delete-button"
            onClick={() => deleteSelectedClips()}
            title={t('clip.deleteMultiple')}
          >
            <Trash2 size={14} />
            {t('clip.deleteMultiple')}
          </button>
        </div>
      </div>
    );
  }
  if (!clip) {
    return null;
  }
  const loop = loops.find((item) => item.id === clip.loopId);
  const source = loop ? sources.find((item) => item.id === loop.sourceId) : undefined;
  const track = tracks.find((item) => item.id === clip.trackId);
  const name = loop?.name ?? t('common.unknown');
  const bar = Math.floor(clip.startBeats / quarterBeatsPerBar(timeSignature)) + 1;

  return (
    <div
      className="clip-inspector"
      role="region"
      aria-label={t('clip.selected')}
      style={{ '--track-color': track?.color ?? '#63b3ed' } as React.CSSProperties}
    >
      <div className="clip-inspector-info">
        <div className="clip-inspector-title">
          <span className="clip-color-dot" aria-hidden="true" />
          <div>
            <span className="clip-inspector-label">{t('clip.selected')}</span>
            <span className="clip-inspector-name" title={name} dir="auto">
              {name}
            </span>
          </div>
        </div>
        <span className="clip-inspector-position">{t('clip.startsAtBar', { bar })}</span>
      </div>

      <div className="clip-inspector-controls">
        <div className="clip-control clip-repeat-control">
          <span className="clip-control-label">{t('clip.repeats')}</span>
          <div className="stepper" role="group" aria-label={t('clip.repeats')}>
            <button
              type="button"
              className="icon-button icon-button-small"
              aria-label={t('clip.repeatLess')}
              title={t('clip.repeatLess')}
              disabled={clip.repeats <= 1}
              onClick={() =>
                updateClip(clip.id, { repeats: Math.max(1, clip.repeats - 1) })
              }
            >
              <Minus size={13} />
            </button>
            <span className="stepper-value" aria-live="polite">
              {clip.repeats}
            </span>
            <button
              type="button"
              className="icon-button icon-button-small"
              aria-label={t('clip.repeatMore')}
              title={t('clip.repeatMore')}
              disabled={clip.repeats >= 999}
              onClick={() =>
                updateClip(clip.id, { repeats: Math.min(999, clip.repeats + 1) })
              }
            >
              <Plus size={13} />
            </button>
          </div>
        </div>

        <div className="clip-control clip-gain-control">
          <label className="clip-control-label" htmlFor={`clip-gain-${clip.id}`}>
            {t('clip.gain')}
          </label>
          <input
            id={`clip-gain-${clip.id}`}
            type="range"
            min={-24}
            max={12}
            step={0.5}
            value={clip.gainDb}
            onChange={(event) =>
              updateClip(clip.id, { gainDb: Number(event.target.value) })
            }
            aria-label={t('clip.gain')}
            title={`${formatNumber(clip.gainDb, 1)} ${t('units.db')}`}
          />
          <span className="clip-control-value" dir="ltr">
            {clip.gainDb > 0 ? '+' : ''}
            {formatNumber(clip.gainDb, 1)} {t('units.db')}
          </span>
        </div>

        <div className="clip-control clip-fade-control">
          <label className="clip-control-label" htmlFor={`clip-fade-in-${clip.id}`}>
            {t('clip.fadeIn')}
          </label>
          <input
            id={`clip-fade-in-${clip.id}`}
            type="range"
            min={0}
            max={MAX_CLIP_FADE_MS}
            step={1}
            value={clip.fadeInMs}
            onChange={(event) =>
              updateClip(clip.id, { fadeInMs: Number(event.target.value) })
            }
            aria-label={t('clip.fadeIn')}
          />
          <span className="clip-control-value" dir="ltr">
            {formatNumber(clip.fadeInMs, 0)} {t('units.milliseconds')}
          </span>
        </div>

        <div className="clip-control clip-fade-control">
          <label className="clip-control-label" htmlFor={`clip-fade-out-${clip.id}`}>
            {t('clip.fadeOut')}
          </label>
          <input
            id={`clip-fade-out-${clip.id}`}
            type="range"
            min={0}
            max={MAX_CLIP_FADE_MS}
            step={1}
            value={clip.fadeOutMs}
            onChange={(event) =>
              updateClip(clip.id, { fadeOutMs: Number(event.target.value) })
            }
            aria-label={t('clip.fadeOut')}
          />
          <span className="clip-control-value" dir="ltr">
            {formatNumber(clip.fadeOutMs, 0)} {t('units.milliseconds')}
          </span>
        </div>

        <div className="clip-inspector-buttons">
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={() => duplicateClip(clip.id)}
            title={t('clip.duplicate')}
          >
            <Copy size={14} />
            {t('clip.duplicate')}
          </button>
          <button
            type="button"
            className="button button-ghost button-small clip-delete-button"
            onClick={() => deleteClip(clip.id)}
            title={t('clip.delete')}
          >
            <Trash2 size={14} />
            {t('common.delete')}
          </button>
        </div>
      </div>
      <span className="sr-only">{source?.name ?? ''}</span>
    </div>
  );
}
