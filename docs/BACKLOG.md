# Backlog

One line per task. Take from the top of the current phase. When a task starts, it gets a brief in `docs/briefs/`.

Size: S is under an hour of agent work, M is one session, L should be split. Who: see `CLAUDE.md`.

## Phase 1: Free from Lovable

| ID | Task | Done when | Who | Size |
|---|---|---|---|---|
| DE-01 | Disconnect GitHub in Lovable, then merge | A push to `main` no longer shows up in Lovable | Dee | S |
| DE-02 | Host on Vercel | The production address loads, the mic works on a phone, the share image shows in a link preview | Dee, Opus | S |
| DE-03 | Settle the Bad Gringo licence | Licence bought and font added, or wordmark replaced | Dee | S |
| DE-04 | Unpublish the Lovable version | The old address no longer serves the app. Only after DE-02 | Dee | S |

## Phase 2: A new look

| ID | Task | Done when | Who | Size |
|---|---|---|---|---|
| DE-10 | Design direction, `briefs/02` | Dee approves one screen: waiting, off pitch, in tune | Dee, Opus | M |
| DE-11 | Tokens: colour, type, spacing | No raw colours left in components, old aliases gone | Mistral | S |
| DE-12 | Split `routes/index.tsx` into components | Same behaviour, no file over 250 lines | Neon | M |
| DE-13 | Tuner screen | Matches the approved design, readable from a metre away | Mistral | M |
| DE-14 | Live meter | Smooth on a mid range phone, no React render per frame | Neon | M |
| DE-15 | Note and chord screens | Match the approved design | Mistral | M |
| DE-16 | Start, blocked mic, no mic and error screens | Each says what happened and what to do | Mistral | S |
| DE-17 | Accessibility pass | Contrast at AA, keyboard works, screen reader is not flooded by live updates | Opus | S |
| DE-18 | Host the text font ourselves | No calls to Google Fonts | Mistral | S |

## Phase 3: An engine you can trust (parked)

| ID | Task | Done when | Who | Size |
|---|---|---|---|---|
| DE-20 | Record test sounds, `briefs/04` | Open strings and the most used chords, on phone and laptop | Dee | M |
| DE-21 | Scoring script | One command prints right, wrong and unsure per file | Neon | M |
| DE-22 | Read the newest half of the buffer | Delay down by about 90 ms, score not worse | Neon | S |
| DE-23 | Chord detection that separates bass notes and ignores overtones | Chord score up on recordings | Neon | L |
| DE-24 | More chord types | sus2, sus4, maj7, m7 and power chords, without hurting major and minor | Neon | M |
| DE-25 | Wait for the strum to settle | No wrong chord flashes in the first moments | Neon | M |
| DE-26 | Honest confidence | Wrong answers are shown as unsure | Neon | M |
| DE-27 | Tighter in tune window | 3 cents either way, steady on a held string | Neon | S |
| DE-28 | Wrong single notes | Every wrong note in the recordings explained and fixed | Neon | M |
| DE-29 | Move detection off the main thread | No dropped frames on a phone | Neon | M |

## Phase 4: Ready for the band's audience

| ID | Task | Done when | Who | Size |
|---|---|---|---|---|
| DE-30 | Install and offline | Opens from the home screen without a connection | Mistral | M |
| DE-31 | More tunings | Dee picks the list | Mistral | S |
| DE-32 | Adjustable A4 | 430 to 450 Hz, remembered on the device | Mistral | S |
| DE-33 | Link from the band site | Live on the Johnny Devils site | Dee | S |

## Upkeep

| ID | Task | Done when | Who | Size |
|---|---|---|---|---|
| DE-40 | Remove unused code and packages | `use-mobile`, `utils`, `components.json`, zod and friends checked and gone | Mistral | S |
| DE-41 | Clean up the first test | The string name check in `audio-engine.test.ts` has a leftover condition that does nothing | Mistral | S |

## Done

| ID | Task | Date |
|---|---|---|
| DE-00 | Remove Lovable from code and build, `briefs/01` | 23 Dec 2026 |
