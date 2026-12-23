# DE-31 and DE-32 More tunings, adjustable A4

Dee approved the list on 23 December 2026. Work in `src/lib/presets.ts`, `src/lib/note-words.ts`, `src/lib/reference-tone.ts`, `src/lib/concert-pitch.ts` (new), `src/hooks/use-listener.ts`, `src/hooks/use-tuner-reading.ts`, `src/components/top-bar.tsx`, `src/components/tuner-card.tsx`, `src/routes/index.tsx` and the tests next to them. **Do not touch `src/lib/audio-engine.ts`.** Add no packages. Never run `bun install`. Do not commit or push.

## Tunings, `presets.ts`

Order in the menu: Standard tuning, Half step down, Drop D, Drop C, DADGAD, Open D, Open G, Chromatic. Low string first, midi in brackets:

- `halfdown` "Half step down": E♭ (39), A♭ (44), D♭ (49), G♭ (54), B♭ (58), e♭ (63). Give `Preset` an optional `flats?: boolean`, true only here.
- `dropc` "Drop C": C (36), G (43), C (48), F (53), A (57), d (62)
- `dadgad` "DADGAD": D (38), A (45), D (50), G (55), A (57), d (62)
- `opend` "Open D": D (38), A (45), D (50), F♯ (54), A (57), d (62)

## Flats

`noteWords(name, flats = false)`: with `flats`, an engine sharp gives the flat as the main name: display "E♭", spoken "E flat", other "also D sharp". Naturals do not change. In `index.tsx` the tuner note uses `preset.flats`. The string keys' `aria-label` uses the same words: "Play E flat 2", "Play D 3".

## String lock, `use-tuner-reading.ts`

Today the tuner changes string only when another is more than 1.5 semitones closer. In DADGAD, G and A are 2 semitones apart, so an A string 30 cents flat would show as G, sharp, tune down. That is wrong advice. Make the margin half the distance between the locked and the nearest string, never more than 1.5. Strings 3 or more apart keep today's behaviour. Test: lock on G3, then A3 at 30 cents flat reads as A3 and flat. Also test that the G string stays G when it is 40 cents sharp.

## A4

`concert-pitch.ts`: `A4_DEFAULT = 440`, `A4_MIN = 430`, `A4_MAX = 450`, `clampA4(n)` (whole numbers, anything that is not a finite number gives 440), `loadA4()` and `saveA4(n)` with localStorage key `devilsear.a4` (storage errors ignored, like the strobe setting in `tuner-card.tsx`), and `toA440(freq, a4)` which returns `freq * 440 / a4`.

The engine counts in A440. So scale on the way in, and leave the engine alone:

- `createTunerTracker` and `useTunerReading` take `a4`. The pitch is scaled before the note and the cents are worked out. The Hz on screen stays the real frequency. A change of A4 updates the reading at once, clears the median history, and keeps the string lock.
- `useListener(mode, a4)`: `step` gets `a4`. In note mode, the two `freqToNote` calls get the scaled frequency; `HeldNote.freq` stays real. In chord mode, call `computeChroma(spec, engine.sampleRate * 440 / a4, engine.fftSize)`, which scales every bin. Say why in a comment. Changing A4 must not restart the microphone.
- `playReferenceTone(midi, a4)` and `referenceFrequency(midi, a4)`.
- Default is 440 everywhere, so existing calls and tests keep working. At 440 nothing changes at all.

`index.tsx` holds the state. Start at 440 and read storage in an effect, so the server HTML matches.

## The menu, `top-bar.tsx`

- The open panel holds the listbox and, under a hairline (`border-t border-hair`), one row: "A4" on the left, then a round minus button, the value "440 Hz" in Geist Mono, a round plus button. Row and buttons at least 40px high. Buttons say "Lower A4" and "Raise A4" to a screen reader, and are disabled at 430 and 450. The value is an `<output>` so changes are read out. One tap is 1 Hz. Tapping them keeps the menu open.
- When A4 is not 440, the same row has a small "Reset" button, and the top bar shows "A4 442 Hz" in quiet text after the label, in all three modes, so nobody forgets it is on.
- Eight rows are tall: give the panel `max-h-[calc(100dvh-90px)] overflow-y-auto`, and scroll the active option into view when using the keyboard.
- Keyboard: the listbox works as today, except that Tab now goes on to the A4 buttons. The menu closes when focus leaves the picker. Escape closes it from anywhere inside and returns focus to the pill.
- Copy: "A4", "Reset". Nothing more.

## Tests

Every preset: six strings (or none for Chromatic), rising midi, unique ids, and each label matches its midi note name. A4: clamp, broken storage, tracker at 442 (442 Hz reads A4, 0 cents, and 440 Hz reads about 8 flat), note mode names a note right at 450, chord mode finds C major played at A4 = 450, reference tone at 442. Everything at 440 as before.

Comments explain why, in plain English. No dashes in prose, no emoji. Run `bun run check` until it passes, then report what you changed and anything you were unsure about.
