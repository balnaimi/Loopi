# Translations

Loopi's user-facing copy lives in the JSON files in this folder. `en.json` is English (the default), and `ar.json` is Arabic. The main process discovers every `*.json` file in this folder at runtime, so adding a language does not require changing application code.

## Editing a translation

1. Copy the structure of `en.json` and translate every string. The key names must stay identical.
2. Keep all placeholders exactly as written, including their names — for example `{count}`, `{name}`, `{index}`, `{number}`. Placeholder order and casing must match.
3. Set `meta.languageName` to the language's endonym (the name shown in the language picker).
4. Set `meta.direction` to `ltr` or `rtl`.
5. Run `npm test`. The locale tests check English/Arabic key parity, placeholder parity, emptiness, and that Arabic script appears only in `locales/ar.json`.

The language picker lists the files it finds and displays their `meta.languageName`. Text direction is applied from `meta.direction` when the language is selected. Layout direction is handled with logical CSS properties. Time-based surfaces remain left-to-right because they represent a time axis: the waveform, the arrangement track list, lanes, clips, and ruler stay left-to-right even when the surrounding locale is RTL.

## Notes

- The app is shipped with English and Arabic. If you add another language, update the locale tests in `tests/unit/locales.test.ts` to cover it and include it in the Arabic-isolation allowlist if needed.
- Brand names and universal technical tokens (key names, BPM, WAV, tempo abbreviations) may remain in Latin script.
- The English file is also the fallback for missing keys, but every shipped locale should be fully translated.
- Don't edit strings in React components directly; add keys to the JSON files instead.
