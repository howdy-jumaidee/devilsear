# Backlog

One line per task. Take from the top of the current phase. When a task starts, it gets a brief in `docs/briefs/`.

Size: S is under an hour of agent work, M is one session, L should be split. Who: see `CLAUDE.md`.

## Phase 1: Free from Lovable

| ID | Task | Done when | Who | Size |
|---|---|---|---|---|
| DE-02 | Host on Vercel | `devilsear.johnnydevils.com` loads, the mic works on a phone, the share image shows in a link preview | Dee, Opus | S |

## Phase 2: A new look

| ID | Task | Done when | Who | Size |
|---|---|---|---|---|
| DE-13 | Tuner screen | Matches the approved design, readable from a metre away | Mistral | M |
| DE-14 | Live meter | Smooth on a mid range phone, no React render per frame | Neon | M |
| DE-15 | Note and chord screens | Match the approved design | Mistral | M |
| DE-16 | Start, blocked mic, no mic and error screens | Each says what happened and what to do | Mistral | S |
| DE-17 | Accessibility pass | Contrast at AA, keyboard works, screen reader is not flooded by live updates | Opus | S |
| DE-18 | Host the font ourselves | Geist served from the repo with its licence file. No calls to Google. Oswald and Barlow gone, share image redone | Mistral | S |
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
| DE-28 | Wrong single notes | Every wrong note in the recordings explained and fixed | Neon | M |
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
| DE-51 | New README for GitHub | Screenshots of the new UI, live link, what it does, how to run it, how to help | Opus | S |
| DE-52 | `CONTRIBUTING.md` | A newcomer can go from clone to pull request. Engine changes must show a score before and after | Opus | S |
| DE-53 | How the sound engine works | One page in `docs/ENGINE.md`: pitch, chords, known weak spots | Neon | M |
| DE-54 | Open test sounds | Recordings anyone may use and add to, with a naming rule and a clear licence. Needs DE-20 and DE-21 | Dee, Neon | M |
| DE-55 | Issue and pull request templates, code of conduct, security contact | GitHub's community checklist is complete | Mistral | S |
| DE-56 | First issues for others | At least five, mostly sound engine, labelled `good first issue` or `help wanted` | Opus | S |

## Upkeep

| ID | Task | Done when | Who | Size |
|---|---|---|---|---|
| DE-40 | Remove unused code and packages | `use-mobile`, `utils`, `components.json`, zod and friends checked and gone | Mistral | S |
| DE-41 | Clean up the first test | The string name check in `audio-engine.test.ts` has a leftover condition that does nothing | Mistral | S |
| DE-42 | Listener bugs found in DE-12 | `start()` cannot leak a second mic stream, switching mode clears the old mode's state, the held note cannot drift far from its name. Rest of the list in the DE-12 commit | Neon | S |

## Done

| ID | Task | Date |
|---|---|---|
| DE-01 | Disconnect GitHub in Lovable, then merge | 23 Dec 2026 |
| DE-12 | Split `routes/index.tsx` into components | 23 Dec 2026 |
| DE-11 | Tokens: colour, type, spacing | 23 Dec 2026 |
| DE-10 | Design direction, `briefs/02`, approved drawing in `docs/design/direction.html` | 23 Dec 2026 |
| DE-04 | Unpublish the Lovable version | 23 Dec 2026 |
| DE-00 | Remove Lovable from code and build, `briefs/01` | 23 Dec 2026 |
| DE-03 | Drop Bad Gringo, open Google fonts only | 23 Dec 2026 |
