import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../..');
const localesDir = path.join(root, 'locales');

function flatten(value: unknown, prefix = ''): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (typeof item === 'string') out[full] = item;
    else if (item && typeof item === 'object') Object.assign(out, flatten(item, full));
  }
  return out;
}

const en = flatten(JSON.parse(readFileSync(path.join(localesDir, 'en.json'), 'utf8')));
const ar = flatten(JSON.parse(readFileSync(path.join(localesDir, 'ar.json'), 'utf8')));

describe('locales', () => {
  it('uses identical keys in English and Arabic', () => {
    expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort());
  });

  it('keeps placeholders aligned between languages', () => {
    for (const key of Object.keys(en)) {
      const enParams = [...en[key].matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
      const arParams = [...(ar[key] ?? '').matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
      expect(arParams, `Placeholders differ for ${key}`).toEqual(enParams);
      expect(en[key].trim().length, `Empty English message for ${key}`).toBeGreaterThan(0);
      expect(ar[key]?.trim().length, `Empty Arabic message for ${key}`).toBeGreaterThan(0);
    }
  });

  it('supports English as the default with left-to-right layout', () => {
    expect(en['meta.languageName']).toBe('English');
    expect(en['meta.direction']).toBe('ltr');
    expect(ar['meta.direction']).toBe('rtl');
  });
});

const SKIP_DIRECTORIES = new Set([
  'node_modules',
  'dist',
  'dist-electron',
  'release',
  'squashfs-root',
  'test-results',
  'playwright-report',
  '.git',
  '.cache',
  '.npm-cache',
  '.test-home',
]);

function walk(directory: string, results: string[] = []): string[] {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      if (SKIP_DIRECTORIES.has(entry.name) || entry.name.startsWith('.')) continue;
      if (path.relative(root, path.join(directory, entry.name)) === 'e2e/out') continue;
      walk(path.join(directory, entry.name), results);
    } else if (/\.(ts|tsx|js|mjs|cjs|css|html|md|yml|yaml|json|py)$/.test(entry.name)) {
      results.push(path.join(directory, entry.name));
    }
  }
  return results;
}

describe('Arabic translation isolation', () => {
  it('keeps Arabic text out of code and English documentation', () => {
    const arabic = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
    const offenders: string[] = [];
    for (const file of walk(root)) {
      const relative = path.relative(root, file).replaceAll('\\', '/');
      if (relative === 'locales/ar.json' || relative === 'docs/locales/ar.json') continue;
      const content = readFileSync(file, 'utf8');
      if (arabic.test(content)) {
        offenders.push(relative);
      }
    }
    expect(offenders).toEqual([]);
  });
});
