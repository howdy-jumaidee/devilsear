# Devil's Ear

Browser tuner, note finder and chord finder by Johnny Devils. TanStack Start, React 19, Tailwind 4, Vite 8. Bun is the package manager.

Key files: `src/lib/audio-engine.ts` (pitch and chord detection), `src/routes/index.tsx` (the whole UI), `src/styles.css` (tokens).

## Who does what

Opus (you) plans, writes the brief, reviews, runs the checks and commits. Delegate the building.

| Work | Agent |
|---|---|
| Hard: audio engine, scoring script, live meter, anything touching several files with real logic | Gemini 4 Neon through `agy` |
| Simple: removals, config, static components, copy, styling from a settled spec | Mistral 5 Flash through `vibe` |

Run from the repo root:

```bash
agy -p "$(cat docs/briefs/NAME.md)" --model gemini-4-neon-high --print-timeout 20m
vibe --trust --prompt "$(cat docs/briefs/NAME.md)" --max-turns 60 --max-price 2
```

`agy models` lists Neon only with the effort in the name (`gemini-4-neon-high`, `-xhigh`, and so on). The bare `gemini-4-neon` also runs, but the output never says which model answered, so use the listed id. `active_model` in `~/.vibe/config.toml` is `mistral-5-0-flash`. Without `--trust`, vibe ignores `AGENTS.md` and so never reaches these rules. Checked 23 Dec 2026.

Local Bun is 1.3.14, older than the one that wrote `bun.lock`. `bun install` rewrites the lockfile to an older format. Do not commit that change. Never pass `--dangerously-skip-permissions`. `agy` can exit 0 after skipping an action it had no approval for, so read stderr.

## Loop for every task

1. Start from a clean working tree on a task branch. Ask Dee about uncommitted changes that you did not make.
2. Hand over one brief. One agent per working tree. Tasks that touch different files run in parallel, each on its own branch from the integration branch, in its own worktree under `../devilsear-wt/<task>`. Link `node_modules` from the main folder instead of running `bun install` there. Opus merges each branch back into the integration branch after review, one at a time, and runs the checks after every merge.
3. Read the whole diff. Agents must not commit or push.
4. Run `bun run check` (lint, types, tests, build). Open the app for any visual change.
5. If it fails, send the failure back once. If it fails again, move the task from Mistral to Neon, or fix it yourself.
6. Commit with a message that says what changed. Never commit to `main` directly: always a branch and a pull request. Opus merges its own pull requests once the diff is reviewed, `bun run check` passes and CI and the Vercel preview pass, then checks the live site. Dee does not need to be asked (Dee, 23 Dec 2026).

## Rules

- Detection changes need a measured score before and after, on real recordings. An opinion is not a score.
- UI work does not touch `src/lib/audio-engine.ts`.
- Audio stays in the browser. No uploads.
- Copy: no dashes in prose, no emoji.
- Dee thinks out loud first. Take the problem apart with her before building.

## Where things are

- `docs/PRD.md`: what and why. Do not build what it does not cover without asking Dee.
- `docs/ROADMAP.md`: the order. Phase 3 (engine) is open since 23 Dec 2026. An engine change not yet confirmed on Dee's recordings stays in a draft pull request. Dee made one exception: the phase 3 engine (#35) went live on 2 Jan 2027, still unconfirmed.
- `docs/BACKLOG.md`: every task with an ID. Put the ID in the commit message. Move finished tasks to Done in the same commit.
- `docs/briefs/`: one file per task handed to an agent.

Fonts: open licence only (OFL), from Google Fonts. Never commit any other font. The repo is public.
