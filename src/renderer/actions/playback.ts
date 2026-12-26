import { audioEngine } from '@audio/engine';
import { defaultLoopRegion } from '@shared/grid';
import type { TimeSignature } from '@shared/types';
import { useProjectStore } from '@/store/projectStore';
import { useToastStore } from '@/store/toastStore';
import { useTransportStore } from '@/store/transportStore';
import { useUiStore } from '@/store/uiStore';

function currentSourceRegion(): {
  sourceId: string;
  sourceBpm: number;
  gridOffset: number;
  regionStart: number;
  regionEnd: number;
  timeSignature: TimeSignature;
  swing: number;
} | null {
  const ui = useUiStore.getState();
  const project = useProjectStore.getState();
  if (!ui.selectedSourceId) return null;
  const source = project.sources.find((item) => item.id === ui.selectedSourceId);
  if (!source) return null;
  const region =
    ui.regions[source.id] ?? defaultLoopRegion(source, project.timeSignature);
  if (region.end - region.start <= 0.001) return null;
  return {
    sourceId: source.id,
    sourceBpm: source.bpm,
    gridOffset: source.gridOffset,
    regionStart: region.start,
    regionEnd: region.end,
    timeSignature: project.timeSignature,
    swing: project.swing,
  };
}

export async function toggleLoopPlayback(): Promise<boolean> {
  const transport = useTransportStore.getState();
  if (transport.playingMode === 'loop' || transport.preparingSong) {
    transport.stopAll();
    return true;
  }
  const region = currentSourceRegion();
  if (!region) {
    return false;
  }
  const ui = useUiStore.getState();
  if (!ui.selectedSourceId) return false;
  if (!ui.regions[ui.selectedSourceId]) {
    const project = useProjectStore.getState();
    ui.ensureRegion(
      project.sources.find((source) => source.id === ui.selectedSourceId)!,
      project.timeSignature,
    );
  }
  return transport.playLoopPreview({
    ...region,
    fromPosition: transport.loopPosition,
    loopEnabled: ui.loopPreview,
    metronome: ui.metronome,
  });
}

export async function toggleSongPlayback(): Promise<boolean> {
  const transport = useTransportStore.getState();
  if (transport.preparingSong || transport.playingMode === 'song') {
    transport.stopAll();
    return true;
  }
  const project = useProjectStore.getState();
  if (project.clips.length === 0) {
    useToastStore.getState().push({ messageKey: 'toast.nothingToPlay', tone: 'warning' });
    return false;
  }
  const ui = useUiStore.getState();
  return transport.playSong({
    project,
    fromPosition: transport.songPosition,
    metronome: ui.metronome,
  });
}

export function toggleMetronome(): void {
  const ui = useUiStore.getState();
  const next = !ui.metronome;
  ui.setMetronome(next);
  if (useTransportStore.getState().playingMode !== 'idle') {
    audioEngine.setMetronome(next);
  }
}

export function toggleLoopRepeat(): void {
  const ui = useUiStore.getState();
  const next = !ui.loopPreview;
  ui.setLoopPreview(next);
  const transport = useTransportStore.getState();
  if (transport.playingMode === 'loop') {
    const region = currentSourceRegion();
    if (region) {
      void transport.playLoopPreview({
        ...region,
        fromPosition: transport.loopPosition,
        loopEnabled: next,
        metronome: ui.metronome,
      });
    }
  }
}

export function stopPlayback(): void {
  const transport = useTransportStore.getState();
  if (transport.playingMode !== 'idle' || transport.preparingSong) {
    transport.stopAll();
  }
}
