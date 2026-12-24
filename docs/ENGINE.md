# How the sound engine works

Devil's Ear turns microphone audio into a tuner reading, a held note, or a chord name. Audio stays in the browser with no uploads. Every number below comes from the code, with its constant or file next to it.

## 1. The path of the sound

1. **Open the microphone.** `AudioEngine.start` (`src/lib/audio-engine.ts`) calls `navigator.mediaDevices.getUserMedia` with `echoCancellation`, `noiseSuppression` and `autoGainControl` set to `false` so speech filters do not warp ringing strings.
2. **Capture frames.** It creates an `AudioContext`, wires a `MediaStreamAudioSourceNode` to an `AnalyserNode`, sets `fftSize` to `8192` (`AudioEngine.fftSize`, about `186` ms at the `44100` Hz fallback in `AudioEngine.sampleRate`), sets `smoothingTimeConstant` to `0.0`, and calls `ctx.resume()` so iOS Safari delivers samples.
3. **Read on each screen refresh.** `useListener` (`src/hooks/use-listener.ts`) runs `createListenerCore.step` inside `requestAnimationFrame`, reading `8192` samples via `getTimeDomain()` (`timeBuf`) or `4096` bins via `getFrequencyData()` (`freqBuf`, `analyser.frequencyBinCount`).
4. **Pause in silence.** After `20000` ms without signal (`IDLE_PAUSE_MS`, `use-listener.ts`), `useListener` pauses and polls every `250` ms, waking when `bufferRms` exceeds `0.012`.
5. **Smooth and hold.** `step` smooths pitch, tracks held notes, and smooths the `12` bucket chord chroma (`chromaSmoothed`).
6. **Update the screen without redrawing the page.** `createListenerCore` publishes pitch via `pitchStore`. `useTunerReading` (`src/hooks/use-tuner-reading.ts`) subscribes outside React and only triggers React state when coarse fields change (`state`, `name`, `octave`, `targetMidi`, `band`). Fine `cents` and `hz` travel through `fineStore`: `TunerCard` (`src/components/tuner-card.tsx`) writes text and dot offset (`50 + (cents ?? 0) * 0.9` percent) straight to DOM refs, and `StrobeMeter` (`src/components/strobe-meter.tsx`) reads `fine.get()` in its own loop. In note mode, `NoteCard` (`src/components/note-card.tsx`) throttles `pitchStore` to `10` updates a second via `usePitch` (`hz = 10`, `src/hooks/use-pitch.ts`).

The engine uses ASCII sharps (`NOTE_NAMES`, `audio-engine.ts`). `noteWords` and `parseChord` (`src/lib/note-words.ts`) swap `#` for `♯`, build spoken names and enharmonic flats (`"also D flat"`), and list chord tones.

## 2. Pitch

A steady note is a repeating wave: frequency (Hz) is repeats per second, and period is one repeat in samples. `autoCorrelate` (`src/lib/audio-engine.ts`) reads the first `4096` samples (`SIZE`), about `93` ms at `44100` Hz (`AudioEngine.sampleRate`).

First comes a volume gate: `rms` over `SIZE` samples must reach `0.01` (`autoCorrelate`), or it returns `{ freq: -1, clarity: 0 }` to drop room hum.

Next, it runs the McLeod Pitch Method via the Normalized Square Difference Function (`nsdf`). For each lag `tau`, it compares the wave against itself shifted by `tau` samples (`2*acf/m`). At one full period, the wave aligns and `nsdf[tau]` peaks near `1`.

Lags run from `minLag` (`sampleRate/2000`, minimum `2`) to `maxLag` (`sampleRate/40`, maximum `SIZE-2`), covering `40` to `2000` Hz (`autoCorrelate`), from low guitar strings (low E near `82` Hz, comment on `autoCorrelate`) into high frets while staying fast.

Plain autocorrelation often picks two periods (an octave low). `autoCorrelate` skips the initial positive slope, finds each later positive peak (`maxima`), and picks the first reaching `0.9` times the highest (`threshold`). Parabolic interpolation across `y1`, `y2` and `y3` yields `tRefined` and `sampleRate/tRefined`, guarded to `40` to `2000` Hz.

That peak height (`y2`, clamped `0` to `1`) is `clarity`. `use-listener.ts` requires a clarity of at least `0.7` (`CLARITY_MIN`, `audio-engine.ts`). Noise sits near `0.05` while a fast decaying low E sits around `0.77` to `0.89` (comment on `CLARITY_MIN`), so `0.7` keeps real strings and rejects noise.

`freqToNote` (`audio-engine.ts`) maps Hz from A4 at `440` Hz (MIDI `69`): `69 + 12*Math.log2(freq/440)`. Rounding gives `midi`, the remainder times `100` gives `cents`, `NOTE_NAMES` (`12` notes) gives `name`, and `Math.floor(midi/12)-1` gives `octave`. `noteToFreq` reverses it.

## 3. The tuner

In tuner mode, `step` (`src/hooks/use-listener.ts`) smooths pitch with `smoothing = 0.5` before emitting to `pitchStore`.

The engine counts in A440. When A4 is set to something else, `toA440` (`src/lib/concert-pitch.ts`) scales each reading before the note and cents are worked out, and `computeChroma` gets a scaled sample rate, which moves every bin the same way.

While the app plays its own reference tone, `step` skips detection and emits no pitch in every mode (`isReferenceToneAudible`, `src/lib/reference-tone.ts`, `AUDIBLE_MS = 1_200`). A tap on a string would otherwise read as in tune.

`createTunerTracker` (`src/hooks/use-tuner-reading.ts`) picks `targetMidi` from `PRESETS` (`src/lib/presets.ts`: Standard tuning, Half step down, Drop D, Drop C, DADGAD, Open D, Open G, Chromatic). Chromatic (`preset.id === "chroma"` or empty `preset.strings`) uses the detected `midi`.

For string presets, it compares `detected.midi + detected.cents/100` against `preset.strings` for the nearest string. Once stored in `lock`, it stays locked until another string is clearly closer: by half the distance between the two strings, at most `1.5` semitones (`margin`, `createTunerTracker`), stopping jumps while winding a far off string. Switching presets (`setPreset`) drops `lock` and `history`.

Against `targetMidi`, `createTunerTracker` computes `1200*Math.log2(pitch/noteToFreq(targetMidi))`, keeps the last `3` readings (`history.length > 3`), takes the `median` to reject single frame spikes, rounds it, and clamps to `-50` through `50` cents. Silence clears `history` and emits `IDLE_FINE` and `IDLE_COARSE`.

A string is in tune within `5` cents (`Math.abs(cents) <= 5` in `inTune` and `bandFor`, `use-tuner-reading.ts`). `bandFor` sets five bands, mapped to copy by `tunerWords` (`src/routes/index.tsx`):

* `flat` (`cents < -15`): `"Flat"`, `"Tune up"`
* `little-flat` (`-15` to `-6`): `"A little flat"`, `"Tune up"`
* `in` (`-5` to `5`): `"In tune"`, `"Leave it there"`
* `little-sharp` (`6` to `15`): `"A little sharp"`, `"Tune down"`
* `sharp` (`cents > 15`): `"Sharp"`, `"Tune down"`

## 4. Held notes

Note mode favours steadiness, so `step` (`src/hooks/use-listener.ts`) smooths pitch with `smoothing = 0.85` (`0.85` previous, `0.15` new).

Each clear frame checks semitone distance from `hold.freq`. Within `0.6` semitones (`HOLD_TOLERANCE_SEMITONES`), the hold stays alive and updates `hold.freq` (`0.9` previous, `0.1` new). Every frame inside tolerance updates `hold.midi` from `freqToNote(hold.freq).midi`, so the name follows the held pitch instead of sticking on a semitone passed mid glide. Beyond `0.6` semitones, a fresh hold starts at `startTs = now`.

After `100` ms within tolerance (`HOLD_LOCK_MS`), `setHeld` emits when `lastHeld` is empty, `midi` changes, or `hold.freq` moves over `1` Hz (`heldChanged`). `NoteCard` (`src/components/note-card.tsx`) displays the last `4` distinct notes (`slice(-4)`).

In silence, `pitchStore` emits `-1` immediately, while the held note stays visible until silence passes `2000` ms (`NOTE_RELEASE_MS`), resetting `hold` to `EMPTY_HOLD` and calling `setHeld(null)`.

## 5. Chords

Chord mode reads `getFrequencyData()` (`src/lib/audio-engine.ts`) whenever `bufferRms(timeBuf)` exceeds `0.015` (`step`, `src/hooks/use-listener.ts`).

`computeChroma` (`audio-engine.ts`) folds bins from `55` Hz (`minFreq`, A1) to `2000` Hz (`maxFreq`) into `12` pitch class buckets (`NOTE_NAMES`), ignoring octave. Decibel bins become linear magnitude (`10^(dB/20)`), dropping values under `1e-4`. A bass weight clamped `0.5` to `1.6` (`1.6-(midiFloat-40)/36`) favours roots near E2 (MIDI `40`) over overtones near E5 (MIDI `76`), and the buckets scale so their peak equals `1`.

When sound starts after silence, `step` (`use-listener.ts`) waits `60` ms (`CHORD_SETTLE_MS`) before reading chroma so pick attack noise and slow strums settle without polluting `chromaSmoothed`. Once settled, `step` smooths `chromaSmoothed` exponentially by elapsed time (`exp(-dt/25)`, `CHROMA_SMOOTH_TAU_MS`), keeping behaviour the same at any screen refresh rate. If cosine similarity between a new frame and `chromaSmoothed` drops below `0.55` (`CHORD_CHANGE_SIM`), `step` replaces `chromaSmoothed` instead of blending old and new chords, clears any shown chord, and restarts the `60` ms settle window. After `130` ms of silence (`CHORD_DECAY_MS`), `chromaSmoothed` decays by elapsed time (`exp(-dt/100)`, `CHORD_DECAY_TAU_MS`); after `1500` ms (`CHORD_CLEAR_MS`), it zeroes and clears the chord.

`bestChord` (`audio-engine.ts`) returns `null` below norm `0.01`. First it removes symmetric side lobe bleed around each local peak, capped at `0.6` of the peak (`BLACKMAN_SIDELOBE_RATIO`, matching the `0.25/0.42` adjacent bin ratio of Web Audio's Blackman window on low guitar strings). No major, minor or dominant seventh chord has adjacent semitones, so real chord tones survive while low string spill clears.

It then scores the cleaned chroma against `ALL_TEMPLATES`, `36` equal weight unit vectors from `12` roots and `3` types in `TEMPLATES`: major (`"maj"`, `[0,4,7]`), minor (`"min"`, `[0,3,7]`), and dominant seventh (`"7"`, `[0,4,7,10]`). For each template it combines four checks:

* **Alignment.** Cosine similarity against the template vector.
* **Completeness.** The weakest essential tone (`[0,4,7]`, `[0,3,7]`, or `[0,4,10]` for `"7"` since guitar voicings often omit the fifth) scaled against `0.25` of the peak (`TONE_PRESENT_FLOOR`), catching power chords and partial strums.
* **Outside notes.** In chord L2 energy share multiplied by `1 - maxOutside^2`, penalising strong notes outside the chord such as a major seventh or sixth.
* **Ambiguity.** Complete fit (`cos * completeness`) compared against the strongest non subset rival (skipping a dominant seventh's own major triad). Below lead `0.35` (`RIVAL_MARGIN_CLEAR`), confidence scales down toward `0.3` (`RIVAL_TIE_FLOOR`) at a tie, catching overlapping triads such as `C` and `Em` inside `Cmaj7`.

`ChordCard` (`src/components/chord-card.tsx`) and `chordStatus` (`src/routes/index.tsx`) require `chord.confidence >= 0.6` (`CHORD_CONFIDENCE_THRESHOLD`), or the screen shows `"?"` and `"Not enough to name a chord"`. Once a name is up, `step` keeps it while the same chord stays at or above `CHORD_CONFIDENCE_THRESHOLD - 0.04` (`CHORD_HYSTERESIS`) so steady chords do not flicker.

## 6. Known weak spots

Tracked in [`docs/BACKLOG.md`](BACKLOG.md):

* **Only three chord types.** `TEMPLATES` (`audio-engine.ts`) covers major, minor and dominant seventh only, missing power, sus, 6th, maj7, m7, dim, aug, add9 and extended chords (`DE-24`, `DE-24b`). Extended chords played with a quiet colour tone can still match their inner triad until those templates exist.
* **No bass note and overtone bleed.** Folding octaves into `12` buckets (`computeChroma`) drops the bass note, omitting slash chords (`C/G`) and twin names (`C6`/`Am7`), while harmonics skew matches (`DE-23`, `DE-24c`).
* **Short range.** `autoCorrelate` stops at `40` to `2000` Hz and `computeChroma` starts at `55` Hz (`minFreq`), missing piano extremes (A0 to C8) and top guitar frets (`DE-24d`).
* **Old buffer half.** `autoCorrelate` reads the first `4096` samples (`SIZE`) of `8192` (`AudioEngine.fftSize`), adding roughly `93` ms of lag at `44100` Hz (`DE-22`).
* **Wide in tune window and note errors.** Tuner accepts `5` cents (`bandFor`; target `3` cents, `DE-27`), and real single note errors need measurement (`DE-28`).
* **Main thread work.** Detection runs inside `requestAnimationFrame` (`useListener`), risking dropped frames on phones (`DE-29`).
* **Not scored on our own recordings.** Only on open ones, see section 8 (`DE-20`).
* **Future engine work.** Intonation (`DE-62`), all string tuning (`DE-63`), a neural pitch model (`DE-64`), and a live chord model (`DE-65`) wait on real scoring.

## 7. Changing the engine

UI work must not touch `src/lib/audio-engine.ts`, and audio stays in the browser ([`CLAUDE.md`](../CLAUDE.md)).

Every detection change needs a measured score before and after on real recordings, not synthetic tones or opinion ([`CLAUDE.md`](../CLAUDE.md)). Start with `DE-20` (real guitar and piano recordings on phone and laptop) in [`docs/BACKLOG.md`](BACKLOG.md) and run `bun run score --save before`.

## 8. The score so far

`bun run score` replays recordings through `createListenerCore` and scores what the screen would show. Our own recordings do not exist yet, so these numbers are from open ones: GuitarSet (real acoustic guitar, chords cut out of whole songs, three players kept apart from the work on the engine) and the University of Iowa piano. How to get them: [`recordings/README.md`](../recordings/README.md).

First run, 23 December 2026:

| What | Files | Result |
|---|---|---|
| Right when a chord is shown: major, minor, 7th | 73 | 83.3% |
| Right when a chord is shown: all other types | 136 | 0%, the engine does not know them and shows a wrong name |
| Chords that get an answer | 209 | 96.7% |
| Right note, guitar | 72 | 95.8% |
| Right note, piano A0 to C8 | 29 | 58.6%, the misses are mostly outside 40 to 2000 Hz |
| First right chord on screen, median | 209 | 400 ms |
| First right note on screen, median | 72 | 217 ms |
