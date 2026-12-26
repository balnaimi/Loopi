#!/usr/bin/env node
/**
 * Capture the documentation screenshots from the real desktop app.
 * Run after `npm run build`: this starts Electron against the built renderer.
 */
import { _electron as electron } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'docs', 'screenshots');
const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loopi-screenshots-'));
const fixtures = (name) => path.join(root, 'e2e', 'fixtures', name);
fs.mkdirSync(output, { recursive: true });

for (const directory of ['config', 'cache', 'data']) {
  fs.mkdirSync(path.join(baseDir, directory), { recursive: true });
}

const app = await electron.launch({
  executablePath: path.join(root, 'node_modules', 'electron', 'dist', 'electron'),
  args: ['--no-sandbox', root],
  env: {
    ...process.env,
    XDG_CONFIG_HOME: path.join(baseDir, 'config'),
    XDG_CACHE_HOME: path.join(baseDir, 'cache'),
    XDG_DATA_HOME: path.join(baseDir, 'data'),
  },
  timeout: 30_000,
});

const page = await app.firstWindow();
page.on('pageerror', (error) => console.error('Renderer error:', error.message));
await page.waitForSelector('.app');
await page.evaluate(() => document.fonts.ready);
const initialTour = page.locator('.tour-layer');
await initialTour.waitFor({ state: 'visible', timeout: 2_000 }).catch(() => undefined);
if ((await initialTour.count()) > 0) {
  await initialTour.getByRole('button', { name: 'Next', exact: true }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(output, 'welcome-tour.png') });
  await initialTour.getByRole('button', { name: 'Skip tour', exact: true }).click();
  await initialTour.waitFor({ state: 'detached', timeout: 5_000 }).catch(() => undefined);
}
await page.locator('.demo-card').first().waitFor({ timeout: 5_000 }).catch(() => undefined);
await page.waitForTimeout(250);
await page.screenshot({ path: path.join(output, 'welcome.png') });

const closeToasts = async () => {
  const closeButtons = page.locator('.toast-close');
  while ((await closeButtons.count()) > 0) {
    await closeButtons.first().click();
    await page.waitForTimeout(80);
  }
};

const blur = async () => {
  await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  await page.mouse.move(1180, 810);
};

const selectSource = async (name) => {
  await page.locator('.sidebar-tab').filter({ hasText: 'Sources' }).click();
  await page
    .locator('.source-card')
    .filter({ hasText: name })
    .locator('.library-card-main')
    .click();
};

const saveCurrentLoop = async () => {
  await page.getByRole('button', { name: 'Save loop', exact: true }).click();
  await page.waitForSelector('.loop-card');
  await page.waitForTimeout(250);
};

try {
  await page.locator('#project-name').fill('Layered Beat');
  await app.evaluate(({ dialog }, files) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: files });
  }, [
    fixtures('drums_120bpm_4bars.wav'),
    fixtures('percussion_100bpm_4bars.wav'),
    fixtures('melody_120bpm_2bars.wav'),
  ]);
  await page.getByRole('button', { name: 'Import audio', exact: true }).first().click();
  await page.waitForFunction(() => document.querySelectorAll('.source-card').length === 3);
  await page.waitForSelector('.source-title');

  await saveCurrentLoop();
  await selectSource('percussion_100bpm_4bars.wav');
  await saveCurrentLoop();
  await selectSource('melody_120bpm_2bars.wav');
  await saveCurrentLoop();

  // Show the saved drums loop in the editor for the Loop Lab screenshot.
  await page.locator('.loop-card').filter({ hasText: 'drums_120bpm_4bars' }).locator('.library-card-main').click();
  await page.waitForTimeout(350);
  await closeToasts();
  await blur();
  await page.screenshot({ path: path.join(output, 'loop-lab.png') });

  // Show the Groove popover and key metadata.
  await page
    .locator('.loop-card')
    .filter({ hasText: 'melody_120bpm_2bars' })
    .locator('.library-card-main')
    .click();
  await page.waitForTimeout(250);
  await page.getByRole('button', { name: /^Groove:/ }).click();
  await page.locator('.groove-settings-popover').waitFor();
  await page.locator('.groove-settings-popover').getByRole('button', { name: '3/4', exact: true }).click();
  await page.locator('#project-swing').evaluate((input) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, '50');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(output, 'groove.png') });
  await page.locator('.groove-settings-popover').getByRole('button', { name: 'Straighten', exact: true }).click();
  await page.locator('.groove-settings-popover').getByRole('button', { name: '4/4', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await closeToasts();

  // Show the source trim window and key detection controls.
  await page.getByLabel('Loop start (s)', { exact: true }).fill('0.5');
  await page.getByLabel('Loop start (s)', { exact: true }).press('Enter');
  await page.getByLabel('Loop end (s)', { exact: true }).fill('2.5');
  await page.getByLabel('Loop end (s)', { exact: true }).press('Enter');
  await page.getByRole('button', { name: /^Edit tempo and grid/ }).click();
  await page.locator('.source-settings-popover').waitFor();
  await page
    .locator('.source-settings-popover')
    .getByRole('button', { name: 'Trim to loop', exact: true })
    .click();
  await page.locator('.source-settings-popover').evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(output, 'source-trim.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await page
    .locator('.loop-card')
    .filter({ hasText: 'drums_120bpm_4bars' })
    .locator('.library-card-main')
    .click();
  await page.waitForTimeout(250);

  await page.getByRole('button', { name: 'Find loop start', exact: true }).click();
  await page.locator('.start-assistant').waitFor();
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(output, 'start-assistant.png') });
  await page.locator('.modal-footer').getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.locator('.modal').waitFor({ state: 'detached' });

  await page.getByRole('button', { name: 'Transient slice', exact: true }).click();
  await page.locator('.transient-slice-dialog').waitFor();
  await page.locator('.auto-slice-row').first().waitFor();
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(output, 'transient-slice.png') });
  await page.locator('.modal-footer').getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.locator('.modal').waitFor({ state: 'detached' });

  await page.getByRole('button', { name: 'Auto-slice', exact: true }).click();
  await page.locator('.auto-slice-dialog').waitFor();
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(output, 'auto-slice.png') });
  await page.locator('.modal-footer').getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.locator('.modal').waitFor({ state: 'detached' });

  await page.getByRole('button', { name: 'User guide', exact: true }).click();
  await page.locator('.guide-dialog').waitFor();
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(output, 'user-guide.png') });
  await page.locator('.modal-footer').getByRole('button', { name: 'Close', exact: true }).click();
  await page.locator('.modal').waitFor({ state: 'detached' });

  await page.getByRole('button', { name: 'Export loop', exact: true }).click();
  await page.locator('.modal').waitFor();
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(output, 'loop-export.png') });
  await page.locator('.modal').getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.locator('.modal').waitFor({ state: 'detached' });

  await page.getByRole('tab', { name: 'Arrangement', exact: true }).click();
  await page.waitForSelector('.arrangement');
  await page.waitForTimeout(300);

  const cards = page.locator('.loop-card');
  await cards
    .filter({ hasText: 'drums_120bpm_4bars' })
    .dragTo(page.locator('.timeline-lane').nth(0), { targetPosition: { x: 6, y: 18 } });
  await cards
    .filter({ hasText: 'percussion_100bpm_4bars' })
    .dragTo(page.locator('.timeline-lane').nth(1), { targetPosition: { x: 6, y: 18 } });
  await cards
    .filter({ hasText: 'melody_120bpm_2bars' })
    .dragTo(page.locator('.timeline-lane').nth(2), { targetPosition: { x: 246, y: 18 } });
  await page.waitForFunction(() => document.querySelectorAll('.clip-block').length === 3);
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Add marker', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Intro', exact: true }).click();
  const rulerBox = await page.locator('.timeline-ruler').boundingBox();
  if (rulerBox) {
    await page.mouse.click(rulerBox.x + 480, rulerBox.y + 10);
    await page.getByRole('button', { name: 'Add marker', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Drop', exact: true }).click();
  }
  await page.waitForTimeout(300);
  const selectedClip = page.locator('.clip-block.is-selected');
  const trimEndHandle = selectedClip.locator('.clip-trim-end');
  const trimEndBox = await trimEndHandle.boundingBox();
  if (trimEndBox) {
    await page.mouse.move(
      trimEndBox.x + trimEndBox.width / 2,
      trimEndBox.y + trimEndBox.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      trimEndBox.x + trimEndBox.width / 2 - 120,
      trimEndBox.y + trimEndBox.height / 2,
      { steps: 12 },
    );
    await page.mouse.up();
    await page.waitForTimeout(250);
  }
  await closeToasts();
  await blur();
  await page.screenshot({ path: path.join(output, 'arrangement.png') });

  const arabic = JSON.parse(fs.readFileSync(path.join(root, 'locales', 'ar.json'), 'utf8'));
  await page.getByRole('button', { name: 'Change language', exact: true }).click();
  await page.getByRole('menuitem', { name: arabic.meta.languageName, exact: true }).click();
  await page.waitForFunction(() => document.documentElement.dir === 'rtl');
  await page.waitForTimeout(350);
  await blur();
  await page.screenshot({ path: path.join(output, 'arrangement-arabic.png') });

  const english = JSON.parse(fs.readFileSync(path.join(root, 'locales', 'en.json'), 'utf8'));
  await page.locator('.topbar-language').click();
  await page.locator('.dropdown-menu').waitFor();
  await page
    .locator('.dropdown-menu')
    .getByRole('menuitem', { name: english.meta.languageName, exact: true })
    .click();
  await page.waitForFunction(() => document.documentElement.dir === 'ltr');
  await page.waitForTimeout(300);
  await closeToasts();
  await blur();

  await page.keyboard.press('Control+K');
  const palette = page.locator('.command-palette');
  await palette.waitFor();
  await palette
    .getByLabel(english.commandPalette.placeholder, { exact: true })
    .fill('demo');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(output, 'command-palette.png') });
  await page.keyboard.press('Enter');
  const unsaved = page.locator('.modal').filter({ hasText: english.unsaved.title });
  await unsaved.waitFor();
  await unsaved.getByRole('button', { name: english.common.discard, exact: true }).click();
  await page.waitForFunction(
    () => document.querySelector('#project-name')?.value === 'Neon Route',
    { timeout: 30_000 },
  );
  await page.waitForFunction(() => document.querySelectorAll('.source-card').length === 2, {
    timeout: 30_000,
  });
  await closeToasts();
  await page.locator('.sidebar-tab').filter({ hasText: english.sidebar.loops }).click();
  await page.waitForFunction(() => document.querySelectorAll('.loop-card').length === 3, {
    timeout: 10_000,
  });
  await page.waitForTimeout(400);
  await blur();
  await page.screenshot({ path: path.join(output, 'loop-library.png') });

  console.log('Saved screenshots to', output);
  console.log(fs.readdirSync(output).sort().join('\n'));
} finally {
  try {
    await app.evaluate(({ app: electronApp }) => electronApp.exit(0));
  } catch {
    // The window may already be closed.
  }
  await new Promise((resolve) => setTimeout(resolve, 250));
  try {
    fs.rmSync(baseDir, { recursive: true, force: true });
  } catch {
    // Temporary data is best-effort.
  }
}
