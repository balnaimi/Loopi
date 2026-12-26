import { describe, expect, it } from 'vitest';
import { normalizeTags, parseTagInput } from '@shared/tags';

describe('loop tags', () => {
  it('normalizes separators, hashes, duplicates, and limits', () => {
    expect(parseTagInput(' #Drums, hook\u060C drums;  bass\n')).toEqual([
      'Drums',
      'hook',
      'bass',
    ]);
    expect(normalizeTags(['a', 'A', 12, '', '#b'])).toEqual(['a', 'b']);
    expect(normalizeTags(Array.from({ length: 10 }, (_, index) => `tag${index}`))).toEqual([
      'tag0',
      'tag1',
      'tag2',
      'tag3',
      'tag4',
      'tag5',
    ]);
    expect(normalizeTags(['x'.repeat(30)])).toEqual(['x'.repeat(24)]);
  });
});
