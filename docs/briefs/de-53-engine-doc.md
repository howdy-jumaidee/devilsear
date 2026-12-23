# DE-53 How the sound engine works

Write one page, `docs/ENGINE.md`. Change no code. Do not commit or push.

Read `src/lib/audio-engine.ts`, `src/hooks/use-listener.ts`, `src/hooks/use-tuner-reading.ts` and `src/lib/note-words.ts` first. Every number and name in the page must come from the code: quote the constant name next to each number, for example "a clarity of at least 0.7 (`CLARITY_MIN`)".

Sections, in this order:

1. **The path of the sound.** From microphone to screen in short steps: `getUserMedia`, the `AnalyserNode` and its `fftSize`, how often a frame is read, where the listener smooths and holds, how the screen gets the value without redrawing the page.
2. **Pitch.** How autocorrelation finds the period, what the clarity check does, the range it covers and why, how a frequency becomes a note name, octave and cents (`freqToNote`).
3. **The tuner.** How it picks the target string from the preset, the lock and when it switches string, the median of three, the 5 cent in tune window, and the bands (flat, a little flat, in tune and so on).
4. **Held notes.** The hold time, the tolerance, how the name follows the held frequency, when a note is released.
5. **Chords.** How the chroma is built from the spectrum, how chords are matched, which chord types exist, how confidence works and the threshold the screen uses.
6. **Known weak spots.** Be honest and specific: only major, minor and dominant seventh, no bass note, the 40 to 2000 Hz range, chord flashes while a strum settles, everything runs on the main thread, it has not yet been scored on real recordings. Link the matching backlog IDs from `docs/BACKLOG.md` (DE-22 to DE-29, DE-62 to DE-65).
7. **Changing the engine.** Any change needs a score before and after on real recordings (see `CLAUDE.md`). Point to DE-20 and DE-21.

Plain English for a developer who has never done audio. No dashes in prose, no emoji. Short paragraphs, code names in backticks. About 900 to 1400 words.

## Done when

- `docs/ENGINE.md` exists and every number in it has its constant name or file next to it.
- Report anything in the code that surprised you or looks like a bug. Do not fix it.
