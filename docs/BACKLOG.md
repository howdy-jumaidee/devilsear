# Backlog

One line per task. Take from the top of the current phase. When a task starts, it gets a brief in `docs/briefs/`.

Size: S is under an hour of agent work, M is one session, L should be split. Who: see `CLAUDE.md`.

## Phase 1: Free from Lovable

| ID | Task | Done when | Who | Size |
|---|---|---|---|---|

## Phase 2: A new look

| ID | Task | Done when | Who | Size |
|---|---|---|---|---|
| DE-19 | Dark mode | Parked by Dee. Tokens in DE-11 should make it easy to add | Mistral | S |

## Phase 3: An engine you can trust (parked)

| ID | Task | Done when | Who | Size |
|---|---|---|---|---|
| DE-20 | Record test sounds, `briefs/04` | Guitar: every string, low, middle and high on the neck, chords in several positions. Piano: low, middle and high notes, chords with inversions. On phone and laptop | Dee | M |
| DE-21 | Scoring script | One command prints right, wrong and unsure per file | Neon | M |
| DE-22 | Read the newest half of the buffer | Delay down by about 90 ms, score not worse | Neon | S |
| DE-23 | Chord detection that separates bass notes and ignores overtones | Chord score up on recordings | Neon | L |
| DE-24 | Chords, group 1 | Power, sus2, sus4, 6, maj7, m7, dim, aug, add9. Major, minor and 7th do not get worse | Neon | M |
| DE-24b | Chords, group 2 | 9ths, 11ths, 13ths, m7b5, dim7, mMaj7. Group 1 does not get worse | Neon | L |
| DE-24c | Bass note and twin names | Shows C/G, and shows both names when two chords share the same notes | Neon | M |
| DE-24d | Full range | Single notes right along the whole neck and on piano, A0 to C8. Today the engine stops at 40 and 2000 Hz | Neon | M |
| DE-25 | Wait for the strum to settle | No wrong chord flashes in the first moments | Neon | M |
| DE-26 | Honest confidence | Wrong answers are shown as unsure | Neon | M |
| DE-27 | Tighter in tune window | 3 cents either way, steady on a held string | Neon | S |
| DE-28 | Wrong single notes | Every wrong note in the recordings explained and fixed. Lead from 23 Dec, fixed in the listener: going straight from one note to the next, the held name stayed on the semitone the glide passed first. Test tones: 3 of 5 note changes wrong before, 5 of 5 right after. Still to check on real recordings. A short glide can still leave one passing pill in the history. | Neon | M |
| DE-29 | Move detection off the main thread | No dropped frames on a phone | Neon | M |

## Phase 4: Ready for everyone learning by ear

| ID | Task | Done when | Who | Size |
|---|---|---|---|---|
| DE-30 | Install and offline | Opens from the home screen without a connection | Mistral | M |
| DE-31 | More tunings | Dee picks the list | Mistral | S |
| DE-32 | Adjustable A4 | 430 to 450 Hz, remembered on the device | Mistral | S |
| DE-34 | Decide on learning features | Dee decides if the app should help people practise by ear, for example hear it, guess it, then see the answer | Dee | S |
| DE-33 | Link from the band site | Live on the Johnny Devils site | Dee | S |

## Phase 5: Open source

Starts when the new UI is done. The repo is already public, but without a licence nobody may reuse the code.

| ID | Task | Done when | Who | Size |
|---|---|---|---|---|
| DE-50 | MIT licence | `LICENSE` in the root with the name Dee chooses, and `license` set in `package.json`. The Johnny Devils name and logo are listed as not covered. Fonts keep their own open licence | Dee, Opus | S |
| DE-52 | `CONTRIBUTING.md` | A newcomer can go from clone to pull request. Engine changes must show a score before and after | Opus | S |
| DE-53 | How the sound engine works | One page in `docs/ENGINE.md`: pitch, chords, known weak spots | Neon | M |
| DE-54 | Open test sounds | Recordings anyone may use and add to, with a naming rule and a clear licence. Needs DE-20 and DE-21 | Dee, Neon | M |
| DE-55 | Issue and pull request templates, code of conduct, security contact | GitHub's community checklist is complete | Mistral | S |
| DE-56 | First issues for others | At least five, mostly sound engine, labelled `good first issue` or `help wanted` | Opus | S |

## Phase 6: Ideas from the research round (23 Dec 2026)

Proposed by Opus, liked by Dee. DE-60 and DE-61 are in the PRD and start now. DE-62 to DE-65 are engine work and wait for phase 3, with a score on recordings.

| ID | Task | Done when | Who | Size |
|---|---|---|---|---|
| DE-60 | Reference tone, `briefs/de-60-reference-tone.md` | Tap a string to hear its note, from a small built-in tone. Not sound from the microphone | Mistral | S |
| DE-61 | Strobe view, `briefs/de-61-strobe.md` | An optional second meter for tiny drifts, in the same look as the meter card | Neon | M |
| DE-62 | Intonation check | Compares the open string with the note at the 12th fret, per string. Engine work | Neon | M |
| DE-63 | Strum all strings at once | Strum once and see which strings are out of tune. Engine work | Neon | L |
| DE-64 | Test a small neural pitch model in a worker | SwiftF0 (about 96k parameters) against the current engine on the phase 3 recordings. No change to the engine without a score | Neon | L |
| DE-65 | Test a live chord model in the browser | Compare with the current chord engine on the recordings. Covers DE-24 and DE-25 if it wins | Neon | L |

## Upkeep

| ID | Task | Done when | Who | Size |
|---|---|---|---|---|
| DE-40 | Remove unused code and packages | `use-mobile`, `utils`, `components.json`, zod and friends checked and gone | Mistral | S |
| DE-41 | Clean up the first test | The string name check in `audio-engine.test.ts` has a leftover condition that does nothing | Mistral | S |

## Done

| ID | Task | Date |
|---|---|---|
| DE-02 | Host on Vercel | 23 Dec 2026 |
| DE-01 | Disconnect GitHub in Lovable, then merge | 23 Dec 2026 |
| DE-17 | Accessibility pass | 23 Dec 2026 |
| DE-16 | Start, blocked mic, no mic and error screens | 23 Dec 2026 |
| DE-15 | Note and chord screens | 23 Dec 2026 |
| DE-51 | New README for GitHub | 23 Dec 2026 |
| DE-43 | Tuning picker as a real menu | 23 Dec 2026 |
| DE-42 | Listener bugs from DE-12 | 23 Dec 2026 |
| DE-18 | Host Geist ourselves, Google Fonts gone | 23 Dec 2026 |
| DE-14 | Live meter | 23 Dec 2026 |
| DE-13 | Tuner screen | 23 Dec 2026 |
| DE-12 | Split `routes/index.tsx` into components | 23 Dec 2026 |
| DE-11 | Tokens: colour, type, spacing | 23 Dec 2026 |
| DE-10 | Design direction, `briefs/02`, approved drawing in `docs/design/direction.html` | 23 Dec 2026 |
| DE-04 | Unpublish the Lovable version | 23 Dec 2026 |
| DE-00 | Remove Lovable from code and build, `briefs/01` | 23 Dec 2026 |
| DE-03 | Drop Bad Gringo, open Google fonts only | 23 Dec 2026 |
