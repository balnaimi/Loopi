import { expect } from '@playwright/test';
import type { ElectronApplication, Locator, Page } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import type { Desktop } from './base';
import { fixturePath, rootDir } from './base';

export async function stubOpenDialog(app: ElectronApplication, paths: string[]): Promise<void> {
  await app.evaluate(({ dialog }, filePaths) => {
    const editable = dialog as unknown as {
      showOpenDialog: (...args: unknown[]) => Promise<{ canceled: boolean; filePaths: string[] }>;
    };
    editable.showOpenDialog = async () => ({ canceled: false, filePaths });
  }, paths);
}

export async function stubSaveDialog(app: ElectronApplication, filePath: string): Promise<void> {
  await app.evaluate(({ dialog }, target) => {
    const editable = dialog as unknown as {
      showSaveDialog: (...args: unknown[]) => Promise<{ canceled: boolean; filePath: string }>;
    };
    editable.showSaveDialog = async () => ({ canceled: false, filePath: target });
  }, filePath);
}

export async function stubDirectoryDialog(
  app: ElectronApplication,
  directory: string,
): Promise<void> {
  await stubOpenDialog(app, [directory]);
}

export async function selectSourcesTab(page: Page): Promise<void> {
  const tab = page.locator('.sidebar-tab').filter({ hasText: 'Sources' });
  if ((await tab.count()) > 0) {
    await tab.first().click();
  }
}

export async function importFixtures(
  desktop: Desktop,
  names: string[],
  expectedTotal: number,
): Promise<void> {
  const { app, page } = desktop;
  await stubOpenDialog(app, names.map(fixturePath));
  await selectSourcesTab(page);
  await page.getByRole('button', { name: 'Import audio', exact: true }).first().click();
  await expect(page.locator('.source-card')).toHaveCount(expectedTotal, { timeout: 20_000 });
  await expect(page.locator('.sidebar-import')).toBeEnabled();
}

export async function selectSource(page: Page, name: string): Promise<void> {
  await selectSourcesTab(page);
  await page
    .locator('.source-card')
    .filter({ hasText: name })
    .locator('.library-card-main')
    .click();
}

export async function saveLoop(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Save loop', exact: true }).click();
  await expect(page.locator('.chip-saved')).toBeVisible();
}

export async function openArrangement(page: Page): Promise<void> {
  await page.getByRole('tab', { name: 'Arrangement', exact: true }).click();
  await expect(page.locator('.arrangement')).toBeVisible();
}

export async function selectTrack(page: Page, index: number): Promise<void> {
  await page.locator('.track-header').nth(index).click({ position: { x: 70, y: 20 } });
}

export async function addLoopAtPlayhead(page: Page, loopNamePart: string): Promise<void> {
  await page
    .locator('.loop-card')
    .filter({ hasText: loopNamePart })
    .locator('button[aria-label="Add to the selected track at the playhead"]')
    .click();
}

/**
 * HTML5 drag-and-drop can occasionally miss the drop in Electron under load.
 * The app behavior is correct when the event lands, so retry the same gesture
 * and only pass once a new clip actually appears.
 */
export async function dragLoopToLane(
  page: Page,
  loopCard: Locator,
  laneIndex: number,
): Promise<void> {
  const clips = page.locator('.clip-block');
  const before = await clips.count();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await loopCard.dragTo(page.locator('.timeline-lane').nth(laneIndex), {
        targetPosition: { x: 10, y: 20 },
      });
      await expect(clips).toHaveCount(before + 1, { timeout: 2_500 });
      return;
    } catch {
      await page.waitForTimeout(120);
    }
  }
  await expect(clips).toHaveCount(before + 1);
}

export async function setNumberField(
  page: Page,
  label: string,
  value: string,
): Promise<void> {
  const input = page.getByLabel(label, { exact: true });
  await input.fill(value);
  await input.press('Enter');
}

export interface WavInfo {
  formatTag: number;
  channels: number;
  sampleRate: number;
  bitsPerSample: number;
  dataSize: number;
  duration: number;
}

export function readWavInfo(filePath: string): WavInfo {
  const buffer = fs.readFileSync(filePath);
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Not a WAV file.');
  }
  let offset = 12;
  let formatTag = 0;
  let channels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataSize = 0;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString('ascii', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === 'fmt ') {
      formatTag = buffer.readUInt16LE(body);
      channels = buffer.readUInt16LE(body + 2);
      sampleRate = buffer.readUInt32LE(body + 4);
      bitsPerSample = buffer.readUInt16LE(body + 14);
    } else if (id === 'data') {
      dataSize = size;
      break;
    }
    offset = body + size + (size % 2);
  }
  const bytesPerFrame = channels * (bitsPerSample / 8);
  return {
    formatTag,
    channels,
    sampleRate,
    bitsPerSample,
    dataSize,
    duration: bytesPerFrame > 0 ? dataSize / (sampleRate * bytesPerFrame) : 0,
  };
}

export function readLocale(code: string): Record<string, any> {
  return JSON.parse(fs.readFileSync(path.join(rootDir, 'locales', `${code}.json`), 'utf8'));
}

export function expectInitialEnglish(page: Page): Promise<void> {
  return expect(page.locator('html')).toHaveAttribute('lang', 'en').then(() =>
    expect(page.locator('html')).toHaveAttribute('dir', 'ltr'),
  );
}
