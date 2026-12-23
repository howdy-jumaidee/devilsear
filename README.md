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

## Font

Headings use Bad Gringo. The file is not in this repo because its licence is not confirmed. Without it, headings fall back to Oswald. To see the real one locally, put the file at `public/fonts/BadGringo.otf`.

## Project docs

- [PRD](docs/PRD.md): what we are building and for whom
- [Roadmap](docs/ROADMAP.md): the order
- [Backlog](docs/BACKLOG.md): every task
- [CLAUDE.md](CLAUDE.md): how the agents work here
