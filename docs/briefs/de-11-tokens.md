# DE-11 Tokens

Read `CLAUDE.md` and `docs/briefs/03-ui.md` first. This task changes design tokens only. Do not redesign any screen, that comes in DE-13 to DE-16.

Do not touch `src/lib/audio-engine.ts`. Do not add packages. Do not commit or push. Do not run git commands that change anything.

## Files

- `src/styles.css`
- `src/routes/index.tsx` (class names only)
- `src/routes/__root.tsx` (class names only)

## 1. New tokens in `src/styles.css`

Replace the brand palette, the legacy aliases and the shadcn variables with these. Define each in `:root` and expose it in `@theme inline` as a Tailwind colour so `text-ink`, `bg-glass` and so on work.

| Token | Value |
|---|---|
| `--ink` | `#111113` |
| `--quiet` | `#636369` |
| `--soft` | `#8b8b91` |
| `--red` | `#da4143` |
| `--red-text` | `#b92f32` |
| `--hair` | `rgba(17, 17, 19, 0.08)` |
| `--glass` | `rgba(255, 255, 255, 0.52)` |
| `--glass-solid` | `#f7f7f8` |
| `--edge` | `rgba(255, 255, 255, 0.85)` |
| `--bg-top` | `#c9cacd` |
| `--bg-mid` | `#e9eaec` |
| `--bg-low` | `#f4f4f5` |
| `--warm-top` | `#e3c9c9` |
| `--warm-mid` | `#f1e4e3` |
| `--warm-low` | `#f7f3f3` |

Also add:

- `--shadow-card: 0 1px 2px rgba(17, 17, 19, 0.04), 0 18px 40px rgba(17, 17, 19, 0.07);` exposed as Tailwind `shadow-card`
- `--ease-out: cubic-bezier(0.2, 0, 0, 1);`
- `--radius-card: 26px;` exposed as Tailwind `rounded-card`
- `--font-sans: "Geist", -apple-system, BlinkMacSystemFont, system-ui, sans-serif;`
- `--font-mono: "Geist Mono", ui-monospace, SFMono-Regular, Menlo, monospace;`

Keep `--background` and `--foreground` only if a component still uses `bg-background` or `text-foreground`, and point them at the new values (`--bg-low` and `--ink`).

## 2. Remove

- The film grain `body::before` block
- `--brand-*`, `--paper`, `--ink` as an alias of brand black (the new `--ink` replaces it), `--accent-amber`, `--accent-rust`, `--muted-ink`, `--amber-hot`, and their `--color-*` theme entries
- `--font-display`, `--font-serif`, `--font-mono-vintage`
- The `font-vintage`, `rule-worn` and `glow-amber` utilities, and the `needle-glow` keyframes
- Unused shadcn variables: `--card*`, `--popover*`, `--primary*`, `--secondary*`, `--muted*`, `--accent*`, `--destructive*`, `--border`, `--input`, `--ring`, `--chart-*`, `--sidebar*`, after their usages are mapped below

## 3. Body

`html, body` uses `font-family: var(--font-sans)`, colour `var(--ink)`, and the background gradient `linear-gradient(180deg, var(--bg-top), var(--bg-mid) 38%, var(--bg-low))`, fixed to the viewport. Headings use `--font-sans` at weight 400, no 700. Focus ring: `2px solid var(--ink)`. Selection: background `var(--ink)`, text white.

Keep the reduced motion block.

## 4. Map the old classes

Replace every use in `index.tsx` and `__root.tsx`. Opacity modifiers stay (`/40` stays `/40`).

| Old | New |
|---|---|
| `muted-ink`, `muted-foreground` | `quiet` |
| `accent-amber`, `amber-hot`, `primary` | `red` |
| `accent-rust` | `red-text` |
| `ink`, `foreground` | `ink` |
| `card` | `glass` |
| `primary-foreground` | `white` |
| `font-display`, `font-vintage`, `font-serif` | `font-sans` |
| `border-input`, `bg-background` | `border-hair`, `bg-glass` |
| `hover:bg-accent` | `hover:bg-glass` |

In `index.tsx`, SVG text with `fontFamily="Barlow"` gets `fontFamily="Geist"`.

Do not remove the Google Fonts links in `__root.tsx`. That is DE-18.

## Done when

- `grep -rnE "#[0-9a-fA-F]{3,8}\b|rgba?\(|oklch\(" src/routes src/components` finds no raw colours outside SVG `fill`/`stroke` values that DE-13 will replace. List any you leave, with the line, in your final message.
- `grep -rnE "muted-ink|accent-amber|accent-rust|amber-hot|brand-|font-vintage|font-display|paper" src` finds nothing.
- `bun run check` passes.

End with a short list of what you changed and anything you were not sure about.
