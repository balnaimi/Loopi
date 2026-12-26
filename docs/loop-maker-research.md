# Loop-maker needs research

**Prepared for:** Loopi, a Linux desktop loop slicer, library, and arranger
**Research date:** 25 December 2026
**Method:** desk research over loop-library guidance, loop-maker software, sample-library conventions, DAW workflow lessons, and open-source tools. These findings are a product design input, not a statistically representative study or a substitute for usability testing with producers.

## Executive summary

Loop makers are not asking for an audio editor in the abstract. They are trying to keep a beat on the grid, find a clean boundary, reuse it, and layer it with other material without breaking the groove. Across the sources reviewed, the same needs appear repeatedly:

1. **Loop boundaries are the product.** A loop has to start and end cleanly and must work when repeated. Looperman's upload guidance explicitly asks for seamless loops with no silence gaps or stray reverb tails [1]. LoopCut focuses on seamless loop creation and BPM correction [7]; song-looper is built around finding clean loop regions [5].
2. **Tempo and bar metadata are how producers navigate.** Commercial loop libraries label content with BPM (and usually key), and producers expect to be able to move through a library at a locked tempo. Loopcloud's guide includes ×2/÷2 BPM controls [2][3]. Loop-maker tools detect BPM and align slices to beats and bars [4]. Tools such as loopcutter also read BPM/bar/key metadata from filenames [14].
3. **BPM must be adjustable, not trusted blindly.** Detected tempos can be musically equivalent at half or double speed. This is a known ambiguity for BPM detectors and for sample libraries. A loop maker needs ×2/÷2, manual entry, tap tempo, grid offset, and a clear "re-detect" path.
4. **Repeated auditioning is a first-class control.** Tools such as LoopPlayer offer A-B loop playback [8]; song-looper previews found loops [5]; Loopeme combines a cut mode with a metronome and a multi-layer loop stack [9]. The loop should be heard as it will be used, not just played once.
5. **Layers are how loops become songs.** Loopeme advertises multi-layer loop stacking [9], and Ableton's Session View lesson describes clips placed in slots and scenes that can be launched and layered [11]. Producers think in tracks, repeat counts, and start points on a bar grid.
6. **Fast, bar-aligned editing matters.** Loop maker utilities detect the first beat and slice by bars [4]; song-slicer offers a zoomable waveform, selection, normalization, and fades [6]. The user should not have to type millisecond values for ordinary editing, but precision should be available when needed. Bar-based slicing also makes it practical to build a library from many sections of a long source instead of repeating one manual edit.
7. **Export needs predictable file hygiene.** WAV export, normalization, fades, and sample-rate/bit-depth choices appear across the reviewed tools [6][7]. Loop libraries also handle tail behavior and clean ends, because reverb tails can make a loop fail when repeated [1].
8. **A reusable library is the memory of the workflow.** Splice/Loopcloud-style cloud libraries are built around browsing, previews, and tempo/key metadata [2]. Even an offline app needs a shelf of saved loops with names and metadata, not just a transient selection.
9. **The workflow should stay local and fast.** The reference loop-maker utilities are desktop or command-line tools operating on local files [4][5][6][7][8]. Loopi uses that expectation and adds no account or network requirement.

## What loop makers are actually doing

The typical loop-production sequence implied by the reviewed tools is:

1. Find or import rhythmic audio.
2. Determine BPM and, when useful, the first beat.
3. Choose a bar-aligned region that will repeat cleanly.
4. Preview the region on repeat, optionally with a metronome.
5. Keep the useful result in a named library entry.
6. Combine multiple loops at a common tempo with a start position and repeat count.
7. Preview the layered result.
8. Export a clean loop file or a full mix.

Loop libraries and DAWs add discovery and session concepts around that core: BPM/key labels, tempo-locking, browsing, and clip slots. Loopi's two-view layout mirrors this sequence: **Loop Lab** for steps 1-5 and **Arrangement** for steps 6-8.

## Findings and design implications

### 1. Clean boundaries and seamlessness

Looperman's guidelines emphasize that loops should be seamless, should not contain unintended gaps, and should not carry noisy or reverberant tails that make the loop restart awkwardly [1]. LoopCut's description centers on seamless loops and includes a pre-roll crossfade, while also handling BPM correction [7]. This suggests that "the end of the loop" is not just a hard cut; it is the point where the audio can wrap back to the beginning.

**Loopi response**

- Non-destructive, draggable start and end handles plus exact numeric fields.
- Snap to beat or bar, plus 1/2/4/8-bar and full-file presets.
- A "whole bars" readout that tells the user whether the selection is musically regular.
- Two-millisecond fade at every playback/export clip edge to avoid clicks.
- Loop export supports a user-selected edge fade, including 0 for a sample-exact loop.
- No crossfade region is applied by default, because a crossfade changes the musical material. Edge fades are opt-in beyond the anti-click default.

### 2. Beat and bar awareness

Several open-source tools show the value of automatic grid awareness: loop-maker detects BPM and the first beat, then slices by bars [4]. Producers also need to correct the grid manually when the detector or the audio's intro is ambiguous.

**Loopi response**

- Automatic BPM estimation plus a first-beat grid offset.
- Explicit BPM markings in filenames are used as hints, but only when they are clearly BPM markers.
- Manual BPM, ×2/÷2, tap tempo, re-detect, and grid offset are always available.
- Bars follow the project time signature (4/4, 3/4, or 6/8); bar-based editing and clip placement use that grid.
- The grid offset is visible and can be aligned to the loop start.

**Limitation:** BPM detection can still produce a half/double reading. Loopi deliberately exposes that ambiguity instead of hiding it.

### 3. Tempo-labeled content and tempo matching

Loopcloud's user guide documents BPM controls including ×2/÷2, and loop libraries commonly label their loops with tempo and key [2][3]. LoopMasters product pages similarly describe loops by BPM and key [10]. Tools such as loopcutter extract that metadata from names when available [14].

**Loopi response**

- Sources display BPM, duration, channel count, and an optional key label.
- The project has a master BPM, initialized from the first import and adjustable at any time.
- Saved loops record their bar count and BPM in the library.
- The arrangement's *Sync to project tempo* switch time-stretches sources with different BPMs to the project tempo.
- A loop can be exported at its original tempo or at the project tempo.

### 4. Repeated preview and auditioning

A-B looping is a common way to audition a section [8]. Loopeme combines cut mode with a metronome, and song-looper previews loops [5][9]. Loopi should not make the user leave the selection to hear it repeatedly.

**Loopi response**

- The Loop Lab transport loops the selected region continuously.
- The *Repeat* toggle makes loop playback explicit, and the preview control can be started with the Space bar.
- An optional metronome is available in both views.
- The arrangement preview uses the real layered clips and time-stretch settings, not just the current waveform.

### 5. Bar-level editing speed

Bar-based slicing appears in loop-maker [4]. song-slicer offers zoom and selection as core waveform-editing operations, together with normalization and fades [6]. The interface should make the common path fast while retaining precision.

**Loopi response**

- Bar-length presets and whole-bar badges.
- Snap modes: off, beat, bar.
- Live duration, beats, bars.
- Waveform zoom and horizontal scroll for precise choices.
- Clip resizing uses repeat counts rather than freeform stretches.

### 6. A loop library

Cloud sample libraries are built around browsing and previewing at a locked tempo [2]. Even without the cloud, a producer benefits from a library of usable loops. Loopi saves loops in the current project, with names, source references, bar lengths, and BPM.

**Loopi response**

- A *Loops* shelf beside the *Sources* tab.
- Click a saved loop to restore its selection in Loop Lab.
- Rename, delete, play, and (in Arrangement) add/drag loops.
- Saved loops are serialized in the `.loopi` project file.

**Tradeoff:** The shelf is project-scoped rather than a global browser across all projects. This keeps the data model simple, avoids guessing which external files are safe to reference globally, and makes projects portable as JSON metadata. A global library is a future feature.

### 7. Layering and arrangement

Loopeme advertises a multi-layer loop stack [9]; Ableton's Session View lesson describes how clips and scenes are layered and launched [11]. A loop maker wants to know which loops start where, for how long, and how loud.

**Loopi response**

- Up to 8 tracks with per-track mute, solo, volume, and color.
- Clip start in project beats, repeats, and gain in dB.
- Drag-and-drop from the loop shelf onto any track.
- Move clips across tracks, resize repeats by dragging the clip edge, duplicate, delete.
- A selected-clip inspector for precise repeat and gain control.
- A song transport with a bar readout and a full-arrangement preview.

### 8. Export

The reviewed editing tools expose WAV, normalization, and fades [6][7]. Loop makers also care about file format details when loops will be used in another DAW.

**Loopi response**

- Custom WAV writer with 16-bit PCM, 24-bit PCM, and 32-bit float output.
- 44.1 kHz or 48 kHz export for both loops and songs.
- Loop export: repeats, edge fade, optional normalization, and original/project tempo.
- Song export: honors mute/solo, disables export with an explanation when every track is muted, and normalizes optionally.
- Two-millisecond anti-click fades on clips.

### 9. Speed, privacy, and localization

The reference tools are local utilities and desktop apps [4][5][6][7][8]. Loopi therefore avoids requiring a cloud account and performs all audio processing on the local machine. English is the default interface, with a complete Arabic translation stored in a separate locale file and an RTL layout for panels and controls. Time-based surfaces, including the arrangement track list and timeline, remain left-to-right so time follows the playback direction.

## What Loopi implements from research

| Need from research | Loopi implementation |
| --- | --- |
| Seamless boundaries [1][7] | Draggable handles, numeric times, beat/bar snap, whole-bar indicator, default 2 ms edge fades, optional loop edge fade |
| First beat / grid [4] | BPM and grid-offset fields, Detect, ×2/÷2, tap tempo, align grid to loop start |
| Tempo metadata [2][3][10][14] | BPM on every source, filename hints, bar counts on saved loops, project BPM, sync switch |
| Octave ambiguity [2][3] | ×2/÷2, manual input, re-detect, filename-hinted analysis |
| Repeated audition [5][8] | Looping Loop Lab transport, Repeat toggle, metronome, Space-bar control |
| Fast waveform editing [6] | Zoom, scroll, selected range, presets; no destructive editing |
| Library [2][5] | Project loop shelf with names, bars, BPM, rename/delete, drag/add; Auto-slice builds and saves many bar-length loops in one undoable batch |
| Layering [9][11] | Up to 8 tracks, clip positions/repeats/gain, mute/solo/volume, layered preview |
| Export hygiene [6][7] | WAV 16/24/32-bit, FLAC, MP3, OGG, 44.1/48 kHz, normalization, edge fades, loop repeats/tempo modes, stems, and marker ranges |
| Local processing | No network, no account; Chromium Web Audio decoders and local WAV writer |

## Deliberate scope choices

- **Meters.** The initial workflow focused on four-beat bars. Loopi now supports 4/4, 3/4, and 6/8 as project-level meters; per-clip meters and tempo maps remain out of scope.
- **Key detection.** Key was initially editable metadata only. Loopi now includes chroma-based major/minor estimation with confidence gating; the key field can still be edited or re-detected. The reviewed sources show that key is commonly listed in loop metadata [10][14].
- **Custom BPM and time-stretch implementations.** Popular packages such as web-audio-beat-detector and SoundTouch-based worklets [12][13] were reviewed as conceptual references. Loopi keeps a self-contained BPM estimator and WSOLA implementation to control the bar-grid interactions and avoid an extra runtime dependency.
- **Project loop shelf, not a global browser.** This matches a project-centric workflow while keeping the current data model deterministic.
- **Referenced source audio.** Normal projects store absolute paths instead of copying audio, keeping project files small and matching the local file-dialog workflow. A portable project copy can embed the audio when the project needs to move; the original project still requires sources at their paths.
- **No destructive waveform editing.** Slicing is represented by start/end metadata; the source is untouched. This supports instant undo and repeated loop creation from the same file.
- **Manual verification in the loop.** The UI is a tool for musicians, not a black box. BPM, bars, whole-bar status, and generated loop names are shown so the user can judge the result.

## Open questions for future user testing

1. When BPM detection is ambiguous, do producers prefer a filename hint, a half/double toggle, or a small confidence indicator?
2. How often do producers need a loop shelf shared across projects, and how should source relinking work?
3. Is per-loop edge fading sufficient, or do producers want automatic tail detection/crossfades for loops with reverb?
4. Which time-stretch quality threshold is acceptable for ±5%, ±10%, and larger tempo corrections?
5. What are the preferred default export settings for a first-time user: 44.1 kHz/24-bit, 48 kHz/16-bit, or the source's original format?
6. Would a simple key selector or confidence value help, or is key outside the slicing job?
7. How much of the arrangement workflow can be done with keyboard/gamepad-style shortcuts versus pointer dragging?

## References

1. Looperman. *Loops upload guidelines*. https://www.looperman.com/loops/guidelines (accessed 25 Dec 2026).
2. Loopcloud. *Should I choose Splice or Loopcloud?* Loopcloud blog. https://www.loopcloud.com/cloud/blog/4670-Should-I-choose-Splice-or-Loopcloud (accessed 25 Dec 2026).
3. Loopmasters. *Loopcloud user guide* (PDF). http://www.loopmasters.com/lc/resources/LoopcloudUserGuide.pdf (accessed 25 Dec 2026).
4. DiscreteTom. *loop-maker*. GitHub. https://github.com/DiscreteTom/loop-maker (accessed 25 Dec 2026).
5. DrBob52. *song-looper*. GitHub. https://github.com/DrBob52/song-looper (accessed 25 Dec 2026).
6. mhaprean. *song-slicer*. GitHub. https://github.com/mhaprean/song-slicer (accessed 25 Dec 2026).
7. JaziWuGH. *LoopCut*. GitHub. https://github.com/JaziWuGH/LoopCut (accessed 25 Dec 2026).
8. spasoff. *LoopPlayer*. GitHub. https://github.com/spasoff/LoopPlayer (accessed 25 Dec 2026).
9. Loopeme. App Store listing. https://apps.apple.com/na/app/loopeme/id6773426295 (accessed 25 Dec 2026).
10. Loopmasters. *Royal Supply Trap Kits* product page (example of loop metadata and bar-length conventions). https://www.loopmasters.com/genres/94-Trap/products/20990-Royal-Supply-Trap-Kits (accessed 25 Dec 2026).
11. Ableton. *First steps: Session View* lesson. https://www.ableton.com/classroom/support/first-steps-ableton-live/lesson-session-view (accessed 25 Dec 2026).
12. npm. *web-audio-beat-detector*. https://www.npmjs.com/package/web-audio-beat-detector (accessed 25 Dec 2026).
13. npm. *SoundTouchJS audio worklet*. https://www.npmjs.com/package/@soundtouchjs/audio-worklet (accessed 25 Dec 2026).
14. PyPI. *loopcutter*. https://pypi.org/project/loopcutter/ (accessed 25 Dec 2026).

## Notes on evidence quality

- The loop-library guidance and product pages are commercial marketing material; they establish conventions, not measured user behavior.
- The open-source projects are small and diverse in quality. They are used here as examples of recurring user-facing features, not as benchmark implementations.
- The cloud-library comparison is vendor-authored. It is useful for workflow vocabulary (browsing, previews, tempo metadata) but is not independent evidence.
- No producer interviews or quantitative usage study were conducted for this version. The feature set should be validated with target users before prioritizing future roadmap items.
