import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { audioEngine } from '@audio/engine';
import { peakRangeForSamples } from '@audio/peaks';
import { WHEEL_ZOOM_SENSITIVITY } from '@shared/constants';
import { beatDuration } from '@shared/grid';
import { meterBeatQuarterBeats, meterInfo, swingOffsetQuarterBeats } from '@shared/meter';
import type { Source, TimeSignature } from '@shared/types';
import { clamp } from '@shared/util';
import { MIN_ASSISTANT_VIEW_SECONDS } from '@/utils/startAssistant';
import { panDistanceFromWheel, shouldPanWithWheel } from '@/utils/wheelZoom';

const RULER_HEIGHT = 24;

const COLORS = {
  background: '#0c131a',
  ruler: '#0f1821',
  rulerLine: 'rgba(255,255,255,0.08)',
  barLine: 'rgba(213,231,246,0.18)',
  beatLine: 'rgba(213,231,246,0.06)',
  rulerLabel: '#b6c8d7',
  wave: 'rgba(93, 149, 204, 0.64)',
  selectedWave: '#7ec4ff',
  selectionTint: 'rgba(111,183,255,0.09)',
  startLine: '#b6f36a',
  startGlow: 'rgba(182, 243, 106, 0.35)',
  baseLine: 'rgba(255,255,255,0.09)',
  border: 'rgba(255,255,255,0.07)',
} as const;

interface LoopStartWaveformProps {
  source: Source;
  bpm: number;
  timeSignature: TimeSignature;
  swing: number;
  loopStart: number;
  loopEnd: number;
  viewStart: number;
  viewDuration: number;
  ariaLabel: string;
  onLoopStartChange: (time: number) => void;
  onViewChange: (viewStart: number, viewDuration: number) => void;
}

export function LoopStartWaveform({
  source,
  bpm,
  timeSignature,
  swing,
  loopStart,
  loopEnd,
  viewStart,
  viewDuration,
  ariaLabel,
  onLoopStartChange,
  onViewChange,
}: LoopStartWaveformProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragPointerRef = useRef<number | null>(null);
  const latestRef = useRef({
    source,
    bpm,
    timeSignature,
    swing,
    loopStart,
    loopEnd,
    viewStart,
    viewDuration,
    onLoopStartChange,
    onViewChange,
  });
  const [size, setSize] = useState({ width: 0, height: 0 });

  latestRef.current = {
    source,
    bpm,
    timeSignature,
    swing,
    loopStart,
    loopEnd,
    viewStart,
    viewDuration,
    onLoopStartChange,
    onViewChange,
  };

  useLayoutEffect(() => {
    const element = wrapRef.current;
    if (!element) return;
    const measure = () => {
      setSize({
        width: Math.max(1, element.clientWidth),
        height: Math.max(1, element.clientHeight),
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = wrapRef.current;
    if (!element) return;
    const handleWheel = (event: WheelEvent) => {
      const current = latestRef.current;
      const duration = Math.max(0.001, current.source.duration);
      const width = Math.max(1, element.clientWidth);

      if (shouldPanWithWheel(event)) {
        event.preventDefault();
        const maxStart = Math.max(0, duration - current.viewDuration);
        if (maxStart <= 0) return;
        const seconds = (panDistanceFromWheel(event) / width) * current.viewDuration;
        current.onViewChange(
          clamp(current.viewStart + seconds, 0, maxStart),
          current.viewDuration,
        );
        return;
      }

      event.preventDefault();
      if (event.deltaY === 0) return;
      const rect = element.getBoundingClientRect();
      const fraction = clamp((event.clientX - rect.left) / width, 0, 1);
      const pointerTime = current.viewStart + fraction * current.viewDuration;
      const minimum = Math.min(duration, MIN_ASSISTANT_VIEW_SECONDS);
      const factor = Math.exp(-event.deltaY * WHEEL_ZOOM_SENSITIVITY);
      const nextDuration = clamp(current.viewDuration / factor, minimum, duration);
      if (Math.abs(nextDuration - current.viewDuration) < 1e-6) return;
      const nextStart = clamp(
        pointerTime - fraction * nextDuration,
        0,
        Math.max(0, duration - nextDuration),
      );
      current.onViewChange(nextStart, nextDuration);
    };
    element.addEventListener('wheel', handleWheel, { passive: false });
    return () => element.removeEventListener('wheel', handleWheel);
  }, []);

  const timeFromClientX = useCallback((clientX: number): number => {
    const element = wrapRef.current;
    if (!element) return 0;
    const current = latestRef.current;
    const rect = element.getBoundingClientRect();
    const fraction = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    return clamp(
      current.viewStart + fraction * current.viewDuration,
      0,
      current.source.duration,
    );
  }, []);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.width <= 0 || size.height <= 0 || viewDuration <= 0) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    const dpr = window.devicePixelRatio || 1;
    const pixelWidth = Math.max(1, Math.round(size.width * dpr));
    const pixelHeight = Math.max(1, Math.round(size.height * dpr));
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, size.width, size.height);
    context.direction = 'ltr';

    const totalDuration = source.duration;
    const viewEnd = viewStart + viewDuration;
    const pixelsPerSecond = size.width / viewDuration;
    const waveTop = RULER_HEIGHT;
    const waveHeight = Math.max(1, size.height - RULER_HEIGHT);
    const centerY = waveTop + waveHeight / 2;
    const amplitude = waveHeight * 0.45;

    context.fillStyle = COLORS.background;
    context.fillRect(0, 0, size.width, size.height);
    context.fillStyle = COLORS.ruler;
    context.fillRect(0, 0, size.width, RULER_HEIGHT);

    const buffer = audioEngine.getSourceBuffer(source.id);
    const peaks = audioEngine.getSourcePeaks(source.id);
    const channels: Float32Array[] = [];
    if (buffer) {
      for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
        channels.push(buffer.getChannelData(channel));
      }
    }

    const drawWaveform = (color: string, startX: number, endX: number) => {
      if (!buffer || !peaks || channels.length === 0) return;
      const fromX = Math.max(0, Math.floor(startX));
      const toX = Math.min(Math.ceil(size.width), Math.ceil(endX));
      context.save();
      context.beginPath();
      context.rect(fromX, waveTop, Math.max(0, toX - fromX), waveHeight);
      context.clip();
      context.fillStyle = color;
      for (let x = fromX; x < toX; x += 1) {
        const time0 = viewStart + x / pixelsPerSecond;
        const time1 = time0 + 1 / pixelsPerSecond;
        if (time1 <= 0 || time0 >= totalDuration) continue;
        const fromSample = Math.max(0, time0 * buffer.sampleRate);
        const toSample = Math.min(buffer.length, time1 * buffer.sampleRate);
        if (toSample <= fromSample) continue;
        const range = peakRangeForSamples(peaks, channels, fromSample, toSample);
        const top = centerY - range.max * amplitude;
        const bottom = centerY - range.min * amplitude;
        context.fillRect(x, top, 1, Math.max(1, bottom - top));
      }
      context.restore();
    };

    drawWaveform(COLORS.wave, 0, size.width);

    const loopStartX = (loopStart - viewStart) * pixelsPerSecond;
    const loopEndX = (loopEnd - viewStart) * pixelsPerSecond;
    const visibleStartX = Math.max(0, Math.min(size.width, loopStartX));
    const visibleEndX = Math.max(0, Math.min(size.width, loopEndX));
    if (visibleEndX > visibleStartX) {
      context.fillStyle = COLORS.selectionTint;
      context.fillRect(visibleStartX, waveTop, visibleEndX - visibleStartX, waveHeight);
      drawWaveform(COLORS.selectedWave, visibleStartX, visibleEndX);
    }

    context.fillStyle = COLORS.baseLine;
    context.fillRect(0, Math.round(centerY), size.width, 1);

    const quarterBeatSeconds = beatDuration(bpm);
    const info = meterInfo(timeSignature);
    const barQuarterBeats = info.quarterBeatsPerBar;
    const gridBeatQuarterBeats = meterBeatQuarterBeats(timeSignature);
    const beatSeconds = quarterBeatSeconds * gridBeatQuarterBeats;
    const barSeconds = quarterBeatSeconds * barQuarterBeats;
    const beatWidth = beatSeconds * pixelsPerSecond;
    const barWidth = barSeconds * pixelsPerSecond;
    const firstBar = Math.max(0, Math.ceil((viewStart - loopStart) / barSeconds - 1e-9));
    const lastBar = Math.floor((viewEnd - loopStart) / barSeconds + 1e-9);
    let labelStep = 1;
    while (barWidth * labelStep < 58) {
      labelStep *= 2;
    }
    const swingShift = swingOffsetQuarterBeats(swing);
    const shiftedQuarterBeats = (value: number): number => {
      const fractional = value - Math.floor(value);
      return Math.abs(fractional - 0.5) < 1e-6 ? value + swingShift : value;
    };
    const drawBeatLine = (relativeQuarterBeats: number) => {
      const time = loopStart + relativeQuarterBeats * quarterBeatSeconds;
      if (time < viewStart || time > viewEnd || time > totalDuration) return;
      const x = Math.round((time - viewStart) * pixelsPerSecond);
      context.fillStyle = COLORS.beatLine;
      context.fillRect(x, waveTop, 1, waveHeight);
    };
    if (beatWidth >= 6) {
      for (let bar = firstBar; bar <= lastBar; bar += 1) {
        const barStart = bar * barQuarterBeats;
        for (let beat = 1; beat < info.numerator; beat += 1) {
          drawBeatLine(shiftedQuarterBeats(barStart + beat * gridBeatQuarterBeats));
        }
        if (swing > 0 && beatWidth / 2 >= 6) {
          for (let beat = 0; beat < info.numerator; beat += 1) {
            drawBeatLine(
              shiftedQuarterBeats(
                barStart + (beat + 0.5) * gridBeatQuarterBeats,
              ),
            );
          }
        }
      }
    }

    context.font = '600 10.5px "Inter Variable", "Inter", "Noto Sans Arabic", system-ui, sans-serif';
    context.textBaseline = 'middle';
    context.textAlign = 'left';
    for (let bar = firstBar; bar <= lastBar; bar += 1) {
      const time = loopStart + bar * barSeconds;
      if (time < viewStart || time > viewEnd || time > totalDuration) continue;
      const x = Math.round((time - viewStart) * pixelsPerSecond);
      if (x < -2 || x > size.width + 2) continue;
      context.fillStyle = COLORS.barLine;
      context.fillRect(x, waveTop, 1, waveHeight);
      context.fillRect(x, RULER_HEIGHT - 7, 1, 7);
      if (bar % labelStep === 0) {
        context.fillStyle = COLORS.rulerLabel;
        context.fillText(String(bar + 1), Math.max(4, x + 4), RULER_HEIGHT / 2 + 0.5);
      }
    }

    const markerX = Math.round((loopStart - viewStart) * pixelsPerSecond);
    if (markerX >= -2 && markerX <= size.width + 2) {
      context.fillStyle = COLORS.startGlow;
      context.fillRect(markerX - 3, waveTop, 7, waveHeight);
      context.fillStyle = COLORS.startLine;
      context.fillRect(markerX, 0, 2, size.height);
      context.beginPath();
      context.moveTo(markerX - 4, 0);
      context.lineTo(markerX + 6, 0);
      context.lineTo(markerX + 1, 9);
      context.closePath();
      context.fill();
    }

    context.fillStyle = COLORS.rulerLine;
    context.fillRect(0, RULER_HEIGHT - 1, size.width, 1);
    context.fillStyle = COLORS.border;
    context.fillRect(0, size.height - 1, size.width, 1);
  }, [bpm, loopEnd, loopStart, size.height, size.width, source, swing, timeSignature, viewDuration, viewStart]);

  useEffect(() => {
    draw();
  }, [draw]);

  return (
    <div
      className="start-assistant-waveform"
      ref={wrapRef}
      dir="ltr"
    >
      <canvas
        ref={canvasRef}
        className="start-assistant-waveform-canvas"
        role="img"
        aria-label={ariaLabel}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          dragPointerRef.current = event.pointerId;
          event.currentTarget.setPointerCapture(event.pointerId);
          onLoopStartChange(timeFromClientX(event.clientX));
        }}
        onPointerMove={(event) => {
          if (dragPointerRef.current !== event.pointerId) return;
          onLoopStartChange(timeFromClientX(event.clientX));
        }}
        onPointerUp={(event) => {
          if (dragPointerRef.current !== event.pointerId) return;
          dragPointerRef.current = null;
          try {
            event.currentTarget.releasePointerCapture(event.pointerId);
          } catch {
            // Pointer capture may already have been released.
          }
        }}
        onPointerCancel={() => {
          dragPointerRef.current = null;
        }}
      />
    </div>
  );
}
