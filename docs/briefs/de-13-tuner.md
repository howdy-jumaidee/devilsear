# DE-13 Tuner screen

Read `CLAUDE.md`, then `docs/briefs/03-ui.md`, then open `docs/design/direction.html` in a browser, or read its CSS and the `tuner()` function in its script. Build the app shell and the tuner screen so they match the drawing. Copy sizes, spacing and radii from the drawing's CSS. Use the tokens in `src/styles.css` (DE-11) for every colour. No raw colours in components.

Do not touch `src/lib/audio-engine.ts` or `src/hooks/use-listener.ts`. Do not add packages. Do not commit or push. Do not run git commands that change anything.

## The shell, `src/components/app-shell.tsx`

One markup for phone and browser, like `.app` and `.in` in the drawing:

- Full viewport height (`min-h-dvh`). The body gradient from DE-11 is the background.
- A warm wash layer behind everything that fades in over 250 ms with `--ease-out` when the tuner is in tune: gradient `var(--warm-top)`, `var(--warm-mid)` at 42 percent, `var(--warm-low)`. Opacity 0 otherwise.
- A CSS grid with the areas top, say, note, card, bar, as in the drawing. Padding 26px 20px 20px.
- A container query on the shell root (Tailwind 4 `@container` and `@min-[760px]:` variants, or a small block in `styles.css`). From 760px wide: two columns, `minmax(340px,400px) 1fr`, areas "top top" / "say note" / "card note" / "bar bar", padding 34px 44px, status 46px, note 400px, "Stays on your device" visible top right.
- The shell takes slots as props: `top`, `say`, `note`, `card`, `bar`, and a `warm` boolean.

## Pieces

- `top-bar.tsx`: left, the tuning picker. A 26px black circle with a white "D", the preset name ("Standard tuning", "Drop D", "Open G", "Chromatic") and a small chevron, exactly like `.pick` in the drawing. Make it a real native `<select>` laid over the pill with opacity 0, so it works with keyboard, touch and screen readers, labelled "Tuning". Right, "Stays on your device" in 12px quiet text, only from 760px.
- `status-line.tsx`: two lines of 31px Geist 350, tracking -0.03em, line height 1.14. First line ink, second line `#6a6a70` in the drawing, use `text-quiet` instead. Margin top 34px.
- `big-note.tsx`: the note name and an octave sub, as `.note` in the drawing. Colour ink, red when in tune. When there is no note, show the three dot SVG from the drawing at 16 percent ink.
- `tuner-card.tsx`: the frosted card (`bg-glass`, `rounded-card`, `shadow-card`, inset 1px `--edge`, `backdrop-blur-[24px]`, solid `bg-glass-solid` where `backdrop-filter` is not supported, with `@supports not (backdrop-filter: blur(1px))`). Inside, like `.meter`: the cents in Geist Mono with a real minus sign (U+2212) or plus, the Hz on the right; the rail with its centre tick and the 28px dot at `left: 50% + cents * 0.9%`, red when in tune and hidden when there is no note; then the string keys of the preset, the locked target string filled white (red when in tune). Chromatic has no string keys.
- `bottom-bar.tsx`: the Tuner, Note, Chord pill switch, as `.tabs` in the drawing, with real buttons, `aria-pressed` on the active one. Next to it the 50px round black mic button with the mic icon from the drawing. Its label is "Start listening" when off and "Stop listening" when on. It calls `start` or `stop` from `useListener`.

## The tuner reading, `src/hooks/use-tuner-reading.ts`

Move the target lock, the median of three and the cents maths out of `tuner-panel.tsx` into this hook. Keep the maths exactly the same. Two fixes while moving it:

- Keep the refs out of render: update the lock and the cents history inside the hook in a way that does not push a sample twice when React renders twice for the same pitch (for example, only push when `pitch` changed since the last push).
- The string keys highlight the locked target string, not the detected note.

It returns `{ state: "idle" | "off" | "in", name, octave, cents, hz, targetMidi }`. In tune means within 5 cents, as today. Do not change the window, that is DE-27.

## Words

Same as the drawing's `tuner()`:

- Not listening: "Ready" / "Tap the microphone to start". No note, empty card.
- Listening, no note: "Ready" / "Play a string".
- Paused after silence: "Resting" / "Play to wake it".
- Off by more than 15 cents: "Flat" / "Tune up" or "Sharp" / "Tune down".
- Off by 15 or less: "A little flat" / "Tune up" or "A little sharp" / "Tune down".
- In tune: "In tune" / "Leave it there".
- In Chromatic mode, the same words.

## The page

`src/routes/index.tsx` uses the shell. In tuner mode the slots get the pieces above. In note and chord mode, put the existing `NotePanel` or `ChordPanel` in the note slot and leave say and card empty, they are rebuilt in DE-15. Keep the error message, placed in the say slot, it is rebuilt in DE-16.

Delete `header.tsx`, `footer.tsx`, `mode-tabs.tsx`, `start-card.tsx`, `preset-selector.tsx`, `string-dots.tsx`, `vu-meter.tsx` and `tuner-panel.tsx` once nothing imports them. The red wordmark and the "by Johnny Devils" footer are gone in the drawing.

## Done when

- At 390 by 844 and at 1280 by 800 the tuner looks like the drawing's waiting, off pitch and in tune phones and browser windows.
- Red appears only in the in tune state.
- No raw colours in `src/components`.
- `bun run check` passes. No file over 250 lines.

End with a list of files, and any place where you could not match the drawing.
