# DE-14 Live meter

Read `CLAUDE.md` and `docs/briefs/03-ui.md` first.

Today `src/hooks/use-listener.ts` calls `setPitch` on every animation frame. The whole page, `src/routes/index.tsx`, re-renders 60 to 120 times a second while a note sounds. Make the tuner smooth on a mid range phone by taking pitch out of React state.

Do not touch `src/lib/audio-engine.ts`. Do not change the detection maths, the smoothing constants, the thresholds or the in tune window (5 cents). Do not add packages. Do not commit or push. Do not run git commands that change anything.

## What to build

1. **A pitch store.** In `use-listener.ts`, keep the smoothed pitch in a ref and give it a tiny subscribe API: `pitchStore.get()` and `pitchStore.subscribe(fn)` returning an unsubscribe. The loop writes the pitch to the store every frame instead of calling `setPitch`. `stop()` resets it to -1 and notifies. Return `pitchStore` from the hook instead of `pitch`.

2. **The tuner reading outside render.** Rework `src/hooks/use-tuner-reading.ts` so the target lock, the median of three and the cents maths run in the store subscriber, not in render and not in `useMemo`. Keep the maths identical. The hook returns React state only for the values that change the words or the colours: `state` ("idle", "off", "in"), `name`, `octave`, `targetMidi`, and which status band the cents are in (more than 15 flat, 15 or less flat, in tune, 15 or less sharp, more than 15 sharp). Set that state only when one of those values actually changes. A note held slightly flat must cause no React renders at all.

3. **The meter in the DOM.** `src/components/tuner-card.tsx` subscribes to the same reading (expose the fine values, `cents` and `hz`, through a second subscribe on the reading, or a callback the hook calls). On each update it writes, with refs, straight to the DOM: the dot's `left` (`50% + cents * 0.9%`), the cents text with a real minus sign (U+2212) or plus, and the Hz text. No `setState` per frame. Keep the 160 ms `left` transition from DE-13. Under `prefers-reduced-motion`, no transition.

4. **Note mode keeps working.** `src/components/note-panel.tsx` shows a live pitch and Hz. Give it a small `usePitch(store, hz)` hook that subscribes and updates React state at most 10 times a second. Note mode is rebuilt in DE-15, so only keep it working.

5. **Rename `paper`.** In `src/styles.css` remove `--paper` and `--color-paper`. In components, `bg-paper` and `text-paper` become `bg-white` and `text-white`.

## Measure it

Before and after, with the dev server running and a steady tone, count renders of the page component. Add a temporary `console.count("page render")` in `DevilsEarTuner`, or use the React Profiler, for 5 seconds of a held note. Report both numbers in your final message, then remove the counter. If you cannot play a tone, say so, do not guess a number.

## Done when

- A held, steady note causes no page renders after the first reading settles.
- The dot still moves smoothly and the words still change at the same points.
- No file over 250 lines. No raw colours in components. `grep -rn "paper" src` finds nothing.
- `bun run check` passes.

End with the files you changed, the render counts, and anything you were unsure about.
