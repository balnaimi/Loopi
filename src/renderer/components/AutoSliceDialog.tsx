import { useLayoutEffect, useMemo, useState } from 'react';
import { Scissors } from 'lucide-react';
import { buildAutoSlicePlan, type AutoSliceCandidate } from '@shared/autoSlice';
import { formatClock, fileStem, makeId, uniqueName } from '@shared/util';
import type { Loop, Source, TimeSignature } from '@shared/types';
import { useI18n } from '@/i18n/I18nProvider';
import { useProjectStore } from '@/store/projectStore';
import { useToastStore } from '@/store/toastStore';
import { useUiStore } from '@/store/uiStore';
import { Modal } from './Modal';
import { SegmentedControl } from './SegmentedControl';

type BarsPerLoop = '1' | '2' | '4' | '8';

interface AutoSliceDialogProps {
  open: boolean;
  source: Source;
  timeSignature: TimeSignature;
  onClose: () => void;
}

const BARS_OPTIONS: BarsPerLoop[] = ['1', '2', '4', '8'];

export function AutoSliceDialog({
  open,
  source,
  timeSignature,
  onClose,
}: AutoSliceDialogProps) {
  const { t } = useI18n();
  const loops = useProjectStore((state) => state.loops);
  const [bars, setBars] = useState<BarsPerLoop>('1');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const plan = useMemo(
    () => buildAutoSlicePlan(source, Number(bars), undefined, timeSignature),
    [bars, source, timeSignature],
  );

  useLayoutEffect(() => {
    if (!open) return;
    setBars('1');
    setSelected(
      new Set(
        buildAutoSlicePlan(source, 1, undefined, timeSignature).candidates.map(
          (candidate) => candidate.index,
        ),
      ),
    );
  }, [open, source, timeSignature]);

  const changeBars = (next: BarsPerLoop) => {
    setBars(next);
    setSelected(
      new Set(
        buildAutoSlicePlan(source, Number(next), undefined, timeSignature).candidates.map(
          (candidate) => candidate.index,
        ),
      ),
    );
  };

  const selectedCount = plan.candidates.reduce(
    (count, candidate) => count + (selected.has(candidate.index) ? 1 : 0),
    0,
  );

  const candidateLabel = (candidate: AutoSliceCandidate) =>
    `${t('autoSlice.barsRange', { from: candidate.barStart, to: candidate.barEnd })} · ${formatClock(
      candidate.start,
    )} – ${formatClock(candidate.end)}`;

  const toggleCandidate = (index: number) => {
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

  const allSelected =
    plan.candidates.length > 0 && selectedCount === plan.candidates.length;

  const saveSelected = () => {
    const chosen = plan.candidates.filter((candidate) => selected.has(candidate.index));
    if (chosen.length === 0) return;
    const takenNames = new Set(loops.map((loop) => loop.name));
    const nameBase = fileStem(source.name);
    const additions: Loop[] = chosen.map((candidate) => {
      const baseName = t('autoSlice.loopName', {
        name: nameBase,
        from: candidate.barStart,
        to: candidate.barEnd,
      });
      const name = uniqueName(baseName, takenNames);
      takenNames.add(name);
      return {
        id: makeId('loop'),
        name,
        sourceId: source.id,
        start: candidate.start,
        end: candidate.end,
      };
    });
    useProjectStore.getState().addLoops(additions);
    const ui = useUiStore.getState();
    ui.setSidebarTab('loops');
    ui.setSearch('');
    useToastStore.getState().push({
      messageKey: 'autoSlice.saved',
      params: { count: additions.length },
      tone: 'success',
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      title={t('autoSlice.title')}
      onClose={onClose}
      size="lg"
      icon={<Scissors size={18} />}
      footer={
        <>
          <button type="button" className="button button-ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={saveSelected}
            disabled={selectedCount === 0}
          >
            <Scissors size={15} />
            {t('autoSlice.save', { count: selectedCount })}
          </button>
        </>
      }
    >
      <div className="auto-slice-dialog">
        <p className="modal-intro">{t('autoSlice.intro')}</p>

        <div className="form-row">
          <span className="form-label">{t('autoSlice.barsPerLoop')}</span>
          <SegmentedControl<BarsPerLoop>
            options={BARS_OPTIONS.map((value) => ({ value, label: value }))}
            value={bars}
            onChange={changeBars}
            ariaLabel={t('autoSlice.barsPerLoop')}
            className="auto-slice-bars"
          />
          <p className="form-hint">
            {t('autoSlice.startAt', {
              time: formatClock(Math.min(source.gridOffset, source.duration)),
            })}
          </p>
        </div>

        <div className="auto-slice-summary" aria-live="polite">
          <span>{t('autoSlice.found', { count: plan.fitCount })}</span>
          {plan.candidates.length > 0 ? (
            <span>{t('autoSlice.selected', { count: selectedCount })}</span>
          ) : null}
        </div>

        {plan.candidates.length === 0 ? (
          <p className="inline-warning">{t('autoSlice.noFit')}</p>
        ) : (
          <>
            <div className="auto-slice-list-head">
              <span className="form-label">{t('autoSlice.listLabel')}</span>
              <div className="auto-slice-list-actions">
                <button
                  type="button"
                  className="button button-ghost button-small"
                  disabled={allSelected}
                  onClick={() => setSelected(new Set(plan.candidates.map((candidate) => candidate.index)))}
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

            <div className="auto-slice-list" role="group" aria-label={t('autoSlice.listLabel')}>
              {plan.candidates.map((candidate) => (
                <label className="auto-slice-row" key={candidate.index}>
                  <input
                    type="checkbox"
                    checked={selected.has(candidate.index)}
                    onChange={() => toggleCandidate(candidate.index)}
                    aria-label={candidateLabel(candidate)}
                  />
                  <span className="auto-slice-main">
                    <span className="auto-slice-range">
                      {t('autoSlice.barsRange', {
                        from: candidate.barStart,
                        to: candidate.barEnd,
                      })}
                    </span>
                    <span className="auto-slice-time" dir="ltr">
                      {formatClock(candidate.start)} – {formatClock(candidate.end)}
                    </span>
                  </span>
                </label>
              ))}
            </div>

            {plan.truncated ? (
              <p className="form-hint auto-slice-note">
                {t('autoSlice.truncated', {
                  shown: plan.candidates.length,
                  total: plan.fitCount,
                })}
              </p>
            ) : null}
            {plan.remainderSeconds > 0 ? (
              <p className="form-hint auto-slice-note">
                {t('autoSlice.trailing', { time: formatClock(plan.remainderSeconds) })}
              </p>
            ) : null}
          </>
        )}
      </div>
    </Modal>
  );
}
