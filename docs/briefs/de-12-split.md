# DE-12 Split the route file

Read `CLAUDE.md` first. `src/routes/index.tsx` is 933 lines and holds the whole UI and the detection loop. Split it into files so the next tasks can work on one screen at a time.

This is a pure refactor. Behaviour, markup, class names and copy stay exactly as they are. Do not restyle anything. Do not fix bugs you find, list them in your final message instead.

Do not touch `src/lib/audio-engine.ts`. Do not add packages. Do not commit or push. Do not run git commands that change anything.

## Target layout

- `src/routes/index.tsx`: the route definition and the page component only. It composes the pieces below.
- `src/lib/presets.ts`: the `Mode` and `Preset` types and `PRESETS`.
- `src/hooks/use-listener.ts`: everything about the microphone and the detection loop. `start`, `stop`, the `running` and `paused` state, the error message, the animation frame loop with its time thresholds, the pause check, pitch smoothing, the held note and the chord smoothing. It takes the current `mode` and returns what the screens need (`running`, `paused`, `error`, `pitch`, `heldNote`, `chord`, `start`, `stop`).
- `src/components/` one file per component that exists today: `header.tsx`, `mode-tabs.tsx`, `start-card.tsx`, `tuner-panel.tsx` (with `median`), `preset-selector.tsx`, `string-dots.tsx`, `vu-meter.tsx`, `note-panel.tsx`, `chord-panel.tsx` (with `CHORD_CONFIDENCE_THRESHOLD`), `footer.tsx`. Named exports.

Move code. Keep comments with the code they explain. Keep the order of hooks inside `use-listener.ts` identical to the order in the page component today, so behaviour cannot change.

## Done when

- No file in `src/routes`, `src/components` or `src/hooks` is over 250 lines. If `vu-meter.tsx` or `use-listener.ts` cannot get under 250 without changing logic, split helpers into a second file next to it.
- `bun run check` passes.
- The page looks and behaves the same: the start card, the three tabs, the tuner, note and chord panels.

End with a list of the new files and their line counts, and any bugs you noticed but did not fix.
