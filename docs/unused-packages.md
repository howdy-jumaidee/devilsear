# Unused packages (DE-40)

Packages in `package.json` that no file in `src`, the root config files
(`vite.config.ts`, `eslint.config.js`, `tsconfig.json`, `.prettierrc`,
`bunfig.toml`) or a `scripts` directory (none exists) imports or names.
Each line lists the search that was run. Nothing here has been removed.

## Unused, nothing references them

- `@tanstack/router-plugin` (dependency): `grep -rn "router-plugin" src vite.config.ts eslint.config.js tsconfig.json` returns nothing. Repo-wide grep (excluding `node_modules`, `.git`, `bun.lock`) only matches `package.json` itself. `@tanstack/react-start` pulls it in transitively, so the direct listing is redundant.
- `clsx` (dependency): `grep -rn "clsx" src vite.config.ts eslint.config.js tsconfig.json` returns nothing. It was only imported by `src/lib/utils.ts`, which DE-40 deleted because nothing imported it.
- `tailwind-merge` (dependency): `grep -rn "tailwind-merge" src vite.config.ts eslint.config.js tsconfig.json` returns nothing. Same story as `clsx`, also only used by the deleted `src/lib/utils.ts`.
- `zod` (dependency): `grep -rn "zod" src vite.config.ts eslint.config.js tsconfig.json .prettierrc bunfig.toml` returns nothing. Repo-wide grep only matches `package.json` and `docs/BACKLOG.md`.

## Named nowhere, but load-bearing, do not remove without testing

These also fail the "no file imports or names them" test, but removing them
breaks the build or lint. Listed so nobody removes them by mistake.

- `eslint-config-prettier` (devDependency): `grep -rn "eslint-config-prettier" src vite.config.ts eslint.config.js tsconfig.json` returns nothing, but `eslint.config.js` imports `eslint-plugin-prettier/recommended`, and that module does `require('eslint-config-prettier')` (verified in `node_modules/eslint-plugin-prettier/recommended.js`).
- `@types/node` (devDependency): `grep -rn "@types/node" src vite.config.ts eslint.config.js tsconfig.json` returns nothing, but `vite.config.ts` uses `process.env` and vite's own types start with `/// <reference types="node" />` (verified in `node_modules/vite/dist/node/index.d.ts`), which pulls in the node globals.
- `@types/react` (devDependency): `grep -rn "@types/react" src vite.config.ts eslint.config.js tsconfig.json` returns nothing, but TypeScript resolves it automatically as the types for every `import ... from "react"` in `src`. Removing it breaks `bun run typecheck`.
- `@types/react-dom` (devDependency): `grep -rn "@types/react-dom" src vite.config.ts eslint.config.js tsconfig.json` returns nothing, and no file in `src` imports `react-dom` either (`grep -rn "react-dom" src` only matches the `dedupe` array in `vite.config.ts`). Possibly removable, but unverified since removal was not allowed in this task. Test with `bun run typecheck` before removing.
