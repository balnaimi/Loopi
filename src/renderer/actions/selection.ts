import { defaultLoopRegion } from '@shared/grid';
import type { Loop, Source } from '@shared/types';
import { useTransportStore } from '@/store/transportStore';
import { useUiStore } from '@/store/uiStore';

export function selectSourceInLibrary(source: Source): void {
  const transport = useTransportStore.getState();
  transport.stopAll();
  const ui = useUiStore.getState();
  ui.activateSource(source);
  const region = useUiStore.getState().regions[source.id] ?? defaultLoopRegion(source);
  transport.seekLoop(region.start);
}

export function selectLoopInLibrary(loop: Loop, source: Source): void {
  const transport = useTransportStore.getState();
  transport.stopAll();
  useUiStore.getState().activateLoop(loop, source);
  transport.seekLoop(loop.start);
}
