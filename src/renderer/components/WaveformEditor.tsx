import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { audioEngine } from '@audio/engine';
import { peakRangeForSamples } from '@audio/peaks';
import {
  beatDuration,
  snapTime,
  sourceTrimBounds,
} from '@shared/grid';
import {
  MAX_LOOP_ZOOM,
  MIN_LOOP_SECONDS,
  MIN_LOOP_ZOOM,
} from '@shared/constants';
import {
  meterBeatQuarterBeats,
  meterInfo,
  swingOffsetQuarterBeats,
} from '@shared/meter';
import type { Region, SnapMode, Source, TimeSignature } from '@shared/types';
import { clamp, formatClock } from '@shared/util';
import { useI18n } from '@/i18n/I18nProvider';
import { useTransportStore } from '@/store/transportStore';
import { useUiStore } from '@/store/uiStore';
import {
  panDistanceFromWheel,
  shouldPanWithWheel,
  zoomFromWheel,
} from '@/utils/wheelZoom';

const DEFAULT_VIEW_HEIGHT = 288;
const RULER_HEIGHT = 28;
const HANDLE_HIT_RADIUS = 10;
const MIN_DRAG_DISTANCE = 3;

const COLORS = {
  background: '#0c131a',
  rulerBackground: '#0f1821',
  rulerLine: 'rgba(255,255,255,0.08)',
  barLine: 'rgba(213,231,246,0.16)',
  beatLine: 'rgba(213,231,246,0.055)',
  rulerLabel: '#b6c6d4',
  baseWave: 'rgba(93, 149, 204, 0.64)',
  selectedWave: '#7ec4ff',
  selectionTint: 'rgba(111,183,255,0.085)',
  handle: '#b6f36a',
  handleGrip: '#17220a',
  handleLabelBackground: 'rgba(7,12,17,0.88)',
  handleLabelText: '#edf7e1',
  playhead: '#ffcf5c',
  border: 'rgba(255,255,255,0.07)',
} as const;

type DragMode = 'pending' | 'create' | 'start' | 'end';

interface DragState {
  pointerId: number;
  mode: DragMode;
  downX: number;
  downY: number;
  pointerTime: number;
  anchorTime: number;
  endTime: number;
  rawTime: number;
  moved: boolean;
  changed: boolean;
}

interface WaveformEditorProps {
  source: Source;
  region: Region;
  snap: SnapMode;
  zoom: number;
  timeSignature: TimeSignature;
  swing: number;
  onZoom: (zoom: number) => void;
}

function drawRoundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.lineTo(x + width - r, y);
  context.quadraticCurveTo(x + width, y, x + width, y + r);
  context.lineTo(x + width, y + height - r);
  context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  context.lineTo(x + r, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - r);
  context.lineTo(x, y + r);
  context.quadraticCurveTo(x, y, x + r, y);
  context.closePath();
}

export function WaveformEditor({
  source,
  region,
  snap,
  zoom,
  timeSignature,
  swing,
  onZoom,
}: WaveformEditorProps) {
  const { t } = useI18n();
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const regionRef = useRef(region);
  const propsRef = useRef({
    source,
    region,
    snap,
    zoom,
    timeSignature,
    swing,
    onZoom,
  });
  const pendingPointerZoomRef = useRef<{ time: number; pointerX: number } | null>(null);
  const metricsRef = useRef({
    sourceId: source.id,
    zoom,
    viewWidth: 0,
    pxPerSec: 1,
    scrollLeft: 0,
  });
  const [viewWidth, setViewWidth] = useState(0);
  const [viewHeight, setViewHeight] = useState(DEFAULT_VIEW_HEIGHT);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [fontsReady, setFontsReady] = useState(false);
  const loopPosition = useTransportStore((state) => state.loopPosition);

  propsRef.current = {
    source,
    region,
    snap,
    zoom,
    timeSignature,
    swing,
    onZoom,
  };
  regionRef.current = region;

  const duration = Math.max(0.001, source.duration);
  const pxPerSec = viewWidth > 0 ? (viewWidth / duration) * zoom : 1;
  const contentWidth = Math.max(1, duration * pxPerSec);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const measure = () => {
      setViewWidth(Math.max(1, element.clientWidth));
      if (element.clientHeight > 0) {
        setViewHeight(Math.max(160, element.clientHeight));
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) setFontsReady(true);
      });
    } else {
      setFontsReady(true);
    }
    return () => {
      cancelled = true;
    };
  }, []);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element || viewWidth <= 0) return;
    const previous = metricsRef.current;
    let target = element.scrollLeft;

    if (previous.sourceId !== source.id) {
      target = 0;
    } else if (Math.abs(previous.zoom - zoom) > 1e-6) {
      const pending = pendingPointerZoomRef.current;
      if (pending) {
        target = pending.time * pxPerSec - pending.pointerX;
        pendingPointerZoomRef.current = null;
      } else {
        const center = (regionRef.current.start + regionRef.current.end) / 2;
        target = center * pxPerSec - viewWidth / 2;
      }
    }

    const maxScroll = Math.max(0, contentWidth - viewWidth);
    const clamped = clamp(target, 0, maxScroll);
    if (Math.abs(clamped - element.scrollLeft) > 0.5) {
      element.scrollLeft = clamped;
    }
    setScrollLeft(element.scrollLeft);
    metricsRef.current = {
      sourceId: source.id,
      zoom,
      viewWidth,
      pxPerSec,
      scrollLeft: element.scrollLeft,
    };
  }, [source.id, zoom, viewWidth, pxPerSec, contentWidth]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || viewWidth <= 0) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    const dpr = window.devicePixelRatio || 1;
    const pixelWidth = Math.max(1, Math.round(viewWidth * dpr));
    const pixelHeight = Math.max(1, Math.round(viewHeight * dpr));
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, viewWidth, viewHeight);
    context.direction = 'ltr';

    const totalDuration = duration;
    const pixelsPerSecond = (viewWidth / totalDuration) * zoom;
    const maxScroll = Math.max(0, totalDuration * pixelsPerSecond - viewWidth);
    const currentScroll = clamp(scrollLeft, 0, maxScroll);
    const viewStart = currentScroll / pixelsPerSecond;
    const viewEnd = viewStart + viewWidth / pixelsPerSecond;
    const waveTop = RULER_HEIGHT;
    const waveHeight = viewHeight - RULER_HEIGHT;
    const centerY = waveTop + waveHeight / 2;
    const amplitude = waveHeight * 0.45;

    context.fillStyle = COLORS.background;
    context.fillRect(0, 0, viewWidth, viewHeight);
    context.fillStyle = COLORS.rulerBackground;
    context.fillRect(0, 0, viewWidth, RULER_HEIGHT);

    const buffer = audioEngine.getSourceBuffer(source.id);
    const peaks = audioEngine.getSourcePeaks(source.id);
    const channels = buffer ? Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index)) : [];

    const drawWaveform = (color: string, clipStartX: number, clipEndX: number) => {
      if (!buffer || !peaks || channels.length === 0) return;
      const sampleRate = buffer.sampleRate;
      const startX = Math.max(0, Math.floor(clipStartX));
      const endX = Math.min(Math.ceil(viewWidth), Math.ceil(clipEndX));
      context.save();
      context.beginPath();
      context.rect(startX, waveTop, Math.max(0, endX - startX), waveHeight);
      context.clip();
      context.fillStyle = color;
      for (let x = startX; x < endX; x += 1) {
        const time0 = viewStart + x / pixelsPerSecond;
        const time1 = time0 + 1 / pixelsPerSecond;
        if (time1 <= 0 || time0 >= totalDuration) continue;
        const fromSample = Math.max(0, time0 * sampleRate);
        const toSample = Math.min(buffer.length, time1 * sampleRate);
        if (toSample <= fromSample) continue;
        const range = peakRangeForSamples(peaks, channels, fromSample, toSample);
        const topY = centerY - range.max * amplitude;
        const bottomY = centerY - range.min * amplitude;
        context.fillRect(x, topY, 1, Math.max(1, bottomY - topY));
      }
      context.restore();
    };

    drawWaveform(COLORS.baseWave, 0, viewWidth);

    const startX = (region.start - viewStart) * pixelsPerSecond;
    const endX = (region.end - viewStart) * pixelsPerSecond;
    const visibleStart = Math.max(0, Math.min(viewWidth, startX));
    const visibleEnd = Math.max(0, Math.min(viewWidth, endX));
    if (visibleEnd > visibleStart) {
      context.fillStyle = COLORS.selectionTint;
      context.fillRect(visibleStart, waveTop, visibleEnd - visibleStart, waveHeight);
      drawWaveform(COLORS.selectedWave, visibleStart, visibleEnd);
    }

    const trim = sourceTrimBounds(source);
    const shadeScreenRange = (fromTime: number, toTime: number) => {
      const from = Math.max(viewStart, fromTime);
      const to = Math.min(viewEnd, toTime);
      if (to <= from) return;
      const fromX = Math.max(0, (from - viewStart) * pixelsPerSecond);
      const toX = Math.min(viewWidth, (to - viewStart) * pixelsPerSecond);
      if (toX <= fromX) return;
      context.fillStyle = 'rgba(4, 9, 14, 0.58)';
      context.fillRect(fromX, RULER_HEIGHT, toX - fromX, waveHeight);
    };
    shadeScreenRange(0, trim.start);
    shadeScreenRange(trim.end, totalDuration);
    if (trim.start > 1e-4 || trim.end < totalDuration - 1e-4) {
      context.fillStyle = 'rgba(255, 255, 255, 0.2)';
      for (const trimTime of [trim.start, trim.end]) {
        if (trimTime < viewStart || trimTime > viewEnd) continue;
        const x = Math.round((trimTime - viewStart) * pixelsPerSecond);
        context.fillRect(x, RULER_HEIGHT, 1, waveHeight);
      }
    }

    const quarterBeatSeconds = beatDuration(source.bpm);
    const info = meterInfo(timeSignature);
    const barQuarterBeats = info.quarterBeatsPerBar;
    const gridBeatQuarterBeats = meterBeatQuarterBeats(timeSignature);
    const barSeconds = quarterBeatSeconds * barQuarterBeats;
    const gridBeatSeconds = quarterBeatSeconds * gridBeatQuarterBeats;
    const gridBeatWidthPx = gridBeatSeconds * pixelsPerSecond;
    const halfBeatWidthPx = (gridBeatSeconds / 2) * pixelsPerSecond;
    const barWidthPx = barSeconds * pixelsPerSecond;
    const gridOrigin = source.gridOffset;
    const swingShift = swingOffsetQuarterBeats(swing);
    const shiftedQuarterBeats = (value: number): number => {
      const fractional = value - Math.floor(value);
      return Math.abs(fractional - 0.5) < 1e-6 ? value + swingShift : value;
    };

    const firstBar = Math.floor((viewStart - gridOrigin) / barSeconds) - 1;
    const lastBar = Math.ceil((viewEnd - gridOrigin) / barSeconds) + 1;
    let labelStep = 1;
    while (barWidthPx * labelStep < 58) {
      labelStep *= 2;
    }

    context.fillStyle = COLORS.barLine;
    context.strokeStyle = COLORS.barLine;
    context.lineWidth = 1;
    context.font = '600 11px "Inter Variable", "Inter", "Noto Sans Arabic", system-ui, sans-serif';
    context.textBaseline = 'middle';
    context.textAlign = 'left';
    for (let bar = firstBar; bar <= lastBar; bar += 1) {
      const time = gridOrigin + bar * barSeconds;
      if (time < 0 || time > totalDuration) continue;
      const x = Math.round((time - viewStart) * pixelsPerSecond);
      if (x < -2 || x > viewWidth + 2) continue;
      context.fillRect(x, RULER_HEIGHT, 1, waveHeight);
      context.fillRect(x, RULER_HEIGHT - 7, 1, 7);
      if (bar >= 0 && bar % labelStep === 0 && x >= -20 && x <= viewWidth + 20) {
        context.fillStyle = COLORS.rulerLabel;
        context.fillText(String(bar + 1), Math.max(4, x + 5), RULER_HEIGHT / 2 + 0.5);
        context.fillStyle = COLORS.barLine;
      }
    }

    const drawGridLine = (quarterBeats: number) => {
      const time = gridOrigin + quarterBeats * quarterBeatSeconds;
      if (time < 0 || time > totalDuration) return;
      const x = Math.round((time - viewStart) * pixelsPerSecond);
      if (x < -2 || x > viewWidth + 2) return;
      context.fillStyle = COLORS.beatLine;
      context.fillRect(x, RULER_HEIGHT, 1, waveHeight);
    };
    const showHalfGrid = snap === 'half' || swing > 0;
    for (let bar = firstBar; bar <= lastBar; bar += 1) {
      const barStart = bar * barQuarterBeats;
      if (gridBeatWidthPx >= 4) {
        for (let beat = 1; beat < info.numerator; beat += 1) {
          drawGridLine(shiftedQuarterBeats(barStart + beat * gridBeatQuarterBeats));
        }
      }
      if (showHalfGrid && halfBeatWidthPx >= 4) {
        for (let beat = 0; beat < info.numerator; beat += 1) {
          drawGridLine(
            shiftedQuarterBeats(
              barStart + (beat + 0.5) * gridBeatQuarterBeats,
            ),
          );
        }
      }
    }

    // Selection boundaries and draggable handles.
    const drawHandle = (x: number, time: number, isStart: boolean) => {
      context.fillStyle = COLORS.handle;
      context.fillRect(Math.round(x), RULER_HEIGHT, 2, waveHeight);
      if (x < -12 || x > viewWidth + 12) return;
      const handleX = clamp(x - 5, 0, viewWidth - 10);
      const handleY = centerY - 24;
      drawRoundedRect(context, handleX, handleY, 10, 48, 5);
      context.fillStyle = COLORS.handle;
      context.fill();
      context.strokeStyle = COLORS.handleGrip;
      context.lineWidth = 1.3;
      for (const offset of [-4, 0, 4]) {
        context.beginPath();
        context.moveTo(handleX + 3.1, centerY + offset);
        context.lineTo(handleX + 6.9, centerY + offset);
        context.stroke();
      }
      const label = formatClock(time);
      context.font = '600 11px "Inter Variable", "Inter", "Noto Sans Arabic", system-ui, sans-serif';
      const textWidth = context.measureText(label).width;
      const boxWidth = textWidth + 12;
      const boxX = isStart
        ? clamp(x + 8, 4, viewWidth - boxWidth - 4)
        : clamp(x - boxWidth - 8, 4, viewWidth - boxWidth - 4);
      const boxY = RULER_HEIGHT + 8;
      drawRoundedRect(context, boxX, boxY, boxWidth, 20, 5);
      context.fillStyle = COLORS.handleLabelBackground;
      context.fill();
      context.fillStyle = COLORS.handleLabelText;
      context.textBaseline = 'middle';
      context.textAlign = 'left';
      context.fillText(label, boxX + 6, boxY + 10.5);
    };
    drawHandle(startX, region.start, true);
    drawHandle(endX, region.end, false);

    const positionX = (loopPosition - viewStart) * pixelsPerSecond;
    if (positionX >= -1 && positionX <= viewWidth + 1) {
      context.fillStyle = COLORS.playhead;
      context.fillRect(positionX - 0.75, 0, 1.5, viewHeight);
      context.beginPath();
      context.moveTo(positionX - 5, 0);
      context.lineTo(positionX + 5, 0);
      context.lineTo(positionX, 8);
      context.closePath();
      context.fill();
    }

    context.fillStyle = COLORS.rulerLine;
    context.fillRect(0, RULER_HEIGHT - 1, viewWidth, 1);
    context.fillStyle = COLORS.border;
    context.fillRect(0, viewHeight - 1, viewWidth, 1);
  }, [contentWidth, duration, fontsReady, loopPosition, region.end, region.start, scrollLeft, snap, source, swing, timeSignature, viewHeight, viewWidth, zoom]);

  useEffect(() => {
    draw();
  }, [draw]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const handleWheel = (event: WheelEvent) => {
      const current = propsRef.current;
      if (shouldPanWithWheel(event)) {
        event.preventDefault();
        if (element.scrollWidth > element.clientWidth + 1) {
          element.scrollLeft += panDistanceFromWheel(event);
        }
        return;
      }

      event.preventDefault();
      const metrics = metricsRef.current;
      const nextZoom = zoomFromWheel(metrics.zoom, event.deltaY, MIN_LOOP_ZOOM, MAX_LOOP_ZOOM);
      if (Math.abs(nextZoom - metrics.zoom) < 1e-6) return;

      const rect = element.getBoundingClientRect();
      const pointerX = clamp(event.clientX - rect.left, 0, element.clientWidth);
      const time = (element.scrollLeft + pointerX) / metrics.pxPerSec;
      pendingPointerZoomRef.current = { time, pointerX };
      current.onZoom(nextZoom);
    };
    element.addEventListener('wheel', handleWheel, { passive: false });
    return () => element.removeEventListener('wheel', handleWheel);
  }, []);

  const pointerTime = useCallback((clientX: number): number => {
    const element = scrollRef.current;
    const canvas = canvasRef.current;
    const current = propsRef.current;
    if (!element || !canvas) return 0;
    const rect = canvas.getBoundingClientRect();
    const x = clamp(clientX - rect.left, 0, rect.width);
    const seconds = (element.scrollLeft + x) / Math.max(0.0001, (rect.width / Math.max(0.001, current.source.duration)) * current.zoom);
    return clamp(seconds, 0, current.source.duration);
  }, []);

  const currentRegion = () => propsRef.current.region;

  const stopIfPlaying = () => {
    const transport = useTransportStore.getState();
    if (transport.playingMode !== 'idle' || transport.preparingSong) {
      transport.stopAll();
    }
  };

  const commitRegion = (next: Region): boolean => {
    const ui = useUiStore.getState();
    const current = currentRegion();
    const trim = sourceTrimBounds(source);
    const clampedNext = {
      start: clamp(next.start, trim.start, trim.end),
      end: clamp(next.end, trim.start, trim.end),
    };
    if (clampedNext.end - clampedNext.start < MIN_LOOP_SECONDS) {
      return false;
    }
    if (
      Math.abs(clampedNext.start - current.start) < 1e-6 &&
      Math.abs(clampedNext.end - current.end) < 1e-6
    ) {
      return false;
    }
    ui.clearLoopSelection();
    ui.setRegion(source.id, clampedNext);
    return true;
  };

  const updateHandleDrag = (drag: DragState, rawTime: number): boolean => {
    const current = propsRef.current;
    const currentRegionValue = current.region;
    const trim = sourceTrimBounds(current.source);
    if (drag.mode === 'start') {
      const maxStart = Math.max(trim.start, currentRegionValue.end - MIN_LOOP_SECONDS);
      const nextStart = clamp(
        snapTime(
          rawTime,
          current.snap,
          current.source.bpm,
          current.source.gridOffset,
          current.source.duration,
          current.timeSignature,
          current.swing,
        ),
        trim.start,
        maxStart,
      );
      return commitRegion({ start: nextStart, end: currentRegionValue.end });
    }
    if (drag.mode === 'end') {
      const minEnd = Math.min(trim.end, currentRegionValue.start + MIN_LOOP_SECONDS);
      const nextEnd = clamp(
        snapTime(
          rawTime,
          current.snap,
          current.source.bpm,
          current.source.gridOffset,
          current.source.duration,
          current.timeSignature,
          current.swing,
        ),
        minEnd,
        trim.end,
      );
      return commitRegion({ start: currentRegionValue.start, end: nextEnd });
    }
    return false;
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const current = propsRef.current;
    const rawTime = pointerTime(event.clientX);
    event.preventDefault();

    if (y < RULER_HEIGHT) {
      useTransportStore.getState().seekLoop(rawTime);
      return;
    }

    const metrics = metricsRef.current;
    const maxScroll = Math.max(0, current.source.duration * metrics.pxPerSec - rect.width);
    const scroll = clamp(scrollRef.current?.scrollLeft ?? 0, 0, maxScroll);
    const viewStart = scroll / metrics.pxPerSec;
    const startX = (current.region.start - viewStart) * metrics.pxPerSec;
    const endX = (current.region.end - viewStart) * metrics.pxPerSec;
    const nearStart = Math.abs(x - startX) <= HANDLE_HIT_RADIUS;
    const nearEnd = Math.abs(x - endX) <= HANDLE_HIT_RADIUS;

    let mode: DragMode = 'pending';
    if (nearStart && nearEnd) {
      mode = Math.abs(x - startX) <= Math.abs(x - endX) ? 'start' : 'end';
    } else if (nearStart) {
      mode = 'start';
    } else if (nearEnd) {
      mode = 'end';
    }

    const drag: DragState = {
      pointerId: event.pointerId,
      mode,
      downX: event.clientX,
      downY: event.clientY,
      pointerTime: rawTime,
      anchorTime: clamp(
        snapTime(
          rawTime,
          current.snap,
          current.source.bpm,
          current.source.gridOffset,
          current.source.duration,
          current.timeSignature,
          current.swing,
        ),
        sourceTrimBounds(current.source).start,
        sourceTrimBounds(current.source).end,
      ),
      endTime: current.region.end,
      rawTime,
      moved: false,
      changed: false,
    };
    dragRef.current = drag;
    canvas.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      if (x < 0 || x > rect.width) {
        canvas.style.cursor = 'default';
        return;
      }
      const metrics = metricsRef.current;
      const scroll = scrollRef.current?.scrollLeft ?? 0;
      const viewStart = scroll / metrics.pxPerSec;
      const current = propsRef.current;
      const startX = (current.region.start - viewStart) * metrics.pxPerSec;
      const endX = (current.region.end - viewStart) * metrics.pxPerSec;
      canvas.style.cursor =
        Math.abs(x - startX) <= HANDLE_HIT_RADIUS || Math.abs(x - endX) <= HANDLE_HIT_RADIUS
          ? 'ew-resize'
          : 'crosshair';
      return;
    }
    const dx = event.clientX - drag.downX;
    const dy = event.clientY - drag.downY;
    if (!drag.moved) {
      if (Math.abs(dx) < MIN_DRAG_DISTANCE && Math.abs(dy) < MIN_DRAG_DISTANCE) {
        return;
      }
      drag.moved = true;
      if (drag.mode === 'pending') {
        drag.mode = 'create';
        stopIfPlaying();
      } else {
        stopIfPlaying();
      }
    }
    const current = propsRef.current;
    const rawTime = pointerTime(event.clientX);
    drag.rawTime = rawTime;
    if (drag.mode === 'create') {
      const trim = sourceTrimBounds(current.source);
      const time = clamp(
        snapTime(
          rawTime,
          current.snap,
          current.source.bpm,
          current.source.gridOffset,
          current.source.duration,
          current.timeSignature,
          current.swing,
        ),
        trim.start,
        trim.end,
      );
      const start = Math.min(drag.anchorTime, time);
      const end = Math.max(drag.anchorTime, time);
      if (end - start >= MIN_LOOP_SECONDS) {
        if (commitRegion({ start, end })) {
          drag.changed = true;
        }
      }
    } else if (updateHandleDrag(drag, rawTime)) {
      drag.changed = true;
    }
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const drag = dragRef.current;
    if (!canvas || !drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    try {
      canvas.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture may already have been released.
    }
    if (drag.mode === 'pending' && !drag.moved) {
      useTransportStore.getState().seekLoop(drag.rawTime);
    } else if (drag.moved && drag.changed) {
      const nextRegion = useUiStore.getState().regions[propsRef.current.source.id];
      if (nextRegion) {
        useTransportStore.getState().seekLoop(nextRegion.start);
      }
    }
  };

  const handlePointerCancel = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    dragRef.current = null;
    try {
      canvas.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture may already have been released.
    }
  };

  const handlePointerLeave = () => {
    if (!dragRef.current && canvasRef.current) {
      canvasRef.current.style.cursor = 'crosshair';
    }
  };

  return (
    <div
      className="wave-scroll"
      ref={scrollRef}
      onScroll={(event) => setScrollLeft(event.currentTarget.scrollLeft)}
      dir="ltr"
    >
      <div className="wave-spacer" style={{ width: `${contentWidth}px`, height: `${viewHeight}px` }}>
        <canvas
          ref={canvasRef}
          className="wave-canvas"
          style={{ width: `${viewWidth}px`, height: `${viewHeight}px` }}
          aria-label={t('waveform.ariaLabel')}
          role="img"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onPointerLeave={handlePointerLeave}
        />
      </div>
    </div>
  );
}
