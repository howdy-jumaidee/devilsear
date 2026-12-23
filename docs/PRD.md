# PRD: Devil's Ear

Version 0.1, 23 December 2026. Owner: Dee. Status: draft. Lines marked (assumption) need a yes from Dee.

## Problem

You are holding a guitar and want to know one thing: is this string in tune, what note is this, or what chord is this. Devil's Ear should answer at a glance.

Today it does not do that well enough. Dee gets wrong single notes and wrong chords, chords most of all. The interface looks dated and gets in the way.

## Who it is for

1. Dee and the rest of Johnny Devils, at rehearsal and before a gig (assumption)
2. Guitarists who find it through the band (assumption)

The typical moment: phone on a music stand or an amp, both hands on the guitar, a metre away, some noise in the room.

## Goals

1. The note and chord shown are right. If the app is unsure, it says so.
2. The answer can be read from a metre away.
3. It feels like a quiet, expensive instrument. Reference: Apple, Legora.
4. The project runs without Lovable.
5. It is open source under MIT, so others can help improve it, above all the sound engine.

## Not now

- Accounts, saved history, cloud sync
- Recording or uploading sound
- Native iOS or Android app
- Songs, tabs, lessons, metronome
- Other instruments, beyond what chromatic mode already covers

## What it does

### Tuner

- Presets: Standard, Drop D, Open G, Chromatic
- Shows the note, how far off it is and in which direction
- Shows which string it thinks you are playing
- Goes quiet when there is no clear note

### Note

- Shows the note being played or sung, with octave
- Holds the last steady note so you can look up after playing

### Chord

- Shows the chord after one strum
- Today: major, minor and 7th
- Next: sus2, sus4, maj7, m7 and power chords (assumption, Dee sets the list)
- When unsure, it shows nothing or a second guess. It never shows a wrong name with confidence.

### Always

- Works in current Safari, Chrome and Firefox, on phone and desktop
- Clear message when the mic is blocked or missing
- Works with a screen reader and with reduced motion
- Colour is never the only signal

## Targets

These are proposals. The first scored run on real recordings sets the baseline, then Dee confirms or changes them.

| What | Today | Target |
|---|---|---|
| Right note and octave, real recordings | Not measured | 99% |
| Tuning error, median | Not measured on a real guitar | Under 2 cents |
| "In tune" window | 5 cents either way | 3 cents either way |
| Right chord, when one is shown | Not measured | 95% |
| Strums that get an answer | Not measured | 85% |
| Delay from sound to screen | Not measured. The buffer bug alone adds about 90 ms | Under 150 ms |

On simulated strums the engine scored 97 to 98 percent. That does not match what Dee hears, so simulated scores do not count toward these targets.

## Privacy

Sound never leaves the device. On Vercel, the site counts visits with Vercel Analytics.

## Risks

- **Phone mics are weak in the bass.** Low E and chord roots suffer. Real recordings from phones come first for this reason.
- **Font licence.** Bad Gringo is free for personal use only. A commercial licence is sold by the designer. The wordmark depends on it.
- **Two live versions.** The old one stays on devilsear.lovable.app until the new host is live.

## Open questions

1. Which domain?
2. Which chord types matter most to you?
3. Light, dark or both?
4. Is this a tool for the band, or something to promote in its own right?
