# DE-18 Host the font ourselves

Read `CLAUDE.md` first. Opus has already put these files in `public/fonts/`, taken from the OFL licensed `@fontsource-variable` packages, version 5.3.1:

- `geist-latin-wght-normal.woff2`, `geist-latin-ext-wght-normal.woff2`
- `geist-mono-latin-wght-normal.woff2`, `geist-mono-latin-ext-wght-normal.woff2`
- `OFL-geist.txt`, `OFL-geist-mono.txt`

Do not download anything. Do not add packages. Do not touch `src/lib/audio-engine.ts` or anything under `src/components` or `src/hooks`. Do not commit or push. Do not run git commands that change anything. Never add, rename or delete `public/fonts/BadGringo.otf` if it exists.

## Files

- `src/styles.css`: only add the `@font-face` rules at the top
- `src/routes/__root.tsx`: only the `links` in `head`
- `README.md`: one short section

## What to build

1. In `src/styles.css`, four `@font-face` rules: family "Geist" and "Geist Mono", `font-weight: 100 900`, `font-style: normal`, `font-display: swap`, `src: url(/fonts/....woff2) format("woff2")`, with the same `unicode-range` as the Fontsource `index.css` uses for latin and latin-ext. Latin: `U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD`. Latin-ext: `U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF`.
2. In `src/routes/__root.tsx`, remove the two Google preconnects and the Google Fonts stylesheet. Add one `preload` for `/fonts/geist-latin-wght-normal.woff2` with `as: "font"`, `type: "font/woff2"`, `crossOrigin: "anonymous"`.
3. In `README.md`, under a "Fonts" heading: Geist and Geist Mono by Vercel, SIL Open Font License 1.1, files and licences in `public/fonts`. No other font is allowed in the repo.

## Done when

- `grep -rn "googleapis\|gstatic\|Oswald\|Barlow" src` finds nothing.
- In the browser network tab, the page loads Geist from `/fonts/` and nothing from Google.
- `bun run check` passes.

The share image (`public/og.png`) is redone by Opus separately. Do not touch it.
