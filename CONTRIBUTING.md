# Contributing to Devil's Ear

Thanks for wanting to help. Devil's Ear is a tuner, note finder and chord finder that runs in the browser. Most of the hard and interesting work is in the sound engine, and help there is very welcome.

## Before you start

- Look at the [backlog](docs/BACKLOG.md). Every task has an ID like DE-24. Issues labelled `good first issue` are a good place to begin.
- For anything bigger than a small fix, open an issue first so we can agree on the approach.
- Read [how the sound engine works](docs/ENGINE.md) before you change it.

## Set up

You need [Bun](https://bun.sh).

```bash
git clone https://github.com/howdy-jumaidee/devilsear.git
cd devilsear
bun install
bun run dev
```

Open the address it prints. The microphone only works on `localhost` or over https.

## Make a change

1. Make a branch from `main`, for example `fix/held-note` or `engine/de-24-sus-chords`.
2. Keep the change to one thing. Put the backlog ID in the commit message if there is one.
3. Run `bun run check`. It runs lint, types, tests and the build, and it must pass.
4. Open the app and try what you changed, on a phone too if it touches the screen.
5. Open a pull request. The template asks what changed, why and how you checked it.

## Rules

- **Audio stays in the browser.** Nothing may upload, record to a server or send sound anywhere. Pull requests that do will not be merged.
- **Engine changes need a score.** A change to how notes or chords are detected must show a score before and after, measured on real recordings, not test tones alone. The scoring script and the open test recordings are being built (DE-20, DE-21, DE-54). Until they exist, attach the recordings you tested with, or describe them, and say what was right and wrong before and after.
- **Fonts.** Only open licence fonts (SIL OFL) from Google Fonts. No other font files.
- **Writing.** Plain English on screen and in docs. No emoji in the app. Short words over long ones.
- **Accessibility.** Text must keep at least 4.5:1 contrast, everything must work with a keyboard, and colour must never be the only signal.

## Where things are

| Path | What it is |
|---|---|
| `src/lib/audio-engine.ts` | Microphone and pitch detection |
| `src/lib/chord-features.ts`, `src/lib/chord-model.ts` | Chord detection |
| `scripts/chord-model` | Trains the chord model |
| `src/hooks/use-listener.ts` | Connects the engine to the screen, holds notes |
| `src/routes/index.tsx` | The page |
| `src/components/` | The pieces of the screen |
| `src/styles.css` | Colours, type and layout tokens |
| `docs/` | Product, roadmap, backlog and task briefs |

## Questions

Open an issue with the Idea template, or start a discussion on an existing issue. Please follow the [code of conduct](CODE_OF_CONDUCT.md).
