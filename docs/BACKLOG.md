# Backlog

One line per task. Take from the top of the current phase. When a task starts, it gets a brief in `docs/briefs/`.

Size: S is under an hour of agent work, M is one session, L should be split. Who: see `CLAUDE.md`.

## Phase 1: Free from Lovable

| ID | Task | Done when | Who | Size |
|---|---|---|---|---|

## Phase 2: A new look

| ID | Task | Done when | Who | Size |
|---|---|---|---|---|

## Phase 3: An engine you can trust

Dee said go on 23 December 2026.

| ID | Task | Done when | Who | Size |
|---|---|---|---|---|
| DE-20 | Record test sounds, the list is in `recordings/README.md`. Round 1 is 30 files on the phone | Guitar: every string, low, middle and high on the neck, chords in several positions. Piano: low, middle and high notes, chords with inversions. On phone and laptop | Dee | M |
| DE-22 | Read the newest half of the buffer. Live since 2 January 2027, waits for DE-20 to confirm | Delay down by about 90 ms, score not worse. Guitar notes: first right note 217 to 117 ms | Neon | S |
| DE-23 | Chord detection that separates bass notes and ignores overtones. Live since 2 January 2027, waits for DE-20 to confirm | Chord score up on recordings. GuitarSet: 48.9 to 88.0% right | Opus | L |
| DE-24 | Chords, group 1. Live since 2 January 2027, waits for DE-20 to confirm. Power chords are the weak spot, 11 of 18 right | Power, sus2, sus4, 6, maj7, m7, dim, aug, add9. Major, minor and 7th do not get worse | Opus | M |
| DE-24b | Chords, group 2. Live since 2 January 2027, waits for DE-20 to confirm. Mostly tested on mixed chords | 9ths, 11ths, 13ths, m7b5, dim7, mMaj7. Group 1 does not get worse | Opus | L |
| DE-24c | Bass note and twin names. Live since 2 January 2027, waits for DE-20 to confirm. The bass shows on piano, seldom on guitar | Shows C/G, and shows both names when two chords share the same notes | Opus | M |
| DE-24d | Full range, 26 to 4500 Hz. Live since 2 January 2027, waits for DE-20 to confirm. A7 and C8 give no answer on the Iowa piano | Single notes right along the whole neck and on piano, A0 to C8 | Opus | M |
| DE-25 | Wait for the strum to settle. Live since 2 January 2027, waits for DE-20 to confirm | No wrong chord flashes in the first moments | Opus | M |
| DE-26 | Honest confidence. Live since 2 January 2027, waits for DE-20 to confirm. The model says not sure less often than the rules did | Wrong answers are shown as unsure | Opus | M |
| DE-27 | Tighter in tune window. Live since 2 January 2027, waits for DE-20 to confirm | 3 cents either way, steady on a held string. Green within 3, stays until 5 | Opus | S |
| DE-28 | Wrong single notes. Live since 2 January 2027, waits for DE-20 to confirm | Every wrong note in the recordings explained and fixed. Guitar 98.9% right. Mains hum no longer shows as G1 or B1. What is left is two strings ringing at once, or too quiet | Opus | M |
| DE-29 | Move detection off the main thread. Live since 2 January 2027, waits for DE-20 to confirm, and a try on a phone | No dropped frames on a phone. On a Mac: 4.5 to 0.1 ms a frame | Opus | M |

## Phase 4: Ready for everyone learning by ear

| ID | Task | Done when | Who | Size |
|---|---|---|---|---|
| DE-34 | Decide on learning features | Dee decides if the app should help people practise by ear, for example hear it, guess it, then see the answer | Dee | S |
| DE-33 | Link from the band site | Live on the Johnny Devils site | Dee | S |

## Phase 5: Open source

Starts when the new UI is done. The repo is already public, but without a licence nobody may reuse the code.

| ID | Task | Done when | Who | Size |
|---|---|---|---|---|
| DE-54 | Open test sounds | Recordings anyone may use and add to, with a naming rule and a clear licence. Needs DE-20 and DE-21 | Dee, Neon | M |

## Phase 6: Ideas from the research round (23 Dec 2026)

Proposed by Opus, liked by Dee. DE-60 and DE-61 are done. DE-62 to DE-65 are engine work and wait for phase 3, with a score on recordings.

| ID | Task | Done when | Who | Size |
|---|---|---|---|---|
| DE-62 | Intonation check | Compares the open string with the note at the 12th fret, per string. Engine work | Neon | M |
| DE-63 | Strum all strings at once | Strum once and see which strings are out of tune. Engine work | Neon | L |
| DE-64 | Test a small neural pitch model in a worker | SwiftF0 (about 96k parameters) against the current engine on the phase 3 recordings. No change to the engine without a score | Neon | L |
| DE-65 | Test a live chord model in the browser. Live since 2 January 2027, waits for DE-20 to confirm. It won, and covers DE-23 to DE-26 | Compare with the current chord engine on the recordings | Opus | L |

## Upkeep

| ID | Task | Done when | Who | Size |
|---|---|---|---|---|

## Done

| ID | Task | Date |
|---|---|---|
| DE-70 | The mode switch changes on the first tap or slide | 27 Dec 2026 |
| DE-71 | A button to switch between light and dark mode, saved per browser | 27 Dec 2026 |
| DE-19 | Dark mode, follows the system setting | 25 Dec 2026 |
| DE-56 | Five first issues: #25 to #29 | 25 Dec 2026 |
| DE-69 | The mic starts on the first tap anywhere, stays on between modes and comes back by itself | 24 Dec 2026 |
| DE-02 | Host on Vercel | 23 Dec 2026 |
| DE-01 | Disconnect GitHub in Lovable, then merge | 23 Dec 2026 |
| DE-17 | Accessibility pass | 23 Dec 2026 |
| DE-16 | Start, blocked mic, no mic and error screens | 23 Dec 2026 |
| DE-15 | Note and chord screens | 23 Dec 2026 |
| DE-21 | Scoring script, `bun run score` | 23 Dec 2026 |
| DE-31 | More tunings: Half step down, Drop C, DADGAD, Open D | 23 Dec 2026 |
| DE-32 | Adjustable A4, 430 to 450 Hz | 23 Dec 2026 |
| DE-67 | The screen stays awake while the mic is on | 23 Dec 2026 |
| DE-30 | Install on the home screen and work offline | 23 Dec 2026 |
| DE-66 | The tuner no longer hears its own reference tone | 23 Dec 2026 |
| DE-50 | MIT licence, copyright Johnny Devils, name and logo not covered | 23 Dec 2026 |
| DE-55 | Issue and pull request templates, code of conduct, security policy | 23 Dec 2026 |
| DE-53 | How the sound engine works, `docs/ENGINE.md` | 23 Dec 2026 |
| DE-41 | Clean up the first test | 23 Dec 2026 |
| DE-40 | Remove unused files, list unused packages in `docs/unused-packages.md` | 23 Dec 2026 |
| DE-52 | `CONTRIBUTING.md` | 23 Dec 2026 |
| DE-61 | Strobe view | 23 Dec 2026 |
| DE-60 | Reference tone | 23 Dec 2026 |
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
