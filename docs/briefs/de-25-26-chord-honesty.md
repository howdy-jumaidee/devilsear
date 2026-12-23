# DE-25 and DE-26 Wait for the strum, and be honest about doubt

Chords are Dee's biggest complaint. On real guitar the app names almost everything and is often wrong. In this task it learns to wait and to say "Not sure". It does **not** learn new chord types, that is DE-24, the next task.

Work in `src/lib/audio-engine.ts` (only `bestChord` and what it needs, not `autoCorrelate` or `computeChroma`), `src/hooks/use-listener.ts` (only chord mode), their tests, and `src/components/chord-card.tsx` only for the threshold. Add no packages. Never run `bun install`. Do not commit or push. Do not change anything in `scripts/`.

## Two problems

1. **Too early (DE-25).** `step` names a chord from the first frame over 0.015 RMS. The attack is noise, the FFT window still holds the chord before, and a slow strum has not reached the high strings. Wrong names flash by.
2. **Too sure (DE-26).** Confidence is `bestScore * 0.6 + margin * 2.5`. A maj7 or a power chord fits a major template well, so it gets a sure, wrong name. The engine should notice when what it hears does not fit any chord it knows: strong notes outside the chord, chord notes that are missing (a power chord has no third), or two names that fit about as well.

## How to work

`recordings/public/work-chord` and `work-note` hold real guitar. Start with `bun run score recordings/public/work-chord --save start`, then change one thing at a time and use `--compare start`. It takes seconds. Look at the files that go wrong, not only at the totals. The final check runs on other players that you do not have, so do not fit constants to single files. Few constants, each with a reason. Prefer a rule from music or acoustics over a tuned number.

## Goals, on `work-chord`

- Major, minor, 7th: right when shown 88% or better (74.3% today), and at least 80% of them still get an answer (94.6% today).
- Other types: the engine cannot name them yet, so the right answer is "Not sure". A wrong name in at most 45% of the files (88% today).
- Median time with a wrong name on screen for all chords: under 100 ms (383 today).
- Median time to first right answer: not over 600 ms (598 today).
- `work-note` is unchanged, exactly.

If two goals pull against each other, a wrong name shown with confidence is the worst outcome. If a goal cannot be reached honestly, stop and say how far it goes and why.

## Behaviour

- A new strum on top of a ringing chord must be noticed: when the sound changes, the old name must not stay for long, and it must not blend into the new one. Muting the strings clears the name as today.
- The screen must not flicker between a name and "Not sure" on a steady chord. When a name is up, small dips in confidence keep it (hysteresis).
- `ChordReading` keeps its shape (`label`, `confidence`) and the screen keeps one threshold.
- A frame rate other than 60 must behave the same: use the clock (`now`), never a count of frames. Today's smoothing of 0.7 per frame depends on the frame rate, so make it depend on time.
- `ownTone` and `a4` in `step` keep working.
- No new work per frame that a phone would notice.

## Tests

With synthetic sources, for behaviour and not as a score: no name in the first moments of a strum, a name soon after, a change from C to G shows no third name, a power chord and a maj7 are not named as sure, a steady chord does not flicker, 30 and 120 frames per second give the same answer at about the same time. Existing tests keep passing. If one must change, say why.

Update sections 5 and 6 of `docs/ENGINE.md` to match. Comments explain why, in plain English. No dashes in prose, no emoji.

Run `bun run check` until it passes. Report the score before and after, what you tried that did not help, and anything you are unsure about.
