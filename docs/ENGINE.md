# How the sound engine works

Devil's Ear turns microphone audio into a tuner reading, a held note, or a chord name. Audio stays in the browser with no uploads. Every number below comes from the code, with its constant or file next to it.

## 1. The path of the sound

1. **Open the microphone.** `AudioEngine.start` (`src/lib/audio-engine.ts`) calls `navigator.mediaDevices.getUserMedia` with `echoCancellation`, `noiseSuppression` and `autoGainControl` set to `false` so speech filters do not warp ringing strings.
2. **Capture frames.** It creates an `AudioContext`, wires a `MediaStreamAudioSourceNode` to an `AnalyserNode`, sets `fftSize` to `8192` (`AudioEngine.fftSize`, about `186` ms at the `44100` Hz fallback in `AudioEngine.sampleRate`), sets `smoothingTimeConstant` to `0.0`, and calls `ctx.resume()` so iOS Safari delivers samples.
3. **Read on each screen refresh.** `useListener` (`src/hooks/use-listener.ts`) reads `8192` samples via `getTimeDomain()` or `4096` bins via `getFrequencyData()` on each animation frame and sends them to a worker (`src/lib/hearing.ts`, `src/lib/hear-worker.ts`). The worker does the heavy part, `hear` (`src/lib/hear.ts`), and `createListenerCore.step` decides what to show from the answer. While an answer is on its way the next frame is skipped, never queued. Without a worker, or if it breaks, `hear` runs on the page instead.
4. **Pause in silence.** After `20000` ms without signal (`IDLE_PAUSE_MS`, `use-listener.ts`), `useListener` pauses and polls every `250` ms, waking when `bufferRms` exceeds `0.006` (`WAKE_RMS`).
5. **Smooth and hold.** `step` smooths pitch, tracks held notes, and averages the chord scores over the last moments (`scores`).
6. **Update the screen without redrawing the page.** `createListenerCore` publishes pitch via `pitchStore`. `useTunerReading` (`src/hooks/use-tuner-reading.ts`) subscribes outside React and only triggers React state when coarse fields change (`state`, `name`, `octave`, `targetMidi`, `band`). Fine `cents` and `hz` travel through `fineStore`: `TunerCard` (`src/components/tuner-card.tsx`) writes text and dot offset (`50 + (cents ?? 0) * 0.9` percent) straight to DOM refs, and `StrobeMeter` (`src/components/strobe-meter.tsx`) reads `fine.get()` in its own loop. In note mode, `NoteCard` (`src/components/note-card.tsx`) throttles `pitchStore` to `10` updates a second via `usePitch` (`hz = 10`, `src/hooks/use-pitch.ts`).

The engine uses ASCII sharps (`NOTE_NAMES`, `audio-engine.ts`). `noteWords` and `parseChord` (`src/lib/note-words.ts`) swap `#` for `♯`, build spoken names and enharmonic flats (`"also D flat"`), and list chord tones.

## 2. Pitch

A steady note is a repeating wave: frequency (Hz) is repeats per second, and period is one repeat in samples. `autoCorrelate` (`src/lib/audio-engine.ts`) looks for the period in the newest `4096` samples (`SHORT_WINDOW`), about `93` ms at `44100` Hz. Notes under `62` Hz (`LOW_NOTE_HZ`) hold too few periods in that, so for them it also reads all `8192` samples (`LONG_WINDOW`).

First comes a volume gate: the level has to reach `0.004` (`PITCH_RMS_MIN`), and `0.006` for low notes (`LOW_NOTE_RMS_MIN`), because mains hum at 50 or 60 Hz is as clear as a note. Noise is kept out by clarity, not by volume.

A loud hum gets through the gate anyway. It sits on 50, 60, 100 or 120 Hz within a cent, and the listener drops any reading within `6` cents of those (`isMainsHum`, `src/hooks/use-listener.ts`). The nearest notes, G1 and B1 and their octaves, are 35 and 49 cents away. Of 360 recorded single notes measured, none read closer than 13 cents, and the scores on all 804 are unchanged. All nine hum recordings used to show G1 or B1 for the whole file and now show nothing. On the 22 check recordings of talk, noise and hum, note mode shows nothing in 63.6%, up from 54.5%. What is left there is talk.

Next, `pitchIn` runs the McLeod Pitch Method via the Normalized Square Difference Function (`nsdf`). For each lag `tau`, it compares the wave against itself shifted by `tau` samples. At one full period, the wave aligns and `nsdf[tau]` peaks near `1`. The products come from an FFT (`src/lib/fft.ts`), which is what makes the whole piano range affordable.

The range is `26` to `4500` Hz (`PITCH_MIN_HZ`, `PITCH_MAX_HZ`), A0 to C8 with a little room at both ends.

Plain autocorrelation often picks two periods (an octave low). `pitchIn` takes the top of each positive stretch and picks the first one that reaches `0.9` of the highest. The heights are read from a parabola through each top, since high notes have so few samples per period that the samples miss the top. For the same reason the period of a high note is measured over up to `16` periods and divided.

The height of the chosen peak (`0` to `1`) is `clarity`. `use-listener.ts` requires at least `0.7` (`CLARITY_MIN`). Noise sits near `0.05` while a fast decaying low E sits around `0.77` to `0.89`, so `0.7` keeps real strings and rejects noise.

`freqToNote` (`audio-engine.ts`) maps Hz from A4 at `440` Hz (MIDI `69`): `69 + 12*Math.log2(freq/440)`. Rounding gives `midi`, the remainder times `100` gives `cents`, `NOTE_NAMES` (`12` notes) gives `name`, and `Math.floor(midi/12)-1` gives `octave`. `noteToFreq` reverses it.

## 3. The tuner

In tuner mode, `step` (`src/hooks/use-listener.ts`) smooths pitch with `smoothing = 0.5` before emitting to `pitchStore`.

The engine counts in A440. When A4 is set to something else, `toA440` (`src/lib/concert-pitch.ts`) scales each reading before the note and cents are worked out, and `chordFeatures` gets a scaled sample rate, which moves every bin the same way.

While the app plays its own reference tone, `step` skips detection and emits no pitch in every mode (`isReferenceToneAudible`, `src/lib/reference-tone.ts`, `AUDIBLE_MS = 1_200`). A tap on a string would otherwise read as in tune.

`createTunerTracker` (`src/hooks/use-tuner-reading.ts`) picks `targetMidi` from `PRESETS` (`src/lib/presets.ts`: Standard tuning, Half step down, Drop D, Drop C, DADGAD, Open D, Open G, Chromatic). Chromatic (`preset.id === "chroma"` or empty `preset.strings`) uses the detected `midi`.

For string presets, it compares `detected.midi + detected.cents/100` against `preset.strings` for the nearest string. Once stored in `lock`, it stays locked until another string is clearly closer: by half the distance between the two strings, at most `1.5` semitones (`margin`, `createTunerTracker`), stopping jumps while winding a far off string. Switching presets (`setPreset`) drops `lock` and `history`.

Against `targetMidi`, `createTunerTracker` computes `1200*Math.log2(pitch/noteToFreq(targetMidi))`, keeps the last `7` readings (`MEDIAN_FRAMES`, about 0.1 s), takes the `median` to reject single frame spikes, rounds it, and clamps to `-50` through `50` cents. Silence or a new target string clears `history`. Silence emits `IDLE_FINE` and `IDLE_COARSE`.

A string turns green within `3` cents (`IN_TUNE_CENTS`, `use-tuner-reading.ts`) and stays green until it is more than `5` off (`STAYS_IN_TUNE_CENTS`), so a held string near the edge does not blink. `bandFor` sets five bands, mapped to copy by `tunerWords` (`src/routes/index.tsx`):

* `flat` (`cents < -15`): `"Flat"`, `"Tune up"`
* `little-flat` (`-15` to `-4`): `"A little flat"`, `"Tune up"`
* `in` (`-3` to `3`, or `-5` to `5` once it is green): `"In tune"`, `"Leave it there"`
* `little-sharp` (`4` to `15`): `"A little sharp"`, `"Tune down"`
* `sharp` (`cents > 15`): `"Sharp"`, `"Tune down"`

## 4. Held notes

Note mode favours steadiness, so `step` (`src/hooks/use-listener.ts`) smooths pitch with `smoothing = 0.85` (`0.85` previous, `0.15` new). A move of more than `0.6` semitones is a jump, not a glide: `followPitch` goes straight to the new note once two readings in a row agree on it. Smoothing a jump would name every semitone on the way.

Each clear frame checks semitone distance from `hold.freq`. Within `0.6` semitones (`HOLD_TOLERANCE_SEMITONES`), the hold stays alive and updates `hold.freq` (`0.9` previous, `0.1` new). Every frame inside tolerance updates `hold.midi` from `freqToNote(hold.freq).midi`, so the name follows the held pitch instead of sticking on a semitone passed mid glide. Beyond `0.6` semitones, a fresh hold starts at `startTs = now`.

After `100` ms within tolerance (`HOLD_LOCK_MS`), `setHeld` emits when `lastHeld` is empty, `midi` changes, or `hold.freq` moves over `1` Hz (`heldChanged`). `NoteCard` (`src/components/note-card.tsx`) displays the last `4` distinct notes (`slice(-4)`).

In silence, `pitchStore` emits `-1` immediately, while the held note stays visible until silence passes `2000` ms (`NOTE_RELEASE_MS`), resetting `hold` to `EMPTY_HOLD` and calling `setHeld(null)`.

## 5. Chords

A small neural net names chords. It is `56` kB, it runs in the browser, and no sound leaves the device. Chord mode listens whenever `bufferRms` exceeds `0.006` (`CHORD_RMS_MIN`, `src/hooks/use-listener.ts`).

**What the net gets.** `chordFeatures` (`src/lib/chord-features.ts`) turns each spectrum into seven numbers for each of the twelve pitch classes:

* **Five registers.** How loud the pitch class is around E2, E3, E4, E5 and E6. Only peaks count, refined between bins, and the whole instrument may be up to `35` cents off.
* **Without overtones.** What is left when each lower note's 3rd, 5th, 6th and 7th harmonics are taken away. Without this a plain major chord looks like maj7 or a 7th.
* **Bass.** The lowest key that is clearly there. The body of a guitar hums near 100 Hz without overtones, so a low key needs overtones of its own.

**What it answers.** `scoreChords` (`src/lib/chord-model.ts`) runs the same net twelve times, once from each possible root. That way it learns what a minor seventh is once, not twelve times. The answer is a chance for each of `21` types on each root, a chance for "no chord", and a chance for each bass note. `readChord` picks the best:

* **Same notes, two names.** C6 and Am7 are the same four notes. Their chances add up, the most likely name shows, and the card lists the other one.
* **Bass.** Another chord note than the root is written after a slash when its chance reaches `0.65` (`BASS_SURE`).

**Over time.** `step` waits `60` ms (`CHORD_SETTLE_MS`) for the pick attack to pass, then averages the scores over about `80` ms (`CHORD_SMOOTH_TAU_MS`), the same at any screen refresh rate. Then:

* A name shows from a chance of `0.55` (`CHORD_CONFIDENCE_THRESHOLD`, `src/components/chord-card.tsx`) and stays down to `0.45` (`CHORD_HYSTERESIS`). When it gets unclear the name stays another `300` ms (`CHORD_DOUBT_MS`).
* A new name has to hold for `100` ms (`CHORD_CHANGE_MS`) before it replaces one on screen. While one chord rings into the next, the mix can sound like a third.
* Power and sus chords wait `150` ms (`THIRDLESS_WAIT_MS`), since the third is often late in a slow strum. A chord that has been named does not turn into a power chord on the same root while it rings out.
* The note after the slash has to be steady for `200` ms (`BASS_STEADY_MS`).

After `1500` ms of silence (`CHORD_CLEAR_MS`) the name goes away. Below the threshold the screen shows `"?"` and `"Not enough to name a chord"`.

**How it was trained.** `scripts/chord-model/train.py` trains it on chords from GuitarSet, on chords mixed from real single notes of guitar and piano (`scripts/score/mix-chords.ts`), and on single notes, talk and noise as "no chord". Each sound is used twice: as it is, and with weak bass and noise, like a phone on a music stand.

**Three nets in one.** The same training with another random seed moves the score by several points: six nets got 85.6 to 90.7% of major, minor and 7th on players 0 to 2. So three are trained and their answers averaged, which is the same as one wider net. Two separate groups of three got 88.9 and 88.8%. A single run is not enough to call a change in the training better.

## 6. Known weak spots

Tracked in [`docs/BACKLOG.md`](BACKLOG.md):

* **Not scored on our own recordings.** Only on open ones, see section 8 (`DE-20`). No phone recording has been near this engine yet.
* **Power chords.** Right in 11 of 18 on GuitarSet. The model often hears a third nobody played: the fifth harmonic of the root is a major third, and it is loud on steel strings. On players 0 to 2, where nearly all power chords come from one player, it got 30% right and the old rules 68%. Tried on 31 December 2026 without luck: a bonus for the power chord while no third is heard (better on that one player, no better on players 3 to 5, and it named hum and single notes), and training on brighter sound. More recorded power chords from more players is the likely cure.
* **Slash chords on guitar.** The bass note shows in 18 of 103. When it shows it is nearly always right. On mixed piano chords it is 43 of 48.
* **Rare chords on a real guitar.** dim, aug, 11, 13, mMaj7 and most 9ths have only been tested on mixed chords.
* **Talk in chord mode.** Two of seven recordings of talk got a chord name for a moment.
* **Talk in note mode.** A voice has a pitch, so talk shows as a note. That is what a note finder should do with a voice, but it is not a string.
* **Future engine work.** Intonation (`DE-62`), all string tuning (`DE-63`) and a neural pitch model (`DE-64`) wait on real scoring.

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

Chords after `DE-24`, 23 December 2026. A larger set: 691 chords from the three players kept apart, run once when the work was finished. The first column is the engine from the first run above.

| | Before | `DE-25`, `DE-26` | `DE-24` |
|---|---|---|---|
| All: right / wrong / not sure | 48.8 / 47.3 / 3.9% | 48.9 / 24.5 / 26.6% | 65.6 / 22.0 / 12.4% |
| All: right when a name is shown | 50.8% | 66.7% | 74.9% |
| Major: right / wrong | 85.3 / 13.5% | 89.8 / 4.9% | 91.4 / 5.7% |
| Minor: right / wrong | 91.9 / 8.1% | 91.9 / 4.7% | 94.2 / 4.7% |
| 7th: right / wrong | 69.0 / 28.2% | 54.9 / 25.4% | 54.9 / 31.0% |
| maj7, 117 chords: right / wrong | 0 / 88.9% | 0 / 48.7% | 46.2 / 31.6% |
| m7, 72 chords: right / wrong | 0 / 95.8% | 0 / 50.0% | 47.2 / 37.5% |
| 6, 20 chords: right / wrong | 0 / 95% | 0 / 70% | 30 / 55% |
| Power, 18 chords: right / wrong | 0 / 88.9% | 0 / 22.2% | 61.1 / 27.8% |
| First right name, median | 383 ms | 440 ms | 500 ms |
| Wrong name on screen, median | 300 ms | 50 ms | 100 ms |

Too few to say anything about: sus2 (5), sus4, dim, aug and add9. Those are only tested on simulated strings (`scripts/score/chord-types.test.ts`), which proves the rules and not the result on a real guitar. Our own recordings have to settle it.

### The chord model, 31 December 2026

Every choice was made on players 0 to 2. The table is players 3 to 5, each scored by a model that never heard that player. The model in the app has the same settings but learned from all six, so it has no clean GuitarSet score of its own. This table is the best estimate of it. The set was run several times, after changes chosen on players 0 to 2. An earlier single net got 89.3% here. That was a lucky seed: two others got 86.4 and 87.8%.

| GuitarSet, 689 chords | First engine | `DE-24` rules | Model |
|---|---|---|---|
| All: right / wrong | 48.9 / 47.2% | 65.6 / 21.9% | 88.0 / 11.8% |
| Major, minor, 7th: right when a name is shown | 84.9% | 89.6% | 94.5% |
| All other types: right when a name is shown | 0% | 49.3% | 79.4% |
| 7th, 71 chords: right / wrong | 69.0 / 28.2% | 54.9 / 31.0% | 83.1 / 16.9% |
| maj7, 117 chords: right / wrong | 0 / 88.9% | 46.2 / 31.6% | 87.2 / 12.8% |
| m7, 72 chords: right / wrong | 0 / 95.8% | 47.2 / 37.5% | 76.4 / 22.2% |
| m7b5, 36 chords: right / wrong | 0 / 91.7% | 0 / 52.8% | 86.1 / 13.9% |
| Power, 18 chords: right / wrong | 0 / 88.9% | 61.1 / 27.8% | 61.1 / 38.9% |
| First right name, median | 383 ms | 500 ms | 400 ms |

It says "not sure" far less often than the rules did. It is right more often, but on power chords it is also wrong more often.

Chords mixed from real single notes, all 21 types, 24 of each. They are clean, the piano is one single instrument, and an earlier run on them uncovered a fault in the training that was then fixed, so these numbers flatter. They show that the types work, not how often they do in a room.

| Mixed chords | First engine | `DE-24` rules | Model |
|---|---|---|---|
| Guitar, 504: right / wrong | 13.7 / 78.4% | 43.7 / 31.3% | 91.7 / 7.5% |
| Piano, 504: right / wrong | 10.9 / 86.1% | 35.7 / 21.2% | 97.2 / 2.2% |
| Talk, noise and hum, 22: no name shown | 50% | 95.5% | 90.9% |

Single notes, `DE-22`, `DE-24d` and `DE-28`:

| | First engine | Now |
|---|---|---|
| Guitar, 444 notes: right / wrong | 94.6 / 2.0% | 98.9 / 0.7% |
| Piano A0 to C8, 29 notes at playing level: right / wrong | 72.4 / 17.2% | 93.1 / 0% (A7 and C8 give no answer) |
| First right note, guitar, median | 217 ms | 117 ms |

Work in each animation frame on the main thread, Chrome on a Mac, median: tuner 4.5 to 0.1 ms, note 5.4 to 0.1 ms, chord 0.7 to 0.6 ms (`DE-29`). Not measured on a phone.
