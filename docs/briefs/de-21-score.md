# DE-21 Scoring script, and everything ready for Dee's recordings (DE-20)

One command replays real recordings through the same code the app runs and says what the screen would have shown: right, wrong or unsure. No detection code changes in this task: **do not touch `src/lib/audio-engine.ts` or anything in `src/hooks`, `src/components` or `src/routes`.** Add no packages. Never run `bun install`. Do not commit or push.

Work in `scripts/score/` (new), `recordings/README.md` (new), `.gitignore`, `package.json` (one script), `eslint.config.js` and `tsconfig.json` only if lint and types need it.

## The command

`bun run score [folder]` (default `recordings/`). Options: `--save NAME`, `--compare NAME`, `--mode note|chord`, `--json`. Exit code 0 when it ran, 1 on a usage error or an empty folder, with a message that says what to do. The script name in `package.json` is `score`.

## File names

`kind_name_instrument_device_take`, for example `chord_Am7_guitar_phone_01.m4a`, `note_E2_guitar_laptop_01.wav`, `chord_C-G_piano_phone_01.m4a`. Kind is `note`, `chord` or `none` (room noise, talking, muted strings: the right answer is no answer; the name is a free word). Parse in one pure function with tests.

- Sharps can be `F#`, `Fs` or `F♯`, flats `Bb` or `B♭`. Watch out: `Fsus4` is F with sus4, not F sharp. `Fssus4` is F sharp sus4.
- A dash gives the bass note: `C-G` is C with G in the bass. The bass is reported but not scored yet, the engine has none.
- Chord types: major (nothing or `maj`), `m` or `min`, `7`, `5`, `sus2`, `sus4`, `6`, `m6`, `maj7`, `m7`, `dim`, `aug`, `add9`, `9`, `m7b5`, `dim7`, `mMaj7`, `11`, `13`.
- Accept the older four part form without an instrument. A name that cannot be parsed is listed at the end and never silently skipped.

## Reading sound

wav, m4a, aiff, mp3, flac and ogg, through `ffmpeg` with `spawn` and an argument array (never a shell string), to mono 32 bit float at 48000 Hz. A clear message if ffmpeg is missing.

## Replay

This is the part that must be honest. The score has to come from the app's own code.

- An `AudioSource` (type exported from `use-listener.ts`) over the decoded samples. At time t, `getTimeDomain()` gives the latest 8192 samples, zeros before the start, like an AnalyserNode. `getFrequencyData()` does what the Web Audio spec says for an AnalyserNode with smoothing 0: Blackman window (alpha 0.16), FFT, magnitude divided by the FFT size, then dB. Write the FFT yourself, small and tested. The replay's `fftSize` is read from the engine's own default (`new AudioEngine().fftSize`), so an engine change is picked up.
- `createListenerCore` stepped 60 times per second with a fake clock, in `note` or `chord` mode. Record every change of held note and chord. A chord counts as shown only at or above the threshold the screen uses. `CHORD_CONFIDENCE_THRESHOLD` is exported from `chord-card.tsx`: import it, never copy it.
- Start of the sound: the first 10 ms block whose RMS is over 0.01 and stays over it for the next three blocks.

## Verdict per file

- **right**: the name on screen for the longest time after the start is the right one. Note: midi must match, octave too. Chord: root and type must match.
- **wrong**: something else was on screen the longest.
- **unsure**: no name was shown, or shown under 150 ms in total. For `none` files, that is right.
- Also: milliseconds to the first right answer, milliseconds any wrong name was on screen, and for notes the median cents from the name (only of frames with the right midi).
- Enharmonic names are equal (C#, Db).

## Report

A table with one line per file, then totals per kind, per chord type, per instrument and per device. Percentages follow the PRD: "right when one is shown" is right / (right + wrong), "gets an answer" is (right + wrong) / all, both for chords. For notes: right / all. Then medians for time to first right answer, wrong time and cents. Print the PRD target beside each number. Chord types the engine cannot name today are marked "not known yet".

`--save before` writes `recordings/scores/before.json`. `--compare before` prints the same totals side by side and lists every file whose verdict changed, worse ones first.

`recordings/` is in `.gitignore` except `recordings/README.md`. Dee's sound never leaves her machine.

## `recordings/README.md`: what to record

For Dee, phone in hand. Short. How to record (Voice Memos, phone where a music stand would be, a metre away, let it ring 3 seconds, one sound per file, a normal room), how to name files, then a checklist that starts with the shortest useful round:

1. Round one, 30 files, phone, guitar: the six open strings; five notes high on the neck; C, D, E, F, G, A, B major; Am, Dm, Em; E7, A7, D7; Csus4, Dsus2, E5, A5; Am7, Cmaj7. Tune with another tuner first.
2. Round two: the same chords as barre shapes higher up, G6, Bdim, Caug, Cadd9, C-G, D-Fs.
3. Round three: piano. Notes A1, C2, E3, A3, C4, A4, C5, E6. The chords from round one, in root position and one inversion.
4. A few `none` files: talking, muted strings, an empty room.
5. Ten files from round one again on the laptop.

Then the two commands. Check that the counts add up.

## Tests, in `scripts/score/*.test.ts`

File names, the FFT against a slow DFT and a known sine level in dB, verdict rules, and one end to end run on synthetic wav files written to a temp folder (a note, a chord, silence), including save and compare. Say in the test that synthetic sound proves the script works and is not a score. `bun run check` runs `bun test src`: make it `bun test src scripts`.

Keep it small and readable: files of about 150 lines, comments that explain why, plain English. No dashes in prose, no emoji. A folder of 40 files of 5 seconds should score in well under a minute: use worker processes only if it does not.

Run `bun run check` until it passes, then report what you changed, how long the end to end test takes and anything you were unsure about.
