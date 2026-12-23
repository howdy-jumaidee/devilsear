# 01 Remove Lovable

Goal: the app builds, runs and deploys with nothing from Lovable. It looks and behaves the same as before.

Status: done 23 December 2026, by Claude in chat and not by Mistral.

## What changed

- Own Vite config: Tailwind, TanStack Start, Nitro, React. Vercel output on Vercel, plain Node elsewhere.
- Lovable package, error reporter, `.lovable/` and asset file removed. Lockfile rebuilt, so package versions moved within their allowed ranges.
- New share image at `public/og.png`. The old one could not be downloaded from Lovable's storage.
- Bad Gringo loads from `public/fonts/`, but the file is kept out of git (DE-03).
- `bun run check` runs lint, types, tests and build. GitHub runs it on every pull request.

## Left for Dee

DE-01 to DE-04 in `docs/BACKLOG.md`.
