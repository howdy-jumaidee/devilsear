# DE-43 Tuning picker as a real menu

Work only in `src/components/top-bar.tsx` and `docs/briefs/03-ui.md`. Do not touch `src/lib/audio-engine.ts`. Do not commit or push.

## The problem

The picker is a native `<select>` lying over the pill with opacity 0. On macOS Chrome the system menu opens with the chosen item laid over the pill, so a long list climbs up over the browser toolbar. A mouse click on it can also light up the keyboard focus ring (2px ink outline round the whole pill), which looks like a heavy black frame.

## What to build

Replace the native select with a small menu, same pill look as today (D circle, preset name, chevron).

- The pill is a `<button type="button">` with `aria-haspopup="listbox"`, `aria-expanded`, and an accessible name that says both what it is and the value, e.g. "Tuning: Standard tuning".
- When open, a menu appears directly below the pill, left edge aligned with the pill, 8px gap. Never above, never over the toolbar. It is a `card-glass` panel (the class already in `src/styles.css`), radius 18px, padding 6px, min width 200px, z-index above the page.
- The menu is a `role="listbox"` with one `role="option"` per preset from `PRESETS` in `src/lib/presets.ts`. The current one has `aria-selected="true"`, ink text and a small check on the right. Others are ink text too. Rows are 40px high, 14px text, 12px side padding, rounded 12px. The hover row and the keyboard active row get `bg-white/70`.
- Keyboard: on the button, Enter, Space, ArrowDown or ArrowUp open the menu with the current option active. In the menu, ArrowUp and ArrowDown move, Home and End jump, Enter or Space pick, Escape closes without change. After picking or Escape, focus goes back to the button. Tab closes the menu. Use `aria-activedescendant` on the listbox and keep focus on the listbox while open.
- Mouse and touch: a click on an option picks it and closes. A pointer down outside closes it.
- The chevron turns to point down while open (rotate 135deg instead of 45deg).
- Focus ring: the button shows the ring only on keyboard focus, `focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink rounded-full`. Remove the `has-[:focus-visible]` classes from the wrapper. A mouse click must not show a ring.
- Reduced motion: no transition. Otherwise the menu may fade in over 120ms with `var(--ease-out)`.
- Note and chord mode keep the fixed label, no button.

## Also

- Remove the "Stays on your device" text from the top row, both phone and wide.
- In `docs/briefs/03-ui.md`, change the phone layout line so the top row is only the instrument picker.

## Done when

- `bun run check` passes.
- No native `<select>` left in `top-bar.tsx`.
- Report what you changed and anything you could not do.
