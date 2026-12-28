# Changelog

All notable changes to Loopi are documented in this file. The project follows [Semantic Versioning](https://semver.org/) and uses a [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) style.

## [1.10.1] - 2026-12-29

### Changed

- The project is now licensed under **GPL-3.0-or-later**. `LICENSE` contains the GNU GPL v3 text, while `NOTICE` records the copyright holder, the contact address, and the "or later" terms. Releases up to 1.10.0 remain under the MIT license they were published with.
- Author metadata now includes `bghub@balnaimi.com`. The in-app guide footer and website show the GPL license and contact email, and the website/JSON-LD author metadata uses the same address.
- README badges, license copy, project links, and packaging metadata now describe GPL-3.0-or-later. `NOTICE` is included in the AppImage.

### Tests

- Added metadata checks for the package license, author email, GPL license file, and license notice.
- Extended the in-app guide end-to-end test to verify the GPL license and contact email in the footer.

## [1.10.0] - 2026-12-26

### Added

- **Per-clip loop trimming.** After placing a loop in Arrangement, drag either edge of its clip to choose the part of the saved loop that plays. The left edge moves the clip start while the right edge keeps it fixed, the current Snap setting shapes the edge, and clip waveform previews, playback, song/stem export, song length, duplicate placement, and overlap checks all use the trimmed section. Repeats play the selected section.
- **Trim controls.** The clip inspector gains Trim start and Trim end fields plus Reset trim; the clip context menu also offers Reset trim. Trim windows are kept by duplicate, copy/paste, and Alt-drag copies.
- **Repeat grip.** The selected clip shows a bottom-center grip for dragging the repeat count, alongside the existing Repeat stepper.
- Trim handles and the repeat grip have localized tooltips and guide coverage.

### Changed

- Dragging a clip's right edge now trims the end of its loop section; changing repeats by dragging is done with the new bottom-center grip. The inspector's repeats controls are unchanged.
- Project files are now format version 5 and store optional per-clip `trimStart` and `trimEnd` offsets. Version 1–4 files still open with untrimmed clips.
- The arrangement clip waveform, fade widths, inspector range, and timeline geometry follow the trimmed loop section.
- README, website, user guide, and screenshots describe clip trimming and the repeat grip.

### Tests

- Added unit coverage for loop trim timing with tempo sync, project-file v5 round trips, version 4 compatibility, trim undo/reset, and clipboard trim preservation.
- Added end-to-end coverage for trimming both clip edges with bar snapping, inspector values, song-length export after trimming, and Reset trim from the clip context menu.

## [1.9.0] - 2026-12-26

### Added

- **Loop library organization.** Saved loops gain favorite flags and tags. Each loop card renders a waveform thumbnail, favorite star, and tags; the Loops tab adds tag-aware search plus favorites, tag, BPM-range, and bar-range filters.
- **Loop tag editor.** A Loop tags dialog edits up to six tags, with live normalized previews and undoable saving.
- **Right-click context menus.** Source cards, loop cards, and arrangement clips open positioned context menus with keyboard navigation. Clips expose duplicate, copy, cut, and delete; loops expose preview, arrange, favorite, tags, rename, and delete; sources expose open, relink, and delete.
- **Command palette.** Ctrl+K opens a searchable palette for project actions, view switching, demos, undo/redo, the guide, shortcuts, and the welcome tour. It is also available from the project menu.
- **Built-in demo projects.** Neon Route (120 BPM) and Slow Orbit (90 BPM, 30% swing) ship with embedded audio, loops, favorites, tags, markers, and three arranged clips. They open from the welcome screen or command palette as unsaved copies.
- **Welcome tour.** A first-run guided overlay highlights the library, workspace, Groove, view tabs, and top-bar actions. It also opens from the welcome screen, project menu, and command palette.
- **Guide additions** for favorites, tags, filters, context menus, demos, the welcome tour, the command palette, and the new Ctrl+K shortcut. Previously missing legacy guide sections for Arrange, Projects, and FAQ were restored.

### Changed

- Project files are now format version 4 and store loop `favorite` and `tags` fields. Version 1, 2, and 3 files still open with untagged, non-favorite loops.
- Undo history now covers loop favorite and tag edits as well as renames.
- Search now also matches loop tags. A filter popover adds favorites-only, tag, BPM-range, and bar-range filtering with live result counts; filters remain session-only.
- The welcome tour is shown automatically on the first launch when no recovery snapshot is pending, then can be replayed from the project menu.
- The app remains desktop-only; the website keeps its mobile layout.
- Website, README, guide, and screenshots cover the command palette, demo projects, welcome tour, context menus, and library organization.

### Tests

- Added unit coverage for loop favorite/tag history and normalization, project-file v4 round trips, legacy v3 defaults, and bundled demo-project validity.
- Added end-to-end coverage for thumbnails, favorites, tags, tag/BPM/bar filters, library and clip context menus, bundled demo opening from the welcome screen and command palette, the first-run welcome tour, and Ctrl+K view switching.

## [1.8.0] - 2026-12-26

### Added

- **Project time signatures.** Projects can follow 4/4, 3/4, or 6/8. Bar-length presets, Auto-slice, snapping, arrangement and export labels, marker placement, and the metronome use the project meter while BPM stays quarter-note tempo. A 6/8 grid beat is an eighth note.
- **Swing grid.** A top-bar Groove control exposes 0–100% swing and a Detect from selected source action. Swing shifts off-beat eighth positions used by the editing grid, snapping, markers, and the click. It does not time-warp recorded loop audio.
- **Source trim window.** Source settings gain Trim start/Trim end fields, Trim to loop, and Clear trim. The non-destructive work range limits new waveform selections, default loop regions, the loop-start assistant, and Auto-slice without changing the source file or saved loops.
- **Key detection.** Imports receive a major/minor key estimate from chroma and Krumhansl profiles when the correlation is confident. The key remains editable and can be re-detected from the tempo popover.
- **Half-beat snapping**, plus `Guide` points and FAQ entries for meter, swing, key detection, and source trim.
- A deterministic swung test fixture for detection coverage.

### Changed

- Project file format is now version 3. It stores `timeSignature`, `swing`, and optional source trim fields; version 1 and 2 files still open with 4/4, straight swing, and untrimmed sources.
- Auto-slice starts at the first bar line inside the source trim window, and the loop-start assistant keeps start time, loop length, and suggestions inside the trim.
- Arrangement and waveform grids show meter subdivisions and swung off-beat lines. Applying a meter or swing change stops active playback so the transport can restart on the new grid.
- Source trim commits clamp the current loop and reset it to the trimmed default when the old selection no longer overlaps. Selecting a saved loop outside the trim expands the work range.
- Website, README, user guide, and screenshots reflect the Groove control, key detection, and source trim.
- The Groove control and guide copy clarify that swing affects editing and click, not recorded loop timing.

### Tests

- Added unit coverage for meter-aware bar math, 3/4 and 6/8 bar lengths, half-beat and swung snapping, trim bounds, meter-aware Auto-slice, key detection, swing estimation/fixture detection, project-file v3 round trips, legacy v2 defaults, and meter/swing history.
- Added end-to-end coverage for key and swing detection, meter switching, and trimming the source work range.

## [1.7.0] - 2026-12-26

### Added

- **Multi-format export.** Loop and song exports can now produce WAV, FLAC, MP3, or OGG Vorbis at 44.1 or 48 kHz. WAV and FLAC keep bit-depth choices; MP3 uses 256 kbps CBR and OGG uses Vorbis quality 6.
- **Stems.** Export song can write one aligned file per audible track, optionally together with the full mix. Stems honor mute and solo and preserve the mix balance by sharing the full-mix normalization gain.
- **Marker-range export.** Projects with at least two markers can export only the section between two markers. Cuts inside clips receive short boundary fades.
- **Batch loop-library export.** The Loops tab exports every saved loop to one folder. The default filename template includes source and BPM; available tokens also cover project, loop, bars, and index. Existing files are kept and new names are numbered.
- **Folder export safety.** Folder exports choose a destination directory and avoid overwriting existing files. A file-existence IPC helper supports numbered fallbacks.
- **Export guide points** for formats, stems, marker ranges, and batch library export.

### Changed

- Export dialogs now share format controls and dynamically label their export buttons.
- FLAC limits bit depth to 16 or 24 bits; MP3 and OGG hide the bit-depth control.
- The project menu and export guide copy, website, README, and screenshots reflect the new formats and workflows.
- The renderer Content Security Policy allows WebAssembly compilation for the bundled encoders; WASM bytes load through the preload bridge in packaged file mode.

### Tests

- Added unit coverage for export filename templates, export-range track detection, boundary fades, and track range visibility.
- Added end-to-end coverage for FLAC/MP3/OGG loop export, marker-range plus stem folder export, and batch loop-library export with source/BPM filenames.

## [1.6.0] - 2026-12-26

### Added

- **Portable project copies.** Project menu → Save portable copy… embeds every source audio file in a new self-contained `.loopi` file. The current working project and its path stay unchanged.
- **Autosave and recovery.** Unsaved changes are written to a local recovery snapshot. On the next launch, Loopi offers to restore or discard the snapshot. The recovery dialog reports the project name, time, and counts.
- **Recent projects.** The project menu lists recently saved or opened project paths for quick reopening, guarded by the usual save/discard prompt when the current project has unsaved changes.
- **Relink missing files.** Sources that cannot be found remain in the project with their loops, clips, and markers. Loopi opens a Relink missing files dialog, shows missing markers in the sidebar, and keeps the project menu path for reopening the dialog. Replacements must match the original duration.
- Guide points for portable copies, autosave/recovery, recent projects, and relinking.

### Changed

- Project loading no longer drops missing sources and their associated loops and clips.
- Autosave stores embedded audio for compact projects and strips it for very large payloads so the local recovery snapshot stays lightweight.
- The website and README document the project-safety workflows.

### Tests

- Added unit coverage for embedded portable-project payloads and source relinking.
- Added end-to-end coverage for portable copies reopened from recent projects, autosave recovery after a reload, and relinking missing audio while preserving loops.

## [1.5.0] - 2026-12-26

### Added

- **Multi-selection in Arrangement.** Shift-click toggles clips in the selection, and dragging on empty lanes draws a selection rectangle. Selected clips move together, keep their relative track/beat layout, and show a group inspector with batch Duplicate and Delete actions.
- **Clipboard and copy shortcuts.** Copy, cut, and paste clips with Ctrl+C, Ctrl+X, and Ctrl+V. Paste places the copied group at the playhead on the selected track, preserving relative track and beat offsets.
- **Alt-drag copies.** Hold Alt while dragging a clip to leave the originals behind and move a duplicate group.
- **Project markers.** Add Intro, Drop, Break, Outro, or custom markers at the playhead. Markers appear in a dedicated lane and as vertical guides; click one to seek to it, double-click its label to rename it, and use its × button to delete it. Markers are saved with the project.
- **Selection shortcuts.** Ctrl+A selects all clips, Ctrl+D duplicates the selected clips, and Delete/Backspace removes the selected batch. The guide and README shortcuts table document the new keys.

### Changed

- Project markers are stored in `.loopi` version 2 files. Existing version 1 and version 2 projects open with no markers.
- The website and README describe the arrangement selection, clipboard, and marker workflows.

### Tests

- Added unit coverage for batch clip add/update/remove, marker add/rename/delete, undo behavior, clipboard copy/cut/paste, and group duplication.
- Added end-to-end coverage for marquee and Shift selection, group movement, Ctrl+C/V/X, Alt-drag copies, Ctrl+A, batch delete, and marker add/rename/delete.

## [1.4.0] - 2026-12-26

### Added

- **First-beat suggestions.** The loop-start assistant now analyzes onset peaks and proposes up to three likely first-beat positions with a confidence score. Suggestions update when the BPM changes and can be applied with one click.
- **Loop health.** Loop Lab now checks the selected audio for full-scale clipping runs, DC offset, and a discontinuity at the loop wrap. The result is shown as a health strip beside the edit.
- **Zero-crossing edge snap.** A one-click action moves the loop start and end to nearby zero crossings without altering the source file.
- **Transient slicing.** A new Slice at transients dialog detects rhythmic onsets inside the current loop, draws them on a waveform, lets you review the resulting slices, and saves the selected slices as loops.
- **Per-clip fades.** Arrangement clips now have independent fade-in and fade-out values up to 1000 ms, applied to live playback and export. The selected-clip inspector exposes both controls, and clips show a subtle fade shading.
- **Project format version 2.** Clip fade data is saved in `.loopi` files. Version 1 projects remain readable, with missing fades defaulting to 2 ms.
- New guide points for loop health, transient slicing, and clip fades.

### Changed

- Clip scheduling now uses the per-clip fade envelope. Fade-in is skipped when playback starts inside a clip, while fade-out still applies at the clip end.
- Clipping detection requires an over-full-scale sample or a sustained run of near-full-scale samples instead of flagging isolated peaks.
- The website feature copy and screenshots document the new loop-quality tools.

### Tests

- Added unit coverage for onset peaks, first-beat suggestions, loop health, zero-crossing snapping, transient slice planning, and fade scheduling.
- Added end-to-end coverage for first-beat suggestions, loop health, transient slicing, and clip fade controls.

## [1.3.1] - 2026-12-26

### Changed

- Locked the desktop application scope. The Electron renderer no longer declares a mobile viewport and the app stylesheet no longer contains responsive rules below the supported 1080×700 minimum window size. The app was already Linux x86_64 AppImage-only; the package description and README now state that desktop-only platform support explicitly.
- The public GitHub Pages site remains a separate web page and keeps its responsive layout. This change applies to the desktop application only.

### Tests

- Added a desktop-platform guard test that verifies the Linux AppImage target, the absence of mobile targets, the desktop minimum window width, the absence of a mobile viewport in the renderer, and that app CSS breakpoints do not fall below the supported window minimum.

## [1.3.0] - 2026-12-26

### Added

- **Loop-start assistant.** A new **Find loop start** button beside the tempo chip opens a guided dialog with a zoomable waveform, a draggable first-beat marker, and an exact seconds field. The dialog can detect BPM from the audio, accept tap-along input while the loop previews, and calculate a whole-bar loop from the chosen start. Applying moves the source grid origin, updates the BPM when changed, and sets the loop start and end to the chosen number of bars.
- **Tap along with loop preview.** The assistant previews the candidate loop and metronome from the chosen start, making it possible to check the tempo and marker before applying.
- **Guide coverage.** The Slice & save chapter now includes a "Find a cut-off start" point.

### Changed

- Tap-tempo interval handling is shared between the assistant and the tempo & grid popover.
- The site, README, and screenshots now document the loop-start assistant and its waveform preview.

### Tests

- Added unit coverage for tap-tempo state and loop-start assistant calculations.
- Added an end-to-end flow covering marker placement, whole-bar calculation, automatic BPM detection, preview playback, and applying the grid offset and loop range.

## [1.2.0] - 2026-12-26

### Added

- **Mouse-wheel zoom.** Plain vertical scrolling over the Loop Lab waveform or the Arrangement timeline now zooms in and out around the pointer; Ctrl/meta+wheel also zooms. Hold Shift while scrolling (or use a horizontal trackpad gesture) to pan horizontally instead. The waveform footer, timeline tooltip, and the guide's Shortcuts chapter explain the gesture.
- **Waveform previews inside Arrangement clips.** Every clip now draws the waveform of its saved loop, tiled once per repeat and scaled to the clip width. The preview follows the loop range, clip repeats, track position, and timeline zoom.

### Changed

- Zoom limits are shared between the store and the UI, so the wheel, sliders, and zoom buttons clamp to the same ranges.
- Website feature copy and the documentation screenshots highlight clip waveforms and wheel zoom.

### Tests

- Added unit coverage for wheel-zoom gesture classification, zoom math, and clip-waveform path generation.
- Added end-to-end coverage for mouse-wheel zoom, Shift+wheel panning in both time views, and waveform previews inside arrangement clips.

## [1.1.1] - 2026-12-26

### Fixed

- In Arabic, the Arrangement page now keeps the track-header column on the left and the lanes, clips, ruler, and playhead running left-to-right, matching the English layout and the direction of playback. The rest of the Arabic interface remains right-to-left.

### Changed

- The Arrange chapter of the in-app guide now explains that the arrangement canvas stays left-to-right in every language.
- Documentation and the Arabic arrangement screenshot were updated for the corrected layout.

### Tests

- Added Playwright coverage that switches a populated Arrangement view to Arabic and checks that the track list and timeline remain left-to-right.
- Regenerated the documentation screenshots for the release.

## [1.1.0] - 2026-12-25

### Added

- **Auto-slice to bars.** A new loop-action dialog splits the whole source into consecutive 1, 2, 4, or 8-bar loops starting at the source grid offset. Every candidate can be reviewed and deselected before saving. The batch is saved with bar-range names and is a single undo step. The review list reports the number of complete loops, the unused trailing audio, and when only the first 64 candidates are shown.
- **In-app user guide.** A full guide with eight chapters: Quick start, Tempo & grid, Slice & save, Arrange, Preview & export, Projects & files, Shortcuts, and Troubleshooting. It opens from the top bar, the welcome screen, the project menu, or `F1`; the existing Keyboard shortcuts menu item opens it directly at the Shortcuts chapter. The guide is available in English and Arabic with RTL layout.
- **Project website.** A bilingual landing page in `docs/` with an English-first experience and an Arabic language button, published with GitHub Pages.
- **Repository tooling.** GitHub Actions CI, a changelog, repository metadata, and tests for website translation coverage and asset references.

### Fixed

- The drag-and-drop format hint and documentation no longer advertise AIFF, which the target Chromium build cannot decode. The supported formats are WAV, MP3, FLAC, OGG/OGA, Opus, M4A, AAC, and WebM.

### Changed

- Added `F1` as a guide shortcut. The project menu now groups **User guide** and **Keyboard shortcuts** together.
- The download and install instructions now point to GitHub Releases and the project website instead of a local build folder.

### Tests

- 50 unit tests at the 1.1.0 feature release; the repository now also includes website translation and asset validation.
- 10 Playwright Electron end-to-end tests, now covering Auto-slice review/batch undo and user-guide navigation.
- The 1.1.0 AppImage was exercised directly on a Wayland desktop, including import, loop export, Auto-slice, batch undo, the user guide, and switching the application to Arabic.

## [1.0.0] - 2026-12-25

### Added

- Initial Linux AppImage release of Loopi: a focused loop workstation built with Electron, React, TypeScript, and the Web Audio API.
- Native audio import with drag-and-drop for WAV, MP3, FLAC, OGG/OGA, Opus, M4A/AAC, and WebM audio.
- Automatic BPM and first-beat analysis with manual BPM entry, ×2/÷2 controls, tap tempo, re-detect, and an adjustable grid offset.
- Non-destructive waveform slicing with draggable handles, exact numeric start/end fields, beat/bar snap, 1/2/4/8-bar presets, a full-file selection, and whole-bar feedback.
- Repeated loop preview with optional metronome.
- A project-scoped loop shelf with saved ranges, bar/BPM metadata, audition, rename, and delete.
- A multi-track arrangement with up to eight tracks, drag-and-drop loops, movable/resizable clips, repeats, clip gain, track volume, mute/solo, duplicate, and delete.
- Pitch-preserving tempo sync using a custom WSOLA time-stretch stage.
- Loop and song WAV export at 44.1/48 kHz and 16/24/32-bit float, with loop repeats, edge fades, normalization, and real-time preview using the same mix settings.
- Versioned `.loopi` project files, 80-step in-session undo/redo, unsaved-changes guards, and missing-source handling.
- English default UI and a complete Arabic translation stored in a separate locale file, with RTL layout support.

[1.10.1]: https://github.com/balnaimi/Loopi/releases/tag/v1.10.1
[1.10.0]: https://github.com/balnaimi/Loopi/releases/tag/v1.10.0
[1.9.0]: https://github.com/balnaimi/Loopi/releases/tag/v1.9.0
[1.8.0]: https://github.com/balnaimi/Loopi/releases/tag/v1.8.0
[1.7.0]: https://github.com/balnaimi/Loopi/releases/tag/v1.7.0
[1.6.0]: https://github.com/balnaimi/Loopi/releases/tag/v1.6.0
[1.5.0]: https://github.com/balnaimi/Loopi/releases/tag/v1.5.0
[1.4.0]: https://github.com/balnaimi/Loopi/releases/tag/v1.4.0
[1.3.1]: https://github.com/balnaimi/Loopi/releases/tag/v1.3.1
[1.3.0]: https://github.com/balnaimi/Loopi/releases/tag/v1.3.0
[1.2.0]: https://github.com/balnaimi/Loopi/releases/tag/v1.2.0
[1.1.1]: https://github.com/balnaimi/Loopi/releases/tag/v1.1.1
[1.1.0]: https://github.com/balnaimi/Loopi/releases/tag/v1.1.0
