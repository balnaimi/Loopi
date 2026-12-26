import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import {
  Download,
  Layers3,
  LoaderCircle,
  Metronome,
  MousePointerClick,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import clsx from 'clsx';
import { ClipInspector } from './ClipInspector';
import { ClipWaveform } from './ClipWaveform';
import { ConfirmDialog } from './ConfirmDialog';
import { ExportSongDialog } from './ExportSongDialog';
import { SegmentedControl } from './SegmentedControl';
import {
  buildArrangementIndex,
  clipDurationSeconds,
  loopProjectDuration,
  songEndBeats,
} from '@audio/arrangement';
import {
  LOOP_DRAG_MIME,
  MAX_TIMELINE_ZOOM,
  MAX_TRACKS,
  MIN_TIMELINE_ZOOM,
} from '@shared/constants';
import { snapToBeatOrBar } from '@shared/grid';
import type { Clip, ProjectData, SnapMode, Track } from '@shared/types';
import { clamp, formatClock, formatNumber } from '@shared/util';
import { dropLoopAt } from '@/actions/arrangementActions';
import { stopPlayback, toggleMetronome, toggleSongPlayback } from '@/actions/playback';
import { useI18n } from '@/i18n/I18nProvider';
import { useProjectStore } from '@/store/projectStore';
import { useTransportStore } from '@/store/transportStore';
import { useUiStore } from '@/store/uiStore';
import {
  panDistanceFromWheel,
  shouldPanWithWheel,
  zoomFromWheel,
} from '@/utils/wheelZoom';

const LANE_HEIGHT = 52;
const RULER_HEIGHT = 28;
const CLIP_HEIGHT = 36;
const CLIP_TOP = (LANE_HEIGHT - CLIP_HEIGHT) / 2;

function laneGridStyle(barWidth: number, beatWidth: number): CSSProperties {
  return {
    backgroundImage: [
      `repeating-linear-gradient(to right, rgba(255,255,255,0.07) 0, rgba(255,255,255,0.07) 1px, transparent 1px, transparent ${barWidth}px)`,
      `repeating-linear-gradient(to right, rgba(255,255,255,0.035) 0, rgba(255,255,255,0.035) 1px, transparent 1px, transparent ${beatWidth}px)`,
    ].join(', '),
  };
}

function rulerGridStyle(barWidth: number): CSSProperties {
  return {
    backgroundImage:
      `repeating-linear-gradient(to right, rgba(255,255,255,0.13) 0, rgba(255,255,255,0.13) 1px, transparent 1px, transparent ${barWidth}px)`,
  };
}

function SongClock({ bpm }: { bpm: number }) {
  const { t } = useI18n();
  const position = useTransportStore((state) => state.songPosition);
  const bar = Math.floor((position * bpm) / 60 / 4) + 1;
  return (
    <div className="song-clock">
      <span className="song-clock-time" dir="ltr">
        {formatClock(position)}
      </span>
      <span className="song-clock-bar">{t('arrangement.barLabel', { number: bar })}</span>
    </div>
  );
}

function TimelinePlayhead({
  bpm,
  zoom,
  scrollRef,
  viewWidth,
  contentWidth,
}: {
  bpm: number;
  zoom: number;
  scrollRef: RefObject<HTMLDivElement | null>;
  viewWidth: number;
  contentWidth: number;
}) {
  const position = useTransportStore((state) => state.songPosition);
  const playing = useTransportStore((state) => state.playingMode === 'song');
  const left = clamp(position * (zoom * bpm) / 60, 0, contentWidth);

  useEffect(() => {
    if (!playing) return;
    const element = scrollRef.current;
    if (!element || viewWidth <= 0) return;
    const margin = 90;
    if (left > element.scrollLeft + viewWidth - margin) {
      element.scrollLeft = Math.max(0, left - viewWidth * 0.3);
    } else if (left < element.scrollLeft + 16) {
      element.scrollLeft = Math.max(0, left - 24);
    }
  }, [left, playing, scrollRef, viewWidth]);

  return (
    <div className="timeline-playhead" style={{ transform: `translateX(${left}px)` }} aria-hidden="true">
      <span className="timeline-playhead-cap" />
    </div>
  );
}

interface TrackHeaderProps {
  track: Track;
  index: number;
  selected: boolean;
  canDelete: boolean;
  onSelect: () => void;
  onRename: (name: string) => void;
  onToggleMute: () => void;
  onToggleSolo: () => void;
  onVolume: (volume: number) => void;
  onRequestDelete: () => void;
}

function TrackHeader({
  track,
  index,
  selected,
  canDelete,
  onSelect,
  onRename,
  onToggleMute,
  onToggleSolo,
  onVolume,
  onRequestDelete,
}: TrackHeaderProps) {
  const { t } = useI18n();
  return (
    <div
      className={clsx('track-header', selected && 'is-selected', track.muted && 'is-muted')}
      style={{ '--track-color': track.color } as CSSProperties}
      onPointerDown={onSelect}
      data-track-id={track.id}
    >
      <div className="track-header-top">
        <span className="track-color-dot" aria-hidden="true" />
        <input
          className="track-name-input"
          value={track.name}
          placeholder={t('arrangement.trackDefault', { number: index + 1 })}
          aria-label={t('track.nameAria')}
          title={t('track.nameAria')}
          maxLength={40}
          dir="auto"
          onChange={(event) => onRename(event.target.value)}
          onFocus={onSelect}
          spellCheck={false}
          autoComplete="off"
        />
        <button
          type="button"
          className="icon-button icon-button-small track-delete"
          disabled={!canDelete}
          title={canDelete ? t('track.delete') : t('arrangement.lastTrack')}
          aria-label={t('track.delete')}
          onClick={(event) => {
            event.stopPropagation();
            onRequestDelete();
          }}
        >
          <Trash2 size={13} />
        </button>
      </div>
      <div className="track-header-bottom">
        <button
          type="button"
          className={clsx('track-toggle', track.muted && 'is-active is-mute')}
          aria-pressed={track.muted}
          aria-label={t('track.mute')}
          title={t('track.mute')}
          onClick={onToggleMute}
        >
          M
        </button>
        <button
          type="button"
          className={clsx('track-toggle', track.solo && 'is-active is-solo')}
          aria-pressed={track.solo}
          aria-label={t('track.solo')}
          title={t('track.solo')}
          onClick={onToggleSolo}
        >
          S
        </button>
        <input
          type="range"
          className="track-volume"
          min={0}
          max={1.5}
          step={0.01}
          value={track.volume}
          aria-label={t('track.volume')}
          title={`${t('track.volume')} · ${Math.round(track.volume * 100)}%`}
          onChange={(event) => onVolume(Number(event.target.value))}
        />
      </div>
    </div>
  );
}

interface ClipDragState {
  pointerId: number;
  clipId: string;
  mode: 'move' | 'resize';
  startClientX: number;
  startClientY: number;
  originalStartBeat: number;
  originalTrackId: string;
  loopBeatLength: number;
  moved: boolean;
}

interface DropPreview {
  trackIndex: number;
  startBeat: number;
}

export function Arrangement() {
  const { t } = useI18n();
  const tracks = useProjectStore((state) => state.tracks);
  const loops = useProjectStore((state) => state.loops);
  const sources = useProjectStore((state) => state.sources);
  const clips = useProjectStore((state) => state.clips);
  const bpm = useProjectStore((state) => state.bpm);
  const syncToTempo = useProjectStore((state) => state.syncToTempo);
  const setSyncToTempo = useProjectStore((state) => state.setSyncToTempo);
  const addTrack = useProjectStore((state) => state.addTrack);
  const removeTrack = useProjectStore((state) => state.removeTrack);
  const updateTrack = useProjectStore((state) => state.updateTrack);
  const updateClip = useProjectStore((state) => state.updateClip);
  const snap = useUiStore((state) => state.snap);
  const setSnap = useUiStore((state) => state.setSnap);
  const timelineZoom = useUiStore((state) => state.timelineZoom);
  const setTimelineZoom = useUiStore((state) => state.setTimelineZoom);
  const selectedTrackId = useUiStore((state) => state.selectedTrackId);
  const selectedClipId = useUiStore((state) => state.selectedClipId);
  const setSelectedTrack = useUiStore((state) => state.setSelectedTrack);
  const setSelectedClip = useUiStore((state) => state.setSelectedClip);
  const metronome = useUiStore((state) => state.metronome);
  const playingMode = useTransportStore((state) => state.playingMode);
  const preparingSong = useTransportStore((state) => state.preparingSong);
  const [viewWidth, setViewWidth] = useState(0);
  const [dropPreview, setDropPreview] = useState<DropPreview | null>(null);
  const [pendingTrackDelete, setPendingTrackDelete] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const lanesRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<ClipDragState | null>(null);
  const rulerDragRef = useRef<{ pointerId: number } | null>(null);
  const prevZoomRef = useRef(timelineZoom);
  const pendingWheelZoomRef = useRef<{ beat: number; pointerX: number } | null>(null);

  const projectData = useMemo<ProjectData>(
    () => ({
      name: '',
      bpm,
      syncToTempo,
      sources,
      loops,
      tracks,
      clips,
    }),
    [bpm, syncToTempo, sources, loops, tracks, clips],
  );
  const index = useMemo(() => buildArrangementIndex(projectData), [projectData]);
  const songEnd = useMemo(() => songEndBeats(projectData), [projectData]);
  const songEndBars = Math.ceil(songEnd / 4);
  const barWidth = timelineZoom * 4;
  const beatWidth = timelineZoom;
  const barGrid = laneGridStyle(barWidth, beatWidth);
  const rulerGrid = rulerGridStyle(barWidth);
  const pxPerSec = (timelineZoom * bpm) / 60;
  const contentWidth = useMemo(() => {
    if (viewWidth <= 0) return 0;
    if (clips.length === 0) return viewWidth;
    return Math.max(viewWidth, (songEndBars + 4) * barWidth);
  }, [barWidth, clips.length, songEndBars, viewWidth]);
  const timelineHeight = RULER_HEIGHT + tracks.length * LANE_HEIGHT;
  const labelEvery = barWidth >= 72 ? 1 : barWidth >= 44 ? 2 : barWidth >= 24 ? 4 : 8;
  const rulerBars = useMemo(() => {
    const result: number[] = [];
    for (let bar = 0; bar * barWidth < contentWidth - 24; bar += labelEvery) {
      result.push(bar);
    }
    return result;
  }, [barWidth, contentWidth, labelEvery]);

  const pendingTrack = pendingTrackDelete
    ? tracks.find((track) => track.id === pendingTrackDelete)
    : undefined;
  const pendingTrackIndex = pendingTrack ? tracks.findIndex((track) => track.id === pendingTrack.id) : -1;
  const pendingTrackClips = pendingTrack ? clips.filter((clip) => clip.trackId === pendingTrack.id).length : 0;

  const trackDisplayName = (track: Track, trackIndex: number) =>
    track.name || t('arrangement.trackDefault', { number: trackIndex + 1 });

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const measure = () => setViewWidth(Math.max(1, element.clientWidth));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element || viewWidth <= 0) return;
    const previousZoom = prevZoomRef.current;
    if (previousZoom !== timelineZoom) {
      const pendingWheelZoom = pendingWheelZoomRef.current;
      const targetScroll = pendingWheelZoom
        ? pendingWheelZoom.beat * timelineZoom - pendingWheelZoom.pointerX
        : ((element.scrollLeft + viewWidth / 2) / previousZoom) * timelineZoom - viewWidth / 2;
      pendingWheelZoomRef.current = null;
      const maxScroll = Math.max(0, contentWidth - viewWidth);
      element.scrollLeft = clamp(targetScroll, 0, maxScroll);
    }
    prevZoomRef.current = timelineZoom;
  }, [contentWidth, timelineZoom, viewWidth]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const handleWheel = (event: WheelEvent) => {
      if (shouldPanWithWheel(event)) {
        event.preventDefault();
        if (element.scrollWidth > element.clientWidth + 1) {
          element.scrollLeft += panDistanceFromWheel(event);
        }
        return;
      }

      event.preventDefault();
      const currentZoom = useUiStore.getState().timelineZoom;
      const nextZoom = zoomFromWheel(
        currentZoom,
        event.deltaY,
        MIN_TIMELINE_ZOOM,
        MAX_TIMELINE_ZOOM,
      );
      if (Math.abs(nextZoom - currentZoom) < 1e-6) return;

      const rect = element.getBoundingClientRect();
      const pointerX = clamp(event.clientX - rect.left, 0, element.clientWidth);
      const beat = (element.scrollLeft + pointerX) / currentZoom;
      pendingWheelZoomRef.current = { beat, pointerX };
      useUiStore.getState().setTimelineZoom(nextZoom);
    };
    element.addEventListener('wheel', handleWheel, { passive: false });
    return () => element.removeEventListener('wheel', handleWheel);
  }, []);

  useEffect(() => {
    const clearDrop = () => setDropPreview(null);
    window.addEventListener('dragend', clearDrop);
    window.addEventListener('drop', clearDrop);
    return () => {
      window.removeEventListener('dragend', clearDrop);
      window.removeEventListener('drop', clearDrop);
    };
  }, []);

  const beatFromClientX = useCallback(
    (clientX: number): number => {
      const element = scrollRef.current;
      if (!element) return 0;
      const rect = element.getBoundingClientRect();
      return Math.max(0, (clientX - rect.left + element.scrollLeft) / timelineZoom);
    },
    [timelineZoom],
  );

  const seekFromClientX = (clientX: number) => {
    const beat = snapToBeatOrBar(beatFromClientX(clientX), snap);
    useTransportStore.getState().seekSong((beat * 60) / bpm);
  };

  const handleRulerPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    rulerDragRef.current = { pointerId: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
    seekFromClientX(event.clientX);
  };

  const handleRulerPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (rulerDragRef.current?.pointerId !== event.pointerId) return;
    seekFromClientX(event.clientX);
  };

  const handleRulerPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (rulerDragRef.current?.pointerId !== event.pointerId) return;
    rulerDragRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture may already have been released.
    }
  };

  const handleLanePointerDown = (event: ReactPointerEvent<HTMLDivElement>, trackId: string) => {
    if (event.button !== 0) return;
    setSelectedTrack(trackId);
    setSelectedClip(null);
    seekFromClientX(event.clientX);
  };

  const handleClipPointerDown = (event: ReactPointerEvent<HTMLDivElement>, clip: Clip) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    const loop = index.loopById.get(clip.loopId);
    const source = loop ? index.sourceById.get(loop.sourceId) : undefined;
    if (!loop || !source) return;
    const loopBeatLength = (loopProjectDuration(loop, source, bpm, syncToTempo) * bpm) / 60;
    if (!Number.isFinite(loopBeatLength) || loopBeatLength <= 0) return;
    const wantsResize = (event.target as HTMLElement).closest('[data-clip-resize]') !== null;
    setSelectedClip(clip.id);
    setSelectedTrack(clip.trackId);
    dragRef.current = {
      pointerId: event.pointerId,
      clipId: clip.id,
      mode: wantsResize ? 'resize' : 'move',
      startClientX: event.clientX,
      startClientY: event.clientY,
      originalStartBeat: clip.startBeats,
      originalTrackId: clip.trackId,
      loopBeatLength,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleClipPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.moved) {
      const dx = event.clientX - drag.startClientX;
      const dy = event.clientY - drag.startClientY;
      if (Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
      drag.moved = true;
      stopPlayback();
    }
    event.preventDefault();
    if (drag.mode === 'move') {
      const rawStart = drag.originalStartBeat + (event.clientX - drag.startClientX) / timelineZoom;
      const nextStart = Math.max(0, snapToBeatOrBar(rawStart, snap));
      const lanesElement = lanesRef.current;
      if (!lanesElement) return;
      const lanesRect = lanesElement.getBoundingClientRect();
      const trackIndex = clamp(
        Math.floor((event.clientY - lanesRect.top) / LANE_HEIGHT),
        0,
        tracks.length - 1,
      );
      const nextTrack = tracks[trackIndex];
      if (nextTrack) {
        updateClip(drag.clipId, { startBeats: nextStart, trackId: nextTrack.id });
      }
    } else {
      const rawEnd = beatFromClientX(event.clientX);
      const endBeat = snapToBeatOrBar(rawEnd, snap);
      const repeats = clamp(
        Math.round((endBeat - drag.originalStartBeat) / drag.loopBeatLength),
        1,
        999,
      );
      updateClip(drag.clipId, { repeats });
    }
  };

  const handleClipPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture may already have been released.
    }
  };

  const handleTimelineDragOver = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!Array.from(event.dataTransfer.types).includes(LOOP_DRAG_MIME)) return;
    const lanesElement = lanesRef.current;
    if (!lanesElement) return;
    const lanesRect = lanesElement.getBoundingClientRect();
    if (event.clientY < lanesRect.top || event.clientY > lanesRect.bottom) {
      if (dropPreview) setDropPreview(null);
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    const trackIndex = clamp(
      Math.floor((event.clientY - lanesRect.top) / LANE_HEIGHT),
      0,
      tracks.length - 1,
    );
    const startBeat = snapToBeatOrBar(beatFromClientX(event.clientX), snap);
    setDropPreview((previous) =>
      previous && previous.trackIndex === trackIndex && previous.startBeat === startBeat
        ? previous
        : { trackIndex, startBeat },
    );
  };

  const handleTimelineDragLeave = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setDropPreview(null);
    }
  };

  const handleTimelineDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!Array.from(event.dataTransfer.types).includes(LOOP_DRAG_MIME)) return;
    const lanesElement = lanesRef.current;
    if (!lanesElement) return;
    const lanesRect = lanesElement.getBoundingClientRect();
    if (event.clientY >= lanesRect.top && event.clientY <= lanesRect.bottom) {
      event.preventDefault();
      const loopId = event.dataTransfer.getData(LOOP_DRAG_MIME);
      const trackIndex = clamp(
        Math.floor((event.clientY - lanesRect.top) / LANE_HEIGHT),
        0,
        tracks.length - 1,
      );
      const track = tracks[trackIndex];
      const startBeat = snapToBeatOrBar(beatFromClientX(event.clientX), snap);
      if (loopId && track) {
        dropLoopAt(loopId, track.id, startBeat);
      }
    }
    setDropPreview(null);
  };

  const handleAddTrack = () => {
    const id = addTrack();
    if (id) setSelectedTrack(id);
  };

  const handleRequestDeleteTrack = (track: Track) => {
    if (tracks.length <= 1) return;
    const count = clips.filter((clip) => clip.trackId === track.id).length;
    if (count > 0) {
      setPendingTrackDelete(track.id);
    } else {
      removeTrack(track.id);
    }
  };

  const handleConfirmDeleteTrack = () => {
    if (pendingTrackDelete) {
      removeTrack(pendingTrackDelete);
    }
    setPendingTrackDelete(null);
  };

  const stopAndOpenExport = () => {
    if (clips.length === 0) return;
    stopPlayback();
    setExportOpen(true);
  };

  const hasLoops = loops.length > 0;
  const canAddTrack = tracks.length < MAX_TRACKS;

  return (
    <div className="workspace arrangement">
      <div className="workspace-header arrangement-header">
        <div className="transport-bar arrangement-transport">
          <button
            type="button"
            className="icon-button"
            title={t('transport.returnToStart')}
            aria-label={t('transport.returnToStart')}
            onClick={() => useTransportStore.getState().seekSong(0)}
          >
            <RotateCcw size={16} />
          </button>
          <button
            type="button"
            className={clsx('button button-primary transport-play', playingMode === 'song' && 'is-playing')}
            onClick={() => {
              void toggleSongPlayback();
            }}
            disabled={clips.length === 0}
            title={
              preparingSong
                ? t('transport.cancelPreparing')
                : playingMode === 'song'
                  ? t('transport.pause')
                  : t('transport.play')
            }
            aria-pressed={playingMode === 'song'}
          >
            {preparingSong ? (
              <LoaderCircle size={17} className="spin" />
            ) : playingMode === 'song' ? (
              <Pause size={17} />
            ) : (
              <Play size={17} />
            )}
            {preparingSong
              ? t('transport.preparing')
              : playingMode === 'song'
                ? t('transport.pause')
                : t('transport.play')}
          </button>
          <SongClock bpm={bpm} />
        </div>

        <div className="arrangement-header-actions">
          <button
            type="button"
            role="switch"
            aria-checked={syncToTempo}
            className={clsx('sync-switch', syncToTempo && 'is-on')}
            title={t('arrangement.syncHint')}
            onClick={() => setSyncToTempo(!syncToTempo)}
          >
            <span className="switch-track" aria-hidden="true">
              <span className="switch-thumb" />
            </span>
            <span>{t('arrangement.sync')}</span>
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={stopAndOpenExport}
            disabled={clips.length === 0}
            title={clips.length === 0 ? t('arrangement.noClips') : t('export.songTitle')}
          >
            <Download size={15} />
            {t('export.songTitle')}
          </button>
        </div>
      </div>

      <div className="arrangement-toolbar">
        <div className="toolbar-group">
          <span className="toolbar-label">{t('arrangement.snap')}</span>
          <SegmentedControl<SnapMode>
            options={[
              { value: 'off', label: t('loop.snapOff') },
              { value: 'beat', label: t('loop.snapBeat') },
              { value: 'bar', label: t('loop.snapBar') },
            ]}
            value={snap}
            onChange={setSnap}
            ariaLabel={t('arrangement.snap')}
            size="sm"
          />
        </div>
        <div className="toolbar-group">
          <span className="toolbar-label">{t('arrangement.zoom')}</span>
          <button
            type="button"
            className="icon-button icon-button-small"
            onClick={() => setTimelineZoom(Math.max(MIN_TIMELINE_ZOOM, timelineZoom / 1.25))}
            title={t('arrangement.zoomOut')}
            aria-label={t('arrangement.zoomOut')}
            disabled={timelineZoom <= MIN_TIMELINE_ZOOM}
          >
            <ZoomOut size={15} />
          </button>
          <input
            type="range"
            min={MIN_TIMELINE_ZOOM}
            max={MAX_TIMELINE_ZOOM}
            step={1}
            value={timelineZoom}
            aria-label={t('arrangement.zoom')}
            onChange={(event) => setTimelineZoom(Number(event.target.value))}
          />
          <button
            type="button"
            className="icon-button icon-button-small"
            onClick={() => setTimelineZoom(Math.min(MAX_TIMELINE_ZOOM, timelineZoom * 1.25))}
            title={t('arrangement.zoomIn')}
            aria-label={t('arrangement.zoomIn')}
            disabled={timelineZoom >= MAX_TIMELINE_ZOOM}
          >
            <ZoomIn size={15} />
          </button>
        </div>
        <button
          type="button"
          className={clsx('toggle-button toolbar-toggle', metronome && 'is-active')}
          aria-pressed={metronome}
          onClick={toggleMetronome}
          title={t('transport.metronome')}
        >
          <Metronome size={16} />
          <span>{t('transport.metronome')}</span>
        </button>
        <div className="toolbar-spacer" />
        <button
          type="button"
          className="button button-secondary toolbar-add-track"
          onClick={handleAddTrack}
          disabled={!canAddTrack}
          title={canAddTrack ? t('arrangement.addTrack') : t('arrangement.trackLimit', { count: MAX_TRACKS })}
        >
          <Plus size={15} />
          {t('arrangement.addTrack')}
        </button>
      </div>

      {clips.length === 0 ? (
        <div className="arrange-empty-banner">
          <span className="arrange-empty-icon" aria-hidden="true">
            {hasLoops ? <MousePointerClick size={19} /> : <Layers3 size={19} />}
          </span>
          <span>{hasLoops ? t('arrangement.emptyHint') : t('arrangement.emptyNoLoopsHint')}</span>
        </div>
      ) : null}

      {/* The arrangement is a time axis: keep tracks and playback direction
          left-to-right in every language, including RTL locales. */}
      <div className="arrange-body" dir="ltr">
        <div className="track-header-column">
          <div className="track-header-spacer">{t('arrangement.tracksHeader')}</div>
          {tracks.map((track, trackIndex) => (
            <TrackHeader
              key={track.id}
              track={track}
              index={trackIndex}
              selected={selectedTrackId === track.id}
              canDelete={tracks.length > 1}
              onSelect={() => setSelectedTrack(track.id)}
              onRename={(name) => updateTrack(track.id, { name })}
              onToggleMute={() => updateTrack(track.id, { muted: !track.muted })}
              onToggleSolo={() => updateTrack(track.id, { solo: !track.solo })}
              onVolume={(volume) => updateTrack(track.id, { volume })}
              onRequestDelete={() => handleRequestDeleteTrack(track)}
            />
          ))}
        </div>

        <div
          className="timeline-scroll"
          ref={scrollRef}
          dir="ltr"
          title={t('arrangement.wheelHint')}
        >
          <div
            className="timeline-content"
            style={{ width: `${contentWidth}px`, height: `${timelineHeight}px` }}
            onDragOver={handleTimelineDragOver}
            onDragLeave={handleTimelineDragLeave}
            onDrop={handleTimelineDrop}
            role="group"
            aria-label={t('arrangement.timelineAria')}
          >
            <div
              className="timeline-ruler"
              style={{ ...rulerGrid, height: `${RULER_HEIGHT}px` }}
              onPointerDown={handleRulerPointerDown}
              onPointerMove={handleRulerPointerMove}
              onPointerUp={handleRulerPointerEnd}
              onPointerCancel={handleRulerPointerEnd}
            >
              {rulerBars.map((bar) => (
                <div
                  key={bar}
                  className="ruler-bar-label"
                  style={{ left: `${bar * barWidth}px` }}
                >
                  <span>{bar + 1}</span>
                </div>
              ))}
            </div>

            <div
              className="timeline-lanes"
              ref={lanesRef}
              style={{ height: `${tracks.length * LANE_HEIGHT}px` }}
            >
              {tracks.map((track, trackIndex) => (
                <div
                  key={track.id}
                  className={clsx(
                    'timeline-lane',
                    trackIndex % 2 === 1 && 'is-alt',
                    selectedTrackId === track.id && 'is-selected',
                    track.muted && 'is-muted',
                  )}
                  style={{ ...barGrid, height: `${LANE_HEIGHT}px` }}
                  onPointerDown={(event) =>
                    handleLanePointerDown(event, track.id)
                  }
                  data-track-index={trackIndex}
                />
              ))}

              <div className="clips-layer">
                {clips.map((clip) => {
                  const loop = index.loopById.get(clip.loopId);
                  const source = loop ? index.sourceById.get(loop.sourceId) : undefined;
                  const track = index.trackById.get(clip.trackId);
                  const trackIndex = tracks.findIndex((item) => item.id === clip.trackId);
                  if (!loop || !source || !track || trackIndex < 0) return null;
                  const duration = clipDurationSeconds(
                    clip,
                    loop,
                    source,
                    bpm,
                    syncToTempo,
                  );
                  const width = Math.max(8, duration * pxPerSec);
                  const left = clip.startBeats * timelineZoom;
                  const selected = selectedClipId === clip.id;
                  const fadeInWidth = Math.min(
                    width / 2,
                    (clip.fadeInMs / 1000) * pxPerSec,
                  );
                  const fadeOutWidth = Math.min(
                    width / 2,
                    (clip.fadeOutMs / 1000) * pxPerSec,
                  );
                  return (
                    <div
                      key={clip.id}
                      className={clsx('clip-block', selected && 'is-selected')}
                      data-clip-id={clip.id}
                      role="group"
                      aria-label={loop.name}
                      title={`${loop.name} · ${t('clip.repeats')}: ${clip.repeats} · ${t('clip.gain')}: ${formatNumber(clip.gainDb, 1)} ${t('units.db')}`}
                      style={
                        {
                          left: `${left}px`,
                          top: `${trackIndex * LANE_HEIGHT + CLIP_TOP}px`,
                          width: `${width}px`,
                          height: `${CLIP_HEIGHT}px`,
                          '--track-color': track.color,
                        } as CSSProperties
                      }
                      onPointerDown={(event) => handleClipPointerDown(event, clip)}
                      onPointerMove={handleClipPointerMove}
                      onPointerUp={handleClipPointerEnd}
                      onPointerCancel={handleClipPointerEnd}
                    >
                      <ClipWaveform
                        sourceId={source.id}
                        loopStart={loop.start}
                        loopEnd={loop.end}
                        repeats={clip.repeats}
                        width={width}
                        height={CLIP_HEIGHT}
                      />
                      {fadeInWidth > 0 ? (
                        <span
                          className="clip-fade clip-fade-in"
                          style={{ width: `${fadeInWidth}px` }}
                          aria-hidden="true"
                        />
                      ) : null}
                      {fadeOutWidth > 0 ? (
                        <span
                          className="clip-fade clip-fade-out"
                          style={{ width: `${fadeOutWidth}px` }}
                          aria-hidden="true"
                        />
                      ) : null}
                      <span className="clip-name" dir="auto">
                        {loop.name}
                      </span>
                      {clip.repeats > 1 ? <span className="clip-repeat">×{clip.repeats}</span> : null}
                      <span className="clip-resize" data-clip-resize="true" aria-hidden="true" />
                    </div>
                  );
                })}
              </div>

              {dropPreview ? (
                <div
                  className="drop-indicator"
                  style={{
                    left: `${dropPreview.startBeat * timelineZoom}px`,
                    top: `${dropPreview.trackIndex * LANE_HEIGHT}px`,
                    height: `${LANE_HEIGHT}px`,
                  }}
                  aria-hidden="true"
                />
              ) : null}
            </div>

            <TimelinePlayhead
              bpm={bpm}
              zoom={timelineZoom}
              scrollRef={scrollRef}
              viewWidth={viewWidth}
              contentWidth={contentWidth}
            />
          </div>
        </div>
      </div>

      <ClipInspector />

      <ExportSongDialog open={exportOpen} onClose={() => setExportOpen(false)} />

      <ConfirmDialog
        open={pendingTrack !== undefined}
        titleKey="confirm.deleteTrackTitle"
        messageKey="confirm.deleteTrackMessage"
        params={{
          name: pendingTrack ? trackDisplayName(pendingTrack, pendingTrackIndex) : '',
          count: pendingTrackClips,
        }}
        onConfirm={handleConfirmDeleteTrack}
        onClose={() => setPendingTrackDelete(null)}
      />
    </div>
  );
}
