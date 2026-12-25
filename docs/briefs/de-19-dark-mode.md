# DE-19 Dark mode

Do not touch `src/lib/audio-engine.ts`, `src/hooks/` or any test logic. Do not add packages. Do not commit or push.

## What to build

The app follows the phone or computer setting: light when the system is light, dark when it is dark (`prefers-color-scheme: dark`). No toggle in the UI.

1. In `src/styles.css`, add a `@media (prefers-color-scheme: dark)` block that redefines every colour token on `:root`: `--ink`, `--quiet`, `--soft`, `--tune`, `--tune-text`, `--hair`, `--glass`, `--glass-solid`, `--edge`, `--bg-top/mid/low`, `--tune-top/mid/low`, and the shadows. Set `color-scheme: dark` there and `color-scheme: light` in the default.
2. The dark look: background a soft near black gradient (about `#0e0e10` to `#18181b`), glass cards as translucent dark (`rgba(28,28,31,0.72)` with the same blur), ink `#f2f2f3`, quiet `#a1a1aa`, hairlines `rgba(255,255,255,0.08)`. In tune green `#22c55e` for marks and `#4ade80` for green text, with a dark green wash for the in tune background (about `#0f2417` to `#0c1a12`). Shadows darker and softer.
3. Replace the hard coded colours in `src/components/*.tsx` and `src/routes/*.tsx` (`bg-white`, `text-white`, `bg-ink`, hex and rgba values in class names or styles) with tokens, adding new tokens where needed, for example `--surface` (the white tab thumb, key buttons) and `--on-ink` (text on the black mic button). In dark mode the mic button is light with dark text, the sliding tab thumb (`.mode-thumb`, including its pressed glass state) and key buttons use a lighter grey surface.
4. `theme-color` in `src/routes/__root.tsx`: give two meta tags with `media="(prefers-color-scheme: light)"` (#c9cacd) and `(prefers-color-scheme: dark)` (#0e0e10).
5. Every text colour pair must keep a contrast of at least 4.5 against its background in dark mode. Check the strobe view, the meter dots, the tuning menu, the chord and note cards and the focus ring.
6. Light mode must look exactly as today.

## Done when

`bun run check` passes. Report every file and token you changed.
