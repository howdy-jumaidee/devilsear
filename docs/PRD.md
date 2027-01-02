# PRD: Devil's Ear

Version 0.2, 23 December 2026. Owner: Dee. Dee has answered the open questions. The target numbers are still proposals.

## Problem

You are at a guitar or a piano and want to know one thing: is this string in tune, what note is this, or what chord is this. Devil's Ear should answer at a glance.

Today it does not do that well enough. Dee gets wrong single notes and wrong chords, chords most of all. The interface looks dated and gets in the way.

## Who it is for

1. Dee, first of all. It is her own tool.
2. Later, everyone who learns music theory by ear and wants to check what they hear.

The typical moment: phone on a music stand, both hands on the instrument, a metre away, some noise in the room. You play something you worked out by ear and want to know what it is called.

## Goals

1. The note and chord shown are right. If the app is unsure, it says so.
2. The answer can be read from a metre away.
3. It feels like a quiet, expensive instrument. Reference: Apple, Legora. Open Google fonts only.
4. It works on the whole guitar neck and on piano, not only on open chords.
5. The project runs without Lovable.
6. It is open source under MIT, so others can help improve it, above all the sound engine.

## Not now

- Accounts, saved history, cloud sync
- Recording or uploading sound
- Native iOS or Android app
- Songs, tabs, metronome
- Lessons and ear training exercises. Close to the long term purpose, so worth its own decision later (DE-34)
- Dark mode (DE-19)
- Instruments other than guitar and piano

## What it does

### Tuner

- Presets: Standard, Half step down, Drop D, Drop C, DADGAD, Open D, Open G, Chromatic (DE-31)
- A4 can be set from 430 to 450 Hz, for all three modes, and is remembered on the device (DE-32)
- Shows the note, how far off it is and in which direction
- Shows which string it thinks you are playing
- Goes quiet when there is no clear note
- Tap a string to hear its target note, a soft built-in tone for tuning by ear (DE-60)
- An optional strobe view for small drifts, next to the normal meter (DE-61)

### Note

- Shows the note being played or sung, with octave
- Holds the last steady note so you can look up after playing

### Chord

- Shows the chord after one strum
- Today: major, minor and 7th. The draft for phase 3 knows 21 types
- Goal: all common chords, in every position and inversion, on guitar and piano. Triads, power chords, sus, 6ths, 7ths, add9, 9ths, 11ths and 13ths, diminished and augmented
- Shows the bass note when it is not the root, for example C/G
- Some chords contain exactly the same notes. C6 and Am7 are both C, E, G, A. The app shows the most likely name and the other one next to it. For someone learning theory that is useful, not a fault
- When unsure, it shows nothing or a second guess. It never shows a wrong name with confidence.

### Always

- Works in current Safari, Chrome and Firefox, on phone and desktop
- The mic starts on the first tap anywhere, or by itself when the browser already allows it. It stays on between modes and comes back after a locked screen or a call. Only the mic button turns it off (DE-69)
- Clear message when the mic is blocked or missing
- Keeps the screen awake while the mic is on, where the browser allows it (DE-67)
- Opens from the home screen without a connection (DE-30)
- Works with a screen reader and with reduced motion
- Colour is never the only signal

## Targets

These are proposals. The first scored run on real recordings sets the baseline, then Dee confirms or changes them.

| What | Today | Target |
|---|---|---|
| Right note and octave, real recordings | Not measured | 99% |
| Tuning error, median | Not measured on a real guitar | Under 2 cents |
| "In tune" window | 5 cents either way | 3 cents either way |
| Right chord, when one is shown: major, minor, 7th | Not measured | 95% |
| Right chord, when one is shown: all other types | Not measured | 85%. Names with the same notes count as right if both are shown |
| Chords played that get an answer | Not measured | 85% |
| Delay from sound to screen | Not measured. The buffer bug alone adds about 90 ms | Under 150 ms |

On simulated strums the engine scored 97 to 98 percent. That does not match what Dee hears, so simulated scores do not count toward these targets.

## Privacy

Sound never leaves the device. On Vercel, the site counts visits with Vercel Analytics.

## Risks

- **All chords is a big ask.** More chord types means more ways to be wrong. They are added in groups, and a group ships only if the earlier ones do not get worse. Big jazz chords through a phone mic may never be reliable.
- **Piano is a different sound.** Wider range, longer ring, pedal. It needs its own recordings.
- **Phone mics are weak in the bass.** Low E and chord roots suffer. Real recordings from phones come first for this reason.

## Decided by Dee, 23 December 2026

1. Address: `devilsear.johnnydevils.com`
2. All chords, along the whole neck and on piano
3. Light mode first, dark goes to the backlog
4. A tool for Dee first, later for everyone learning theory by ear
5. From the research round: reference tone (DE-60) and strobe view (DE-61) are in. Intonation check, strumming all strings and the engine tests (DE-62 to DE-65) wait for phase 3
6. The screen stays awake while the mic is on (DE-67)
7. More tunings and adjustable A4 (DE-31, DE-32). Phase 3 is open. An engine change that recordings from Dee have not confirmed waits in a draft pull request. Dee let the whole phase 3 engine go live on 2 January 2027 before that
