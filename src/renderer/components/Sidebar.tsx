import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  GripVertical,
  ListMusic,
  LoaderCircle,
  Music2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { loopNativeBeats, loopRawDuration } from '@audio/arrangement';
import { quarterBeatsPerBar } from '@shared/meter';
import { LOOP_DRAG_MIME } from '@shared/constants';
import type { Loop, Source, TimeSignature } from '@shared/types';
import { formatBpm, formatClock, formatNumber } from '@shared/util';
import { importAudioWithDialog } from '@/actions/importAudio';
import { selectLoopInLibrary, selectSourceInLibrary } from '@/actions/selection';
import { addLoopAtPlayhead } from '@/actions/arrangementActions';
import { useI18n } from '@/i18n/I18nProvider';
import { useProjectStore } from '@/store/projectStore';
import { useTransportStore } from '@/store/transportStore';
import { useUiStore, type SidebarTab } from '@/store/uiStore';
import { ConfirmDialog } from './ConfirmDialog';
import { ExportLibraryDialog } from './ExportLibraryDialog';

type PendingDelete =
  | { kind: 'source'; id: string }
  | { kind: 'loop'; id: string };

interface LoopCardProps {
  loop: Loop;
  source: Source;
  timeSignature: TimeSignature;
  selected: boolean;
  canArrange: boolean;
  isDragging: boolean;
  onOpen: () => void;
  onAudition: () => void;
  onAdd: () => void;
  onStartRename: () => void;
  onRequestDelete: () => void;
  onDragStart: (event: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
  isRenaming: boolean;
  renameValue: string;
  onRenameValue: (value: string) => void;
  onRenameCommit: () => void;
  onRenameCancel: () => void;
}

function LoopCard({
  loop,
  source,
  timeSignature,
  selected,
  canArrange,
  isDragging,
  onOpen,
  onAudition,
  onAdd,
  onStartRename,
  onRequestDelete,
  onDragStart,
  onDragEnd,
  isRenaming,
  renameValue,
  onRenameValue,
  onRenameCommit,
  onRenameCancel,
}: LoopCardProps) {
  const { t } = useI18n();
  const playingMode = useTransportStore((state) => state.playingMode);
  const auditionLoopId = useTransportStore((state) => state.auditionLoopId);
  const isAuditioning = playingMode === 'audition' && auditionLoopId === loop.id;
  const bars =
    loopNativeBeats(loop, source) / quarterBeatsPerBar(timeSignature);
  const meta = `${formatNumber(bars, 2)} ${t('units.bars')} · ${formatBpm(source.bpm)} ${t('units.bpm')}`;
  const title = `${loop.name} — ${formatNumber(bars, 2)} ${t('units.bars')} · ${formatNumber(
    loopRawDuration(loop),
    3,
  )} ${t('units.seconds')} · ${source.name}`;
  const renameCancelled = useRef(false);

  useEffect(() => {
    if (isRenaming) {
      renameCancelled.current = false;
    }
  }, [isRenaming]);

  return (
    <div
      className={clsx(
        'library-card loop-card',
        selected && 'is-selected',
        isDragging && 'is-dragging',
      )}
      draggable={canArrange && !isRenaming}
      onDragStart={(event) => {
        if (isRenaming) {
          event.preventDefault();
          return;
        }
        onDragStart(event);
      }}
      onDragEnd={onDragEnd}
    >
      <span className="drag-grip" aria-hidden="true">
        <GripVertical size={14} />
      </span>
      {isRenaming ? (
        <div className="library-card-main library-card-main-edit">
          <input
            className="inline-rename"
            value={renameValue}
            aria-label={t('sidebar.renameLoop')}
            placeholder={t('sidebar.loopNamePlaceholder')}
            maxLength={80}
            autoFocus
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => onRenameValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                renameCancelled.current = false;
                onRenameCommit();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                renameCancelled.current = true;
                onRenameCancel();
              }
            }}
            onBlur={() => {
              if (!renameCancelled.current) {
                onRenameCommit();
              }
            }}
            spellCheck={false}
            autoComplete="off"
          />
          <span className="library-card-meta">{meta}</span>
        </div>
      ) : (
        <button
          type="button"
          className="library-card-main"
          title={`${title} — ${t('sidebar.openLoopHint')}`}
          onClick={onOpen}
        >
          <span className="library-card-title" dir="auto">
            {loop.name}
          </span>
          <span className="library-card-meta">{meta}</span>
        </button>
      )}
      <div className="library-card-actions">
        <button
          type="button"
          className={clsx('icon-button icon-button-small', isAuditioning && 'is-active')}
          title={isAuditioning ? t('sidebar.stopAudition') : t('sidebar.audition')}
          aria-label={isAuditioning ? t('sidebar.stopAudition') : t('sidebar.audition')}
          aria-pressed={isAuditioning}
          onClick={onAudition}
        >
          {isAuditioning ? <Square size={13} /> : <Play size={14} />}
        </button>
        {canArrange ? (
          <button
            type="button"
            className="icon-button icon-button-small"
            title={t('sidebar.addAtPlayhead')}
            aria-label={t('sidebar.addAtPlayhead')}
            onClick={onAdd}
          >
            <Plus size={15} />
          </button>
        ) : null}
        <button
          type="button"
          className="icon-button icon-button-small secondary-action"
          title={t('sidebar.renameLoop')}
          aria-label={t('sidebar.renameLoop')}
          onClick={onStartRename}
        >
          <Pencil size={13} />
        </button>
        <button
          type="button"
          className="icon-button icon-button-small secondary-action"
          title={t('sidebar.deleteLoop')}
          aria-label={t('sidebar.deleteLoop')}
          onClick={onRequestDelete}
        >
          <Trash2 size={13} />
        </button>
      </div>
    </div>
  );
}

export function Sidebar() {
  const { t } = useI18n();
  const sources = useProjectStore((state) => state.sources);
  const loops = useProjectStore((state) => state.loops);
  const removeSource = useProjectStore((state) => state.removeSource);
  const removeLoop = useProjectStore((state) => state.removeLoop);
  const renameLoop = useProjectStore((state) => state.renameLoop);
  const clips = useProjectStore((state) => state.clips);
  const sidebarTab = useUiStore((state) => state.sidebarTab);
  const setSidebarTab = useUiStore((state) => state.setSidebarTab);
  const search = useUiStore((state) => state.search);
  const setSearch = useUiStore((state) => state.setSearch);
  const selectedSourceId = useUiStore((state) => state.selectedSourceId);
  const selectedLoopId = useUiStore((state) => state.selectedLoopId);
  const view = useUiStore((state) => state.view);
  const importing = useUiStore((state) => state.importing);
  const metronome = useUiStore((state) => state.metronome);
  const missingSourceIds = useUiStore((state) => state.missingSourceIds);
  const projectTimeSignature = useProjectStore((state) => state.timeSignature);
  const projectSwing = useProjectStore((state) => state.swing);
  const setRelinkDialogOpen = useUiStore((state) => state.setRelinkDialogOpen);
  const setView = useUiStore((state) => state.setView);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const [exportLibraryOpen, setExportLibraryOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const query = search.trim().toLowerCase();
  const sourceById = useMemo(() => new Map(sources.map((source) => [source.id, source])), [sources]);

  const filteredSources = useMemo(
    () =>
      sources.filter((source) => {
        if (!query) return true;
        return source.name.toLowerCase().includes(query) || source.key.toLowerCase().includes(query);
      }),
    [sources, query],
  );

  const filteredLoops = useMemo(
    () =>
      loops.filter((loop) => {
        if (!query) return true;
        const source = sourceById.get(loop.sourceId);
        return (
          loop.name.toLowerCase().includes(query) ||
          (source?.name.toLowerCase().includes(query) ?? false)
        );
      }),
    [loops, query, sourceById],
  );

  const activateSourceItem = (source: Source) => {
    selectSourceInLibrary(source);
  };

  const activateLoopItem = (loop: Loop, source: Source) => {
    selectLoopInLibrary(loop, source);
  };

  const audition = (loop: Loop, source: Source) => {
    void useTransportStore.getState().auditionLoop({
      loopId: loop.id,
      sourceId: source.id,
      sourceBpm: source.bpm,
      gridOffset: source.gridOffset,
      start: loop.start,
      end: loop.end,
      metronome,
      timeSignature: projectTimeSignature,
      swing: projectSwing,
    });
  };

  const startRename = (loop: Loop) => {
    setRenamingId(loop.id);
    setRenameValue(loop.name);
  };

  const commitRename = (loop: Loop) => {
    const trimmed = renameValue.trim();
    if (trimmed && trimmed !== loop.name) {
      renameLoop(loop.id, trimmed);
    }
    setRenamingId(null);
    setRenameValue('');
  };

  const cancelRename = () => {
    setRenamingId(null);
    setRenameValue('');
  };

  const requestDeleteSource = (source: Source) => {
    setPendingDelete({ kind: 'source', id: source.id });
  };

  const requestDeleteLoop = (loop: Loop) => {
    const used = clips.filter((clip) => clip.loopId === loop.id).length;
    if (used > 0) {
      setPendingDelete({ kind: 'loop', id: loop.id });
    } else {
      removeLoop(loop.id);
      if (selectedLoopId === loop.id) {
        useUiStore.getState().clearLoopSelection();
      }
    }
  };

  const pendingSource = pendingDelete?.kind === 'source' ? sources.find((source) => source.id === pendingDelete.id) : undefined;
  const pendingLoop = pendingDelete?.kind === 'loop' ? loops.find((loop) => loop.id === pendingDelete.id) : undefined;
  const pendingSourceLoops = pendingSource
    ? loops.filter((loop) => loop.sourceId === pendingSource.id)
    : [];
  const pendingSourceLoopIds = new Set(pendingSourceLoops.map((loop) => loop.id));
  const pendingSourceClips = pendingSource
    ? clips.filter((clip) => pendingSourceLoopIds.has(clip.loopId))
    : [];
  const pendingLoopClips = pendingLoop ? clips.filter((clip) => clip.loopId === pendingLoop.id) : [];

  const confirmDelete = () => {
    if (pendingDelete?.kind === 'source') {
      removeSource(pendingDelete.id);
    } else if (pendingDelete?.kind === 'loop') {
      removeLoop(pendingDelete.id);
    }
    setPendingDelete(null);
  };

  const tabs: Array<{ key: SidebarTab; label: string; count: number }> = [
    { key: 'sources', label: t('sidebar.sources'), count: sources.length },
    { key: 'loops', label: t('sidebar.loops'), count: loops.length },
  ];

  const importButton = (
    <button
      type="button"
      className="button button-secondary sidebar-import"
      onClick={() => {
        void importAudioWithDialog();
      }}
      disabled={importing !== null}
    >
      {importing ? <LoaderCircle size={15} className="spin" /> : <Upload size={15} />}
      {importing
        ? t('import.progress', { done: importing.done, total: importing.total })
        : t('sidebar.import')}
    </button>
  );

  const exportLibraryButton = (
    <button
      type="button"
      className="button button-secondary sidebar-import"
      onClick={() => setExportLibraryOpen(true)}
      disabled={loops.length === 0}
    >
      <Download size={15} />
      {t('sidebar.exportLibrary')}
    </button>
  );

  const switchToLoopLab = () => {
    useTransportStore.getState().stopAll();
    setView('loop');
    setSidebarTab('sources');
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-tabs" role="tablist" aria-label={t('sidebar.tabsLabel')}>
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={sidebarTab === tab.key}
            className={clsx('sidebar-tab', sidebarTab === tab.key && 'is-active')}
            onClick={() => setSidebarTab(tab.key)}
          >
            <span>{tab.label}</span>
            <span className="tab-count">{tab.count}</span>
          </button>
        ))}
      </div>

      <div className="sidebar-tools">
        {sidebarTab === 'sources' && sources.length > 0 ? importButton : null}
        {sidebarTab === 'loops' && loops.length > 0 ? exportLibraryButton : null}
        <div className="search-field">
          <Search size={15} className="search-icon" aria-hidden="true" />
          <input
            type="text"
            value={search}
            dir="auto"
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('sidebar.searchPlaceholder')}
            aria-label={t('sidebar.searchAria')}
            spellCheck={false}
            autoComplete="off"
          />
          {search ? (
            <button
              type="button"
              className="search-clear"
              aria-label={t('sidebar.clearSearch')}
              title={t('sidebar.clearSearch')}
              onClick={() => setSearch('')}
            >
              <X size={14} />
            </button>
          ) : null}
        </div>
      </div>

      <div className="sidebar-list">
        {sidebarTab === 'sources' ? (
          sources.length === 0 ? (
            <div className="library-empty">
              <span className="library-empty-icon">
                <Music2 size={22} />
              </span>
              <h3>{t('sidebar.sourcesEmptyTitle')}</h3>
              <p>{t('sidebar.sourcesEmptyBody')}</p>
              <button
                type="button"
                className="button button-primary"
                onClick={() => {
                  void importAudioWithDialog();
                }}
                disabled={importing !== null}
              >
                {importing ? <LoaderCircle size={15} className="spin" /> : <Upload size={15} />}
                {importing ? t('import.importing') : t('sidebar.import')}
              </button>
            </div>
          ) : filteredSources.length === 0 ? (
            <p className="library-no-results">{t('sidebar.noSearchResults')}</p>
          ) : (
            filteredSources.map((source) => (
              <div
                key={source.id}
                className={clsx(
                  'library-card source-card',
                  source.id === selectedSourceId && 'is-selected',
                  missingSourceIds.includes(source.id) && 'is-missing',
                )}
              >
                <button
                  type="button"
                  className="library-card-main"
                  title={`${source.name} — ${t('sidebar.openSourceHint')}`}
                  onClick={() => activateSourceItem(source)}
                >
                  <span className="library-card-title" dir="auto">
                    {source.name}
                  </span>
                  <span className="library-card-meta">
                    {formatClock(source.duration, false)} · {formatBpm(source.bpm)} {t('units.bpm')}
                    {source.key ? ` · ${source.key}` : ''}
                  </span>
                  {missingSourceIds.includes(source.id) ? (
                    <span className="source-missing-badge">
                      {t('sidebar.sourceMissing')}
                    </span>
                  ) : null}
                </button>
                <div className="library-card-actions">
                  {missingSourceIds.includes(source.id) ? (
                    <button
                      type="button"
                      className="icon-button icon-button-small secondary-action"
                      title={t('sidebar.relinkSource')}
                      aria-label={t('sidebar.relinkSource')}
                      onClick={() => setRelinkDialogOpen(true)}
                    >
                      <RefreshCw size={13} />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="icon-button icon-button-small secondary-action"
                    title={t('sidebar.deleteSource')}
                    aria-label={t('sidebar.deleteSource')}
                    onClick={() => requestDeleteSource(source)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))
          )
        ) : loops.length === 0 ? (
          <div className="library-empty">
            <span className="library-empty-icon">
              <ListMusic size={22} />
            </span>
            <h3>{t('sidebar.loopsEmptyTitle')}</h3>
            <p>{t('sidebar.loopsEmptyBody')}</p>
            {view === 'arrange' ? (
              <button type="button" className="button button-secondary" onClick={switchToLoopLab}>
                {t('view.loop')}
              </button>
            ) : null}
          </div>
        ) : filteredLoops.length === 0 ? (
          <p className="library-no-results">{t('sidebar.noSearchResults')}</p>
        ) : (
          filteredLoops.map((loop) => {
            const source = sourceById.get(loop.sourceId);
            if (!source) return null;
            return (
              <LoopCard
                key={loop.id}
                loop={loop}
                source={source}
                timeSignature={projectTimeSignature}
                selected={loop.id === selectedLoopId}
                canArrange={view === 'arrange'}
                isDragging={draggingId === loop.id}
                onOpen={() => activateLoopItem(loop, source)}
                onAudition={() => audition(loop, source)}
                onAdd={() => addLoopAtPlayhead(loop.id)}
                onStartRename={() => startRename(loop)}
                onRequestDelete={() => requestDeleteLoop(loop)}
                onDragStart={(event) => {
                  event.dataTransfer.setData(LOOP_DRAG_MIME, loop.id);
                  event.dataTransfer.effectAllowed = 'copy';
                  setDraggingId(loop.id);
                }}
                onDragEnd={() => setDraggingId(null)}
                isRenaming={renamingId === loop.id}
                renameValue={renameValue}
                onRenameValue={setRenameValue}
                onRenameCommit={() => commitRename(loop)}
                onRenameCancel={cancelRename}
              />
            );
          })
        )}
      </div>

      {sidebarTab === 'loops' && view === 'arrange' && loops.length > 0 ? (
        <div className="sidebar-tip">
          <GripVertical size={14} aria-hidden="true" />
          <span>{t('sidebar.loopDragHint')}</span>
        </div>
      ) : null}

      <ConfirmDialog
        open={pendingSource !== undefined || pendingLoop !== undefined}
        titleKey={
          pendingDelete?.kind === 'source' ? 'confirm.deleteSourceTitle' : 'confirm.deleteLoopTitle'
        }
        messageKey={
          pendingDelete?.kind === 'source' ? 'confirm.deleteSourceMessage' : 'confirm.deleteLoopMessage'
        }
        params={
          pendingDelete?.kind === 'source'
            ? {
                name: pendingSource?.name ?? '',
                loops: pendingSourceLoops.length,
                clips: pendingSourceClips.length,
              }
            : { count: pendingLoopClips.length }
        }
        onConfirm={confirmDelete}
        onClose={() => setPendingDelete(null)}
      />

      <ExportLibraryDialog
        open={exportLibraryOpen}
        onClose={() => setExportLibraryOpen(false)}
      />
    </aside>
  );
}
