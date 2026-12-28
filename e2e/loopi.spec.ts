import fs from 'node:fs';
import path from 'node:path';
import { fixturePath, test, expect } from './base';
import {
  addLoopAtPlayhead,
  dragLoopToLane,
  expectInitialEnglish,
  importFixtures,
  openArrangement,
  readLocale,
  readWavInfo,
  saveLoop,
  selectSource,
  selectTrack,
  setNumberField,
  stubDirectoryDialog,
  stubOpenDialog,
  stubSaveDialog,
} from './utils';

test.describe('Loopi desktop workflows', () => {
  test('defaults to English, detects tempo, and previews a loop on repeat', async ({ desktop }) => {
    const { page } = desktop;
    await expectInitialEnglish(page);
    await expect(page.locator('.view-tab.is-active')).toHaveText('Loop Lab');

    await importFixtures(
      desktop,
      ['drums_120bpm_4bars.wav', 'melody_120bpm_2bars.wav', 'percussion_100bpm_4bars.wav'],
      3,
    );

    await expect(page.locator('.topbar-bpm-input')).toHaveValue('120');
    await expect(page.locator('.source-card').filter({ hasText: 'drums_120bpm_4bars.wav' })).toContainText(
      '120 BPM',
    );
    await expect(
      page.locator('.source-card').filter({ hasText: 'percussion_100bpm_4bars.wav' }),
    ).toContainText('100 BPM');
    await expect(page.locator('.source-title')).toHaveText('drums_120bpm_4bars.wav');

    const stat = (label: string) =>
      page.locator('.stat').filter({ hasText: label }).locator('.stat-value');
    await expect(stat('Duration')).toHaveText('8 s');
    await expect(stat('Beats')).toHaveText('16');
    await expect(stat('Bars')).toHaveText('4');
    await expect(page.locator('.bar-badge')).toContainText('Whole bars');

    // The tempo & grid popover can double and halve the source tempo.
    await page.locator('.source-settings .chip-button').click();
    const popover = page.locator('.source-settings-popover');
    await expect(popover).toBeVisible();
    const bpmField = popover.getByLabel('BPM', { exact: true });
    await expect(bpmField).toHaveValue('120');
    await popover.getByRole('button', { name: '×2', exact: true }).click();
    await expect(bpmField).toHaveValue('240');
    await popover.getByRole('button', { name: '÷2', exact: true }).click();
    await expect(bpmField).toHaveValue('120');
    await popover.getByRole('button', { name: 'Close', exact: true }).click();

    // Space toggles transport even when a toolbar button has focus.
    await page.locator('.sidebar-import').focus();
    await page.keyboard.press('Space');
    await expect(page.locator('.loop-lab .transport-play')).toContainText('Pause');
    await expect
      .poll(async () => page.locator('.transport-clock').innerText(), { timeout: 5_000 })
      .not.toBe('0:00.000');
    await page.keyboard.press('Space');
    await expect(page.locator('.loop-lab .transport-play')).toContainText('Preview');
  });

  test('imports every supported compressed audio format', async ({ desktop }) => {
    const { page } = desktop;
    const names = [
      'test_120bpm_pack.mp3',
      'test_120bpm_pack.flac',
      'test_120bpm_pack.ogg',
      'test_120bpm_pack.oga',
      'test_120bpm_pack.opus',
      'test_120bpm_pack.m4a',
      'test_120bpm_pack.aac',
      'test_120bpm_pack.webm',
    ];
    await importFixtures(desktop, names, names.length);
    const metas = await page.locator('.source-card .library-card-meta').allInnerTexts();
    expect(metas).toHaveLength(names.length);
    for (const meta of metas) {
      expect(meta).toContain('120 BPM');
    }
    await expect(page.locator('.source-title')).toHaveText('test_120bpm_pack.mp3');
  });

  test('cuts a loop, supports undo/redo, and exports a repeated WAV', async ({ desktop }) => {
    const { page, app, baseDir } = desktop;
    await importFixtures(desktop, ['drums_120bpm_4bars.wav'], 1);

    // Drag the end handle to the first bar, then use a bar-length preset.
    const canvas = page.locator('.wave-canvas');
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;
    await page.mouse.move(box.x + box.width - 2, box.y + 100);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.26, box.y + 100, { steps: 12 });
    await page.mouse.up();
    await expect(page.getByLabel('Loop end (s)', { exact: true })).toHaveValue('2.000');
    await expect(
      page.locator('.stat').filter({ hasText: 'Bars' }).locator('.stat-value'),
    ).toHaveText('1');

    await page.locator('.bar-presets .bar-preset').filter({ hasText: /^2$/ }).click();
    await expect(page.getByLabel('Loop end (s)', { exact: true })).toHaveValue('4.000');
    await expect(
      page.locator('.stat').filter({ hasText: 'Bars' }).locator('.stat-value'),
    ).toHaveText('2');
    await expect(
      page.locator('.stat').filter({ hasText: 'Beats' }).locator('.stat-value'),
    ).toHaveText('8');

    await saveLoop(page);
    await expect(page.locator('.loop-card')).toHaveCount(1);
    await expect(page.locator('.chip-saved')).toContainText('Saved loop');

    await page.keyboard.press('Control+z');
    await expect(page.locator('.loop-card')).toHaveCount(0);
    await page.keyboard.press('Control+y');
    await expect(page.locator('.loop-card')).toHaveCount(1);

    const exportPath = path.join(baseDir, 'loop-export.wav');
    await stubSaveDialog(app, exportPath);
    await page.getByRole('button', { name: 'Export loop', exact: true }).click();
    const modal = page.locator('.modal');
    await expect(modal).toBeVisible();
    const repeats = modal.getByLabel('Repeats', { exact: true });
    await repeats.fill('2');
    await repeats.press('Enter');
    await expect(modal.locator('.summary-card')).toContainText('0:08.000');
    await modal.getByRole('button', { name: 'Export WAV', exact: true }).click();
    await expect(modal).toHaveCount(0, { timeout: 30_000 });
    await expect.poll(() => fs.existsSync(exportPath)).toBe(true);

    const info = readWavInfo(exportPath);
    expect(info.formatTag).toBe(1);
    expect(info.channels).toBe(2);
    expect(info.sampleRate).toBe(44100);
    expect(info.bitsPerSample).toBe(24);
    expect(Math.abs(info.duration - 8)).toBeLessThan(0.005);
  });

  test('arranges loops at different tempos, syncs them, and exports a 48 kHz song', async ({
    desktop,
  }) => {
    const { page, app, baseDir } = desktop;
    await importFixtures(
      desktop,
      ['drums_120bpm_4bars.wav', 'percussion_100bpm_4bars.wav'],
      2,
    );
    await saveLoop(page);
    await selectSource(page, 'percussion_100bpm_4bars.wav');
    await expect(page.locator('.source-title')).toHaveText('percussion_100bpm_4bars.wav');
    await saveLoop(page);

    await openArrangement(page);
    await expect(page.locator('.loop-card')).toHaveCount(2);
    await addLoopAtPlayhead(page, 'drums');
    await selectTrack(page, 1);
    await addLoopAtPlayhead(page, 'percussion');
    await expect(page.locator('.clip-block')).toHaveCount(2);

    // At 120 BPM the 120 BPM loop (8 s) and the 100 BPM loop (9.6 s, stretched)
    // should both occupy the same number of project beats and pixels.
    const widths = await page.locator('.clip-block').evaluateAll((elements) =>
      elements.map((element) => element.getBoundingClientRect().width),
    );
    expect(widths).toHaveLength(2);
    expect(Math.abs(widths[0] - widths[1])).toBeLessThan(1.5);

    await page.locator('.arrangement .transport-play').click();
    await expect
      .poll(async () => page.locator('.song-clock-time').innerText(), { timeout: 5_000 })
      .not.toBe('0:00.000');
    await expect(page.locator('.arrangement .transport-play')).toContainText('Pause');
    await page.locator('.arrangement .transport-play').click();
    await expect(page.locator('.arrangement .transport-play')).toContainText('Play');

    const songPath = path.join(baseDir, 'song-export.wav');
    await stubSaveDialog(app, songPath);
    await page.getByRole('button', { name: 'Export song', exact: true }).click();
    const modal = page.locator('.modal');
    await expect(modal).toBeVisible();
    await modal.getByRole('button', { name: '48 kHz', exact: true }).click();
    await modal.getByRole('button', { name: '16-bit PCM', exact: true }).click();
    await expect(modal.locator('.summary-card')).toContainText('0:08.000');
    await modal.getByRole('button', { name: 'Export WAV', exact: true }).click();
    await expect(modal).toHaveCount(0, { timeout: 30_000 });
    await expect.poll(() => fs.existsSync(songPath)).toBe(true);

    const info = readWavInfo(songPath);
    expect(info.formatTag).toBe(1);
    expect(info.channels).toBe(2);
    expect(info.sampleRate).toBe(48000);
    expect(info.bitsPerSample).toBe(16);
    expect(Math.abs(info.duration - 8)).toBeLessThan(0.005);

    // Changing the project tempo retimes the exported mix.
    await page.locator('.topbar-bpm-input').fill('100');
    await page.locator('.topbar-bpm-input').press('Enter');
    await expect(page.locator('.topbar-bpm-input')).toHaveValue('100');
    await page.getByRole('button', { name: 'Export song', exact: true }).click();
    const tempoModal = page.locator('.modal');
    await expect(tempoModal.locator('.summary-card')).toContainText('0:09.600');
    await tempoModal.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(tempoModal).toHaveCount(0);

    // Muting every track disables song export with an explanatory warning.
    await page.locator('.track-header button[aria-label="Mute"]').nth(0).click();
    await page.locator('.track-header button[aria-label="Mute"]').nth(1).click();
    await page.getByRole('button', { name: 'Export song', exact: true }).click();
    const muteModal = page.locator('.modal');
    await expect(muteModal.locator('.inline-warning')).toBeVisible();
    await expect(muteModal.getByRole('button', { name: 'Export WAV', exact: true })).toBeDisabled();
    await muteModal.getByRole('button', { name: 'Cancel', exact: true }).click();
  });

  test('drags a loop to a track, repeats it, and duplicates and deletes clips', async ({
    desktop,
  }) => {
    const { page } = desktop;
    await importFixtures(desktop, ['drums_120bpm_4bars.wav'], 1);
    await setNumberField(page, 'Loop end (s)', '4');
    await saveLoop(page);

    await openArrangement(page);
    const loopCard = page.locator('.loop-card').first();
    await dragLoopToLane(page, loopCard, 1);
    await expect(page.locator('.clip-block')).toHaveCount(1);
    await expect(page.locator('.clip-inspector-position')).toContainText('Starts at bar 1');

    const fadeIn = page.getByLabel('Fade in', { exact: true });
    await expect(fadeIn).toHaveValue('2');
    await fadeIn.focus();
    await page.keyboard.press('ArrowRight');
    await expect(fadeIn).toHaveValue('3');

    const clip = page.locator('.clip-block').first();
    const clipBox = await clip.boundingBox();
    expect(clipBox).not.toBeNull();
    if (!clipBox) return;
    const repeatHandle = clip.locator('.clip-repeat-handle');
    await clip.hover();
    const handleBox = await repeatHandle.boundingBox();
    expect(handleBox).not.toBeNull();
    if (!handleBox) return;
    await page.mouse.move(
      handleBox.x + handleBox.width / 2,
      handleBox.y + handleBox.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      handleBox.x + handleBox.width / 2 + clipBox.width,
      handleBox.y + handleBox.height / 2,
      { steps: 12 },
    );
    await page.mouse.up();
    await expect(page.locator('.stepper-value')).toHaveText('2');

    await page.getByRole('button', { name: 'Duplicate loop', exact: true }).click();
    await expect(page.locator('.clip-block')).toHaveCount(2);
    await page.keyboard.press('Delete');
    await expect(page.locator('.clip-block')).toHaveCount(1);
  });

  test('trims a clip from both edges to part of its loop', async ({ desktop }) => {
    const { page } = desktop;
    await importFixtures(desktop, ['drums_120bpm_4bars.wav'], 1);
    await saveLoop(page);
    await openArrangement(page);
    await addLoopAtPlayhead(page, 'drums');
    const clip = page.locator('.clip-block').first();
    await expect(clip).toHaveCount(1);
    const initialBox = await clip.boundingBox();
    expect(initialBox).not.toBeNull();
    if (!initialBox) return;

    const startHandle = clip.locator('.clip-trim-start');
    const startBox = await startHandle.boundingBox();
    expect(startBox).not.toBeNull();
    if (!startBox) return;
    await page.mouse.move(
      startBox.x + startBox.width / 2,
      startBox.y + startBox.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      startBox.x + startBox.width / 2 + 120,
      startBox.y + startBox.height / 2,
      { steps: 12 },
    );
    await page.mouse.up();
    await expect(page.getByLabel('Trim start', { exact: true })).toHaveValue('2.000');
    await expect(page.getByLabel('Trim end', { exact: true })).toHaveValue('8.000');
    await expect(page.locator('.clip-inspector-position')).toContainText('Starts at bar 2');

    const endHandle = clip.locator('.clip-trim-end');
    const endBox = await endHandle.boundingBox();
    expect(endBox).not.toBeNull();
    if (!endBox) return;
    await page.mouse.move(
      endBox.x + endBox.width / 2,
      endBox.y + endBox.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      endBox.x + endBox.width / 2 - 120,
      endBox.y + endBox.height / 2,
      { steps: 12 },
    );
    await page.mouse.up();
    await expect(page.getByLabel('Trim start', { exact: true })).toHaveValue('2.000');
    await expect(page.getByLabel('Trim end', { exact: true })).toHaveValue('6.000');
    const trimmedBox = await clip.boundingBox();
    expect(trimmedBox).not.toBeNull();
    if (trimmedBox) {
      expect(trimmedBox.width).toBeLessThan(initialBox.width - 100);
    }

    await page.getByRole('button', { name: 'Export song', exact: true }).click();
    const modal = page.locator('.modal');
    await expect(modal).toBeVisible();
    await expect(modal.locator('.summary-card')).toContainText('0:06.000');
    await modal.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(modal).toHaveCount(0);

    await clip.click({ button: 'right' });
    await expect(page.getByRole('menuitem', { name: 'Reset trim', exact: true })).toBeVisible();
    await page.getByRole('menuitem', { name: 'Reset trim', exact: true }).click();
    await expect(page.getByLabel('Trim start', { exact: true })).toHaveValue('0.000');
    await expect(page.getByLabel('Trim end', { exact: true })).toHaveValue('8.000');
  });

  test('multi-selects, moves, and copies clips with shortcuts', async ({ desktop }) => {
    const { page } = desktop;
    await importFixtures(desktop, ['drums_120bpm_4bars.wav'], 1);
    await saveLoop(page);
    await openArrangement(page);

    const loopCard = page.locator('.loop-card').first();
    await dragLoopToLane(page, loopCard, 0);
    await dragLoopToLane(page, loopCard, 1);
    const clips = page.locator('.clip-block');
    await expect(clips).toHaveCount(2);

    const laneBoxes = await page.locator('.timeline-lane').evaluateAll((elements) =>
      elements.map((element) => {
        const rect = element.getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      }),
    );
    const clipBoxes = await clips.evaluateAll((elements) =>
      elements.map((element) => {
        const rect = element.getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      }),
    );
    const firstClipBox = clipBoxes[0];
    const topLane = laneBoxes[0];
    const bottomLane = laneBoxes[3];
    if (!firstClipBox || !topLane || !bottomLane) return;

    await page.mouse.move(firstClipBox.x + 20, bottomLane.y + 20);
    await page.mouse.down();
    await page.mouse.move(firstClipBox.x + 80, topLane.y + 10, { steps: 10 });
    await page.mouse.up();
    await expect(page.locator('.clip-inspector')).toContainText('2 clips selected');

    const ids = await clips.evaluateAll((elements) =>
      elements.map((element) => (element as HTMLElement).dataset.clipId ?? ''),
    );
    const leftsBefore = await page.evaluate(() =>
      Object.fromEntries(
        Array.from(document.querySelectorAll<HTMLElement>('.clip-block')).map((element) => [
          element.dataset.clipId,
          element.offsetLeft,
        ]),
      ),
    );
    const groupBox = await clips.first().boundingBox();
    if (!groupBox) return;
    await page.mouse.move(groupBox.x + groupBox.width / 2, groupBox.y + groupBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(groupBox.x + groupBox.width / 2 + 130, groupBox.y + groupBox.height / 2, {
      steps: 10,
    });
    await page.mouse.up();
    await expect
      .poll(() =>
        page.evaluate(() =>
          Object.fromEntries(
            Array.from(document.querySelectorAll<HTMLElement>('.clip-block')).map((element) => [
              element.dataset.clipId,
              element.offsetLeft,
            ]),
          ),
        ),
      )
      .toEqual(
        Object.fromEntries(ids.map((id) => [id, (leftsBefore[id] ?? 0) + 120])),
      );

    await page.keyboard.press('Control+c');
    await page.keyboard.press('Control+v');
    await expect(clips).toHaveCount(4);
    await page.keyboard.press('Control+x');
    await expect(clips).toHaveCount(2);

    const remaining = await page.locator('.clip-block').first().boundingBox();
    if (!remaining) return;
    await page.keyboard.down('Alt');
    await page.mouse.move(remaining.x + remaining.width / 2, remaining.y + remaining.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      remaining.x + remaining.width / 2 + 130,
      remaining.y + remaining.height / 2,
      { steps: 8 },
    );
    await page.mouse.up();
    await page.keyboard.up('Alt');
    await expect(clips).toHaveCount(3);

    await page.keyboard.press('Control+a');
    await expect(page.locator('.clip-inspector')).toContainText('3 clips selected');
    await page.keyboard.press('Delete');
    await expect(clips).toHaveCount(0);
  });

  test('adds, renames, and deletes project markers', async ({ desktop }) => {
    const { page } = desktop;
    await importFixtures(desktop, ['drums_120bpm_4bars.wav'], 1);
    await saveLoop(page);
    await openArrangement(page);

    await page.getByRole('button', { name: 'Add marker', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Intro', exact: true }).click();
    await expect(page.locator('.timeline-marker')).toHaveCount(1);
    await expect(page.locator('.marker-flag')).toHaveText('Intro');

    const rulerBox = await page.locator('.timeline-ruler').boundingBox();
    expect(rulerBox).not.toBeNull();
    if (!rulerBox) return;
    await page.mouse.click(rulerBox.x + 240, rulerBox.y + 10);
    await page.getByRole('button', { name: 'Add marker', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Drop', exact: true }).click();
    await expect(page.locator('.timeline-marker')).toHaveCount(2);

    await page.locator('.marker-flag').first().dblclick();
    const rename = page.locator('.marker-name-input');
    await expect(rename).toBeVisible();
    await rename.fill('Verse');
    await rename.press('Enter');
    await expect(page.locator('.marker-flag').first()).toHaveText('Verse');

    await page.locator('.marker-remove').first().click();
    await expect(page.locator('.timeline-marker')).toHaveCount(1);
    await expect(page.locator('.marker-flag')).toHaveText('Drop');
  });


  test('auto-slices a source into reviewed bar loops and batch-saves them', async ({ desktop }) => {
    const { page } = desktop;
    await importFixtures(desktop, ['drums_120bpm_4bars.wav'], 1);

    await page.getByRole('button', { name: 'Auto-slice', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Auto-slice to bars' })).toBeVisible();
    await expect(dialog.locator('.auto-slice-row')).toHaveCount(4);
    await expect(dialog.locator('.auto-slice-summary')).toContainText('Full loops available: 4');

    await dialog.locator('.auto-slice-bars').getByRole('button', { name: '8', exact: true }).click();
    await expect(dialog.locator('.auto-slice-row')).toHaveCount(0);
    await expect(dialog.locator('.inline-warning')).toBeVisible();
    await expect(
      dialog.getByRole('button', { name: 'Save selected (0)', exact: true }),
    ).toBeDisabled();

    await dialog.locator('.auto-slice-bars').getByRole('button', { name: '2', exact: true }).click();
    await expect(dialog.locator('.auto-slice-row')).toHaveCount(2);
    await expect(dialog.locator('.auto-slice-range')).toHaveText(['Bars 1–2', 'Bars 3–4']);
    await dialog.locator('.auto-slice-bars').getByRole('button', { name: '1', exact: true }).click();
    await expect(dialog.locator('.auto-slice-row')).toHaveCount(4);

    await dialog.locator('.auto-slice-row input').first().uncheck();
    await expect(dialog.locator('.auto-slice-summary')).toContainText('Selected: 3');
    await expect(dialog.getByRole('button', { name: 'Save selected (3)', exact: true })).toBeEnabled();
    await dialog.getByRole('button', { name: 'Save selected (3)', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.loop-card')).toHaveCount(3);
    await expect(
      page.locator('.loop-card .library-card-title'),
    ).toHaveText([
      'drums_120bpm_4bars — bars 2–2',
      'drums_120bpm_4bars — bars 3–3',
      'drums_120bpm_4bars — bars 4–4',
    ]);
    await expect(
      page.locator('.toast-message').filter({ hasText: 'Saved to library: 3.' }),
    ).toBeVisible();

    await page.keyboard.press('Control+z');
    await expect(page.locator('.loop-card')).toHaveCount(0);
    await page.keyboard.press('Control+y');
    await expect(page.locator('.loop-card')).toHaveCount(3);
  });

  test('checks loop health and slices a loop at detected transients', async ({ desktop }) => {
    const { page } = desktop;
    await importFixtures(desktop, ['drums_120bpm_4bars.wav'], 1);

    await expect(page.locator('.loop-health-row')).toContainText('Loop health');
    await expect(page.locator('.loop-health-row')).toContainText('Clipping detected');

    await page.getByRole('button', { name: 'Transient slice', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(
      dialog.getByRole('heading', { name: 'Slice at transients' }),
    ).toBeVisible();
    await expect(dialog.locator('.auto-slice-row').first()).toBeVisible();
    await expect(dialog.locator('.transient-marker').first()).toBeVisible();
    await expect(dialog.locator('.auto-slice-summary')).toContainText(
      'Transients found:',
    );

    const sliceCount = await dialog.locator('.auto-slice-row').count();
    expect(sliceCount).toBeGreaterThan(1);
    await dialog.getByRole('button', { name: /Save selected \(\d+\)/ }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.loop-card')).toHaveCount(sliceCount);
    await expect(page.locator('.loop-card').first()).toContainText('transient');
  });

  test('opens the in-app user guide and navigates its chapters', async ({ desktop }) => {
    const { page } = desktop;
    await page.getByRole('button', { name: 'Read the user guide', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Loopi user guide' })).toBeVisible();
    await expect(dialog.locator('.guide-nav-item')).toHaveCount(8);
    await expect(dialog.locator('.guide-chapter-title')).toHaveText('Quick start');
    await expect(dialog.locator('.guide-chapter')).toContainText('How Loopi works');
    await expect(dialog.locator('.help-version')).toContainText('GPL-3.0-or-later');
    await expect(dialog.locator('.help-version')).toContainText('bghub@balnaimi.com');

    await dialog.locator('.guide-nav').getByRole('button', { name: 'Slice & save', exact: true }).click();
    await expect(dialog.locator('.guide-chapter-title')).toHaveText('Slice & save');
    await expect(dialog.locator('.guide-chapter')).toContainText('Auto-slice to bars');

    await dialog.locator('.guide-nav').getByRole('button', { name: 'Shortcuts', exact: true }).click();
    await expect(dialog.locator('.guide-chapter-title')).toHaveText('Keyboard shortcuts');
    await expect(
      dialog.locator('.shortcut-row').filter({ hasText: 'Open the user guide' }),
    ).toContainText('F1');

    await dialog.locator('.modal-footer').getByRole('button', { name: 'Close', exact: true }).click();
    await expect(dialog).toHaveCount(0);

    await page.keyboard.press('F1');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.guide-nav-item.is-active')).toHaveText('Quick start');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    await page.getByRole('button', { name: 'User guide', exact: true }).click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    await page.getByRole('button', { name: 'Project menu', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Keyboard shortcuts', exact: true }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.guide-nav-item.is-active')).toHaveText('Shortcuts');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });

  test('switches between English and Arabic', async ({ desktop }) => {
    const { page } = desktop;
    const arabic = readLocale('ar');
    await expectInitialEnglish(page);
    await expect(page.locator('.view-tab.is-active')).toHaveText('Loop Lab');

    await page.getByRole('button', { name: 'Change language', exact: true }).click();
    await page.getByRole('menuitem', { name: arabic.meta.languageName, exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByRole('tab', { name: arabic.view.loop, exact: true })).toBeVisible();
    await expect(page.locator('.empty-stage h2')).toHaveText(arabic.loop.emptyTitle);
    await expect(page).toHaveTitle(new RegExp(arabic.project.untitled));

    await page.getByRole('button', { name: arabic.topbar.guide, exact: true }).click();
    const guide = page.getByRole('dialog');
    await expect(guide.getByRole('heading', { name: arabic.guide.title })).toBeVisible();
    await expect(guide.locator('.guide-nav-item.is-active')).toHaveText(
      arabic.guide.chapters.quickStart,
    );
    await guide.locator('.guide-nav').getByRole('button', { name: arabic.guide.chapters.shortcuts }).click();
    await expect(
      guide.locator('.shortcut-row').filter({ hasText: 'F1' }),
    ).toContainText(arabic.help.shortcutGuide);
    await page.keyboard.press('Escape');
    await expect(guide).toHaveCount(0);

    await page.getByRole('button', { name: arabic.topbar.languageButtonLabel, exact: true }).click();
    await page.getByRole('menuitem', { name: 'English', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('.empty-stage h2')).toHaveText('Turn a beat into a loop');
  });

  test('keeps the arrangement track list and timeline left-to-right in Arabic', async ({
    desktop,
  }) => {
    const { page } = desktop;
    const arabic = readLocale('ar');

    await importFixtures(desktop, ['drums_120bpm_4bars.wav'], 1);
    await saveLoop(page);
    await openArrangement(page);
    await addLoopAtPlayhead(page, 'drums');
    await expect(page.locator('.clip-block')).toHaveCount(1);

    const expectLeftToRight = async () => {
      const body = await page.locator('.arrange-body').boundingBox();
      const headers = await page.locator('.track-header-column').boundingBox();
      const timeline = await page.locator('.timeline-scroll').boundingBox();
      expect(body).not.toBeNull();
      expect(headers).not.toBeNull();
      expect(timeline).not.toBeNull();
      if (!body || !headers || !timeline) return;

      // Track headers stay at the start (left) and the timeline runs to their right.
      expect(headers.x).toBeGreaterThanOrEqual(body.x - 1);
      expect(headers.x + headers.width).toBeLessThanOrEqual(timeline.x + 1);

      const firstBar = await page.locator('.ruler-bar-label').nth(0).boundingBox();
      const secondBar = await page.locator('.ruler-bar-label').nth(1).boundingBox();
      expect(firstBar).not.toBeNull();
      expect(secondBar).not.toBeNull();
      if (firstBar && secondBar) expect(firstBar.x).toBeLessThan(secondBar.x);
    };

    await expect(page.locator('.arrange-body')).toHaveAttribute('dir', 'ltr');
    await expectLeftToRight();

    await page.getByRole('button', { name: 'Change language', exact: true }).click();
    await page.getByRole('menuitem', { name: arabic.meta.languageName, exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');

    // The surrounding Arabic workspace mirrors, but the music canvas does not.
    await expect
      .poll(() =>
        page.locator('.workspace.arrangement').evaluate((element) => getComputedStyle(element).direction),
      )
      .toBe('rtl');
    await expect
      .poll(() =>
        page.locator('.arrange-body').evaluate((element) => getComputedStyle(element).direction),
      )
      .toBe('ltr');
    await expect(page.locator('.arrange-body')).toHaveAttribute('dir', 'ltr');
    await expectLeftToRight();
  });

  test('finds a cut-off start with the loop-start assistant', async ({ desktop }) => {
    const { page } = desktop;
    await importFixtures(desktop, ['drums_120bpm_4bars.wav'], 1);

    await page.getByRole('button', { name: 'Find loop start', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Find the loop start' })).toBeVisible();
    await expect(dialog.locator('.start-assistant-suggestions')).toContainText(
      'First-beat suggestions',
    );
    await expect(dialog.locator('.start-assistant-suggestion').first()).toBeVisible();

    const startField = dialog.getByLabel('First beat (s)', { exact: true });
    const barsField = dialog.getByLabel('Loop length (bars)', { exact: true });
    const summary = dialog.locator('.start-assistant-loop-note');
    const initialStart = await startField.inputValue();
    await expect(barsField).toHaveValue('4');

    const canvas = dialog.locator('.start-assistant-waveform-canvas');
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;
    await canvas.click({ position: { x: box.width * 0.25, y: box.height * 0.5 } });
    await expect.poll(() => startField.inputValue()).not.toBe(initialStart);
    await expect.poll(() => barsField.inputValue()).toBe('3');
    await expect(summary).toContainText('Loop ends at');

    await startField.fill('0.500');
    await startField.press('Enter');
    await barsField.fill('1');
    await barsField.press('Enter');
    await expect(summary).toContainText('Loop ends at 0:02.500');

    const bpmField = dialog.getByLabel('BPM', { exact: true });
    await bpmField.fill('90');
    await bpmField.press('Enter');
    await expect(bpmField).toHaveValue('90');
    await dialog.getByRole('button', { name: 'Detect from audio', exact: true }).click();
    await expect(bpmField).toHaveValue('120');

    await dialog.getByRole('button', { name: 'Preview loop', exact: true }).click();
    await expect(dialog.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect(dialog.getByRole('button', { name: 'Preview loop', exact: true })).toBeVisible();

    await dialog.getByRole('button', { name: 'Apply start and loop', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByLabel('Loop start (s)', { exact: true })).toHaveValue('0.500');
    await expect(page.getByLabel('Loop end (s)', { exact: true })).toHaveValue('2.500');

    await page.locator('.source-settings .chip-button').click();
    await expect(page.getByLabel('Grid offset (s)', { exact: true })).toHaveValue('0.500');
  });

  test('zooms the waveform and arrangement timeline with the mouse wheel', async ({
    desktop,
  }) => {
    const { page } = desktop;
    await importFixtures(desktop, ['drums_120bpm_4bars.wav'], 1);

    const waveScroll = page.locator('.wave-scroll');
    const waveBox = await waveScroll.boundingBox();
    expect(waveBox).not.toBeNull();
    if (!waveBox) return;
    await page.mouse.move(waveBox.x + waveBox.width / 2, waveBox.y + waveBox.height / 2);

    const waveReadout = page.locator('.waveform-footer .zoom-readout');
    const readWaveZoom = async () =>
      Number.parseInt((await waveReadout.innerText()).replace('%', ''), 10);
    const waveZoomBefore = await readWaveZoom();
    await page.mouse.wheel(0, -300);
    await expect.poll(readWaveZoom).toBeGreaterThan(waveZoomBefore);
    const waveZoomedIn = await readWaveZoom();

    await waveScroll.evaluate((element) => {
      element.scrollLeft = 0;
    });
    const readWaveScroll = () => waveScroll.evaluate((element) => element.scrollLeft);
    await page.keyboard.down('Shift');
    await page.mouse.wheel(0, 160);
    await page.keyboard.up('Shift');
    await expect.poll(readWaveScroll).toBeGreaterThan(0);
    expect(await readWaveZoom()).toBe(waveZoomedIn);

    await page.mouse.wheel(0, 300);
    await expect.poll(readWaveZoom).toBeLessThan(waveZoomedIn);

    await saveLoop(page);
    await openArrangement(page);
    await addLoopAtPlayhead(page, 'drums');
    await expect(page.locator('.clip-block')).toHaveCount(1);

    const timeline = page.locator('.timeline-scroll');
    const timelineBox = await timeline.boundingBox();
    expect(timelineBox).not.toBeNull();
    if (!timelineBox) return;
    await page.mouse.move(
      timelineBox.x + timelineBox.width / 2,
      timelineBox.y + timelineBox.height / 2,
    );
    const timelineZoomInput = page.getByLabel('Timeline zoom', { exact: true });
    const readTimelineZoom = async () => Number(await timelineZoomInput.inputValue());
    const timelineZoomBefore = await readTimelineZoom();
    await page.mouse.wheel(0, -480);
    await expect.poll(readTimelineZoom).toBeGreaterThan(timelineZoomBefore);
    const timelineZoomedIn = await readTimelineZoom();

    await timeline.evaluate((element) => {
      element.scrollLeft = 0;
    });
    const readTimelineScroll = () => timeline.evaluate((element) => element.scrollLeft);
    await page.keyboard.down('Shift');
    await page.mouse.wheel(0, 200);
    await page.keyboard.up('Shift');
    await expect.poll(readTimelineScroll).toBeGreaterThan(0);
    expect(await readTimelineZoom()).toBe(timelineZoomedIn);
  });

  test('draws waveform previews inside arrangement clips', async ({ desktop }) => {
    const { page } = desktop;
    await importFixtures(desktop, ['drums_120bpm_4bars.wav'], 1);
    await saveLoop(page);
    await openArrangement(page);
    await addLoopAtPlayhead(page, 'drums');

    const clip = page.locator('.clip-block').first();
    const waveform = clip.locator('.clip-waveform');
    await expect(clip).toBeVisible();
    await expect(waveform).toBeVisible();
    await expect(waveform.locator('pattern')).toHaveCount(1);
    await expect(waveform.locator('path')).toHaveCount(1);
    expect((await waveform.locator('path').getAttribute('d'))?.length ?? 0).toBeGreaterThan(200);
    expect(await waveform.evaluate((element) => getComputedStyle(element).pointerEvents)).toBe(
      'none',
    );

    const clipBox = await clip.boundingBox();
    const waveformBox = await waveform.boundingBox();
    expect(clipBox).not.toBeNull();
    expect(waveformBox).not.toBeNull();
    if (clipBox && waveformBox) {
      expect(Math.abs(waveformBox.width - clipBox.width)).toBeLessThan(3);
      expect(Math.abs(waveformBox.height - clipBox.height)).toBeLessThan(3);
    }
  });

  test('saves, starts a new project, and reopens a project file', async ({ desktop }) => {
    const { page, app, baseDir } = desktop;
    await importFixtures(desktop, ['drums_120bpm_4bars.wav', 'melody_120bpm_2bars.wav'], 2);
    await saveLoop(page);
    await selectSource(page, 'melody_120bpm_2bars.wav');
    await saveLoop(page);

    await openArrangement(page);
    await addLoopAtPlayhead(page, 'drums');
    await selectTrack(page, 1);
    await addLoopAtPlayhead(page, 'melody');
    await expect(page.locator('.clip-block')).toHaveCount(2);
    await page.locator('#project-name').fill('E2E Song');

    const projectPath = path.join(baseDir, 'desktop-project.loopi');
    await stubSaveDialog(app, projectPath);
    await page.locator('.topbar').getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => fs.existsSync(projectPath)).toBe(true);
    await expect(page.locator('.project-state')).not.toHaveClass(/is-dirty/);

    await page.getByRole('button', { name: 'Project menu', exact: true }).click();
    await expect(page.locator('.dropdown-menu')).toBeVisible();
    await page.getByRole('menuitem', { name: 'New project' }).click();
    await expect(page.locator('.source-card')).toHaveCount(0);
    await expect(page.locator('#project-name')).toHaveValue('');

    await stubOpenDialog(app, [projectPath]);
    await page.locator('.topbar').getByRole('button', { name: 'Open', exact: true }).click();
    await expect(page.locator('.source-card')).toHaveCount(2, { timeout: 20_000 });
    await expect(page.locator('#project-name')).toHaveValue('E2E Song');
    await expect(page.locator('.source-title')).toHaveText('drums_120bpm_4bars.wav');

    await openArrangement(page);
    await expect(page.locator('.clip-block')).toHaveCount(2);
    await expect(page.locator('.loop-card')).toHaveCount(2);
  });

  test('asks before closing an unsaved project', async ({ desktop }) => {
    const { page, app } = desktop;
    await importFixtures(desktop, ['drums_120bpm_4bars.wav'], 1);

    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.close();
    });
    const modal = page.locator('.modal');
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('Unsaved changes');
    await modal.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(modal).toHaveCount(0);
    await expect(page.locator('.app')).toBeVisible();

    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.close();
    });
    await expect(modal).toBeVisible();
    const closed = new Promise<void>((resolve) => {
      app.once('close', () => resolve());
    });
    const discardClick = modal
      .getByRole('button', { name: 'Discard', exact: true })
      .click()
      .catch(() => undefined);
    await Promise.race([
      closed,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('The app window did not close.')), 10_000),
      ),
    ]);
    await discardClick;
  });

  test('detects key and swing, and switches project meter', async ({ desktop }) => {
    const { page } = desktop;
    await importFixtures(
      desktop,
      ['melody_120bpm_2bars.wav', 'swing_120bpm_2bars.wav'],
      2,
    );
    await expect(page.locator('.chip-key-value')).toHaveText(/major|minor/);
    await selectSource(page, 'swing_120bpm_2bars.wav');
    await page.getByRole('button', { name: /^Groove:/ }).click();
    const groove = page.locator('.groove-settings-popover');
    await expect(groove).toBeVisible();
    await groove
      .getByRole('button', { name: 'Detect from selected source', exact: true })
      .click();
    await expect(page.locator('.toast-message').filter({ hasText: 'swing with' })).toBeVisible();
    await expect(groove.locator('.groove-swing-value')).toHaveText('50%');
    await groove.getByRole('button', { name: '3/4', exact: true }).click();
    await expect(page.locator('.groove-chip')).toContainText('3/4');
    const barsStat = page
      .locator('.loop-controls .stat')
      .filter({ has: page.locator('.stat-label', { hasText: /^Bars$/ }) });
    await expect(barsStat.locator('.stat-value')).toHaveText('2.67');
    await groove.getByRole('button', { name: '6/8', exact: true }).click();
    await expect(page.locator('.groove-chip')).toContainText('6/8');
  });

  test('trims the source work range to the selected loop', async ({ desktop }) => {
    const { page } = desktop;
    await importFixtures(desktop, ['melody_120bpm_2bars.wav'], 1);
    await setNumberField(page, 'Loop start (s)', '0.5');
    await setNumberField(page, 'Loop end (s)', '2.5');
    await page
      .getByRole('button', { name: /^Edit tempo and grid/ })
      .click();
    const popover = page.locator('.source-settings-popover');
    await popover.getByRole('button', { name: 'Trim to loop', exact: true }).click();
    await expect(popover.getByLabel('Trim start', { exact: true })).toHaveValue('0.500');
    await expect(popover.getByLabel('Trim end', { exact: true })).toHaveValue('2.500');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Full trim', exact: true })).toBeVisible();
    await page.getByRole('button', { name: /^Edit tempo and grid/ }).click();
    await popover.getByRole('button', { name: 'Clear trim', exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Full file', exact: true })).toBeVisible();
  });

  test('organizes the loop library with thumbnails, favorites, tags, and filters', async ({ desktop }) => {
    const { page } = desktop;
    await importFixtures(
      desktop,
      [
        'drums_120bpm_4bars.wav',
        'melody_120bpm_2bars.wav',
        'percussion_100bpm_4bars.wav',
        'breakbeat_90bpm_4bars.wav',
      ],
      4,
    );
    await saveLoop(page);
    for (const name of [
      'melody_120bpm_2bars.wav',
      'percussion_100bpm_4bars.wav',
      'breakbeat_90bpm_4bars.wav',
    ]) {
      await selectSource(page, name);
      await saveLoop(page);
    }

    await page.locator('.sidebar-tab').filter({ hasText: 'Loops' }).click();
    await expect(page.locator('.loop-card')).toHaveCount(4);
    await expect(page.locator('.loop-card .loop-waveform path')).toHaveCount(4);

    const drumsCard = page.locator('.loop-card').filter({ hasText: 'drums_120bpm_4bars' });
    await drumsCard.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Add to favorites', exact: true }).click();
    await expect(
      drumsCard.getByRole('button', { name: 'Remove from favorites', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await drumsCard.click({ button: 'right' });
    await page.getByRole('menuitem', { name: /^Edit tags/ }).click();
    await page.getByRole('textbox', { name: 'Loop tags', exact: true }).fill('stick, groove');
    await page.locator('.modal').getByRole('button', { name: 'Save', exact: true }).click();
    await expect(drumsCard).toContainText('#stick');
    await expect(drumsCard).toContainText('#groove');

    const melodyCard = page.locator('.loop-card').filter({ hasText: 'melody_120bpm_2bars' });
    await melodyCard.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Add to favorites', exact: true }).click();
    await melodyCard.click({ button: 'right' });
    await page.getByRole('menuitem', { name: /^Edit tags/ }).click();
    await page.getByRole('textbox', { name: 'Loop tags', exact: true }).fill('hook, melody');
    await page.locator('.modal').getByRole('button', { name: 'Save', exact: true }).click();
    await expect(melodyCard).toContainText('#hook');

    await page.getByRole('button', { name: 'Filter loops', exact: true }).click();
    const filter = page.locator('.library-filter-popover');
    await filter.getByLabel('Tag', { exact: true }).selectOption('stick');
    await expect(page.locator('.loop-card')).toHaveCount(1);
    await expect(page.locator('.library-filter-footer')).toContainText('1 of 4 loops');
    await filter.getByRole('button', { name: 'Clear filters', exact: true }).click();
    await filter.getByLabel('Min BPM', { exact: true }).fill('110');
    await filter.getByLabel('Max BPM', { exact: true }).fill('200');
    await filter.getByLabel('Min bars', { exact: true }).fill('3');
    await expect(page.locator('.loop-card')).toHaveCount(1);
    await expect(page.locator('.loop-card')).toContainText('drums_120bpm_4bars');
    await filter.getByRole('button', { name: 'Clear filters', exact: true }).click();
    await expect(page.locator('.loop-card')).toHaveCount(4);
    await page.keyboard.press('Escape');
    await expect(filter).toHaveCount(0);

    const favoritesChip = page.getByRole('button', { name: 'Favorites', exact: true });
    await favoritesChip.click();
    await expect(favoritesChip).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.loop-card')).toHaveCount(2);
    await favoritesChip.click();
    await expect(page.locator('.loop-card')).toHaveCount(4);

    await page.getByLabel('Search sources, loops, and tags', { exact: true }).fill('hook');
    await expect(page.locator('.loop-card')).toHaveCount(1);
    await expect(page.locator('.loop-card')).toContainText('melody_120bpm_2bars');
    await page.getByLabel('Search sources, loops, and tags', { exact: true }).fill('');

    await page.locator('.sidebar-tab').filter({ hasText: 'Sources' }).click();
    await page
      .locator('.source-card')
      .filter({ hasText: 'drums_120bpm_4bars' })
      .click({ button: 'right' });
    await expect(
      page.getByRole('menuitem', { name: 'Open source in Loop Lab', exact: true }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.context-menu')).toHaveCount(0);
  });

  test('saves a portable copy and reopens it from recent projects', async ({ desktop }) => {
    const { page, app, baseDir } = desktop;
    const tempSource = path.join(baseDir, 'portable-source.wav');
    fs.copyFileSync(fixturePath('drums_120bpm_4bars.wav'), tempSource);
    await stubOpenDialog(app, [tempSource]);
    await page.getByRole('button', { name: 'Import audio', exact: true }).first().click();
    await expect(page.locator('.source-card')).toHaveCount(1, { timeout: 20_000 });
    await saveLoop(page);

    const portablePath = path.join(baseDir, 'portable-copy.loopi');
    await stubSaveDialog(app, portablePath);
    await page.getByRole('button', { name: 'Project menu', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Save portable copy…', exact: true }).click();
    await expect.poll(() => fs.existsSync(portablePath), { timeout: 20_000 }).toBe(true);
    await expect(
      page.locator('.toast-message').filter({ hasText: 'Portable copy saved' }),
    ).toBeVisible();
    await expect(page.locator('.blocking-overlay')).toHaveCount(0);
    const packed = JSON.parse(fs.readFileSync(portablePath, 'utf8')) as {
      sources: Array<{ embeddedAudio?: string }>;
    };
    expect(packed.sources[0]?.embeddedAudio).toBeTruthy();

    fs.rmSync(tempSource);
    await page.getByRole('button', { name: 'Project menu', exact: true }).click();
    await page.getByRole('menuitem', { name: 'New project' }).click();
    const unsaved = page.getByRole('dialog');
    await expect(unsaved).toBeVisible();
    await unsaved.getByRole('button', { name: 'Discard', exact: true }).click();
    await expect(page.locator('.source-card')).toHaveCount(0);

    await page.getByRole('button', { name: 'Project menu', exact: true }).click();
    await page
      .getByRole('menuitem', { name: path.basename(portablePath), exact: true })
      .click();
    await expect(page.locator('.source-card')).toHaveCount(1, { timeout: 20_000 });
    await expect(page.locator('.source-card.is-missing')).toHaveCount(0);
    await page.locator('.sidebar-tab').filter({ hasText: 'Loops' }).click();
    await expect(page.locator('.loop-card')).toHaveCount(1);
  });

  test('recovers an unsaved project after a reload', async ({ desktop }) => {
    const { page } = desktop;
    await importFixtures(desktop, ['drums_120bpm_4bars.wav'], 1);
    await saveLoop(page);
    await expect
      .poll(
        () => page.evaluate(() => window.localStorage.getItem('loopi.autosave.v1')),
        { timeout: 5_000 },
      )
      .not.toBeNull();

    await page.reload();
    const dialog = page.getByRole('dialog');
    await expect(
      dialog.getByRole('heading', { name: 'Recover unsaved project?' }),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Restore project', exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: 20_000 });
    await expect(page.locator('.source-card')).toHaveCount(1);
    await page.locator('.sidebar-tab').filter({ hasText: 'Loops' }).click();
    await expect(page.locator('.loop-card')).toHaveCount(1);
  });

  test('keeps missing sources linked and relinks the audio file', async ({ desktop }) => {
    const { page, app, baseDir } = desktop;
    const tempSource = path.join(baseDir, 'missing-source.wav');
    fs.copyFileSync(fixturePath('drums_120bpm_4bars.wav'), tempSource);
    await stubOpenDialog(app, [tempSource]);
    await page.getByRole('button', { name: 'Import audio', exact: true }).first().click();
    await expect(page.locator('.source-card')).toHaveCount(1, { timeout: 20_000 });
    await saveLoop(page);

    const projectPath = path.join(baseDir, 'needs-relink.loopi');
    await stubSaveDialog(app, projectPath);
    await page.keyboard.press('Control+s');
    await expect.poll(() => fs.existsSync(projectPath), { timeout: 20_000 }).toBe(true);

    await page.keyboard.press('Control+n');
    await expect(page.locator('.source-card')).toHaveCount(0);
    fs.rmSync(tempSource);
    await stubOpenDialog(app, [projectPath]);
    await page.keyboard.press('Control+o');

    const dialog = page.getByRole('dialog');
    await expect(
      dialog.getByRole('heading', { name: 'Relink missing files' }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.source-card.is-missing')).toHaveCount(1);
    await expect(
      page.locator('.source-missing-badge'),
    ).toContainText('Missing file');

    await stubOpenDialog(app, [fixturePath('drums_120bpm_4bars.wav')]);
    await dialog.getByRole('button', { name: 'Locate', exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: 20_000 });
    await expect(page.locator('.source-card.is-missing')).toHaveCount(0);
    await expect(page.locator('.source-card')).toHaveCount(1);
    await page.locator('.sidebar-tab').filter({ hasText: 'Loops' }).click();
    await expect(page.locator('.loop-card')).toHaveCount(1);
  });

  test('exports a loop as FLAC, MP3, and OGG', async ({ desktop }) => {
    const { page, app, baseDir } = desktop;
    await importFixtures(desktop, ['drums_120bpm_4bars.wav'], 1);
    await saveLoop(page);

    const cases = [
      { format: 'FLAC', extension: 'flac' },
      { format: 'MP3', extension: 'mp3' },
      { format: 'OGG', extension: 'ogg' },
    ] as const;
    for (const item of cases) {
      const target = path.join(baseDir, `loop-export.${item.extension}`);
      await stubSaveDialog(app, target);
      await page.getByRole('button', { name: 'Export loop', exact: true }).click();
      const modal = page.locator('.modal');
      await expect(modal).toBeVisible();
      await modal.getByRole('button', { name: item.format, exact: true }).click();
      const exportButton = modal.getByRole('button', {
        name: `Export ${item.format}`,
        exact: true,
      });
      await exportButton.click();
      await expect(modal).toHaveCount(0, { timeout: 30_000 });
      await expect.poll(() => fs.existsSync(target), { timeout: 20_000 }).toBe(true);
      const bytes = fs.readFileSync(target);
      expect(bytes.length).toBeGreaterThan(1000);
      if (item.extension === 'flac') {
        expect(bytes.subarray(0, 4).toString('latin1')).toBe('fLaC');
      } else if (item.extension === 'ogg') {
        expect(bytes.subarray(0, 4).toString('latin1')).toBe('OggS');
      } else {
        const mp3Frame = bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0;
        const id3 = bytes.subarray(0, 3).toString('latin1') === 'ID3';
        expect(mp3Frame || id3).toBe(true);
      }
    }
  });

  test('exports a marker range with stems', async ({ desktop }) => {
    const { page, app, baseDir } = desktop;
    await importFixtures(
      desktop,
      ['drums_120bpm_4bars.wav', 'melody_120bpm_2bars.wav'],
      2,
    );
    await saveLoop(page);
    await selectSource(page, 'melody_120bpm_2bars.wav');
    await saveLoop(page);
    await openArrangement(page);
    await addLoopAtPlayhead(page, 'drums');
    await selectTrack(page, 1);
    await addLoopAtPlayhead(page, 'melody');
    await expect(page.locator('.clip-block')).toHaveCount(2);
    await page.locator('#project-name').fill('Stem Song');

    await page.getByRole('button', { name: 'Add marker', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Intro', exact: true }).click();
    await expect(page.locator('.timeline-marker')).toHaveCount(1);
    const rulerBox = await page.locator('.timeline-ruler').boundingBox();
    expect(rulerBox).not.toBeNull();
    if (!rulerBox) return;
    await page.mouse.click(rulerBox.x + 240, rulerBox.y + 10);
    await page.getByRole('button', { name: 'Add marker', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Drop', exact: true }).click();
    await expect(page.locator('.timeline-marker')).toHaveCount(2);
    const markerBeats = await page
      .locator('.timeline-marker')
      .evaluateAll((elements) =>
        elements.map((element) => Number(element.getAttribute('data-marker-beat'))),
      );
    expect(markerBeats).toHaveLength(2);
    expect(markerBeats[1]).toBeGreaterThan(markerBeats[0] ?? 0);

    const outputDir = fs.mkdtempSync(path.join(baseDir, 'stems-'));
    await stubDirectoryDialog(app, outputDir);
    await page.getByRole('button', { name: 'Export song', exact: true }).click();
    const modal = page.locator('.modal');
    await expect(modal).toBeVisible();
    await modal.getByRole('button', { name: 'Song + stems', exact: true }).click();
    await modal.getByRole('button', { name: 'Between markers', exact: true }).click();
    const exportButton = modal.getByRole('button', {
      name: 'Export files (3)',
      exact: true,
    });
    await expect(exportButton).toBeEnabled();
    await exportButton.click();
    await expect(modal).toHaveCount(0, { timeout: 40_000 });
    await expect
      .poll(
        () => fs.readdirSync(outputDir).filter((name) => name.endsWith('.wav')).length,
        { timeout: 40_000 },
      )
      .toBe(3);

    const prefix = 'Stem Song_Intro-Drop';
    for (const fileName of [
      `${prefix}.wav`,
      `${prefix}_Track 1.wav`,
      `${prefix}_Track 2.wav`,
    ]) {
      expect(fs.existsSync(path.join(outputDir, fileName))).toBe(true);
    }
    const expectedDuration =
      (((markerBeats[1] ?? 0) - (markerBeats[0] ?? 0)) * 60) / 120;
    for (const fileName of fs.readdirSync(outputDir)) {
      const info = readWavInfo(path.join(outputDir, fileName));
      expect(Math.abs(info.duration - expectedDuration)).toBeLessThan(0.05);
      const data = fs.readFileSync(path.join(outputDir, fileName));
      expect(data.subarray(44).some((byte) => byte !== 0)).toBe(true);
    }
  });

  test('batch-exports the loop library with source and BPM names', async ({ desktop }) => {
    const { page, app, baseDir } = desktop;
    await importFixtures(
      desktop,
      ['drums_120bpm_4bars.wav', 'melody_120bpm_2bars.wav'],
      2,
    );
    await saveLoop(page);
    await selectSource(page, 'melody_120bpm_2bars.wav');
    await saveLoop(page);
    await page.locator('.sidebar-tab').filter({ hasText: 'Loops' }).click();
    await page.getByRole('button', { name: 'Export library…', exact: true }).click();
    const modal = page.locator('.modal');
    await expect(modal).toBeVisible();
    await expect(modal.locator('.batch-preview')).toContainText('drums_120bpm_4bars');

    const outputDir = fs.mkdtempSync(path.join(baseDir, 'library-'));
    await stubDirectoryDialog(app, outputDir);
    await modal.getByRole('button', { name: 'Export loops (2)', exact: true }).click();
    await expect(modal).toHaveCount(0, { timeout: 40_000 });
    await expect
      .poll(
        () => fs.readdirSync(outputDir).filter((name) => name.endsWith('.wav')).length,
        { timeout: 40_000 },
      )
      .toBe(2);
    expect(fs.readdirSync(outputDir).sort()).toEqual([
      'drums_120bpm_4bars_120bpm_1.wav',
      'melody_120bpm_2bars_120bpm_2.wav',
    ]);
  });
});

test.describe('First-run welcome', () => {
  test.use({ dismissWelcomeTour: false });

  test('tours the app, opens demos, and switches views from the command palette', async ({ desktop }) => {
    const { page } = desktop;
    const tour = page.locator('.tour-layer');
    await expect(tour).toBeVisible();
    await expect(page.locator('.tour-count')).toHaveText('Step 1 of 6');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.tour-card h2')).toHaveText('Your library');
    await expect(page.locator('.tour-spotlight')).toBeVisible();
    for (let index = 0; index < 4; index += 1) {
      await page.keyboard.press('ArrowRight');
    }
    await expect(page.locator('.tour-card h2')).toHaveText('Commands and demos');
    await page.getByRole('button', { name: 'Finish', exact: true }).click();
    await expect(tour).toHaveCount(0);
    await page.reload();
    await page.waitForSelector('.app');
    await expect(page.locator('.tour-layer')).toHaveCount(0);
    await expect(page.locator('.demo-card')).toHaveCount(2);

    await page.locator('.demo-card').filter({ hasText: 'Neon Route' }).click();
    await expect(page.locator('#project-name')).toHaveValue('Neon Route');
    await expect(page.locator('.source-card')).toHaveCount(2, { timeout: 30_000 });
    await expect(page.locator('.toast-message').filter({ hasText: 'Opened demo' })).toBeVisible();
    await page.locator('.sidebar-tab').filter({ hasText: 'Loops' }).click();
    await expect(page.locator('.loop-card')).toHaveCount(3);
    await expect(page.locator('.loop-card .loop-waveform path')).toHaveCount(3);

    await page.keyboard.press('Control+K');
    const palette = page.locator('.command-palette');
    await expect(palette).toBeVisible();
    await palette
      .getByLabel('Search commands, views, and demos…', { exact: true })
      .fill('Slow Orbit');
    await expect(
      palette.getByRole('option', { name: 'Open demo: Slow Orbit', exact: true }),
    ).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.locator('.command-palette')).toHaveCount(0);
    await expect(page.locator('#project-name')).toHaveValue('Slow Orbit');
    await expect(page.locator('.groove-chip')).toContainText('30%');

    await page.keyboard.press('Control+K');
    await palette
      .getByLabel('Search commands, views, and demos…', { exact: true })
      .fill('Switch to Arrangement');
    await page.keyboard.press('Enter');
    await expect(page.locator('.arrangement')).toBeVisible();
    await expect(page.locator('.clip-block')).toHaveCount(3);
    await page.locator('.clip-block').first().click({ button: 'right' });
    await expect(page.getByRole('menuitem', { name: /^Duplicate loop/ })).toBeVisible();
    await page.getByRole('menuitem', { name: /^Duplicate loop/ }).click();
    await expect(page.locator('.clip-block')).toHaveCount(4);
  });
});
