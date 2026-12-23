# DE-24 Chords, group 1

Built on top of DE-25 and DE-26. The app learns nine more chord types: power (5), sus2, sus4, 6, maj7, m7, dim, aug, add9. Major, minor and 7th must not get worse.

Work in `src/lib/audio-engine.ts` (`computeChroma`, `bestChord` and new helpers, **not** `autoCorrelate`), `src/lib/note-words.ts`, `src/hooks/use-listener.ts` (chord mode only, if needed), `src/components/chord-card.tsx`, `src/routes/index.tsx` only for chord words, and the tests. Add no packages. Never run `bun install`. Do not commit or push. Do not change `scripts/`.

## Engine

- Labels: root plus `5`, `sus2`, `sus4`, `6`, `maj7`, `m7`, `dim`, `aug`, `add9`, next to today's nothing, `min` and `7`.
- **7th chords lost ground in DE-26 and must win it back.** On `work-chord` they were right in 60% of the files before DE-26. A plain A7 (A2 E3 G3 C#4 E4) in simulated tones reads "Not sure". Find out why before changing numbers.
- **More types means more ways to be wrong.** A plain major chord on a real guitar has overtones that look like a maj7, a 6 or an add9: the third harmonic of the third is a major seventh, the third harmonic of the fifth is a ninth. The extra note has to be stronger than overtones explain. Working that out from the notes below it is better than one threshold. When the simple and the richer chord fit about as well, show the simple one.
- Side lobe removal assumes no chord has two notes a semitone apart. maj7 does (B and C in Cmaj7).
- Some names share the same notes: C6 and Am7, Csus2 and Gsus4. Caug has three equal names. The bass note decides: lowest strong note in the spectrum is the root. The app cannot show two names until DE-24c, so pick by the bass, and be unsure only when the bass is unclear.
- A power chord needs a clear absence of any third. A single low note with its overtones (the third harmonic is a fifth) must not become a power chord, and a single note must not be named as any chord.
- You may improve `computeChroma` (narrower peaks, only spectral peaks instead of every bin, tuning offset). It is measured the same way.

## Screen

`note-words.ts`: `parseChord` knows every new label. Short name as musicians write it (`Csus4`, `Cmaj7`, `Cm7`, `C5`, `C6`, `Cdim`, `Caug`, `Cadd9`), spoken name ("C sus four", "C major seventh", "C minor seventh", "C power chord", "C sixth", "C diminished", "C augmented", "C add nine"), and each note with its interval name (Second, Fourth, Sixth, Major seventh, Diminished fifth, Augmented fifth, Ninth). Longer names must fit a phone 360 px wide, with a sharp in them (`C♯maj7`, `F♯sus4`): look at how `BigNote` sizes chords, and make long names smaller. Four tones must fit the card as for 7th.

## How to work

`bun run score recordings/public/work-chord --save start` and `work-note` before you begin. One change at a time, `--compare start`. The final check runs on players you do not have. Few constants, each with a reason from music or acoustics. The set has little sus4, dim, aug and add9, so for those lean on music theory and simulated chords, and say so.

## Goals, on `work-chord`

- Major and minor: right in at least as many files as at the start, and not more wrong.
- 7th: right in 60% or more.
- Power, sus2, sus4, 6, maj7, m7 together: right in 50% or more, and right when shown in 70% or more.
- All chords: wrong name in fewer files than at the start.
- Median time to first right answer and time with a wrong name: not worse than the start.
- `work-note` unchanged, exactly.

If it cannot be reached honestly, stop, and say how far it goes, per type. A type that does more harm than good is better left out, with its numbers in the report.

## Tests

Every new type in every root on simulated chords with overtones, in at least two voicings, named right. A single note is never a chord. A plain major with strong overtones stays major. C6 against Am7 and Csus2 against Gsus4 by the bass. All labels parse. Existing tests keep passing. If one must change, say why.

Update sections 5 and 6 of `docs/ENGINE.md`. Comments explain why, in plain English. No dashes in prose, no emoji.

Run `bun run check` until it passes. Report scores before and after per type, what did not help, and what you are unsure about.
