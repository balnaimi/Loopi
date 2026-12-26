import { useLayoutEffect, useState } from 'react';
import { AudioLines, LoaderCircle, Scissors } from 'lucide-react';
import { detectOnsetPeaks } from '@audio/bpm';
import { audioEngine } from '@audio/engine';
import { MIN_LOOP_SECONDS } from '@shared/constants';
import type { Loop, Region, Source } from '@shared/types';
import { buildTransientSlices, type TransientSlicePlan } from '@shared/transientSlice';
import { fileStem, formatClock, makeId, uniqueName } from '@shared/util';
import { useI18n } from '@/i18n/I18nProvider';
import { useProjectStore } from '@/store/projectStore';
import { useToastStore } from '@/store/toastStore';
import { useUiStore } from '@/store/uiStore';
import { ClipWaveform } from './ClipWaveform';
import { Modal } from './Modal';

interface TransientSliceDialogProps {
  open: boolean;
  source: Source;
  region: Region;
  onClose: () => void;
}

export function TransientSliceDialog({
  open,
  source,
  region,
  onClose,
}: TransientSliceDialogProps) {
  const { t } = useI18n();
  const loops = useProjectStore((state) => state.loops);
  const [plan, setPlan] = useState<TransientSlicePlan | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());

  useLayoutEffect(() => {
    if (!open) return;
    setPlan(null);
    setSelected(new Set());
    const buffer = audioEngine.getSourceBuffer(source.id);
    if (!buffer) {
      setAnalyzing(false);
      return;
    }
    let cancelled = false;
    setAnalyzing(true);
    const timer = window.setTimeout(() => {
      try {
        const peaks = detectOnsetPeaks(buffer, {
          fromSeconds: region.start + 0.02,
          toSeconds: region.end - 0.02,
          sensitivity: 0.2,
          minSeparationSeconds: 0.07,
        });
        const nextPlan = buildTransientSlices(
          region,
          peaks.map((peak) => peak.time),
          { minimumDuration: MIN_LOOP_SECONDS },
        );
        if (cancelled) return;
        setPlan(nextPlan);
        setSelected(new Set(nextPlan.slices.map((slice) => slice.index)));
      } catch {
        if (!cancelled) setPlan(null);
      } finally {
        if (!cancelled) setAnalyzing(false);
      }
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, region.end, region.start, source.id]);

  const selectedCount =
    plan?.slices.reduce(
      (count, slice) => count + (selected.has(slice.index) ? 1 : 0),
      0,
    ) ?? 0;
  const allSelected =
    Boolean(plan) && plan!.slices.length > 0 && selectedCount === plan!.slices.length;

  const toggleSlice = (index: number) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  const saveSelected = () => {
    if (!plan) return;
    const chosen = plan.slices.filter((slice) => selected.has(slice.index));
    if (chosen.length === 0) return;
    const takenNames = new Set(loops.map((loop) => loop.name));
    const nameBase = fileStem(source.name);
    const additions: Loop[] = chosen.map((slice) => {
      const name = uniqueName(
        t('transientSlice.loopName', {
          name: nameBase,
          index: slice.index + 1,
        }),
        takenNames,
      );
      takenNames.add(name);
      return {
        id: makeId('loop'),
        name,
        sourceId: source.id,
        start: slice.start,
        end: slice.end,
      };
    });
    useProjectStore.getState().addLoops(additions);
    const ui = useUiStore.getState();
    ui.setSidebarTab('loops');
    ui.setSearch('');
    useToastStore.getState().push({
      messageKey: 'transientSlice.saved',
      params: { count: additions.length },
      tone: 'success',
    });
    onClose();
  };

  const duration = Math.max(0.001, region.end - region.start);

  return (
    <Modal
      open={open}
      title={t('transientSlice.title')}
      onClose={onClose}
      size="lg"
      icon={<AudioLines size={18} />}
      footer={
        <>
          <button type="button" className="button button-ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={saveSelected}
            disabled={analyzing || selectedCount === 0}
          >
            <Scissors size={15} />
            {t('transientSlice.save', { count: selectedCount })}
          </button>
        </>
      }
    >
      <div className="auto-slice-dialog transient-slice-dialog">
        <p className="modal-intro">{t('transientSlice.intro')}</p>

        <div
          className="transient-waveform"
          role="img"
          aria-label={t('transientSlice.waveformAria')}
        >
          <ClipWaveform
            sourceId={source.id}
            loopStart={region.start}
            loopEnd={region.end}
            repeats={1}
            width={920}
            height={104}
          />
          <div className="transient-marker-layer" aria-hidden="true">
            {plan?.boundaries.map((time) => (
              <span
                key={time.toFixed(5)}
                className="transient-marker"
                style={{ left: `${((time - region.start) / duration) * 100}%` }}
              />
            ))}
          </div>
        </div>

        {analyzing ? (
          <div className="transient-slice-status" role="status">
            <LoaderCircle size={15} className="spin" />
            {t('transientSlice.analyzing')}
          </div>
        ) : plan && plan.slices.length > 0 && plan.boundaries.length > 0 ? (
          <>
            <div className="auto-slice-summary" aria-live="polite">
              <span>
                {t('transientSlice.found', {
                  transients: plan.boundaries.length,
                  slices: plan.slices.length,
                })}
              </span>
              <span>{t('transientSlice.selected', { count: selectedCount })}</span>
            </div>

            <div className="auto-slice-list-head">
              <span className="form-label">{t('transientSlice.listLabel')}</span>
              <div className="auto-slice-list-actions">
                <button
                  type="button"
                  className="button button-ghost button-small"
                  disabled={allSelected}
                  onClick={() =>
                    setSelected(new Set(plan.slices.map((slice) => slice.index)))
                  }
                >
                  {t('autoSlice.selectAll')}
                </button>
                <button
                  type="button"
                  className="button button-ghost button-small"
                  disabled={selectedCount === 0}
                  onClick={() => setSelected(new Set())}
                >
                  {t('autoSlice.clearAll')}
                </button>
              </div>
            </div>

            <div
              className="auto-slice-list"
              role="group"
              aria-label={t('transientSlice.listLabel')}
            >
              {plan.slices.map((slice) => (
                <label className="auto-slice-row" key={slice.index}>
                  <input
                    type="checkbox"
                    checked={selected.has(slice.index)}
                    onChange={() => toggleSlice(slice.index)}
                    aria-label={t('transientSlice.sliceAria', {
                      number: slice.index + 1,
                      start: formatClock(slice.start),
                      end: formatClock(slice.end),
                    })}
                  />
                  <span className="auto-slice-main">
                    <span className="auto-slice-range">
                      {t('transientSlice.sliceLabel', { number: slice.index + 1 })}
                    </span>
                    <span className="auto-slice-time" dir="ltr">
                      {formatClock(slice.start)} – {formatClock(slice.end)}
                    </span>
                  </span>
                </label>
              ))}
            </div>

            {plan.truncated ? (
              <p className="form-hint auto-slice-note">
                {t('transientSlice.truncated', {
                  shown: plan.slices.length,
                  total: plan.totalSlices,
                })}
              </p>
            ) : null}
            <p className="form-hint auto-slice-note">{t('transientSlice.hint')}</p>
          </>
        ) : (
          <p className="inline-warning">
            {t('transientSlice.noTransients')}
          </p>
        )}
      </div>
    </Modal>
  );
}
