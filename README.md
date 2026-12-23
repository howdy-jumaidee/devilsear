# Devil's Ear

A guitar tuner, note finder and chord finder that runs in the browser. By Johnny Devils.

Sound is analysed on your device. Nothing is recorded or uploaded.

## Run it

You need [Bun](https://bun.sh).

```bash
bun install
bun run dev
```

The microphone only works on `localhost` or over https.

| Command | What it does |
|---|---|
| `bun run dev` | Starts the app locally |
| `bun run check` | Lint, types, tests and build. Run it before every commit |
| `bun run format` | Formats the code |

## Deploy

The build targets Vercel when it runs there. Set `SITE_URL` if the share image should use a custom domain. Without it, Vercel's production domain is used.

## Fonts

Geist and Geist Mono by Vercel, licensed under the SIL Open Font License 1.1. The woff2 files and the licence texts live in `public/fonts`, and the faces are declared in `src/styles.css`. No other font is allowed in this repo.

## Project docs

- [PRD](docs/PRD.md): what we are building and for whom
- [Roadmap](docs/ROADMAP.md): the order
- [Backlog](docs/BACKLOG.md): every task
- [CLAUDE.md](CLAUDE.md): how the agents work here
