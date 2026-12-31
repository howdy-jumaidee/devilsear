# Devil's Ear

A guitar tuner, note finder and chord finder that runs in your browser. By Johnny Devils.

Open it, allow the microphone, and play. Sound is analysed on your device. Nothing is recorded or uploaded.

**Live:** [devilsear.johnnydevils.com](https://devilsear.johnnydevils.com)

## Screens

| Tuner, in tune | Note | Chord |
|---|---|---|
| ![Tuner showing A2 in tune](docs/screenshots/tuner-in-tune-390.png) | ![Note screen showing D sharp 5](docs/screenshots/note-390.png) | ![Chord screen showing C major](docs/screenshots/chord-390.png) |

The first screen is the tuner on a phone, shown in the green "in tune" colour. In a wide browser window the note moves to the right and the meter to the left:

![Tuner in a wide browser window, A2 slightly flat](docs/screenshots/tuner-off-pitch-1280.png)

## How to use it

There are three modes, chosen with the switch at the bottom. The microphone starts on your first tap anywhere and stays on when you change mode. The round black button stops it, and starts it again.

- **Tuner.** Play one string. The dot on the meter moves left for flat and right for sharp. The note goes green when the string is within 5 cents of the target. Pick the tuning at the top: Standard, Half step down, Drop D, Drop C, DADGAD, Open D, Open G or Chromatic. The same menu sets A4, from 430 to 450 Hz, for playing with a piano or a record that is not at 440. Each tuning shows its strings below the meter, and the string being tuned is lit.
- **Note.** Play one note. The app shows its name, octave and frequency, and keeps the last four notes you played below. Use it to find the note of a melody, a bass line or a single key on a piano.
- **Chord.** Strum a chord. When the app is sure, it shows the name and each note of the chord. When it is not sure, it says so instead of guessing.

Tap a string below the meter to hear how it should sound. The tuner stops listening for about a second meanwhile, so it doesn't mistake its own tone for your guitar.

### On your phone

Add the app to your home screen: Share, then Add to Home Screen on an iPhone, or Install app in the Chrome menu on Android. Open it once with a connection. After that it also starts without one, in a rehearsal room or a basement.

The screen stays on while the microphone is on, so a phone on a music stand doesn't go dark. Stop the microphone and the phone sleeps as usual. In a browser without support for this, everything else works the same.

The microphone only works on `localhost` or over https. Your browser asks for permission the first time.

## How it works

- **Pitch.** The app reads the sound from the microphone in the browser with the Web Audio API. It finds the pitch with autocorrelation, a method that compares the signal with a shifted copy of itself to find the repeat length. A clarity check throws away noise and silence.
- **Chords.** The app measures the energy of each of the twelve notes (a chroma) and matches it against chord shapes. It knows major, minor, 7, power, sus2, sus4, 6, maj7, m7, dim, aug and add9. A confidence score decides whether a name is shown.
- **Held notes.** The note screen waits about 100 ms before it accepts a note, so a passing wobble does not count. A short slide between two notes follows the note being held, not the one it passed.
- **Screen.** The meter and the note are updated straight from the sound, without redrawing the whole page for every frame, so the needle stays smooth on a phone.
- **Offline.** A small service worker (`public/sw.js`) saves the page and every file it needs. With a connection you always get the newest version.

The sound engine lives in `src/lib/audio-engine.ts`. The listener that connects it to the screen is in `src/hooks/use-listener.ts`.

### What it can't do yet

- The chord engine knows twelve chord types. Others, like 9 and m7b5, can get a wrong name, and it does not show bass notes or inversions.
- It is tuned on recordings of guitar and piano. Other instruments and very quiet or noisy rooms may give wrong answers.
- It works in a range of about 40 to 2000 Hz for now, which covers guitar and most of the piano but not the very bottom or top keys.
- The engine is still being measured against recordings. See [the backlog](docs/BACKLOG.md), phase 3.

## Run it

You need [Bun](https://bun.sh).

```bash
bun install
bun run dev
```

| Command | What it does |
|---|---|
| `bun run dev` | Starts the app locally |
| `bun run check` | Lint, types, tests and build. Run it before every commit |
| `bun run format` | Formats the code |

## Deploy

The build targets Vercel when it runs there. Set `SITE_URL` if the share image should use a custom domain. Without it, Vercel's production domain is used.

## Fonts

Geist and Geist Mono by Vercel, licensed under the SIL Open Font License 1.1. The woff2 files and the licence texts live in `public/fonts`, and the faces are declared in `src/styles.css`. No other font is allowed in this repo.

## Licence

The code is open source under the [MIT License](LICENSE), copyright Johnny Devils. You may use, change and share it, as long as the licence notice comes along.

The licence covers the code only. The Johnny Devils name and the horseshoe logo are not part of it (see [NOTICE](NOTICE)) and may not be used without permission. The Geist fonts keep their own SIL Open Font License.

## Project docs

- [PRD](docs/PRD.md): what we are building and for whom
- [Roadmap](docs/ROADMAP.md): the order
- [Backlog](docs/BACKLOG.md): every task
- [CLAUDE.md](CLAUDE.md): how the agents work here
