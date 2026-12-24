# DE-68 Sliding mode switch, like iOS

Work only in `src/components/bottom-bar.tsx` and, if needed, a few lines in `src/styles.css`. Do not touch `src/lib/audio-engine.ts` or `src/hooks/`. Do not add packages. Do not commit or push.

## The idea

The Tuner, Note, Chord switch should feel like the segmented control on iOS. Today the white pill jumps to the chosen tab. It should slide, and you should be able to press it and drag it, with a finger on a phone or the mouse button held down on a Mac. While pressed it turns into liquid glass.

## What to build

1. **One sliding thumb.** The white pill is a single element behind the three labels, `position: absolute`, one third of the track's inner width, placed with `transform: translateX(...)`. The buttons themselves get no background any more. The thumb keeps today's look at rest: `bg-white`, `shadow-tab`, `rounded-full`, 40px tall, inside the 5px track padding.
2. **Slide on change.** When the mode changes (tap, keyboard or code), the thumb slides to the new tab: `transform 320ms cubic-bezier(0.3, 1.25, 0.5, 1)` (a small overshoot, like iOS). The active label goes `font-medium text-ink`, the others `text-quiet`, with a 200ms colour transition.
3. **Press and drag** with Pointer Events (`pointerdown`, `pointermove`, `pointerup`, `pointercancel`), so mouse, pen and touch all work the same.
   - `pointerdown` anywhere on the track: call `setPointerCapture`, remember the start x.
   - The thumb turns to **glass** while pressed: `scale(1.08, 1.12)` added to its transform, background `rgba(255,255,255,0.45)`, `backdrop-filter: blur(6px) saturate(1.8)` (with the `-webkit-` prefix), a 1px inner highlight `inset 0 1px 0 rgba(255,255,255,0.9)` and a slightly bigger soft shadow. Ease in and out over 180ms.
   - If the pointer moves more than 6px sideways, it is a drag: the thumb follows the pointer (centre under the finger), clamped to the track, with no transition while dragging. The label under the thumb's centre turns `text-ink` live as a preview.
   - `pointerup`: drop the glass, snap with the slide transition to the nearest tab, and call `onModeChange` only now, and only if it changed. A press with less than 6px of movement is a tap and picks the tab that was pressed.
   - `pointercancel` or losing capture: snap back to the current mode with no change.
   - The track gets `touch-action: none` so a drag on a phone does not scroll or zoom, and `select-none`.
4. **Keyboard and screen readers stay as today.** Keep the three real `<button type="button">` elements with `aria-pressed` inside `role="group" aria-label="Mode"`. Tab and Enter or Space still work. Also add ArrowLeft and ArrowRight on the group to move to the previous or next mode. The focus ring stays the global one. Pointer handling must not swallow a keyboard activation (`click` from Enter or Space must still change the mode).
5. **Size changes.** Recompute positions on resize with a `ResizeObserver` on the track, so the thumb is right on phone and wide layouts.
6. **Reduced motion** (`prefers-reduced-motion: reduce`): no slide transition, no scale, no overshoot. The thumb jumps, and dragging still works.
7. The mic button next to the switch is unchanged.

## Done when

- `bun run check` passes.
- No React state update on every `pointermove`: write the drag position straight to the thumb's style through a ref, and set state only for pressed or not pressed and the previewed tab when it changes.
- Report what you changed.
