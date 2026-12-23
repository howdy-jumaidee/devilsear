# DE-60 Reference tone

Work only in `src/lib/reference-tone.ts` (new), `src/lib/reference-tone.test.ts` (new) and the string key row in `src/components/tuner-card.tsx`. Do not touch `src/lib/audio-engine.ts` or `src/hooks/use-listener.ts`. Do not add packages. Do not commit or push.

## What to build

Tapping a string key in the tuner card plays that string's target note, so people can tune by ear.

1. `src/lib/reference-tone.ts`
   - `export function playReferenceTone(midi: number): void`. Frequency from `noteToFreq(midi)` in `src/lib/audio-engine.ts` (import only, do not edit that file).
   - One lazily created `AudioContext` shared by all calls, resumed on each call (the tap is the user gesture).
   - Sound: a soft plucked tone. Two oscillators, a sine at the frequency and a triangle at twice the frequency at a quarter of the level, into one gain. Envelope: 0 to 0.22 in 12 ms, then exponential decay to 0.0001 over 1.8 s, then stop both oscillators.
   - A new tap stops the tone that is still ringing (keep a reference to the current oscillators and gain, ramp it to 0 over 20 ms, stop).
   - `export function referenceFrequency(midi: number): number` returning `noteToFreq(midi)`, for the test.
2. `src/lib/reference-tone.test.ts`: test that `referenceFrequency(45)` is 110 Hz within 0.01 and `referenceFrequency(40)` is 82.41 within 0.01. Bun test, no DOM.
3. In `tuner-card.tsx`, each string key becomes a `<button type="button">` with the same look as today, `aria-label` like "Play A2" (note name plus octave from the midi, use `NOTE_NAMES` and `Math.floor(midi / 12) - 1`), and `onClick={() => playReferenceTone(s.midi)}`. Keep the lit and red states exactly as they are. Add `cursor-pointer`, a hover of `bg-white/60` only when the key is not lit, and `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink`. Chromatic has no keys, so nothing changes there.

## Done when

- `bun run check` passes.
- Report what you changed.
