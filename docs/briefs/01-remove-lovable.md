# 01 Remove Lovable

Goal: the app builds, runs and deploys with nothing from Lovable. It looks and behaves the same as before.

Before you start (Dee): disconnect GitHub inside the Lovable project. Pushes sync back until that is done.

## Tasks

1. `vite.config.ts`: replace `@lovable.dev/vite-tanstack-config` with an explicit Vite config. The old package supplied tsconfig paths and the `@` alias, Tailwind, TanStack Start, Nitro (build only) and the React plugin. Keep the server entry set to `server`. Check the installed versions' docs for plugin order. Target Vercel, not Cloudflare.
2. `package.json`: remove the Lovable package, rename the project to `devilsear`, add `"test": "bun test src"`. Regenerate `bun.lock`.
3. `bunfig.toml`: delete `minimumReleaseAgeExcludes` and its comment. Keep the 24 hour guard.
4. Delete `src/lib/lovable-error-reporting.ts` and its use in `src/routes/__root.tsx`. Keep the `console.error`.
5. Font: it loads from Lovable's servers through `/__l5e/`. Use `public/fonts/BadGringo.otf` instead, update `src/styles.css`, delete `src/assets/Bad_Gringo.otf.asset.json`. Dee's copy is at `~/Documents/Claude/Projects/Johnny Devils/public/fonts/BadGringo.otf`. Opus copies it in first.
6. Share image: `og:image` and `twitter:image` in `src/routes/__root.tsx` point at Lovable's storage. Save the image in `public/` and link to it with an absolute URL on the new domain. If the domain is not known yet, stop and say so.
7. Delete `.lovable/`. Replace `AGENTS.md` with one line that points to `CLAUDE.md`.

## Do not

Change the UI, the audio engine or the server error wrapper. Do not commit or push.

## Done when

- `git grep -iE "lovable|__l5e|gpt-engineer"` finds nothing outside `CLAUDE.md` and `docs/`
- tests, lint, types and build pass
- the page loads with the Bad Gringo font and no failed requests

## Open for Dee

- Hosting is assumed to be Vercel, because of an uncommitted `@vercel/analytics` line in the local `package.json`. Confirm it, and decide whether to keep that line.
- The untracked `package-lock.json` competes with `bun.lock`. Suggestion: drop it.
- Check that the Bad Gringo licence allows the font file in this repo.
