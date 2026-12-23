# DE-40 and DE-41 Upkeep

Do not touch `src/lib/audio-engine.ts`. Do not commit or push. Do not run `bun install`, `bun add` or `bun remove`, and do not edit `bun.lock` or the dependency lists in `package.json`: the local Bun rewrites the lockfile in an older format.

## DE-40 Remove unused code

1. Check with a search that nothing imports `src/hooks/use-mobile.tsx`, `src/lib/utils.ts` or reads `components.json`. If nothing does, delete those three files. If something does, leave it and say what.
2. Make a list of packages in `package.json` `dependencies` and `devDependencies` that no file in `src`, the config files in the root (`vite.config.*`, `eslint.config.*`, `tsconfig*.json`, `postcss*`, `prettier*`) or `scripts` imports or names. Check each one with a search. Write the list into a new file `docs/unused-packages.md`, one line per package with the search you ran. Do not remove them.

## DE-41 Clean up the first test

In `src/lib/audio-engine.test.ts`, the string name check has a leftover condition that does nothing. Find it, remove it, and keep the test checking the same thing. Do not change what any test expects.

## Done when

- `bun run check` passes.
- Report what you deleted, what you kept and why, and the line you changed in the test.
