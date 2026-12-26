import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../..');
const read = (relativePath: string) =>
  readFileSync(path.join(root, relativePath), 'utf8');

describe('desktop-only application', () => {
  it('targets the Linux AppImage and has no mobile targets', () => {
    const builder = read('electron-builder.yml');
    expect(builder).toMatch(/^ {2}target:\n {4}- AppImage/m);
    expect(builder).not.toMatch(/^\s*(android|ios):/m);
  });

  it('enforces a desktop minimum window and ships no mobile viewport', () => {
    const main = read('src/main/main.ts');
    const minWidth = Number(/minWidth:\s*(\d+)/.exec(main)?.[1] ?? 0);
    expect(minWidth).toBeGreaterThanOrEqual(1080);
    expect(read('index.html')).not.toContain('name="viewport"');
  });

  it('keeps app breakpoints at or above the supported desktop window minimum', () => {
    const css = read('src/renderer/styles/index.css');
    const widths = Array.from(
      css.matchAll(/@media\s*\(max-width:\s*(\d+)px\)/g),
      (match) => Number(match[1]),
    );
    expect(widths.length).toBeGreaterThan(0);
    expect(Math.min(...widths)).toBeGreaterThanOrEqual(1080);
  });
});
