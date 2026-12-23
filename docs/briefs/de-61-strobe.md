# DE-61 Strobe view

Work only in `src/components/strobe-meter.tsx` (new) and the meter part of `src/components/tuner-card.tsx`. Do not touch `src/lib/audio-engine.ts`, `src/hooks/use-listener.ts` or the string key row of the card (another task changes it). Do not add packages. Do not commit or push.

## What to build

An optional strobe view in the tuner card, for small drifts. The normal meter (rail, centre tick, dot) stays the default.

1. A toggle in the card's header row. The row today has cents on the left and Hz on the right. Put a small chip after the Hz: `<button type="button" aria-pressed>` with the text "Strobe", Geist Mono 12px, height 24px, padding 0 10px, `rounded-full`, `bg-ink/6`, `text-quiet`; pressed is `bg-ink text-white`. A 10px gap between Hz and the chip. Keyboard focus ring like the rest of the app: `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink`. The choice is kept in `localStorage` under `devilsear.strobe` ("1" or "0"), read once on mount and guarded for server render (no `window` during SSR).
2. `src/components/strobe-meter.tsx`, shown instead of the rail when the toggle is on. Same height as the rail area today (44px), full card width, `overflow-hidden`, `rounded-[10px]`.
   - It draws a band of vertical stripes: 14px wide bars with 14px gaps, ink at 70 percent, across the whole width plus one extra period so it can loop.
   - It moves sideways at a speed that follows the cents: `speed px per second = cents * 4`, to the right when sharp and to the left when flat. Within 1 cent either way it stands still.
   - It reads cents from the tuner's fine store (`reading.fine`, the same store the dot uses today) and moves with `requestAnimationFrame` and a CSS `transform: translateX(...)` on the band, written straight to the DOM. No React state per frame. Cancel the frame loop on unmount.
   - When the string is in tune (the card's `inTune`), the stripes are red (`bg-red`) instead of ink.
   - When idle (no note), the band is still and at 20 percent opacity.
   - Reduced motion (`prefers-reduced-motion: reduce`): the band does not move. Show the normal dot meter instead and leave the toggle working but marked with `title="Strobe is off when reduced motion is on"`.
   - `aria-hidden="true"` on the band. Screen readers already hear the status line.
3. Keep the cents and Hz text and the dot meter exactly as they are when the toggle is off.

## Done when

- `bun run check` passes.
- Report what you changed and how you checked the direction of movement.
