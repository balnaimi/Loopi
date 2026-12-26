import { test as base, expect } from '@playwright/test';
import { _electron as electron } from 'playwright-core';
import type { ElectronApplication, Page } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface Desktop {
  app: ElectronApplication;
  page: Page;
  baseDir: string;
}

export const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const fixturesDir = path.join(rootDir, 'e2e', 'fixtures');

export function fixturePath(name: string): string {
  return path.join(fixturesDir, name);
}

export const test = base.extend<{ desktop: Desktop; dismissWelcomeTour: boolean }>({
  dismissWelcomeTour: [true, { option: true }],
  desktop: async ({ dismissWelcomeTour }, use) => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loopi-e2e-'));
    const configDir = path.join(baseDir, 'config');
    const cacheDir = path.join(baseDir, 'cache');
    const dataDir = path.join(baseDir, 'data');
    fs.mkdirSync(configDir);
    fs.mkdirSync(cacheDir);
    fs.mkdirSync(dataDir);

    const app = await electron.launch({
      executablePath: path.join(rootDir, 'node_modules', 'electron', 'dist', 'electron'),
      args: ['--no-sandbox', rootDir],
      env: {
        ...process.env,
        XDG_CONFIG_HOME: configDir,
        XDG_CACHE_HOME: cacheDir,
        XDG_DATA_HOME: dataDir,
        ELECTRON_DISABLE_SECURITY_WARNINGS: '1',
      },
      timeout: 30_000,
    });
    const page = await app.firstWindow();
    await page.waitForSelector('.app', { timeout: 30_000 });
    if (dismissWelcomeTour) {
      const tour = page.locator('.tour-layer');
      await tour.waitFor({ state: 'visible', timeout: 2_000 }).catch(() => undefined);
      if ((await tour.count()) > 0) {
        await tour.getByRole('button', { name: 'Skip tour', exact: true }).click();
        await tour.waitFor({ state: 'detached', timeout: 5_000 }).catch(() => undefined);
      }
    }
    await use({ app, page, baseDir });

    try {
      await app.evaluate(({ app: electronApp }) => {
        electronApp.exit(0);
      });
    } catch {
      // The test may already have closed the app.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
    try {
      fs.rmSync(baseDir, { recursive: true, force: true, maxRetries: 2, retryDelay: 100 });
    } catch {
      // Temporary files are best-effort cleanup.
    }
  },
});

export { expect };
