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
  SlidersHorizontal,
  Square,
  Star,
  Tag,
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
import { ContextMenu } from './ContextMenu';
import { ExportLibraryDialog } from './ExportLibraryDialog';
import { LoopWaveform } from './LoopWaveform';
import type { DropdownMenuItem } from './DropdownMenu';

type PendingDelete =
  | { kind: 'source'; id: string }
  | { kind: 'loop'; id: string };

type ContextMenuState =
  | { kind: 'source'; id: string; x: number; y: number }
  | { kind: 'loop'; id: string; x: number; y: number };

interface SidebarProps {
  onEditLoopTags: (loopId: string) => void;
}

function parseFilterLimit(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const value = Number(trimmed.replace(',', '.'));
  return Number.isFinite(value) && value >= 0 ? value : null;
}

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
  onToggleFavorite: () => void;
  onStartRename: () => void;
  onRequestDelete: () => void;
  onContextMenu: (event: React.MouseEvent<HTMLDivElement>) => void;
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
  onToggleFavorite,
  onStartRename,
  onRequestDelete,
  onContextMenu,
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
  const favorite = loop.favorite === true;
  const tags = loop.tags ?? [];
  const bars =
    loopNativeBeats(loop, source) / quarterBeatsPerBar(timeSignature);
  const meta = `${formatNumber(bars, 2)} ${t('units.bars')} · ${formatBpm(source.bpm)} ${t('units.bpm')}`;
  const tagLabel = tags.length > 0 ? ` · ${tags.map((tag) => `#${tag}`).join(' ')}` : '';
  const title = `${loop.name} — ${formatNumber(bars, 2)} ${t('units.bars')} · ${formatNumber(
    loopRawDuration(loop),
    3,
  )} ${t('units.seconds')} · ${source.name}${tagLabel}`;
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
      onContextMenu={onContextMenu}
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
          className={clsx(
            'icon-button icon-button-small loop-favorite secondary-action',
            favorite && 'is-favorite',
          )}
          title={favorite ? t('sidebar.unfavorite') : t('sidebar.favorite')}
          aria-label={favorite ? t('sidebar.unfavorite') : t('sidebar.favorite')}
          aria-pressed={favorite}
          onClick={onToggleFavorite}
        >
          <Star size={14} fill={favorite ? 'currentColor' : 'none'} />
        </button>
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
      <div className="loop-card-details">
        <span className="loop-card-waveform">
          <LoopWaveform
            sourceId={loop.sourceId}
            start={loop.start}
            end={loop.end}
            width={120}
            height={20}
          />
        </span>
        {tags.length > 0 ? (
          <span className="loop-card-tags" title={tags.map((tag) => `#${tag}`).join(' ')}>
            {tags.slice(0, 2).map((tag) => (
              <span className="loop-tag" key={tag}>
                #{tag}
              </span>
            ))}
            {tags.length > 2 ? (
              <span className="loop-tag loop-tag-more">+{tags.length - 2}</span>
            ) : null}
          </span>
        ) : null}
      </div>
    </div>
  );
}

export function Sidebar({ onEditLoopTags }: SidebarProps) {
  const { t } = useI18n();
  const sources = useProjectStore((state) => state.sources);
  const loops = useProjectStore((state) => state.loops);
  const removeSource = useProjectStore((state) => state.removeSource);
  const removeLoop = useProjectStore((state) => state.removeLoop);
  const renameLoop = useProjectStore((state) => state.renameLoop);
  const setLoopFavorite = useProjectStore((state) => state.setLoopFavorite);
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
  const playingMode = useTransportStore((state) => state.playingMode);
  const auditionLoopId = useTransportStore((state) => state.auditionLoopId);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const [exportLibraryOpen, setExportLibraryOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [tagFilter, setTagFilter] = useState('');
  const [minBpmText, setMinBpmText] = useState('');
  const [maxBpmText, setMaxBpmText] = useState('');
  const [minBarsText, setMinBarsText] = useState('');
  const [maxBarsText, setMaxBarsText] = useState('');
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const filterShellRef = useRef<HTMLDivElement>(null);

  const query = search.trim().toLowerCase();
  const sourceById = useMemo(() => new Map(sources.map((source) => [source.id, source])), [sources]);
  const minBpm = parseFilterLimit(minBpmText);
  const maxBpm = parseFilterLimit(maxBpmText);
  const minBars = parseFilterLimit(minBarsText);
  const maxBars = parseFilterLimit(maxBarsText);
  const activeFilterCount =
    Number(favoritesOnly) +
    Number(tagFilter.length > 0) +
    Number(minBpm !== null) +
    Number(maxBpm !== null) +
    Number(minBars !== null) +
    Number(maxBars !== null);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const loop of loops) {
      for (const tag of new Set(loop.tags ?? [])) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [loops]);

  useEffect(() => {
    if (!filtersOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!filterShellRef.current?.contains(event.target as Node)) {
        setFiltersOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setFiltersOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [filtersOpen]);

  useEffect(() => {
    if (sidebarTab !== 'loops') {
      setFiltersOpen(false);
      setContextMenu(null);
    }
  }, [sidebarTab]);

  useEffect(() => {
    if (tagFilter && !allTags.some(([tag]) => tag === tagFilter)) {
      setTagFilter('');
    }
  }, [allTags, tagFilter]);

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
        const source = sourceById.get(loop.sourceId);
        if (!source) return false;
        if (favoritesOnly && loop.favorite !== true) return false;
        if (tagFilter && !(loop.tags ?? []).includes(tagFilter)) return false;
        if (minBpm !== null && source.bpm < minBpm) return false;
        if (maxBpm !== null && source.bpm > maxBpm) return false;
        const bars = loopNativeBeats(loop, source) / quarterBeatsPerBar(projectTimeSignature);
        if (minBars !== null && bars + 1e-6 < minBars) return false;
        if (maxBars !== null && bars - 1e-6 > maxBars) return false;
        if (!query) return true;
        return (
          loop.name.toLowerCase().includes(query) ||
          source.name.toLowerCase().includes(query) ||
          (loop.tags ?? []).some((tag) => tag.toLowerCase().includes(query))
        );
      }),
    [
      loops,
      query,
      sourceById,
      favoritesOnly,
      tagFilter,
      minBpm,
      maxBpm,
      minBars,
      maxBars,
      projectTimeSignature,
    ],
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

  const openContextMenu = (
    event: React.MouseEvent,
    kind: ContextMenuState['kind'],
    id: string,
  ) => {
    event.preventDefault();
    setContextMenu({ kind, id, x: event.clientX, y: event.clientY });
  };

  const clearFilters = () => {
    setFavoritesOnly(false);
    setTagFilter('');
    setMinBpmText('');
    setMaxBpmText('');
    setMinBarsText('');
    setMaxBarsText('');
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

  let contextItems: DropdownMenuItem[] | null = null;
  if (contextMenu?.kind === 'source') {
    const source = sources.find((item) => item.id === contextMenu.id);
    if (source) {
      contextItems = [
        {
          key: 'open',
          label: t('sidebar.openSource'),
          icon: <Music2 size={15} />,
          onSelect: () => activateSourceItem(source),
        },
        ...(missingSourceIds.includes(source.id)
          ? [
              {
                key: 'relink',
                label: t('sidebar.relinkSource'),
                icon: <RefreshCw size={15} />,
                onSelect: () => setRelinkDialogOpen(true),
              },
            ]
          : []),
        {
          key: 'delete',
          label: t('sidebar.deleteSource'),
          icon: <Trash2 size={15} />,
          danger: true,
          separatorBefore: true,
          onSelect: () => requestDeleteSource(source),
        },
      ];
    }
  } else if (contextMenu?.kind === 'loop') {
    const loop = loops.find((item) => item.id === contextMenu.id);
    const source = loop ? sourceById.get(loop.sourceId) : undefined;
    if (loop && source) {
      const isAuditioning = playingMode === 'audition' && auditionLoopId === loop.id;
      contextItems = [
        {
          key: 'open',
          label: t('sidebar.openLoop'),
          icon: <Music2 size={15} />,
          onSelect: () => activateLoopItem(loop, source),
        },
        {
          key: 'audition',
          label: isAuditioning ? t('sidebar.stopAudition') : t('sidebar.audition'),
          icon: isAuditioning ? <Square size={14} /> : <Play size={15} />,
          onSelect: () => audition(loop, source),
        },
        ...(view === 'arrange'
          ? [
              {
                key: 'add',
                label: t('sidebar.addAtPlayheadShort'),
                icon: <Plus size={15} />,
                onSelect: () => {
                  addLoopAtPlayhead(loop.id);
                },
              },
            ]
          : []),
        {
          key: 'favorite',
          label: loop.favorite ? t('sidebar.unfavorite') : t('sidebar.favorite'),
          icon: <Star size={15} />,
          active: loop.favorite === true,
          separatorBefore: true,
          onSelect: () => setLoopFavorite(loop.id, loop.favorite !== true),
        },
        {
          key: 'tags',
          label: t('sidebar.editTags'),
          icon: <Tag size={15} />,
          onSelect: () => onEditLoopTags(loop.id),
        },
        {
          key: 'rename',
          label: t('sidebar.renameLoop'),
          icon: <Pencil size={15} />,
          onSelect: () => startRename(loop),
        },
        {
          key: 'delete',
          label: t('sidebar.deleteLoop'),
          icon: <Trash2 size={15} />,
          danger: true,
          separatorBefore: true,
          onSelect: () => requestDeleteLoop(loop),
        },
      ];
    }
  }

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
    <aside className="sidebar" data-tour="library">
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
        {sidebarTab === 'loops' && loops.length > 0 ? (
          <div className="library-filter-shell" ref={filterShellRef}>
            <div className="library-filter-bar">
              <button
                type="button"
                className={clsx('chip chip-button library-filter-chip', favoritesOnly && 'is-active')}
                aria-pressed={favoritesOnly}
                onClick={() => setFavoritesOnly((value) => !value)}
              >
                <Star size={13} fill={favoritesOnly ? 'currentColor' : 'none'} />
                {t('sidebar.favoritesOnly')}
              </button>
              <button
                type="button"
                className={clsx('chip chip-button library-filter-chip', filtersOpen && 'is-active')}
                aria-haspopup="dialog"
                aria-expanded={filtersOpen}
                aria-label={t('sidebar.filtersAria')}
                onClick={() => setFiltersOpen((value) => !value)}
              >
                <SlidersHorizontal size={13} />
                {t('sidebar.filters')}
                {activeFilterCount > 0 ? (
                  <span className="filter-count">{activeFilterCount}</span>
                ) : null}
              </button>
            </div>
            {filtersOpen ? (
              <div
                className="popover library-filter-popover"
                role="dialog"
                aria-label={t('sidebar.filtersAria')}
              >
                <div className="library-filter-heading">
                  <strong>{t('sidebar.filters')}</strong>
                  <button
                    type="button"
                    className="text-button"
                    onClick={clearFilters}
                    disabled={activeFilterCount === 0}
                  >
                    {t('sidebar.clearFilters')}
                  </button>
                </div>
                <div className="filter-grid">
                  <label className="filter-field">
                    <span>{t('sidebar.bpmMin')}</span>
                    <input
                      type="number"
                      className="filter-input"
                      min={0}
                      max={300}
                      step={1}
                      inputMode="decimal"
                      value={minBpmText}
                      placeholder={t('sidebar.any')}
                      aria-label={t('sidebar.bpmMin')}
                      onChange={(event) => setMinBpmText(event.target.value)}
                    />
                  </label>
                  <label className="filter-field">
                    <span>{t('sidebar.bpmMax')}</span>
                    <input
                      type="number"
                      className="filter-input"
                      min={0}
                      max={300}
                      step={1}
                      inputMode="decimal"
                      value={maxBpmText}
                      placeholder={t('sidebar.any')}
                      aria-label={t('sidebar.bpmMax')}
                      onChange={(event) => setMaxBpmText(event.target.value)}
                    />
                  </label>
                  <label className="filter-field">
                    <span>{t('sidebar.barsMin')}</span>
                    <input
                      type="number"
                      className="filter-input"
                      min={0}
                      step={0.25}
                      inputMode="decimal"
                      value={minBarsText}
                      placeholder={t('sidebar.any')}
                      aria-label={t('sidebar.barsMin')}
                      onChange={(event) => setMinBarsText(event.target.value)}
                    />
                  </label>
                  <label className="filter-field">
                    <span>{t('sidebar.barsMax')}</span>
                    <input
                      type="number"
                      className="filter-input"
                      min={0}
                      step={0.25}
                      inputMode="decimal"
                      value={maxBarsText}
                      placeholder={t('sidebar.any')}
                      aria-label={t('sidebar.barsMax')}
                      onChange={(event) => setMaxBarsText(event.target.value)}
                    />
                  </label>
                  <label className="filter-field filter-field-wide">
                    <span>{t('sidebar.tagFilter')}</span>
                    <select
                      className="filter-select"
                      value={tagFilter}
                      aria-label={t('sidebar.tagFilter')}
                      onChange={(event) => setTagFilter(event.target.value)}
                    >
                      <option value="">{t('sidebar.allTags')}</option>
                      {allTags.map(([tag, count]) => (
                        <option key={tag} value={tag}>
                          {tag} ({count})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="library-filter-footer">
                  <span>
                    {t('sidebar.loopResults', {
                      shown: filteredLoops.length,
                      total: loops.length,
                    })}
                  </span>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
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
                onContextMenu={(event) => openContextMenu(event, 'source', source.id)}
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
          activeFilterCount > 0 ? (
            <div className="library-filter-empty">
              <p>{t('sidebar.noFilterResults')}</p>
              <button type="button" className="text-button" onClick={clearFilters}>
                {t('sidebar.clearFilters')}
              </button>
            </div>
          ) : (
            <p className="library-no-results">{t('sidebar.noSearchResults')}</p>
          )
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
                onToggleFavorite={() =>
                  setLoopFavorite(loop.id, loop.favorite !== true)
                }
                onStartRename={() => startRename(loop)}
                onRequestDelete={() => requestDeleteLoop(loop)}
                onContextMenu={(event) => openContextMenu(event, 'loop', loop.id)}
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
      {contextMenu && contextItems ? (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextItems}
          label={t('sidebar.actions')}
          onClose={() => setContextMenu(null)}
        />
      ) : null}
    </aside>
  );
}
