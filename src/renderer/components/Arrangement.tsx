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
  Clipboard,
  Copy,
  Download,
  Flag,
  Layers3,
  LoaderCircle,
  Metronome,
  MousePointerClick,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Scissors,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import clsx from 'clsx';
import { ClipInspector } from './ClipInspector';
import { ClipWaveform } from './ClipWaveform';
import { ConfirmDialog } from './ConfirmDialog';
import { ContextMenu } from './ContextMenu';
import { DropdownMenu, type DropdownMenuItem } from './DropdownMenu';
import { ExportSongDialog } from './ExportSongDialog';
import { SegmentedControl } from './SegmentedControl';
import {
  buildArrangementIndex,
  clipDurationSeconds,
  clipLoopSegment,
  loopProjectBeatsPerSecond,
  loopRawDuration,
  songEndBeats,
} from '@audio/arrangement';
import {
  LOOP_DRAG_MIME,
  MAX_MARKERS,
  MAX_TIMELINE_ZOOM,
  MAX_TRACKS,
  MIN_CLIP_TRIM_SECONDS,
  MIN_TIMELINE_ZOOM,
} from '@shared/constants';
import { snapToBeatOrBar } from '@shared/grid';
import {
  meterInfo,
  quarterBeatsPerBar,
  swingOffsetQuarterBeats,
} from '@shared/meter';
import type {
  Clip,
  Marker,
  ProjectData,
  SnapMode,
  TimeSignature,
  Track,
} from '@shared/types';
import { clamp, formatClock, formatNumber } from '@shared/util';
import {
  copySelectedClips,
  cutSelectedClips,
  deleteSelectedClips,
  dropLoopAt,
  duplicateClipsInPlace,
  duplicateSelectedClips,
} from '@/actions/arrangementActions';
import { stopPlayback, toggleMetronome, toggleSongPlayback } from '@/actions/playback';
import { useI18n } from '@/i18n/I18nProvider';
import { useProjectStore } from '@/store/projectStore';
import { useToastStore } from '@/store/toastStore';
import { useTransportStore } from '@/store/transportStore';
import { useUiStore } from '@/store/uiStore';
import {
  panDistanceFromWheel,
  shouldPanWithWheel,
  zoomFromWheel,
} from '@/utils/wheelZoom';

const LANE_HEIGHT = 52;
const MARKER_LANE_HEIGHT = 26;
const RULER_HEIGHT = 28;
const CLIP_HEIGHT = 36;
const CLIP_TOP = (LANE_HEIGHT - CLIP_HEIGHT) / 2;

function laneGridStyle(
  barWidth: number,
  quarterWidth: number,
  offbeatOffsetPx: number,
  showOffbeat: boolean,
): CSSProperties {
  const layers = [
    `repeating-linear-gradient(to right, rgba(255,255,255,0.07) 0, rgba(255,255,255,0.07) 1px, transparent 1px, transparent ${barWidth}px)`,
    `repeating-linear-gradient(to right, rgba(255,255,255,0.035) 0, rgba(255,255,255,0.035) 1px, transparent 1px, transparent ${quarterWidth}px)`,
  ];
  if (showOffbeat) {
    layers.push(
      `repeating-linear-gradient(to right, transparent 0, transparent ${offbeatOffsetPx}px, rgba(255,255,255,0.026) ${offbeatOffsetPx}px, rgba(255,255,255,0.026) ${offbeatOffsetPx + 1}px, transparent ${offbeatOffsetPx + 1}px, transparent ${quarterWidth}px)`,
    );
  }
  return { backgroundImage: layers.join(', ') };
}

function rulerGridStyle(barWidth: number): CSSProperties {
  return {
    backgroundImage:
      `repeating-linear-gradient(to right, rgba(255,255,255,0.13) 0, rgba(255,255,255,0.13) 1px, transparent 1px, transparent ${barWidth}px)`,
  };
}

function SongClock({ bpm, timeSignature }: { bpm: number; timeSignature: TimeSignature }) {
  const { t } = useI18n();
  const position = useTransportStore((state) => state.songPosition);
  const bar = Math.floor((position * bpm) / 60 / quarterBeatsPerBar(timeSignature)) + 1;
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

function TimelineMarker({
  marker,
  left,
  bpm,
  onRename,
  onDelete,
}: {
  marker: Marker;
  left: number;
  bpm: number;
  onRename: (name: string) => void;
  onDelete: () => void;
}) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(marker.name);

  const startEditing = () => {
    setDraft(marker.name);
    setEditing(true);
  };
  const commit = () => {
    const name = draft.trim();
    if (name && name !== marker.name) {
      onRename(name);
    }
    setEditing(false);
  };

  return (
    <div
      className="timeline-marker"
      style={{ left: `${left}px` }}
      data-marker-beat={marker.beat}
    >
      <span className="timeline-marker-pin" aria-hidden="true" />
      {editing ? (
        <input
          className="marker-name-input"
          value={draft}
          autoFocus
          maxLength={32}
          aria-label={t('arrangement.markerRename', { name: marker.name })}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              commit();
            } else if (event.key === 'Escape') {
              event.preventDefault();
              setDraft(marker.name);
              setEditing(false);
            }
          }}
        />
      ) : (
        <button
          type="button"
          className="marker-flag"
          title={t('arrangement.markerSeekHint', { name: marker.name })}
          onClick={() =>
            useTransportStore.getState().seekSong((marker.beat * 60) / bpm)
          }
          onDoubleClick={(event) => {
            event.preventDefault();
            startEditing();
          }}
        >
          <span dir="auto">{marker.name}</span>
        </button>
      )}
      <button
        type="button"
        className="marker-remove"
        title={t('arrangement.markerDelete', { name: marker.name })}
        aria-label={t('arrangement.markerDelete', { name: marker.name })}
        onClick={onDelete}
      >
        <X size={10} />
      </button>
    </div>
  );
}

interface ClipDragState {
  pointerId: number;
  clipId: string;
  mode: 'move' | 'trim-start' | 'trim-end' | 'repeat';
  startClientX: number;
  startClientY: number;
  primaryStartBeat: number;
  primaryTrackIndex: number;
  primaryRepeats: number;
  primaryTrimStart: number;
  primaryTrimEnd: number;
  loopRawDuration: number;
  loopBeatsPerSecond: number;
  segmentBeatLength: number;
  moved: boolean;
  items: Array<{ id: string; startBeats: number; trackIndex: number }>;
  altCopy: boolean;
  copied: boolean;
  collapseOnClick: boolean;
  historyKey: string;
}

interface DropPreview {
  trackIndex: number;
  startBeat: number;
}

interface MarqueeDrag {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  downClientX: number;
  additive: boolean;
  moved: boolean;
}

interface MarqueeBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function Arrangement() {
  const { t } = useI18n();
  const tracks = useProjectStore((state) => state.tracks);
  const loops = useProjectStore((state) => state.loops);
  const sources = useProjectStore((state) => state.sources);
  const clips = useProjectStore((state) => state.clips);
  const bpm = useProjectStore((state) => state.bpm);
  const timeSignature = useProjectStore((state) => state.timeSignature);
  const swing = useProjectStore((state) => state.swing);
  const syncToTempo = useProjectStore((state) => state.syncToTempo);
  const setSyncToTempo = useProjectStore((state) => state.setSyncToTempo);
  const addTrack = useProjectStore((state) => state.addTrack);
  const removeTrack = useProjectStore((state) => state.removeTrack);
  const updateTrack = useProjectStore((state) => state.updateTrack);
  const updateClip = useProjectStore((state) => state.updateClip);
  const resetClipTrim = useProjectStore((state) => state.resetClipTrim);
  const updateClips = useProjectStore((state) => state.updateClips);
  const markers = useProjectStore((state) => state.markers);
  const updateMarker = useProjectStore((state) => state.updateMarker);
  const removeMarker = useProjectStore((state) => state.removeMarker);
  const snap = useUiStore((state) => state.snap);
  const setSnap = useUiStore((state) => state.setSnap);
  const timelineZoom = useUiStore((state) => state.timelineZoom);
  const setTimelineZoom = useUiStore((state) => state.setTimelineZoom);
  const selectedTrackId = useUiStore((state) => state.selectedTrackId);
  const selectedClipIds = useUiStore((state) => state.selectedClipIds);
  const setSelectedTrack = useUiStore((state) => state.setSelectedTrack);
  const setSelectedClip = useUiStore((state) => state.setSelectedClip);
  const setSelectedClips = useUiStore((state) => state.setSelectedClips);
  const metronome = useUiStore((state) => state.metronome);
  const playingMode = useTransportStore((state) => state.playingMode);
  const preparingSong = useTransportStore((state) => state.preparingSong);
  const [viewWidth, setViewWidth] = useState(0);
  const [dropPreview, setDropPreview] = useState<DropPreview | null>(null);
  const [pendingTrackDelete, setPendingTrackDelete] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [marqueeBox, setMarqueeBox] = useState<MarqueeBox | null>(null);
  const [clipContextMenu, setClipContextMenu] = useState<{
    x: number;
    y: number;
    clipId: string;
  } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const lanesRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<ClipDragState | null>(null);
  const marqueeRef = useRef<MarqueeDrag | null>(null);
  const rulerDragRef = useRef<{ pointerId: number } | null>(null);
  const prevZoomRef = useRef(timelineZoom);
  const pendingWheelZoomRef = useRef<{ beat: number; pointerX: number } | null>(null);

  const projectData = useMemo<ProjectData>(
    () => ({
      name: '',
      bpm,
      timeSignature,
      swing,
      syncToTempo,
      sources,
      loops,
      tracks,
      clips,
      markers,
    }),
    [bpm, timeSignature, swing, syncToTempo, sources, loops, tracks, clips, markers],
  );
  const index = useMemo(() => buildArrangementIndex(projectData), [projectData]);
  const songEnd = useMemo(() => songEndBeats(projectData), [projectData]);
  const barQuarterBeats = quarterBeatsPerBar(timeSignature);
  const songEndBars = Math.ceil(songEnd / barQuarterBeats);
  const sortedMarkers = useMemo(
    () => [...markers].sort((a, b) => a.beat - b.beat),
    [markers],
  );
  const barWidth = timelineZoom * barQuarterBeats;
  const meter = meterInfo(timeSignature);
  const quarterWidth = timelineZoom;
  const showOffbeat =
    meter.denominator === 8 || snap === 'half' || swing > 0;
  const offbeatOffsetPx =
    (0.5 + swingOffsetQuarterBeats(swing)) * quarterWidth;
  const barGrid = laneGridStyle(
    barWidth,
    quarterWidth,
    offbeatOffsetPx,
    showOffbeat,
  );
  const rulerGrid = rulerGridStyle(barWidth);
  const pxPerSec = (timelineZoom * bpm) / 60;
  const contentWidth = useMemo(() => {
    if (viewWidth <= 0) return 0;
    if (clips.length === 0 && markers.length === 0) return viewWidth;
    const markerBars = sortedMarkers.length
      ? Math.ceil((sortedMarkers[sortedMarkers.length - 1]?.beat ?? 0) / barQuarterBeats)
      : 0;
    return Math.max(
      viewWidth,
      (Math.max(songEndBars, markerBars) + 4) * barWidth,
    );
  }, [
    barWidth,
    clips.length,
    markers.length,
    barQuarterBeats,
    sortedMarkers,
    songEndBars,
    viewWidth,
  ]);
  const timelineHeight =
    MARKER_LANE_HEIGHT + RULER_HEIGHT + tracks.length * LANE_HEIGHT;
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

  const addMarkerAtPlayhead = (name: string) => {
    const project = useProjectStore.getState();
    const transport = useTransportStore.getState();
    const beat = snapToBeatOrBar(
      (transport.songPosition * project.bpm) / 60,
      useUiStore.getState().snap,
      project.timeSignature,
      project.swing,
    );
    const id = useProjectStore.getState().addMarker(name, beat);
    if (!id) {
      useToastStore.getState().push({
        messageKey: 'toast.markerExists',
        tone: 'warning',
      });
    }
  };

  const markerItems: DropdownMenuItem[] = [
    {
      key: 'marker-intro',
      label: t('arrangement.markerIntro'),
      icon: <Flag size={14} />,
      disabled: markers.length >= MAX_MARKERS,
      onSelect: () => addMarkerAtPlayhead(t('arrangement.markerIntro')),
    },
    {
      key: 'marker-drop',
      label: t('arrangement.markerDrop'),
      icon: <Flag size={14} />,
      disabled: markers.length >= MAX_MARKERS,
      onSelect: () => addMarkerAtPlayhead(t('arrangement.markerDrop')),
    },
    {
      key: 'marker-break',
      label: t('arrangement.markerBreak'),
      icon: <Flag size={14} />,
      disabled: markers.length >= MAX_MARKERS,
      onSelect: () => addMarkerAtPlayhead(t('arrangement.markerBreak')),
    },
    {
      key: 'marker-outro',
      label: t('arrangement.markerOutro'),
      icon: <Flag size={14} />,
      disabled: markers.length >= MAX_MARKERS,
      onSelect: () => addMarkerAtPlayhead(t('arrangement.markerOutro')),
    },
    {
      key: 'marker-custom',
      label: t('arrangement.markerCustom', { number: markers.length + 1 }),
      icon: <Plus size={14} />,
      disabled: markers.length >= MAX_MARKERS,
      separatorBefore: true,
      onSelect: () =>
        addMarkerAtPlayhead(
          t('arrangement.markerCustom', { number: markers.length + 1 }),
        ),
    },
  ];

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
    [timelineZoom, timeSignature, swing],
  );

  const seekFromClientX = (clientX: number) => {
    const beat = snapToBeatOrBar(beatFromClientX(clientX), snap, timeSignature, swing);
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

  const marqueeRect = (
    drag: MarqueeDrag,
    clientX: number,
    clientY: number,
  ): MarqueeBox | null => {
    const element = lanesRef.current;
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    const left = clamp(
      Math.min(drag.startClientX, clientX) - rect.left,
      0,
      rect.width,
    );
    const right = clamp(
      Math.max(drag.startClientX, clientX) - rect.left,
      0,
      rect.width,
    );
    const top = clamp(
      Math.min(drag.startClientY, clientY) - rect.top,
      0,
      rect.height,
    );
    const bottom = clamp(
      Math.max(drag.startClientY, clientY) - rect.top,
      0,
      rect.height,
    );
    return {
      left,
      top,
      width: Math.max(0, right - left),
      height: Math.max(0, bottom - top),
    };
  };

  const handleLanePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const lanesElement = lanesRef.current;
    if (!lanesElement) return;
    const lanesRect = lanesElement.getBoundingClientRect();
    const trackIndex = clamp(
      Math.floor((event.clientY - lanesRect.top) / LANE_HEIGHT),
      0,
      tracks.length - 1,
    );
    const track = tracks[trackIndex];
    if (!track) return;
    setSelectedTrack(track.id);
    if (!event.shiftKey) {
      setSelectedClips([]);
    }
    marqueeRef.current = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      downClientX: event.clientX,
      additive: event.shiftKey,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleLanePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = marqueeRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (
      !drag.moved &&
      Math.abs(event.clientX - drag.startClientX) < 3 &&
      Math.abs(event.clientY - drag.startClientY) < 3
    ) {
      return;
    }
    drag.moved = true;
    const box = marqueeRect(drag, event.clientX, event.clientY);
    if (box) setMarqueeBox(box);
  };

  const handleLanePointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = marqueeRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    marqueeRef.current = null;
    setMarqueeBox(null);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture may already have been released.
    }
    if (!drag.moved) {
      if (!drag.additive) setSelectedClips([]);
      seekFromClientX(drag.downClientX);
      return;
    }
    const lanesElement = lanesRef.current;
    const box = marqueeRect(drag, event.clientX, event.clientY);
    if (!lanesElement || !box) return;
    const matches = Array.from(
      lanesElement.querySelectorAll<HTMLElement>('.clip-block'),
    )
      .filter((element) => {
        const left = element.offsetLeft;
        const top = element.offsetTop;
        const right = left + element.offsetWidth;
        const bottom = top + element.offsetHeight;
        return (
          left < box.left + box.width &&
          right > box.left &&
          top < box.top + box.height &&
          bottom > box.top
        );
      })
      .map((element) => element.dataset.clipId)
      .filter((id): id is string => Boolean(id));
    const current = useUiStore.getState().selectedClipIds;
    const nextIds = drag.additive
      ? Array.from(new Set([...current, ...matches]))
      : matches;
    setSelectedClips(nextIds);
  };

  const handleLanePointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (marqueeRef.current?.pointerId !== event.pointerId) return;
    marqueeRef.current = null;
    setMarqueeBox(null);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture may already have been released.
    }
  };

  const handleClipPointerDown = (event: ReactPointerEvent<HTMLDivElement>, clip: Clip) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    const loop = index.loopById.get(clip.loopId);
    const source = loop ? index.sourceById.get(loop.sourceId) : undefined;
    if (!loop || !source) return;
    const segment = clipLoopSegment(clip, loop);
    const rawLoop = loopRawDuration(loop);
    const beatsPerSecond = loopProjectBeatsPerSecond(source.bpm, bpm, syncToTempo);
    const segmentBeatLength = segment.duration * beatsPerSecond;
    if (
      rawLoop <= 0 ||
      !Number.isFinite(segmentBeatLength) ||
      segmentBeatLength <= 0
    ) {
      return;
    }
    const target = event.target as HTMLElement;
    const trimHandle = target.closest<HTMLElement>('[data-clip-trim]')?.dataset.clipTrim;
    const isRepeatHandle = target.closest<HTMLElement>('[data-clip-repeat]') !== null;
    const mode: ClipDragState['mode'] =
      trimHandle === 'start'
        ? 'trim-start'
        : trimHandle === 'end'
          ? 'trim-end'
          : isRepeatHandle
            ? 'repeat'
            : 'move';
    if (event.shiftKey && mode === 'move') {
      setSelectedClip(clip.id, { additive: true });
      setSelectedTrack(clip.trackId);
      return;
    }
    const currentUi = useUiStore.getState();
    const alreadySelected = currentUi.selectedClipIds.includes(clip.id);
    const preserveGroup =
      mode === 'move' && alreadySelected && currentUi.selectedClipIds.length > 1;
    if (!preserveGroup) {
      setSelectedClip(clip.id);
    }
    setSelectedTrack(clip.trackId);
    const ids = preserveGroup ? currentUi.selectedClipIds : [clip.id];
    const dragItems = clips
      .filter((item) => ids.includes(item.id))
      .map((item) => ({
        id: item.id,
        startBeats: item.startBeats,
        trackIndex: tracks.findIndex((track) => track.id === item.trackId),
      }))
      .filter((item) => item.trackIndex >= 0);
    const primary = dragItems.find((item) => item.id === clip.id);
    if (!primary) return;
    dragRef.current = {
      pointerId: event.pointerId,
      clipId: clip.id,
      mode,
      startClientX: event.clientX,
      startClientY: event.clientY,
      primaryStartBeat: clip.startBeats,
      primaryTrackIndex: primary.trackIndex,
      primaryRepeats: clip.repeats,
      primaryTrimStart: segment.start,
      primaryTrimEnd: segment.end,
      loopRawDuration: rawLoop,
      loopBeatsPerSecond: beatsPerSecond,
      segmentBeatLength,
      moved: false,
      items: dragItems,
      altCopy: event.altKey,
      copied: false,
      collapseOnClick: preserveGroup,
      historyKey:
        mode === 'move'
          ? `clip-drag:${ids.slice().sort().join(',')}`
          : `clip-${mode}:${clip.id}`,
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
      if (drag.mode === 'move' && drag.altCopy && !drag.copied) {
        const copy = duplicateClipsInPlace(
          drag.items.map((item) => item.id),
          drag.historyKey,
        );
        if (copy) {
          drag.copied = true;
          drag.items = drag.items.map((item) => ({
            ...item,
            id: copy.byOriginalId.get(item.id) ?? item.id,
          }));
          drag.clipId = copy.byOriginalId.get(drag.clipId) ?? drag.clipId;
          setSelectedClips(drag.items.map((item) => item.id));
        }
      }
    }
    event.preventDefault();
    if (drag.mode === 'move') {
      const lanesElement = lanesRef.current;
      if (!lanesElement) return;
      const lanesRect = lanesElement.getBoundingClientRect();
      const pointerTrackIndex = clamp(
        Math.floor((event.clientY - lanesRect.top) / LANE_HEIGHT),
        0,
        tracks.length - 1,
      );
      const minimumTrack = Math.min(...drag.items.map((item) => item.trackIndex));
      const maximumTrack = Math.max(...drag.items.map((item) => item.trackIndex));
      const trackDelta = clamp(
        pointerTrackIndex - drag.primaryTrackIndex,
        -minimumTrack,
        tracks.length - 1 - maximumTrack,
      );
      const rawStart =
        drag.primaryStartBeat +
        (event.clientX - drag.startClientX) / timelineZoom;
      const snappedStart = Math.max(0, snapToBeatOrBar(rawStart, snap, timeSignature, swing));
      let beatDelta = snappedStart - drag.primaryStartBeat;
      const minimumStart = Math.min(...drag.items.map((item) => item.startBeats));
      if (beatDelta < -minimumStart) beatDelta = -minimumStart;
      const updates = drag.items
        .map((item) => {
          const track = tracks[item.trackIndex + trackDelta];
          if (!track) return null;
          return {
            id: item.id,
            patch: {
              startBeats: item.startBeats + beatDelta,
              trackId: track.id,
            },
          };
        })
        .filter(
          (
            update,
          ): update is {
            id: string;
            patch: { startBeats: number; trackId: string };
          } => update !== null,
        );
      if (updates.length > 0) {
        updateClips(updates, drag.historyKey);
      }
    } else if (drag.mode === 'repeat') {
      const endBeat =
        drag.primaryStartBeat + drag.primaryRepeats * drag.segmentBeatLength;
      const targetEnd = snapToBeatOrBar(
        endBeat + (event.clientX - drag.startClientX) / timelineZoom,
        snap,
        timeSignature,
        swing,
      );
      const repeats = clamp(
        Math.round((targetEnd - drag.primaryStartBeat) / drag.segmentBeatLength),
        1,
        999,
      );
      updateClip(drag.clipId, { repeats }, drag.historyKey);
    } else {
      const endBeat =
        drag.primaryStartBeat + drag.primaryRepeats * drag.segmentBeatLength;
      const deltaBeats = (event.clientX - drag.startClientX) / timelineZoom;
      const minSegmentBeats =
        drag.primaryRepeats * MIN_CLIP_TRIM_SECONDS * drag.loopBeatsPerSecond;
      if (drag.mode === 'trim-start') {
        const maximumSegmentBeats =
          drag.primaryRepeats * drag.primaryTrimEnd * drag.loopBeatsPerSecond;
        const minStart = Math.max(0, endBeat - maximumSegmentBeats);
        const maxStart = Math.max(minStart, endBeat - minSegmentBeats);
        const targetStart = clamp(
          snapToBeatOrBar(
            drag.primaryStartBeat + deltaBeats,
            snap,
            timeSignature,
            swing,
          ),
          minStart,
          maxStart,
        );
        const newSegmentSeconds =
          (endBeat - targetStart) /
          Math.max(1e-9, drag.primaryRepeats * drag.loopBeatsPerSecond);
        const newTrimStart = clamp(
          drag.primaryTrimEnd - newSegmentSeconds,
          0,
          Math.max(0, drag.primaryTrimEnd - MIN_CLIP_TRIM_SECONDS),
        );
        updateClip(
          drag.clipId,
          {
            startBeats: targetStart,
            trimStart: newTrimStart,
            trimEnd: drag.primaryTrimEnd,
          },
          drag.historyKey,
        );
      } else {
        const maximumSegmentBeats =
          drag.primaryRepeats *
          Math.max(0, drag.loopRawDuration - drag.primaryTrimStart) *
          drag.loopBeatsPerSecond;
        const minEnd = drag.primaryStartBeat + minSegmentBeats;
        const maxEnd = drag.primaryStartBeat + maximumSegmentBeats;
        const targetEnd = clamp(
          snapToBeatOrBar(endBeat + deltaBeats, snap, timeSignature, swing),
          minEnd,
          maxEnd,
        );
        const newSegmentSeconds =
          (targetEnd - drag.primaryStartBeat) /
          Math.max(1e-9, drag.primaryRepeats * drag.loopBeatsPerSecond);
        const newTrimEnd = clamp(
          drag.primaryTrimStart + newSegmentSeconds,
          0,
          drag.loopRawDuration,
        );
        updateClip(
          drag.clipId,
          {
            trimStart: drag.primaryTrimStart,
            trimEnd: newTrimEnd,
          },
          drag.historyKey,
        );
      }
    }
  };

  const handleClipPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.collapseOnClick && !drag.moved && !drag.copied) {
      setSelectedClip(drag.clipId);
    }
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
    const startBeat = snapToBeatOrBar(beatFromClientX(event.clientX), snap, timeSignature, swing);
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
      const startBeat = snapToBeatOrBar(beatFromClientX(event.clientX), snap, timeSignature, swing);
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

  const handleClipContextMenu = (
    event: React.MouseEvent<HTMLDivElement>,
    clip: Clip,
  ) => {
    event.preventDefault();
    const ui = useUiStore.getState();
    if (!ui.selectedClipIds.includes(clip.id)) {
      setSelectedClip(clip.id);
    }
    setSelectedTrack(clip.trackId);
    setClipContextMenu({ x: event.clientX, y: event.clientY, clipId: clip.id });
  };

  const stopAndOpenExport = () => {
    if (clips.length === 0) return;
    stopPlayback();
    setExportOpen(true);
  };

  const hasLoops = loops.length > 0;
  const canAddTrack = tracks.length < MAX_TRACKS;
  const multipleClips = selectedClipIds.length > 1;
  const contextClip = clipContextMenu
    ? clips.find((clip) => clip.id === clipContextMenu.clipId)
    : undefined;
  const contextClipLoop = contextClip
    ? index.loopById.get(contextClip.loopId)
    : undefined;
  const contextClipTrimmed =
    contextClip && contextClipLoop
      ? clipLoopSegment(contextClip, contextClipLoop).trimmed
      : false;
  const clipContextItems: DropdownMenuItem[] = [
    {
      key: 'duplicate',
      label: multipleClips ? t('clip.duplicateMultiple') : t('clip.duplicate'),
      icon: <Copy size={15} />,
      shortcut: 'Ctrl+D',
      onSelect: () => {
        duplicateSelectedClips();
      },
    },
    {
      key: 'copy',
      label: t('clip.copy'),
      icon: <Clipboard size={15} />,
      shortcut: 'Ctrl+C',
      onSelect: () => {
        copySelectedClips();
      },
    },
    {
      key: 'cut',
      label: t('clip.cut'),
      icon: <Scissors size={15} />,
      shortcut: 'Ctrl+X',
      onSelect: () => {
        cutSelectedClips();
      },
    },
    ...(contextClipTrimmed && !multipleClips && contextClip
      ? [
          {
            key: 'reset-trim',
            label: t('clip.resetTrim'),
            icon: <RotateCcw size={15} />,
            onSelect: () => resetClipTrim(contextClip.id),
          },
        ]
      : []),
    {
      key: 'delete',
      label: multipleClips ? t('clip.deleteMultiple') : t('common.delete'),
      icon: <Trash2 size={15} />,
      danger: true,
      separatorBefore: true,
      onSelect: () => {
        deleteSelectedClips();
      },
    },
  ];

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
          <SongClock bpm={bpm} timeSignature={timeSignature} />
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
              { value: 'half', label: t('loop.snapHalf') },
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
        <DropdownMenu
          items={markerItems}
          triggerContent={
            <>
              <Flag size={14} />
              <span>{t('arrangement.addMarker')}</span>
            </>
          }
          triggerLabel={t('arrangement.addMarker')}
          triggerClassName="button button-secondary toolbar-marker-button"
        />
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
          <div className="track-header-spacer">
            <span>{t('arrangement.markersHeader')}</span>
            <span>{t('arrangement.tracksHeader')}</span>
          </div>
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
              className="timeline-markers"
              style={{ height: `${MARKER_LANE_HEIGHT}px` }}
              role="group"
              aria-label={t('arrangement.markerLaneLabel')}
            >
              {sortedMarkers.map((marker) => (
                <TimelineMarker
                  key={marker.id}
                  marker={marker}
                  left={marker.beat * timelineZoom}
                  bpm={bpm}
                  onRename={(name) => updateMarker(marker.id, { name })}
                  onDelete={() => removeMarker(marker.id)}
                />
              ))}
            </div>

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
              onPointerDown={handleLanePointerDown}
              onPointerMove={handleLanePointerMove}
              onPointerUp={handleLanePointerEnd}
              onPointerCancel={handleLanePointerCancel}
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
                  data-track-index={trackIndex}
                />
              ))}

              {sortedMarkers.map((marker) => (
                <span
                  key={`marker-line-${marker.id}`}
                  className="timeline-marker-line"
                  style={{ left: `${marker.beat * timelineZoom}px` }}
                  aria-hidden="true"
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
                  const segment = clipLoopSegment(clip, loop);
                  const width = Math.max(8, duration * pxPerSec);
                  const left = clip.startBeats * timelineZoom;
                  const selected = selectedClipIds.includes(clip.id);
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
                      title={`${loop.name} · ${t('clip.repeats')}: ${clip.repeats} · ${t('clip.gain')}: ${formatNumber(clip.gainDb, 1)} ${t('units.db')}${
                        segment.trimmed
                          ? ` · ${t('clip.trimRange')}: ${formatNumber(segment.start, 3)}–${formatNumber(segment.end, 3)} ${t('units.seconds')}`
                          : ''
                      }`}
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
                      onContextMenu={(event) => handleClipContextMenu(event, clip)}
                    >
                      <ClipWaveform
                        sourceId={source.id}
                        loopStart={loop.start + segment.start}
                        loopEnd={loop.start + segment.end}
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
                      <span
                        className="clip-trim-handle clip-trim-start"
                        data-clip-trim="start"
                        title={t('clip.trimStartHandle')}
                        aria-hidden="true"
                      />
                      <span
                        className="clip-trim-handle clip-trim-end"
                        data-clip-trim="end"
                        title={t('clip.trimEndHandle')}
                        aria-hidden="true"
                      />
                      <span
                        className="clip-repeat-handle"
                        data-clip-repeat="true"
                        title={t('clip.repeatDragHint')}
                        aria-hidden="true"
                      />
                    </div>
                  );
                })}
              </div>

              {marqueeBox ? (
                <div
                  className="marquee-selection"
                  style={{
                    left: `${marqueeBox.left}px`,
                    top: `${marqueeBox.top}px`,
                    width: `${marqueeBox.width}px`,
                    height: `${marqueeBox.height}px`,
                  }}
                  aria-hidden="true"
                />
              ) : null}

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

      {clipContextMenu &&
      clips.some((clip) => clip.id === clipContextMenu.clipId) ? (
        <ContextMenu
          x={clipContextMenu.x}
          y={clipContextMenu.y}
          items={clipContextItems}
          label={t('clip.actions')}
          onClose={() => setClipContextMenu(null)}
        />
      ) : null}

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
