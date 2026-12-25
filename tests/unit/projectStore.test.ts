import { beforeEach, describe, expect, it } from 'vitest';
import type { Loop } from '@shared/types';
import { useProjectStore } from '@/store/projectStore';
import { sourceFixture } from './fixtures';

function loop(id: string, sourceId: string, start: number, end: number): Loop {
  return { id, name: id, sourceId, start, end };
}

describe('batch loop actions', () => {
  beforeEach(() => {
    useProjectStore.getState().newProject();
  });

  it('adds a batch of loops as one undo step', () => {
    useProjectStore.getState().addSource(sourceFixture({ id: 'source_1' }));
    useProjectStore.getState().addLoops([
      loop('loop_1', 'source_1', 0, 2),
      loop('loop_2', 'source_1', 2, 4),
    ]);

    expect(useProjectStore.getState().loops.map((item) => item.id)).toEqual([
      'loop_1',
      'loop_2',
    ]);
    expect(useProjectStore.getState().past).toHaveLength(2);

    useProjectStore.getState().undo();
    expect(useProjectStore.getState().loops).toEqual([]);
    expect(useProjectStore.getState().sources).toHaveLength(1);

    useProjectStore.getState().redo();
    expect(useProjectStore.getState().loops).toHaveLength(2);
  });

  it('skips loops with missing sources and duplicate ids', () => {
    useProjectStore.getState().addSource(sourceFixture({ id: 'source_1' }));
    useProjectStore.getState().addLoops([
      loop('loop_1', 'source_1', 0, 2),
      loop('loop_1', 'source_1', 2, 4),
      loop('loop_missing', 'missing_source', 0, 2),
    ]);

    expect(useProjectStore.getState().loops.map((item) => item.id)).toEqual(['loop_1']);
    expect(useProjectStore.getState().past).toHaveLength(2);
  });
});
