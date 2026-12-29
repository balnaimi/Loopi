# Loopi

<img src="build/icon.png" width="88" alt="Loopi app icon" />

[![CI](https://github.com/balnaimi/Loopi/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/balnaimi/Loopi/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/balnaimi/Loopi)](https://github.com/balnaimi/Loopi/releases/latest)
[![Website](https://img.shields.io/badge/website-balnaimi.github.io%2FLoopi-5eead4)](https://balnaimi.github.io/Loopi/)
[![License: GPL-3.0-or-later](https://img.shields.io/badge/License-GPL--3.0--or--later-blue.svg)](LICENSE)

**Loopi is an offline Linux desktop app for turning rhythmic audio into loops, building a loop library, and arranging those loops into a song.** It is a native-feeling Electron application packaged as a single AppImage and localized in English and Arabic.

**A personal project:** Loopi is something I built for my own needs and as a way to learn how to make software. I'm sharing it in case someone with similar needs finds it useful or wants to learn from it. It reflects my own workflow and requirements, so it isn't meant to cover everyone's use cases.

Loopi is intentionally focused: import audio, find a clean loop, preview it on repeat, save it, layer it with other loops, and export WAV, FLAC, MP3, and OGG files. Everything runs locally on the computer; no account or network connection is required.

**Website:** [balnaimi.github.io/Loopi](https://balnaimi.github.io/Loopi/) · **Email:** [bghub@balnaimi.com](mailto:bghub@balnaimi.com) · **Releases:** [github.com/balnaimi/Loopi/releases](https://github.com/balnaimi/Loopi/releases) · **Changelog:** [CHANGELOG.md](CHANGELOG.md)

**Platform support:** Loopi is a Linux x86_64 desktop app only. There is no Android, iOS, web, or mobile build, and the desktop window enforces a minimum size of 1080×700.

## Screenshots

| Loop Lab | Arrangement |
| --- | --- |
| ![Loop Lab with a sliced loop and the saved-loop shelf](docs/screenshots/loop-lab.png) | ![Three loops with waveform previews arranged on separate tracks, with the melody clip trimmed and its clip inspector showing trim controls](docs/screenshots/arrangement.png) |

| Auto-slice to bars | In-app user guide |
| --- | --- |
| ![Auto-slice dialog with selectable bar-length loops](docs/screenshots/auto-slice.png) | ![Loopi user guide open at the Quick start chapter](docs/screenshots/user-guide.png) |

| Export options | Arabic interface |
| --- | --- |
| ![Export loop dialog](docs/screenshots/loop-export.png) | ![Arrangement in Arabic, with the track list and timeline kept left-to-right and waveforms inside the clips](docs/screenshots/arrangement-arabic.png) |

| Meter, swing, and key | Source settings |
| --- | --- |
| ![Groove popover showing a 3/4 meter, 50% swing, and a key-detected melody source](docs/screenshots/groove.png) | ![Source settings showing a trim window, key detection, and the shaded waveform outside the trim](docs/screenshots/source-trim.png) |

| Loop library | Command palette |
| --- | --- |
| ![Loop library with waveform thumbnails, favorite stars, tags, and BPM/bar filters](docs/screenshots/loop-library.png) | ![Command palette searching for demo projects](docs/screenshots/command-palette.png) |

| Welcome screen | Welcome tour |
| --- | --- |
| ![Loopi welcome screen with two built-in demo projects and a welcome tour button](docs/screenshots/welcome.png) | ![Welcome tour highlighting the library while onboarding stays visible behind the spotlight](docs/screenshots/welcome-tour.png) |

## Highlights

- **Precise loop slicing:** drag the start/end handles on the waveform, type exact seconds, snap to half-beat, beat, or bar, or use 1/2/4/8-bar presets and "Full file"/"Full trim". Live duration, beat, bar, and whole-bar readouts help check the edit.
- **Tempo awareness:** imported files are analyzed for BPM and a first-beat grid. BPM markers in filenames such as `Kick_128_BPM.wav` are used as hints. Files often contain ambiguous octave relationships, so the editor includes manual BPM entry, ×2/÷2 buttons, tap tempo, a re-detect action, and a grid offset.
- **Meters, swing, and key detection:** projects support 4/4, 3/4, and 6/8, and bar presets, auto-slice, arrangement labels, markers, and the metronome follow the project meter. A 0–100% swing grid can be detected from the selected source and shifts off-beat eighth positions in snapping, markers, and the click; recorded loop audio is not time-warped. Sources receive a major/minor key estimate on import, and the key can be edited or re-detected.
- **Loop-start assistant:** if a source begins partway through a beat, open **Find loop start** to place the first beat on a zoomable waveform. It suggests first-beat candidates from detected onsets, keeps or re-detects the BPM, accepts tap-along input, and moves the beat grid plus a whole-bar loop to the chosen point.
- **Loop health and edge cleanup:** the Loop Lab footer flags clipping, DC offset, and a discontinuous loop edge before you save or export. **Snap edges to zero crossings** nudges both edges without changing the source file.
- **Repeated preview:** audition the current loop with the loop transport and optional metronome before committing it.
- **Source trim and grid offset:** a non-destructive source trim window limits new waveform selections, default loop regions, the loop-start assistant, and auto-slice without touching the audio file or saved loops. Grid offset continues to align the beat and bar grid.
- **Auto-slice and batch save:** split the source work range into 1/2/4/8-bar loops from its grid offset, following the project meter. Review the candidates, deselect any you do not need, and save the batch as one undoable step. **Transient slice** instead splits the current loop at detected rhythmic onsets.
- **Saved loops:** save any selection to the project's loop shelf, rename, favorite, or tag it, and see a waveform thumbnail, its source BPM, bar length, and color-coded library card. Search matches tags, and the library filters by favorites, tag, BPM range, and bar range.
- **Context menus:** right-click a source, loop, or arrangement clip for the actions that fit it. Loop menus cover preview, arrange, favorite, tags, rename, and delete; clip menus cover duplicate, copy, cut, reset trim, and delete.
- **Multi-track arrangement:** up to 8 tracks, four tracks by default. Drag loops from the shelf onto tracks, see each loop's waveform inside its clip, move clips, trim each clip to part of its loop, repeat clips, set clip gain, adjust per-clip fade-in/fade-out, overlap clips for crossfades, adjust track volume, mute/solo tracks, duplicate or delete clips, and preview the whole arrangement. Shift-click clips or drag across empty lanes to select several, then move, duplicate, or delete the group; Ctrl+C/X/V and Ctrl+D work on the selection, and Alt-drag leaves copies behind.
- **Clip trimming:** drag either edge of an arrangement clip to play only part of its saved loop. The left edge moves the clip start, the right edge keeps the start fixed, and Snap shapes the chosen edge. Repeats loop the chosen part; the trim is stored per clip and **Reset trim** in the inspector or clip menu restores the whole loop without touching the saved loop or source audio.
- **Project markers:** add Intro, Drop, Break, Outro, or custom markers at the playhead. Click a marker to jump to it, double-click its name to rename it, and delete it with its × button. Markers are stored inside the project.
- **Mouse-wheel zoom and pan:** scroll the mouse wheel over the waveform or arrangement timeline to zoom around the pointer; hold Shift while scrolling to pan horizontally.
- **Tempo sync:** the optional "Sync to project tempo" mode time-stretches loops from different BPMs to the project BPM while preserving pitch.
- **Multi-format export:** export a loop or the arrangement as WAV (16/24-bit PCM or 32-bit float), FLAC (16/24-bit), MP3 (256 kbps CBR), or OGG Vorbis (quality 6) at 44.1 or 48 kHz. Loop export adds repeats, original/project tempo, edge fades, and normalization.
- **Stems, marker ranges, and batch loops:** export the song section between two markers, render one aligned file per audible track (optionally with the full mix), and batch-export the saved loop library with filename templates built from source, BPM, bars, loop, project, and index tokens.
- **Project files:** save and reopen `.loopi` projects, with loop favorites and tags, markers, undo/redo (80 steps), and an unsaved-changes guard on close, new, and open.
- **Project safety:** **Save portable copy…** embeds all source audio inside a new `.loopi` file. Unsaved work creates a local recovery snapshot that is offered after a crash, recent projects are listed in the project menu, and missing source files are kept along with their loops and clips so they can be relinked.
- **Command palette, demos, and welcome tour:** Ctrl+K opens a searchable command palette for project, view, demo, and help actions. Two bundled demo projects with embedded audio open from the welcome screen or the command palette. A first-run welcome tour highlights the library, workspace, Groove, views, and commands; replay it from the project menu.
- **In-app user guide:** a localized guide covers quick start, tempo and grid, slicing, arranging, exporting, projects, shortcuts, and troubleshooting. Open it from the top bar, the welcome screen, the project menu, or with F1. The Tempo & grid, Slice & save, and Arrange chapters cover time signatures, swing, key detection, source trim, clip trimming, and the repeat grip.
- **Localization:** English is the default; Arabic switches interface chrome and panels to RTL while the arrangement canvas remains left-to-right, matching the playback direction. All natural-language UI copy lives in separate JSON files under [`locales/`](locales/).

## Install and run

Download the latest **Linux x86_64 AppImage** from [GitHub Releases](https://github.com/balnaimi/Loopi/releases/latest) or the [project website](https://balnaimi.github.io/Loopi/). Then run:

```bash
chmod +x Loopi-1.10.1-x86_64.AppImage
./Loopi-1.10.1-x86_64.AppImage
```

If your system does not have FUSE 2 support, run the AppImage with its built-in extraction mode:

```bash
APPIMAGE_EXTRACT_AND_RUN=1 ./Loopi-1.10.1-x86_64.AppImage
```

The app needs a working desktop session (Wayland or X11) and an audio output. It is self-contained apart from the standard desktop libraries that Electron expects. The AppImage's desktop entry uses the `loopi` desktop name and includes the application icon.

### Building from source

Requirements: Linux, Node.js 26 and npm. The project uses Electron 45, Vite 8, React 19, and TypeScript 5.

```bash
npm ci
npm run build
npm run package        # writes release/Loopi-1.10.1-x86_64.AppImage
```

Useful development commands:

```bash
npm run dev            # Vite renderer + Electron with hot reload
npm run typecheck      # renderer and Electron TypeScript checks
npm test               # Vitest unit tests
npm run test:e2e       # Playwright tests against the built Electron app
npm run screenshots    # regenerate the documentation screenshots
npm run demos          # regenerate the bundled demo projects from fixtures
```

`npm run test:e2e` needs a graphical session with a display; it launches Electron itself. `electron-builder` downloads Electron and the AppImage runtime on the first package build if they are not already cached. GitHub Actions runs typechecking, the full unit suite (including the website localization check), and a production build on every push and pull request.

## How to use Loopi

1. **Import audio or open a demo.** Use *Import audio* in the sidebar, the welcome screen, the project menu, or drag audio files onto the window. The welcome screen also offers built-in demo projects and a guided tour. All imported files appear in the *Sources* tab. Click a source to open it in Loop Lab.
2. **Check the tempo.** Open the tempo chip beside the source title. Adjust the BPM if needed (the BPM can be ambiguous by an octave), use *Detect from audio*, *Tap tempo*, or the *Align grid to loop start* link. You can also label a key. If the file starts partway through a beat, use **Find loop start** beside the tempo chip, review its first-beat suggestions, and move the grid to the correct point.
3. **Select the loop.** Drag the waveform handles or type the start/end times, optionally narrowing the source trim window. Use Snap = Half-beat/Beat/Bar to land on the grid, or choose a bar-length preset. The footer shows duration, beats, bars, whether the selection is a whole number of bars, and a **Loop health** check for clipping, DC offset, and loop-edge clicks; **Snap edges to zero crossings** can nudge the boundaries without touching the file.
4. **Preview and save.** Press *Preview* (or Space) to hear the loop on repeat. *Metronome* is available next to it. Press *Save loop* to store the selection in the *Loops* shelf.
5. **Auto-slice a library.** Use *Auto-slice* to split the whole source into bar-length loops from its grid offset, or *Transient slice* to split the current loop at detected rhythmic onsets. Review the list, uncheck slices you do not want, and choose *Save selected*. The batch is saved to the *Loops* shelf and can be undone with one Ctrl+Z.
6. **Arrange.** Open *Arrangement*, drag saved loops onto tracks, or use the + button on a loop card to add it on the selected track at the playhead. Right-click a clip for duplicate, copy, cut, reset trim, and delete. Drag clips to move them, drag a clip's left or right edge to choose part of its loop, and drag the small grip at the bottom of a selected clip to change repeats. The selected-loop inspector shows the exact trim range, repeats, gain, fade-in/fade-out, duplicate, or delete. Overlap two clips on the same track to crossfade them. Use Shift-click or drag on empty lanes to select several clips; drag a selected clip to move the group, hold Alt while dragging to leave copies, and use Ctrl+C/X/V or Ctrl+D. Add project markers with **Add marker** at the playhead.
7. **Preview the arrangement.** The arrangement transport plays the layered result from the current playhead; the return-to-start button jumps back to bar 1. The current bar is shown under the time.
8. **Export.** Use *Export loop* for the current selection or *Export song* for the arrangement. Choose sample rate, bit depth, normalization, and (for loops) repeats, edge fade, and tempo mode.

Press **Ctrl+K** at any time for the command palette, or right-click library cards and clips for quick actions.

### Trimming clips in Arrangement

Each clip can play a subrange of its saved loop without changing the loop itself. Select a clip and drag the handle on its left or right edge; use Snap to land on half-beats, beats, or bars. Trimming the start moves the clip's start and keeps its end fixed, while trimming the end keeps the start fixed. Repeats play the chosen part. The inspector's Trim start and Trim end fields show loop-relative seconds for exact edits, and Reset trim restores the whole loop. Clip trims are saved inside the project and are kept by duplicate, copy/paste, and Alt-drag copies.

### Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| Space | Play/pause the current loop or song |
| F1 | Open the user guide |
| Ctrl+K | Open the command palette |
| Esc | Close an open dialog or stop playback |
| Ctrl+S / Ctrl+Shift+S | Save / Save as |
| Ctrl+O | Open project |
| Ctrl+N | New project |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Ctrl+A | Select all clips |
| Ctrl+C | Copy selected clips |
| Ctrl+X | Cut selected clips |
| Ctrl+V | Paste clips at the playhead |
| Ctrl+D | Duplicate selected clips |
| Delete / Backspace | Delete selected clips |

Shortcuts are ignored while typing in a text field or when a modal or menu is open. In Arrangement, Shift-click toggles a clip in the selection, dragging on empty lanes draws a selection rectangle, and Alt-drag duplicates the selected clips. Click a marker to seek to it, double-click it to rename it, and use its × button to remove it. Scroll the mouse wheel over the waveform or arrangement timeline to zoom in and out; hold Shift while scrolling to pan horizontally.

## In-app user guide

Loopi includes the guide inside the app itself. Open it with the **User guide** button in the top bar (book icon), the *Read the user guide* button on the welcome screen, **Project menu → User guide**, or **F1**. The guide has eight chapters: Quick start, Tempo & grid, Slice & save, Arrange, Preview & export, Projects & files, Shortcuts, and Troubleshooting. It follows the selected language, including a right-to-left layout in Arabic, and explains that the arrangement time axis stays left-to-right. The Tempo & grid chapter covers time signatures, swing, and key detection. The Slice & save chapter covers source trim, the loop-start assistant, loop health, and transient slicing. The Arrange chapter covers multi-selection, clipboard shortcuts, right-click actions, and project markers. The Projects & files chapter covers favorite/tag filters, demos, the welcome tour, portable copies, recovery, recent projects, relinking, and the import formats. The Preview & export chapter covers formats, stems, marker ranges, and batch library export. The **Keyboard shortcuts** item in the project menu opens the guide directly at its Shortcuts chapter.

## Finding a cut-off start

If a source begins partway through a beat, automatic grid detection can place the first beat at the wrong point. **Find loop start** (the button beside the tempo chip) lets you choose the reference yourself:

1. Open the assistant. Scroll to zoom the waveform and hold Shift while scrolling to pan. Review the first-beat suggestions, or click/drag the lime marker onto the first beat and type the exact value in **First beat (s)** if you want a different point.
2. Keep the current BPM, choose **Detect from audio**, or press **Preview loop** and use **Tap along**. The BPM field follows the detected or tapped tempo.
3. Set **Loop length (bars)** and choose **Apply start and loop**. Loopi moves the source grid origin to the marker and sets the loop start and end to whole bars from that point.

The dialog shows the live bar grid and loop range before applying. **Cancel** leaves the source grid, BPM, and selection unchanged.

![Loop-start assistant with a zoomable waveform, first-beat marker, tempo controls, and loop length](docs/screenshots/start-assistant.png)

## Loop health, transient slices, and fades

The Loop Lab footer keeps a **Loop health** check beside your edit. It flags full-scale clipping, DC offset, and a discontinuous loop edge. If an edge looks risky, **Snap edges to zero crossings** moves both boundaries to nearby zero crossings without touching the source file.

In the arrangement, each clip has independent **Fade in** and **Fade out** controls (up to 1000 ms). They apply in playback and export. Overlap two clips on the same track and their fades form a crossfade.

![Transient slice dialog with detected onsets and loop sections](docs/screenshots/transient-slice.png)

## Website

The static landing page lives in [`docs/`](docs/) and is published with GitHub Pages at [balnaimi.github.io/Loopi](https://balnaimi.github.io/Loopi/). It starts in English and has a button to switch the whole page to Arabic, including RTL layout. The website's Arabic text is kept in [`docs/locales/ar.json`](docs/locales/ar.json); the English page is static HTML, so the default language works without JavaScript.

Preview it locally with:

```bash
python3 -m http.server 8081 --directory docs
# open http://127.0.0.1:8081/
```

The AppImage download buttons point at the current GitHub Release. When releasing a new version, update the version and asset links in [`docs/index.html`](docs/index.html) and the site test will flag a mismatch with `package.json`.

## Supported formats

Loopi imports files through Chromium's Web Audio decoder:

- WAV
- MP3
- FLAC
- OGG and OGA
- Opus
- M4A and AAC
- WebM audio

These formats are covered by the automated end-to-end tests. AIFF was evaluated and removed because Chromium could not decode it reliably in the target Electron build. Codec availability for unusual variants still depends on the bundled Chromium build.

Audio is decoded at the Web Audio context sample rate (typically 44.1 kHz) and processed locally. The source file is never modified.

## Export formats and multi-file output

Exports are stereo and selectable at 44.1 or 48 kHz:

| Format | Quality | Options |
| --- | --- | --- |
| WAV | Lossless | 16-bit PCM, 24-bit PCM, or 32-bit float |
| FLAC | Lossless | 16-bit or 24-bit |
| MP3 | Lossy | 256 kbps CBR |
| OGG | Lossy | Vorbis quality 6 |

- **Song modes:** export the full song, per-track stems, or the song plus stems to a folder. Stems are equally long, aligned to the song or selected range, and honor mute and solo.
- **Marker ranges:** when a project has at least two markers, Export song can render only the section between them. Range cuts inside a clip get short boundary fades.
- **Normalization:** the full mix is scaled to a -0.1 dBFS peak. In stems modes the same full-mix gain is applied to every stem to preserve relative balance.
- **Loop library batches:** the Loops tab has Export library. Every saved loop is rendered once with a 3 ms edge fade. The default filename template includes the source name, BPM, and index; templates also support project, loop, and bars tokens.
- **Existing files:** single-file exports use the native overwrite prompt. Folder exports keep existing files and add a number to new names.
- **Encoders:** WAV is written by project code. FLAC, MP3, and OGG Vorbis use the bundled `@cp949/wasm-media-encoders` WebAssembly encoders; license notices are in [`docs/third-party/wasm-media-encoders`](docs/third-party/wasm-media-encoders).

## Timing, sync, and editing model

- Bars follow the project time signature: 4/4 has four quarter-note beats, 3/4 has three, and 6/8 has six eighth-note beats. BPM remains quarter-note tempo. Bar presets, auto-slice, grid snapping, markers, and export lengths follow the meter.
- Project BPM is initialized from the first imported source and can be changed at any time.
- Each source has its own BPM, grid offset, optional key label, and non-destructive trim window. Key labels are estimated on import when confident and can be edited or re-detected.
- Saved loops store a source reference plus start/end seconds. They remain non-destructive against the source.
- Clip positions are stored in quarter-note project beats. Changing project BPM changes the real-time placement while keeping the musical grid; changing the meter changes bars and snapping without retiming clips.
- Swing moves the off-beat eighth positions used by the editing grid, snap targets, markers, and click. It does not time-warp recorded loop audio. In 6/8, the grid beat and click are eighth notes.
- With *Sync to project tempo* enabled, a loop is time-stretched from its source BPM to the project BPM before playback and export. Without sync, it keeps its original timing.
- Time stretching is implemented with a WSOLA (waveform-similarity overlap-add) stage, not a simple resampling speed change, so pitch is preserved. Large tempo changes can still introduce audible artifacts.
- Playback and export use each clip's fade-in and fade-out settings (2 ms by default) to avoid clicks. Loop exports can additionally use an arbitrary edge fade, including 0 for a sample-exact loop.
- Song and stem exports include audible tracks, honoring mute and solo. If every track is muted, or a marker range has no audible clips, export is disabled and the dialog explains why.
- Marker-range cuts apply short boundary fades. Stems are rendered at the same length as the full mix or range.
- Normalization scales the mixed result to a -0.1 dBFS peak; stems share the full-mix gain.

## Project files, safety, and the loop library

A `.loopi` file is versioned JSON. It stores the project name, BPM, time signature, swing, sync setting, sources (including their absolute file paths, tempo metadata, key, and optional trim window), saved loops (including favorites and tags), tracks, clips (including optional per-clip loop trim windows), and project markers. The current format is version 5; version 1, 2, 3, and 4 files still open, with 4/4 meter, zero swing, untrimmed sources and clips, untagged loops, and the 2 ms fade default applied where fields are absent.

- Normal projects reference source audio by absolute path. Keep the source files in place when sharing or moving a normal `.loopi` file; **Save portable copy…** creates a new `.loopi` file with every source audio file embedded as base64. The working project and its path stay unchanged.
- Missing source files are kept in the project along with their loops and clips. Opening a project with missing audio opens the **Relink missing files** dialog; replacements must match the original source duration. The project menu can reopen the dialog later.
- Unsaved changes are snapshotted to local app storage for crash recovery. The next launch offers to restore or discard the snapshot. Saving, opening, or starting a new project clears it. Autosave is best-effort and does not replace saving the project file.
- The project menu lists recent projects for quick reopening. The list is stored locally on this desktop.
- Saved loops live inside the current project and are saved with it. Starting a new project starts a new loop shelf. The Loops tab can batch-export every saved loop to a folder. Favorites and tags are stored on each loop; tags are trimmed, de-duplicated in a case-insensitive way, and limited to six tags of up to 24 characters. Search and library filters are session-only.
- Undo/redo history is in memory for the current session and is not stored in the project file.
- Bundled demo projects are read-only app resources with embedded audio. Opening a demo creates an unsaved copy; saving it writes a new `.loopi` file and keeps that audio embedded.

## Languages and right-to-left support

English is the built-in default. Arabic is a full translation loaded from [`locales/ar.json`](locales/ar.json) and rendered with a right-to-left document direction. The language menu uses each language's own name, and translations are discovered from JSON files at runtime. Time-based surfaces always stay left-to-right so time runs in the playback direction: the Loop Lab waveform, the arrangement track list, the arrangement lanes and clips, and the ruler do not mirror in RTL mode, while surrounding panels and controls do.

All natural-language UI copy is kept in locale files, apart from the minimal error screen shown if the locale files themselves cannot be loaded. Brand names and compact technical tokens such as key bindings, "BPM", and "WAV" are not translated. See [`locales/README.md`](locales/README.md) for the translation workflow.

## Research

The product decisions were informed by published guidance from loop-content sites, loop-maker tools, audio-editing utilities, and DAW workflow documentation. The findings and source links are in [`docs/loop-maker-research.md`](docs/loop-maker-research.md).

In short, loop makers care most about:

1. finding the beat and working in bars/beats rather than raw milliseconds;
2. exact, seamless loop boundaries (with optional crossfades and tail handling);
3. reliable tempo metadata and quick handling of BPM octave ambiguity;
4. repeated, seamless auditioning before committing a loop;
5. keeping loops reusable in a labeled library;
6. layering loops on a beat grid and hearing the result as a whole;
7. exporting clean, level-controlled files;
8. predictable local workflows that do not depend on a subscription or network.

Loopi implements these needs directly. The research document also lists tools reviewed, design tradeoffs, and ideas deliberately left for later.

## Testing

- **Unit tests (Vitest):** BPM detection and filename hints, key detection, swing detection, WSOLA time stretching, WAV encoding and normalization, meter-aware bar/grid and export-range helpers, source trim defaults, filename template tokens, auto-slice planning, batch loop-store history, project-file sanitization, embedded-audio projects, source relinking, loop favorite/tag history and normalization, demo-project validity, arrangement timing/gain calculations, clip trim timing and serialization, marker and clipboard actions, waveform peak reduction, wheel-zoom gesture helpers, clip-waveform path generation, tap-tempo helpers, loop-start assistant calculations, onset and loop-health analysis, transient slicing, localization parity/isolation, and website translation/asset and license metadata checks.
- **End-to-end tests (Playwright + Electron):** default English, all compressed import formats, key and swing detection, meter switching, source trim, slicing/undo/redo/loop WAV export, FLAC/MP3/OGG loop export, auto-slice review and batch undo, arrangement/time-stretch/song WAV export at 48 kHz, marker-range and per-track stem export, batch library export with source/BPM filenames, drag/drop/trim/repeat/duplicate/delete, mouse-wheel zoom and Shift+wheel panning, waveform previews inside arrangement clips, multi-select, clipboard shortcuts, Alt-drag copies, project markers, portable copies, recent projects, autosave recovery, missing-source relinking, the loop-start assistant, loop health, transient slicing, clip fades, the in-app user guide, English-to-Arabic switching, the left-to-right Arabic arrangement layout, project save/new/open, the unsaved-close prompt, loop library thumbnails/favorites/tags/filters, library/arrangement context menus, built-in demo opening, the first-run welcome tour, and the Ctrl+K command palette.

```bash
npm test
npm run test:e2e
```

The repository's test fixtures are original synthesized patterns. The generator for the WAV fixtures is [`scripts/generate-fixtures.py`](scripts/generate-fixtures.py); compressed variants are committed for codec coverage. Bundled demo projects are regenerated from those fixtures by [`scripts/generate-demos.mjs`](scripts/generate-demos.mjs). The website's `data-i18n` keys and local asset references are validated in [`tests/unit/site.test.ts`](tests/unit/site.test.ts).

## Architecture

```
src/
  audio/       Web Audio engine, BPM analysis, WSOLA time-stretch, peaks, WAV/WASM export encoders, arrangement math
  main/        Electron main process, file/dialog IPC, locale loading, window lifecycle
  preload/     Narrow contextBridge API
  renderer/    React UI, Zustand stores, actions, components, styles
  shared/      Types, constants, grid helpers, project serialization, utilities
locales/       English and Arabic JSON message catalogs
tests/unit/    Vitest unit tests and fixtures
e2e/           Playwright Electron tests and audio fixtures
scripts/       Build, icon generation, fixture/demo generation, screenshot capture
resources/     Bundled demo projects (embedded audio)
docs/          Research, screenshots, and the GitHub Pages website
docs/locales/  Website translation files
.github/        CI workflow and repository metadata
```

- The renderer uses the Web Audio API for low-latency preview and an `OfflineAudioContext` for deterministic exports.
- File access is routed through a preload bridge with context isolation, no Node integration in the renderer, and a sandboxed renderer.
- The main process owns native dialogs, file reads/writes, locale discovery, and the close guard.
- State is split between a serializable project store (with history), UI preferences, transport state, and toast messages.
- The WAV writer is implemented in project code. FLAC, MP3, and OGG use bundled WebAssembly encoders, so no system FFmpeg or native audio codec is required.
- English and Arabic catalogs are parsed from JSON files rather than compiled into the renderer.
- The public website under `docs/` is static HTML, CSS, and JavaScript. Its Arabic copy is loaded from `docs/locales/ar.json` when the language button is used.
- GitHub Actions runs typechecking, unit tests (including the site checks), and a production build for every push and pull request.

## Known limitations and future ideas

- Bars follow the project time signature; per-clip meters and tempo maps are not supported. BPM is always quarter-note tempo.
- BPM detection can produce a musically equivalent half/double value. The UI exposes ×2/÷2, manual entry, and filename hints, but does not claim certainty.
- Time stretching is WSOLA. It is useful for moderate tempo corrections, not for radical sound design.
- There is no automatic stem separation, recording, MIDI, or effects rack, and undo history is not persisted.
- The loop shelf is per project, not a cross-project global asset browser. Favorites and tags are project data; search and library filters are session-only.
- Auto-slice currently operates on the source trim window at the grid offset and shows up to 64 candidates per dialog. For very long sources, choose a longer bar length or adjust the grid offset.
- Normal projects reference source audio rather than copying it; use **Save portable copy…** for a self-contained archive. Autosave is a crash-recovery snapshot, not a replacement for a saved project file. Relinking currently requires the replacement file to match the original duration.
- The loop-start assistant creates whole-bar loops; if the chosen first beat leaves less than one complete bar, Apply is disabled until the start is moved earlier or the BPM is lowered.
- MP3 and OGG quality settings are fixed at 256 kbps CBR and Vorbis quality 6 in this release; there is no per-export bitrate selector.
- Swing is an editing-grid and click feature; recorded loop audio is not time-warped. Swing detection is heuristic and can be ambiguous with heavy sixteenth-note subdivisions. Key detection can report a relative major/minor ambiguity.
- Built-in demo projects are unsaved copies with embedded audio; saving one writes a new `.loopi` file and keeps that audio embedded. The welcome tour appears on the first launch unless a recovery snapshot is pending, and can be replayed from the project menu or command palette.
- The source waveform is previewed, but there is no destructive editor, per-loop fade envelope, or markers within a loop.
- Accessibility is considered in labels, keyboard focus, and transport shortcuts, but a full screen-reader and keyboard-only audit remains future work.

## Project links

- [Website](https://balnaimi.github.io/Loopi/)
- [Source repository](https://github.com/balnaimi/Loopi)
- [Releases](https://github.com/balnaimi/Loopi/releases)
- [Changelog](CHANGELOG.md)
- [License](LICENSE)
- [License notice](NOTICE)
- [Issue tracker](https://github.com/balnaimi/Loopi/issues)
- Email: [bghub@balnaimi.com](mailto:bghub@balnaimi.com)
- [Loop-maker research notes](docs/loop-maker-research.md)
- [Third-party encoder notices](docs/third-party/wasm-media-encoders)

## Credits and license

Loopi 1.10.1 and later are released under the [GNU General Public License v3.0 or later](LICENSE) (GPL-3.0-or-later). The [license notice](NOTICE) records the copyright holder, contact address, and the "or later" terms; earlier releases were published under the MIT license. The project is built with Electron, React, Vite, TypeScript, Zustand, clsx, lucide-react, and `@cp949/wasm-media-encoders`, and uses the Inter and Noto Sans Arabic fonts from Fontsource. These components keep their own licenses. The AppImage embeds Electron and Chromium; their licenses are included by the packaging tool. Compressed audio export uses the bundled LAME (LGPL), libogg/libvorbis, and libFLAC components through `@cp949/wasm-media-encoders`; notices and source locations are in [`docs/third-party/wasm-media-encoders`](docs/third-party/wasm-media-encoders) and copied into the AppImage under `resources/third-party/wasm-media-encoders`.

The loop fixtures used in tests and screenshots were generated locally for this project and contain no third-party music.
