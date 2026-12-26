import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildProjectFile, parseProjectFile } from '@shared/projectFile';
import { PROJECT_FILE_VERSION } from '@shared/constants';

const root = path.resolve(__dirname, '../..');
const demoDir = path.join(root, 'resources', 'demos');
const manifest = JSON.parse(
  fs.readFileSync(path.join(demoDir, 'index.json'), 'utf8'),
) as {
  demos: Array<{
    id: string;
    file: string;
    name: string;
    descriptionKey: string;
    sourceCount: number;
    loopCount: number;
    clipCount: number;
    favoriteCount: number;
  }>;
};
const english = JSON.parse(
  fs.readFileSync(path.join(root, 'locales', 'en.json'), 'utf8'),
) as Record<string, Record<string, string>>;

describe('built-in demo projects', () => {
  it('lists valid, self-contained demo projects', () => {
    expect(manifest.demos.map((demo) => demo.id)).toEqual(['neon-route', 'slow-orbit']);
    for (const demo of manifest.demos) {
      expect(demo.descriptionKey.split('.').reduce<unknown>((value, key) => {
        if (!value || typeof value !== 'object') return undefined;
        return (value as Record<string, unknown>)[key];
      }, english)).toBeTypeOf('string');
      const file = path.join(demoDir, demo.file);
      const parsed = parseProjectFile(fs.readFileSync(file, 'utf8'));
      expect(parsed.name).toBe(demo.name);
      expect(parsed.sources).toHaveLength(demo.sourceCount);
      expect(parsed.loops).toHaveLength(demo.loopCount);
      expect(parsed.clips).toHaveLength(demo.clipCount);
      expect(parsed.loops.filter((loop) => loop.favorite).length).toBe(demo.favoriteCount);
      expect(parsed.sources.every((source) => source.embeddedAudio?.length)).toBe(true);
      expect(buildProjectFile(parsed).version).toBe(PROJECT_FILE_VERSION);
    }
  });
});
