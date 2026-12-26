import {
  AUDIO_SAMPLE_RATE,
} from '@shared/constants';
import { meterInfo, swingOffsetQuarterBeats } from '@shared/meter';
import type { ProjectData, TimeSignature } from '@shared/types';
import { clamp } from '@shared/util';
import {
  buildArrangementIndex,
  clipFadeDurations,
  clipDurationSeconds,
  clipLinearGain,
  clipLoopSegment,
  clipStartSeconds,
  loopRawDuration,
  songEndSeconds,
} from './arrangement';
import { computePeaks, type PeakData } from './peaks';
import { normalizeChannels, peakLevel } from './wav';
import { stretchLoop } from './wsola';

const CLICK_GAIN = 0.34;
const PLAYBACK_START_DELAY = 0.03;
const PLAYBACK_FADE_IN = 0.004;
const STOP_FADE = 0.012;
const MAX_PREPARED_CACHE = 64;
const MAX_CLICK_CACHE = 16;

export type PlaybackKind = 'loop' | 'song' | 'audition';

export interface LoopPreviewOptions {
  sourceId: string;
  sourceBpm: number;
  gridOffset: number;
  start: number;
  end: number;
  startPos: number;
  loopEnabled: boolean;
  metronome: boolean;
  timeSignature: TimeSignature;
  swing: number;
}

export interface AuditionOptions {
  loopId: string;
  sourceId: string;
  sourceBpm: number;
  gridOffset: number;
  start: number;
  end: number;
  metronome: boolean;
  timeSignature: TimeSignature;
  swing: number;
}

export interface SongPlaybackOptions {
  project: ProjectData;
  startPos: number;
  metronome: boolean;
  shouldStart?: () => boolean;
}

export interface RenderedAudio {
  channels: Float32Array[];
  sampleRate: number;
  duration: number;
  peakBefore: number;
  normalized: boolean;
  gain: number;
}

export interface RenderLoopOptions {
  onStage?: (stage: 'preparing' | 'rendering') => void;
  sourceId: string;
  sourceBpm: number;
  start: number;
  end: number;
  /** When set, the loop is time-stretched to this tempo. */
  targetBpm: number | null;
  repeats: number;
  fadeMs: number;
  normalize: boolean;
  sampleRate: number;
}

export interface RenderSongOptions {
  normalize: boolean;
  sampleRate: number;
  onProgress?: (completed: number, total: number) => void;
  onStage?: (stage: 'preparing' | 'rendering') => void;
  /** Render only this track, used for aligned stem exports. */
  trackId?: string;
  /** Optional excerpt start in seconds on the project timeline. */
  startSeconds?: number;
  /** Optional excerpt end in seconds on the project timeline. */
  endSeconds?: number;
}

interface ActivePlayback {
  kind: PlaybackKind;
  startedAt: number;
  startPosition: number;
  loopStart?: number;
  loopEnd?: number;
  loopEnabled?: boolean;
  songEnd?: number;
  sourceId?: string;
  loopId?: string;
  masterGain: GainNode;
  sources: AudioBufferSourceNode[];
  clickSource: AudioBufferSourceNode | null;
  clickGain: GainNode | null;
  beatBpm: number;
  gridOffset: number;
  clickTimeSignature: TimeSignature;
  clickSwing: number;
}

interface ClickEvent {
  offsetSeconds: number;
  amplitude: number;
  frequency: number;
  decay: number;
}

interface ClickPattern {
  buffer: AudioBuffer;
  barDuration: number;
  events: ClickEvent[];
}

function mod(value: number, modulus: number): number {
  return ((value % modulus) + modulus) % modulus;
}

function channelsOf(buffer: AudioBuffer): Float32Array[] {
  const channels: Float32Array[] = [];
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    channels.push(buffer.getChannelData(channel));
  }
  return channels;
}

function copyChannels(channels: Float32Array[]): Float32Array[] {
  return channels.map((channel) => channel.slice());
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private sourceBuffers = new Map<string, AudioBuffer>();
  private peaks = new Map<string, PeakData>();
  private prepared = new Map<string, Promise<AudioBuffer>>();
  private clickBuffers = new Map<string, ClickPattern>();
  private active: ActivePlayback | null = null;
  private generation = 0;
  private preparingSong = false;

  get contextSampleRate(): number {
    return this.ensureContext().sampleRate;
  }

  private ensureContext(): AudioContext {
    if (this.ctx) {
      return this.ctx;
    }
    let context: AudioContext;
    try {
      context = new AudioContext({ sampleRate: AUDIO_SAMPLE_RATE, latencyHint: 'interactive' });
    } catch {
      context = new AudioContext({ latencyHint: 'interactive' });
    }
    this.ctx = context;
    return context;
  }

  async resume(): Promise<void> {
    const context = this.ensureContext();
    if (context.state === 'suspended') {
      await context.resume();
    }
  }

  async decodeAudioBuffer(data: ArrayBuffer): Promise<AudioBuffer> {
    const context = this.ensureContext();
    // decodeAudioData detaches its input, so give it a private copy.
    const copy = data.slice(0);
    return context.decodeAudioData(copy);
  }

  registerSourceBuffer(id: string, buffer: AudioBuffer): void {
    this.sourceBuffers.set(id, buffer);
    this.peaks.set(id, computePeaks(channelsOf(buffer)));
    this.clearPreparedForSource(id);
  }

  replaceSourceBuffers(entries: Array<[string, AudioBuffer]>): void {
    this.stop();
    this.sourceBuffers.clear();
    this.peaks.clear();
    this.prepared.clear();
    for (const [id, buffer] of entries) {
      this.sourceBuffers.set(id, buffer);
      this.peaks.set(id, computePeaks(channelsOf(buffer)));
    }
  }

  clearSourceBuffers(): void {
    this.replaceSourceBuffers([]);
  }

  getSourceBuffer(id: string): AudioBuffer | null {
    return this.sourceBuffers.get(id) ?? null;
  }

  getSourcePeaks(id: string): PeakData | null {
    return this.peaks.get(id) ?? null;
  }

  hasSourceBuffer(id: string): boolean {
    return this.sourceBuffers.has(id);
  }

  private clearPreparedForSource(sourceId: string): void {
    const prefix = `${sourceId}|`;
    for (const key of this.prepared.keys()) {
      if (key.startsWith(prefix)) {
        this.prepared.delete(key);
      }
    }
  }

  private async getContext(): Promise<AudioContext> {
    const context = this.ensureContext();
    await this.resume();
    return context;
  }

  private createBuffer(channels: Float32Array[], sampleRate: number): AudioBuffer {
    const context = this.ensureContext();
    const buffer = context.createBuffer(channels.length, channels[0]?.length ?? 0, sampleRate);
    for (let channel = 0; channel < channels.length; channel += 1) {
      buffer.copyToChannel((channels[channel] ?? new Float32Array(0)) as Float32Array<ArrayBuffer>, channel);
    }
    return buffer;
  }

  /**
   * Crop a source region and, when a different target tempo is requested,
   * time-stretch it with pitch preserved. Buffers are cached by their exact
   * source region and target length.
   */
  async prepareSourceLoop(
    sourceId: string,
    sourceBpm: number,
    start: number,
    end: number,
    targetBpm: number | null,
  ): Promise<AudioBuffer> {
    const context = this.ensureContext();
    const sourceBuffer = this.sourceBuffers.get(sourceId);
    if (!sourceBuffer) {
      throw new Error(`Audio source is not loaded: ${sourceId}`);
    }
    const sampleRate = sourceBuffer.sampleRate;
    const startSample = clamp(Math.round(start * sampleRate), 0, sourceBuffer.length - 1);
    const endSample = clamp(Math.round(end * sampleRate), startSample + 1, sourceBuffer.length);
    const rawLength = endSample - startSample;
    const stretch = Boolean(targetBpm && Math.abs(targetBpm - sourceBpm) > 0.0001 * sourceBpm);
    const targetLength = stretch
      ? Math.max(1, Math.round(rawLength * (sourceBpm / (targetBpm as number))))
      : rawLength;
    const key = `${sourceId}|${startSample}|${endSample}|${targetLength}`;
    const cached = this.prepared.get(key);
    if (cached) {
      return cached;
    }

    const task = (async (): Promise<AudioBuffer> => {
      const channelCount = Math.min(2, sourceBuffer.numberOfChannels);
      if (!stretch || targetLength === rawLength) {
        const buffer = context.createBuffer(channelCount, rawLength, sampleRate);
        for (let channel = 0; channel < channelCount; channel += 1) {
          buffer.copyToChannel(
            sourceBuffer.getChannelData(channel).subarray(startSample, endSample),
            channel,
          );
        }
        return buffer;
      }
      const inputChannels: Float32Array[] = [];
      for (let channel = 0; channel < channelCount; channel += 1) {
        inputChannels.push(
          sourceBuffer.getChannelData(channel).slice(startSample, endSample),
        );
      }
      const stretched = await stretchLoop(inputChannels, targetLength, sampleRate);
      return this.createBuffer(stretched.channels, sampleRate);
    })();

    this.prepared.set(key, task);
    task.catch(() => {
      this.prepared.delete(key);
    });
    while (this.prepared.size > MAX_PREPARED_CACHE) {
      const firstKey = this.prepared.keys().next().value as string | undefined;
      if (!firstKey) break;
      this.prepared.delete(firstKey);
    }
    return task;
  }

  async prepareProjectLoops(
    project: ProjectData,
    onProgress?: (completed: number, total: number) => void,
  ): Promise<Map<string, AudioBuffer>> {
    const index = buildArrangementIndex(project);
    const needed = new Map<string, { sourceId: string; sourceBpm: number; start: number; end: number }>();
    for (const clip of project.clips) {
      const loop = index.loopById.get(clip.loopId);
      const source = loop ? index.sourceById.get(loop.sourceId) : undefined;
      if (!loop || !source) continue;
      if (!this.sourceBuffers.has(source.id)) continue;
      if (!needed.has(loop.id)) {
        needed.set(loop.id, {
          sourceId: source.id,
          sourceBpm: source.bpm,
          start: loop.start,
          end: loop.end,
        });
      }
    }
    const buffers = new Map<string, AudioBuffer>();
    let completed = 0;
    for (const [loopId, info] of needed) {
      const buffer = await this.prepareSourceLoop(
        info.sourceId,
        info.sourceBpm,
        info.start,
        info.end,
        project.syncToTempo ? project.bpm : null,
      );
      buffers.set(loopId, buffer);
      completed += 1;
      onProgress?.(completed, needed.size);
    }
    return buffers;
  }

  private newMasterGain(context: BaseAudioContext, startAt: number): GainNode {
    const master = context.createGain();
    master.gain.setValueAtTime(0, context.currentTime);
    master.gain.setValueAtTime(0, startAt);
    master.gain.linearRampToValueAtTime(1, startAt + PLAYBACK_FADE_IN);
    master.connect(context.destination);
    return master;
  }

  private clickPatternFor(
    bpm: number,
    timeSignature: TimeSignature,
    swing: number,
  ): ClickPattern {
    const context = this.ensureContext();
    const key = `${bpm.toFixed(4)}|${timeSignature}|${Math.round(swing)}`;
    const cached = this.clickBuffers.get(key);
    if (cached) {
      return cached;
    }
    const quarterBeat = 60 / bpm;
    const info = meterInfo(timeSignature);
    const barDuration = quarterBeat * info.quarterBeatsPerBar;
    const length = Math.max(1, Math.round(barDuration * context.sampleRate));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    const clickLength = Math.max(1, Math.min(Math.round(0.024 * context.sampleRate), length));
    const events: ClickEvent[] = [];
    const addEvent = (quarterOffset: number, accent: 'strong' | 'secondary' | 'normal' | 'soft') => {
      const offsetSeconds = quarterOffset * quarterBeat;
      if (offsetSeconds < 0 || offsetSeconds >= barDuration - 1e-6) return;
      const frequency =
        accent === 'strong' ? 1850 : accent === 'secondary' ? 1500 : 1250;
      const amplitude =
        accent === 'strong' ? 0.95 : accent === 'secondary' ? 0.76 : accent === 'soft' ? 0.36 : 0.6;
      const decay = accent === 'strong' ? 120 : 150;
      events.push({ offsetSeconds, amplitude, frequency, decay });
    };
    const swingShift = swingOffsetQuarterBeats(swing);
    if (info.denominator === 4) {
      for (let beat = 0; beat < info.numerator; beat += 1) {
        addEvent(beat, beat === 0 ? 'strong' : 'normal');
      }
      if (swing > 0) {
        for (let beat = 0; beat < info.numerator; beat += 1) {
          addEvent(beat + 0.5 + swingShift, 'soft');
        }
      }
    } else {
      for (let beat = 0; beat < info.numerator; beat += 1) {
        let position = beat * info.quarterBeatsPerGridBeat;
        const fractional = position - Math.floor(position);
        if (Math.abs(fractional - 0.5) < 1e-6) {
          position += swingShift;
        }
        addEvent(
          position,
          beat === 0 ? 'strong' : beat === 3 ? 'secondary' : 'normal',
        );
      }
    }
    events.sort((left, right) => left.offsetSeconds - right.offsetSeconds);
    for (const event of events) {
      const start = Math.round(event.offsetSeconds * context.sampleRate);
      for (let index = 0; index < clickLength && start + index < length; index += 1) {
        const local = index / context.sampleRate;
        const envelope =
          Math.exp(-local * event.decay) * Math.min(1, local / 0.0008);
        data[start + index] +=
          Math.sin(2 * Math.PI * event.frequency * local) *
          envelope *
          event.amplitude;
      }
    }
    const pattern: ClickPattern = { buffer, barDuration, events };
    this.clickBuffers.set(key, pattern);
    while (this.clickBuffers.size > MAX_CLICK_CACHE) {
      const oldest = this.clickBuffers.keys().next().value as string | undefined;
      if (!oldest) break;
      this.clickBuffers.delete(oldest);
    }
    return pattern;
  }

  private stopClick(active: ActivePlayback, when: number): void {
    const node = active.clickSource;
    const gain = active.clickGain;
    active.clickSource = null;
    active.clickGain = null;
    if (node) {
      try {
        node.stop(when + 0.005);
      } catch {
        // The node may already have ended.
      }
    }
    if (gain) {
      setTimeout(() => {
        try {
          gain.disconnect();
        } catch {
          // Already disconnected.
        }
      }, 60);
    }
  }

  private scheduleClick(active: ActivePlayback, atContextTime: number, position: number): void {
    if (!Number.isFinite(active.beatBpm) || active.beatBpm <= 0) {
      return;
    }
    const context = this.ensureContext();
    this.stopClick(active, context.currentTime);
    const pattern = this.clickPatternFor(
      active.beatBpm,
      active.clickTimeSignature,
      active.clickSwing,
    );
    if (pattern.events.length === 0) {
      return;
    }
    const origin = active.gridOffset;
    let delay = 0;
    let event = pattern.events[0]!;
    if (position <= origin + 1e-9) {
      delay = Math.max(0, origin - position);
    } else {
      const relative = position - origin;
      const barIndex = Math.floor(relative / pattern.barDuration);
      const phase = relative - barIndex * pattern.barDuration;
      let next = pattern.events.find((item) => item.offsetSeconds >= phase - 1e-6);
      let eventBar = barIndex;
      if (!next) {
        next = pattern.events[0]!;
        eventBar += 1;
      }
      const target = origin + eventBar * pattern.barDuration + next.offsetSeconds;
      delay = Math.max(0, target - position);
      event = next;
    }
    const source = context.createBufferSource();
    source.buffer = pattern.buffer;
    source.loop = true;
    source.loopStart = 0;
    source.loopEnd = pattern.buffer.duration;
    const gain = context.createGain();
    gain.gain.value = CLICK_GAIN;
    source.connect(gain);
    gain.connect(active.masterGain);
    const offset = clamp(
      event.offsetSeconds,
      0,
      Math.max(0, pattern.buffer.duration - 1e-4),
    );
    try {
      source.start(atContextTime + delay, offset);
    } catch {
      return;
    }
    active.clickSource = source;
    active.clickGain = gain;
  }

  private createActiveSong(project: ProjectData, startPos: number, startAt: number, master: GainNode): ActivePlayback {
    return {
      kind: 'song',
      startedAt: startAt,
      startPosition: startPos,
      songEnd: songEndSeconds(project),
      masterGain: master,
      sources: [],
      clickSource: null,
      clickGain: null,
      beatBpm: project.bpm,
      gridOffset: 0,
      clickTimeSignature: project.timeSignature,
      clickSwing: project.swing,
    };
  }

  async playLoopPreview(options: LoopPreviewOptions): Promise<boolean> {
    const generation = ++this.generation;
    const context = await this.getContext();
    if (generation !== this.generation) {
      return false;
    }
    const buffer = this.sourceBuffers.get(options.sourceId);
    if (!buffer) {
      return false;
    }
    const start = clamp(options.start, 0, buffer.duration);
    const end = clamp(options.end, start + 0.001, buffer.duration);
    let startPos = options.startPos;
    if (startPos < start || startPos >= end) {
      startPos = start;
    }
    if (!Number.isFinite(startPos)) {
      startPos = start;
    }
    const loopEnabled = options.loopEnabled;
    if (!loopEnabled && end - startPos <= 0.005) {
      startPos = start;
    }
    this.stopActive();

    const source = this.sourceBuffers.get(options.sourceId);
    if (!source) {
      return false;
    }
    const node = context.createBufferSource();
    node.buffer = source;
    node.loop = loopEnabled;
    node.loopStart = start;
    node.loopEnd = end;
    const master = this.newMasterGain(context, context.currentTime + PLAYBACK_START_DELAY);
    node.connect(master);
    const startAt = context.currentTime + PLAYBACK_START_DELAY;
    try {
      if (loopEnabled) {
        node.start(startAt, startPos);
      } else {
        node.start(startAt, startPos);
        node.stop(startAt + (end - startPos));
      }
    } catch {
      return false;
    }
    const active: ActivePlayback = {
      kind: 'loop',
      startedAt: startAt,
      startPosition: startPos,
      loopStart: start,
      loopEnd: end,
      loopEnabled,
      sourceId: options.sourceId,
      masterGain: master,
      sources: [node],
      clickSource: null,
      clickGain: null,
      beatBpm: options.sourceBpm,
      gridOffset: options.gridOffset,
      clickTimeSignature: options.timeSignature,
      clickSwing: options.swing,
    };
    this.active = active;
    if (options.metronome) {
      this.scheduleClick(active, startAt, startPos);
    }
    return true;
  }

  async playAudition(options: AuditionOptions): Promise<boolean> {
    const generation = ++this.generation;
    const context = await this.getContext();
    if (generation !== this.generation) {
      return false;
    }
    const buffer = this.sourceBuffers.get(options.sourceId);
    if (!buffer) {
      return false;
    }
    const start = clamp(options.start, 0, buffer.duration);
    const end = clamp(options.end, start + 0.001, buffer.duration);
    this.stopActive();
    const node = context.createBufferSource();
    node.buffer = buffer;
    node.loop = true;
    node.loopStart = start;
    node.loopEnd = end;
    const startAt = context.currentTime + PLAYBACK_START_DELAY;
    const master = this.newMasterGain(context, startAt);
    node.connect(master);
    try {
      node.start(startAt, start);
    } catch {
      return false;
    }
    const active: ActivePlayback = {
      kind: 'audition',
      startedAt: startAt,
      startPosition: start,
      loopStart: start,
      loopEnd: end,
      loopEnabled: true,
      sourceId: options.sourceId,
      loopId: options.loopId,
      masterGain: master,
      sources: [node],
      clickSource: null,
      clickGain: null,
      beatBpm: options.sourceBpm,
      gridOffset: options.gridOffset,
      clickTimeSignature: options.timeSignature,
      clickSwing: options.swing,
    };
    this.active = active;
    if (options.metronome) {
      this.scheduleClick(active, startAt, start);
    }
    return true;
  }

  async playSong(options: SongPlaybackOptions): Promise<boolean> {
    const generation = ++this.generation;
    this.preparingSong = true;
    try {
      const context = await this.getContext();
      if (generation !== this.generation) return false;
      if (options.shouldStart && !options.shouldStart()) return false;
      this.stopActive();
      const end = songEndSeconds(options.project);
      if (end <= 0.001) return false;
      const startPos = clamp(options.startPos, 0, Math.max(0, end - 0.002));
      const prepared = await this.prepareProjectLoops(options.project);
      if (generation !== this.generation) return false;
      if (options.shouldStart && !options.shouldStart()) return false;
      const startAt = context.currentTime + PLAYBACK_START_DELAY;
      const master = this.newMasterGain(context, startAt);
      const sources = this.scheduleSong(
        context,
        master,
        options.project,
        prepared,
        startAt,
        startPos,
      );
      if (sources.length === 0) {
        try {
          master.disconnect();
        } catch {
          // Ignore cleanup errors.
        }
        return false;
      }
      const active = this.createActiveSong(options.project, startPos, startAt, master);
      active.sources = sources;
      this.active = active;
      if (options.metronome) {
        this.scheduleClick(active, startAt, startPos);
      }
      return true;
    } finally {
      this.preparingSong = false;
    }
  }

  isPreparingSong(): boolean {
    return this.preparingSong;
  }

  private positionForActive(active: ActivePlayback, atTime: number): number {
    const elapsed = Math.max(0, atTime - active.startedAt);
    if (active.kind === 'song') {
      return active.startPosition + elapsed;
    }
    if (active.loopEnabled) {
      const loopStart = active.loopStart ?? 0;
      const loopEnd = active.loopEnd ?? loopStart;
      const loopDuration = Math.max(0.0001, loopEnd - loopStart);
      return loopStart + mod(active.startPosition + elapsed - loopStart, loopDuration);
    }
    return active.startPosition + elapsed;
  }

  getPosition(): number {
    const active = this.active;
    const context = this.ctx;
    if (!active || !context) {
      return 0;
    }
    return this.positionForActive(active, context.currentTime);
  }

  getActiveKind(): PlaybackKind | null {
    return this.active?.kind ?? null;
  }

  getActiveSongEnd(): number | null {
    return this.active?.kind === 'song' ? (this.active.songEnd ?? 0) : null;
  }

  getActiveLoopEnd(): number | null {
    return this.active?.kind === 'loop' ? (this.active.loopEnd ?? 0) : null;
  }

  setMetronome(enabled: boolean): void {
    const active = this.active;
    const context = this.ctx;
    if (!active || !context) {
      return;
    }
    if (!enabled) {
      this.stopClick(active, context.currentTime);
      return;
    }
    if (active.clickSource) {
      return;
    }
    if (context.currentTime < active.startedAt) {
      this.scheduleClick(active, active.startedAt, active.startPosition);
    } else {
      const position = this.positionForActive(active, context.currentTime);
      this.scheduleClick(active, context.currentTime, position);
    }
  }

  stop(): void {
    this.generation += 1;
    this.stopActive();
  }

  private stopActive(): void {
    const active = this.active;
    this.active = null;
    if (!active || !this.ctx) {
      return;
    }
    const context = this.ctx;
    const now = context.currentTime;
    const gain = active.masterGain.gain;
    try {
      const hold = typeof gain.cancelAndHoldAtTime === 'function';
      if (hold) {
        gain.cancelAndHoldAtTime(now);
      } else {
        const value = gain.value;
        gain.cancelScheduledValues(now);
        gain.setValueAtTime(value, now);
      }
      gain.linearRampToValueAtTime(0, now + STOP_FADE);
    } catch {
      // The gain node may already be disconnected.
    }
    const stopAt = now + STOP_FADE + 0.002;
    for (const source of active.sources) {
      try {
        source.stop(stopAt);
      } catch {
        // Already stopped.
      }
    }
    if (active.clickSource) {
      try {
        active.clickSource.stop(stopAt);
      } catch {
        // Already stopped.
      }
    }
    if (active.clickGain) {
      const clickGain = active.clickGain;
      setTimeout(() => {
        try {
          clickGain.disconnect();
        } catch {
          // Already disconnected.
        }
      }, 80);
    }
    setTimeout(() => {
      try {
        active.masterGain.disconnect();
      } catch {
        // Already disconnected.
      }
    }, (STOP_FADE + 0.12) * 1000);
  }

  /**
   * Schedule the audible clips of a project on a context. Returns the audio
   * source nodes so real-time playback can stop them.
   */
  private scheduleSong(
    context: BaseAudioContext,
    destination: AudioNode,
    project: ProjectData,
    loopBuffers: Map<string, AudioBuffer>,
    startAt: number,
    offsetSeconds: number,
    filter: { trackId?: string; rangeEndSeconds?: number } = {},
  ): AudioBufferSourceNode[] {
    const index = buildArrangementIndex(project);
    const sources: AudioBufferSourceNode[] = [];
    for (const clip of project.clips) {
      const loop = index.loopById.get(clip.loopId);
      const source = loop ? index.sourceById.get(loop.sourceId) : undefined;
      const track = index.trackById.get(clip.trackId);
      if (!loop || !source || !track) continue;
      if (filter.trackId && clip.trackId !== filter.trackId) continue;
      const gainValue = clipLinearGain(clip, track, index.hasSolo);
      if (gainValue <= 0) continue;
      const loopBuffer = loopBuffers.get(loop.id);
      if (!loopBuffer || loopBuffer.duration <= 0) continue;
      const segment = clipLoopSegment(clip, loop);
      const rawLoop = loopRawDuration(loop);
      const bufferScale = rawLoop > 0 ? loopBuffer.duration / rawLoop : 1;
      const trimmedLoopStart = segment.start * bufferScale;
      const trimmedLoopEnd = segment.end * bufferScale;
      const trimmedLoopDuration = trimmedLoopEnd - trimmedLoopStart;
      if (trimmedLoopDuration <= 0.0001) continue;
      const clipStart = clipStartSeconds(clip, project.bpm);
      const clipDuration = clipDurationSeconds(
        clip,
        loop,
        source,
        project.bpm,
        project.syncToTempo,
      );
      const clipEnd = clipStart + clipDuration;
      const clipLimit = filter.rangeEndSeconds ?? Number.POSITIVE_INFINITY;
      const segmentStart = Math.max(clipStart, offsetSeconds);
      if (
        segmentStart >= clipEnd - 0.0001 ||
        segmentStart >= clipLimit - 0.0001
      ) {
        continue;
      }
      const playDuration = Math.min(clipEnd, clipLimit) - segmentStart;
      const when = startAt + (segmentStart - offsetSeconds);
      const { fadeIn, fadeOut } = clipFadeDurations(
        clip,
        playDuration,
        segmentStart <= clipStart + 0.0001,
        clipEnd <= clipLimit + 0.0001,
      );
      let bufferOffset = trimmedLoopStart;
      if (segmentStart > clipStart) {
        bufferOffset =
          trimmedLoopStart +
          ((segmentStart - clipStart) % trimmedLoopDuration);
      }
      const node = context.createBufferSource();
      node.buffer = loopBuffer;
      node.loop = true;
      node.loopStart = trimmedLoopStart;
      node.loopEnd = trimmedLoopEnd;
      const gainNode = context.createGain();
      if (fadeIn > 0) {
        gainNode.gain.setValueAtTime(0, when);
        gainNode.gain.linearRampToValueAtTime(gainValue, when + fadeIn);
      } else {
        gainNode.gain.setValueAtTime(gainValue, when);
      }
      if (fadeOut > 0) {
        gainNode.gain.setValueAtTime(
          gainValue,
          when + Math.max(fadeIn, playDuration - fadeOut),
        );
        gainNode.gain.linearRampToValueAtTime(0, when + playDuration);
      }
      node.connect(gainNode);
      gainNode.connect(destination);
      try {
        node.start(when, bufferOffset);
        node.stop(when + playDuration);
      } catch {
        continue;
      }
      sources.push(node);
    }
    return sources;
  }

  private renderedFromBuffer(buffer: AudioBuffer, normalize: boolean): RenderedAudio {
    const channels = copyChannels(channelsOf(buffer));
    const peakBefore = peakLevel(channels);
    if (!normalize) {
      return {
        channels,
        sampleRate: buffer.sampleRate,
        duration: buffer.duration,
        peakBefore,
        normalized: false,
        gain: 1,
      };
    }
    const normalized = normalizeChannels(channels);
    return {
      channels: normalized.channels,
      sampleRate: buffer.sampleRate,
      duration: buffer.duration,
      peakBefore,
      normalized: true,
      gain: normalized.gain,
    };
  }

  async renderSong(project: ProjectData, options: RenderSongOptions): Promise<RenderedAudio> {
    const songEnd = songEndSeconds(project);
    if (songEnd <= 0.001) {
      throw new Error('The arrangement is empty.');
    }
    const rangeStart = clamp(options.startSeconds ?? 0, 0, songEnd);
    const rangeEnd = clamp(options.endSeconds ?? songEnd, rangeStart, songEnd);
    const rangeDuration = rangeEnd - rangeStart;
    if (rangeDuration <= 0.001) {
      throw new Error('The selected export range is empty.');
    }
    options.onStage?.('preparing');
    const buffers = await this.prepareProjectLoops(project, options.onProgress);
    options.onStage?.('rendering');
    const frameCount = Math.ceil(rangeDuration * options.sampleRate);
    const offline = new OfflineAudioContext(2, Math.max(1, frameCount), options.sampleRate);
    const index = buildArrangementIndex(project);
    let audibleClips = 0;
    for (const clip of project.clips) {
      if (options.trackId && clip.trackId !== options.trackId) continue;
      const loop = index.loopById.get(clip.loopId);
      const source = loop ? index.sourceById.get(loop.sourceId) : undefined;
      const track = index.trackById.get(clip.trackId);
      if (!loop || !source || !track) continue;
      if (clipLinearGain(clip, track, index.hasSolo) <= 0) continue;
      const clipStart = clipStartSeconds(clip, project.bpm);
      const clipEnd =
        clipStart +
        clipDurationSeconds(
          clip,
          loop,
          source,
          project.bpm,
          project.syncToTempo,
        );
      if (clipEnd <= rangeStart + 0.0001 || clipStart >= rangeEnd - 0.0001) continue;
      audibleClips += 1;
    }
    if (audibleClips === 0) {
      throw new Error('No audible tracks to export.');
    }
    let destination: AudioNode = offline.destination;
    const fadeIn = rangeStart > 0.0001 ? Math.min(0.005, rangeDuration / 2) : 0;
    const fadeOut =
      rangeEnd < songEnd - 0.0001 ? Math.min(0.005, rangeDuration / 2) : 0;
    if (fadeIn > 0 || fadeOut > 0) {
      const master = offline.createGain();
      if (fadeIn > 0) {
        master.gain.setValueAtTime(0, 0);
        master.gain.linearRampToValueAtTime(1, fadeIn);
      } else {
        master.gain.setValueAtTime(1, 0);
      }
      if (fadeOut > 0) {
        master.gain.setValueAtTime(1, Math.max(fadeIn, rangeDuration - fadeOut));
        master.gain.linearRampToValueAtTime(0, rangeDuration);
      }
      master.connect(offline.destination);
      destination = master;
    }
    const sources = this.scheduleSong(
      offline,
      destination,
      project,
      buffers,
      0,
      rangeStart,
      { trackId: options.trackId, rangeEndSeconds: rangeEnd },
    );
    if (sources.length === 0) {
      throw new Error('No audible clips to export.');
    }
    const rendered = await offline.startRendering();
    return this.renderedFromBuffer(rendered, options.normalize);
  }

  async renderLoop(options: RenderLoopOptions): Promise<RenderedAudio> {
    const targetBpm = options.targetBpm;
    options.onStage?.('preparing');
    const loopBuffer = await this.prepareSourceLoop(
      options.sourceId,
      options.sourceBpm,
      options.start,
      options.end,
      targetBpm,
    );
    options.onStage?.('rendering');
    const repeats = Math.max(1, Math.round(options.repeats));
    const duration = loopBuffer.duration * repeats;
    const frameCount = Math.max(1, Math.ceil(duration * options.sampleRate));
    const channels = Math.min(2, loopBuffer.numberOfChannels);
    const offline = new OfflineAudioContext(channels, frameCount, options.sampleRate);
    const context = offline;
    const source = context.createBufferSource();
    source.buffer = loopBuffer;
    source.loop = true;
    source.loopStart = 0;
    source.loopEnd = loopBuffer.duration;
    const destination = context.destination;
    const fadeSeconds = clamp(options.fadeMs, 0, 100) / 1000;
    if (fadeSeconds > 0) {
      const gain = context.createGain();
      const fade = Math.min(fadeSeconds, duration / 2);
      gain.gain.setValueAtTime(0, 0);
      gain.gain.linearRampToValueAtTime(1, fade);
      gain.gain.setValueAtTime(1, Math.max(fade, duration - fade));
      gain.gain.linearRampToValueAtTime(0, duration);
      source.connect(gain);
      gain.connect(destination);
    } else {
      source.connect(destination);
    }
    source.start(0);
    source.stop(duration);
    const rendered = await context.startRendering();
    return this.renderedFromBuffer(rendered, options.normalize);
  }
}

export const audioEngine = new AudioEngine();
