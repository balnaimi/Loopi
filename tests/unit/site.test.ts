import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../..');
const siteDir = path.join(root, 'docs');
const html = readFileSync(path.join(siteDir, 'index.html'), 'utf8');
const script = readFileSync(path.join(siteDir, 'site.js'), 'utf8');
const packageJson = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as {
  version: string;
  license: string;
  author: { name: string; email: string };
};

function flatten(value: unknown, prefix = ''): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const output: Record<string, string> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (typeof item === 'string') output[full] = item;
    else if (item && typeof item === 'object') Object.assign(output, flatten(item, full));
  }
  return output;
}

const arabic = flatten(
  JSON.parse(readFileSync(path.join(siteDir, 'locales', 'ar.json'), 'utf8')),
);

const attributeKeys = [
  'data-i18n',
  'data-i18n-aria-label',
  'data-i18n-alt',
  'data-i18n-content',
  'data-i18n-title',
].flatMap((attribute) =>
  Array.from(html.matchAll(new RegExp(`${attribute}="([^"]+)"`, 'g')), (match) => match[1]),
);

describe('GitHub Pages site', () => {
  it('defaults to English, ships a language toggle, and loads its Arabic locale', () => {
    expect(html).toMatch(/<html lang="en" dir="ltr">/);
    expect(html).toContain('id="language-toggle"');
    expect(script).toContain("fetch('locales/ar.json'");
  });

  it('provides Arabic for every localized element and attribute', () => {
    const missing = [...new Set(attributeKeys)].filter(
      (key) => !arabic[key] || arabic[key].trim().length === 0,
    );
    expect(missing).toEqual([]);
    expect(arabic['language.arabicName']).toBeTruthy();
    expect(arabic['language.englishName']).toBeTruthy();
    expect(arabic['language.switchToEnglish']).toBeTruthy();
  });

  it('states that the project is a personal learning project', () => {
    expect(html).toContain('A personal learning project');
    expect(html).toContain('personal project I built for my own needs');
    expect(arabic['hero.use']).toBeTruthy();
  });

  it('publishes the GPL license and author contact metadata', () => {
    expect(packageJson.license).toBe('GPL-3.0-or-later');
    expect(packageJson.author).toEqual({
      name: 'Loopi Contributors',
      email: 'bghub@balnaimi.com',
    });
    expect(html).toContain('GPL-3.0-or-later');
    expect(html).toContain('bghub@balnaimi.com');
    expect(readFileSync(path.join(root, 'LICENSE'), 'utf8')).toMatch(
      /^GNU GENERAL PUBLIC LICENSE\nVersion 3, 29 June 2007/,
    );
    expect(readFileSync(path.join(root, 'NOTICE'), 'utf8')).toContain(
      'SPDX-License-Identifier: GPL-3.0-or-later',
    );
  });

  it('links the download buttons to the current release artifacts', () => {
    const { version } = packageJson;
    expect(html).toContain(
      `https://github.com/balnaimi/Loopi/releases/download/v${version}/Loopi-${version}-x86_64.AppImage`,
    );
    expect(html).toContain(
      `https://github.com/balnaimi/Loopi/releases/download/v${version}/Loopi-${version}-x86_64.AppImage.sha256`,
    );
    expect(html).toContain(
      `https://github.com/balnaimi/Loopi/releases/tag/v${version}`,
    );
    expect(html).toContain(`<bdi>v${version}</bdi>`);
    expect(html).toContain(`<dd><bdi>${version}</bdi></dd>`);
    const filenames = Array.from(
      html.matchAll(/Loopi-(\d+\.\d+\.\d+)-x86_64\.AppImage/g),
      (match) => match[1],
    );
    expect(new Set(filenames)).toEqual(new Set([version]));
  });

  it('points local images, stylesheets, scripts, and fonts at existing files', () => {
    const references = Array.from(
      html.matchAll(/(?:src|href)="([^"]+)"/g),
      (match) => match[1],
    ).filter((reference) => !/^https?:|^#|^mailto:/.test(reference));
    for (const reference of references) {
      expect(
        existsSync(path.join(siteDir, reference)),
        `Missing site asset: ${reference}`,
      ).toBe(true);
    }
    for (const font of ['inter-latin.woff2', 'noto-sans-arabic.woff2']) {
      expect(existsSync(path.join(siteDir, 'assets', 'fonts', font))).toBe(true);
    }
  });
});
