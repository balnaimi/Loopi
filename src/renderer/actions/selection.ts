import { defaultLoopRegion, sourceTrimBounds } from '@shared/grid';
import type { Loop, Source } from '@shared/types';
import { useProjectStore } from '@/store/projectStore';
import { useTransportStore } from '@/store/transportStore';
import { useUiStore } from '@/store/uiStore';

export function selectSourceInLibrary(source: Source): void {
  const transport = useTransportStore.getState();
  transport.stopAll();
  const ui = useUiStore.getState();
  const project = useProjectStore.getState();
  ui.activateSource(source, project.timeSignature);
  const region =
    useUiStore.getState().regions[source.id] ??
    defaultLoopRegion(source, project.timeSignature);
  transport.seekLoop(region.start);
}

export function selectLoopInLibrary(loop: Loop, source: Source): void {
  const project = useProjectStore.getState();
  const trim = sourceTrimBounds(source);
  if (loop.start < trim.start - 1e-4 || loop.end > trim.end + 1e-4) {
    project.updateSource(
      source.id,
      {
        trimStart: Math.min(trim.start, loop.start),
        trimEnd: Math.max(trim.end, loop.end),
      },
      `source-trim-expand:${source.id}:${loop.id}:${Date.now()}`,
    );
  }
  const transport = useTransportStore.getState();
  transport.stopAll();
  useUiStore.getState().activateLoop(loop, source);
  transport.seekLoop(loop.start);
}
