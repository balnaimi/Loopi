import { create } from 'zustand';
import { audioEngine } from '@audio/engine';
import { songEndSeconds } from '@audio/arrangement';
import type { ProjectData, TimeSignature } from '@shared/types';
import { clamp } from '@shared/util';
import { useToastStore } from './toastStore';

export type PlayingMode = 'idle' | 'loop' | 'song' | 'audition';

interface PlayLoopPreviewArgs {
  sourceId: string;
  sourceBpm: number;
  gridOffset: number;
  regionStart: number;
  regionEnd: number;
  fromPosition: number;
  loopEnabled: boolean;
  metronome: boolean;
  timeSignature: TimeSignature;
  swing: number;
}

interface AuditionArgs {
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

interface PlaySongArgs {
  project: ProjectData;
  fromPosition: number;
  metronome: boolean;
}

interface TransportState {
  playingMode: PlayingMode;
  loopPosition: number;
  songPosition: number;
  auditionLoopId: string | null;
  preparingSong: boolean;
  activeLoopEnd: number | null;
  activeLoopLooped: boolean;
  activeSongEnd: number | null;

  playLoopPreview: (args: PlayLoopPreviewArgs) => Promise<boolean>;
  playSong: (args: PlaySongArgs) => Promise<boolean>;
  auditionLoop: (args: AuditionArgs) => Promise<void>;
  stopAll: () => void;
  seekLoop: (position: number) => void;
  seekSong: (position: number) => void;
  refreshPlayback: () => void;
}

let requestSeq = 0;

function playbackErrorToast(): void {
  useToastStore.getState().push({
    messageKey: 'toast.playbackFailed',
    tone: 'error',
  });
}

function nothingToPlayToast(): void {
  useToastStore.getState().push({
    messageKey: 'toast.nothingToPlay',
    tone: 'warning',
  });
}

export const useTransportStore = create<TransportState>((set, get) => ({
  playingMode: 'idle',
  loopPosition: 0,
  songPosition: 0,
  auditionLoopId: null,
  preparingSong: false,
  activeLoopEnd: null,
  activeLoopLooped: true,
  activeSongEnd: null,

  playLoopPreview: async (args) => {
    const token = ++requestSeq;
    audioEngine.stop();
    set({
      playingMode: 'idle',
      preparingSong: false,
      auditionLoopId: null,
    });
    let startPos = args.fromPosition;
    if (!Number.isFinite(startPos) || startPos < args.regionStart) {
      startPos = args.regionStart;
    }
    if (startPos >= args.regionEnd) {
      startPos = args.regionStart;
    }
    if (!args.loopEnabled && args.regionEnd - startPos <= 0.005) {
      startPos = args.regionStart;
    }
    try {
      const started = await audioEngine.playLoopPreview({
        sourceId: args.sourceId,
        sourceBpm: args.sourceBpm,
        gridOffset: args.gridOffset,
        start: args.regionStart,
        end: args.regionEnd,
        startPos,
        loopEnabled: args.loopEnabled,
        metronome: args.metronome,
        timeSignature: args.timeSignature,
        swing: args.swing,
      });
      if (token !== requestSeq) {
        return false;
      }
      if (!started) {
        playbackErrorToast();
        return false;
      }
      set({
        playingMode: 'loop',
        loopPosition: startPos,
        activeLoopEnd: args.regionEnd,
        activeLoopLooped: args.loopEnabled,
        auditionLoopId: null,
        preparingSong: false,
      });
      return true;
    } catch {
      if (token === requestSeq) {
        set({ playingMode: 'idle', preparingSong: false, auditionLoopId: null });
        playbackErrorToast();
      }
      return false;
    }
  },

  playSong: async (args) => {
    const end = songEndSeconds(args.project);
    if (end <= 0.001) {
      nothingToPlayToast();
      return false;
    }
    let startPos = clamp(args.fromPosition, 0, end);
    if (startPos >= end - 0.01) {
      startPos = 0;
    }
    const token = ++requestSeq;
    audioEngine.stop();
    set({
      playingMode: 'idle',
      preparingSong: true,
      auditionLoopId: null,
      activeSongEnd: end,
      activeLoopEnd: null,
      activeLoopLooped: false,
      songPosition: startPos,
    });
    try {
      const started = await audioEngine.playSong({
        project: args.project,
        startPos,
        metronome: args.metronome,
        shouldStart: () => token === requestSeq,
      });
      if (token !== requestSeq) {
        return false;
      }
      if (!started) {
        set({ preparingSong: false, playingMode: 'idle' });
        nothingToPlayToast();
        return false;
      }
      set({
        playingMode: 'song',
        preparingSong: false,
        songPosition: startPos,
        activeSongEnd: end,
      });
      return true;
    } catch {
      if (token === requestSeq) {
        set({ preparingSong: false, playingMode: 'idle' });
        playbackErrorToast();
      }
      return false;
    }
  },

  auditionLoop: async (args) => {
    const state = get();
    if (state.playingMode === 'audition' && state.auditionLoopId === args.loopId) {
      get().stopAll();
      return;
    }
    const token = ++requestSeq;
    audioEngine.stop();
    set({
      playingMode: 'idle',
      preparingSong: false,
      auditionLoopId: null,
    });
    try {
      const started = await audioEngine.playAudition({
        loopId: args.loopId,
        sourceId: args.sourceId,
        sourceBpm: args.sourceBpm,
        gridOffset: args.gridOffset,
        start: args.start,
        end: args.end,
        metronome: args.metronome,
        timeSignature: args.timeSignature,
        swing: args.swing,
      });
      if (token !== requestSeq) {
        return;
      }
      if (!started) {
        playbackErrorToast();
        return;
      }
      set({
        playingMode: 'audition',
        auditionLoopId: args.loopId,
        preparingSong: false,
        activeLoopEnd: null,
        activeLoopLooped: true,
        activeSongEnd: null,
      });
    } catch {
      if (token === requestSeq) {
        set({ playingMode: 'idle', preparingSong: false, auditionLoopId: null });
        playbackErrorToast();
      }
    }
  },

  stopAll: () => {
    const state = get();
    const mode = state.playingMode;
    const current = mode === 'loop' || mode === 'song' ? audioEngine.getPosition() : null;
    requestSeq += 1;
    audioEngine.stop();
    set({
      playingMode: 'idle',
      preparingSong: false,
      auditionLoopId: null,
      loopPosition:
        mode === 'loop' && current !== null ? current : state.loopPosition,
      songPosition:
        mode === 'song' && current !== null ? current : state.songPosition,
    });
  },

  seekLoop: (position) => {
    if (get().playingMode !== 'idle') {
      get().stopAll();
    }
    set({ loopPosition: Math.max(0, position) });
  },

  seekSong: (position) => {
    if (get().playingMode !== 'idle') {
      get().stopAll();
    }
    set({ songPosition: Math.max(0, position) });
  },

  refreshPlayback: () => {
    const state = get();
    if (state.playingMode === 'loop') {
      if (audioEngine.getActiveKind() !== 'loop') {
        requestSeq += 1;
        audioEngine.stop();
        set({
          playingMode: 'idle',
          preparingSong: false,
          auditionLoopId: null,
        });
        return;
      }
      const position = audioEngine.getPosition();
      if (
        !state.activeLoopLooped &&
        state.activeLoopEnd !== null &&
        position >= state.activeLoopEnd - 0.002
      ) {
        requestSeq += 1;
        audioEngine.stop();
        set({
          playingMode: 'idle',
          preparingSong: false,
          auditionLoopId: null,
          loopPosition: state.activeLoopEnd,
        });
        return;
      }
      set({ loopPosition: position });
    } else if (state.playingMode === 'song') {
      if (audioEngine.getActiveKind() !== 'song') {
        requestSeq += 1;
        audioEngine.stop();
        set({
          playingMode: 'idle',
          preparingSong: false,
          auditionLoopId: null,
        });
        return;
      }
      const position = audioEngine.getPosition();
      if (
        state.activeSongEnd !== null &&
        position >= state.activeSongEnd - 0.002
      ) {
        requestSeq += 1;
        audioEngine.stop();
        set({
          playingMode: 'idle',
          preparingSong: false,
          auditionLoopId: null,
          songPosition: state.activeSongEnd,
        });
        return;
      }
      set({ songPosition: position });
    }
  },
}));
