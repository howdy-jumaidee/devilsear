# DE-30 Install and offline

Devil's Ear opens from the home screen without a connection. The place it matters is a rehearsal room with no signal.

Work only in `public/manifest.webmanifest` (new), `public/sw.js` (new), `src/lib/register-sw.ts` (new), `src/lib/sw.test.ts` (new), `src/routes/__root.tsx` and, only if lint needs it, `eslint.config.js`. Add no packages. Never run `bun install`. Do not commit or push. Do not touch `src/lib/audio-engine.ts`, `src/hooks` or `src/components`. The icons are made by someone else.

## Manifest

`name` and `short_name` "Devil's Ear", the description from `__root.tsx`, `id`, `start_url` and `scope` all `/`, `display` `standalone`, `background_color` and `theme_color` `#c9cacd` (the top of the grey gradient), `lang` `en`. Icons: `/icon-192.png` (192x192), `/icon-512.png` (512x512), both `purpose` `any`, and `/icon-maskable-512.png` (512x512) with `purpose` `maskable`.

In `__root.tsx`: a manifest link, a `theme-color` meta with `#c9cacd`, an `apple-mobile-web-app-title` meta with "Devil's Ear".

## Service worker, `public/sw.js`

Plain JavaScript, no imports, no build step. The server renders the page, and that HTML names every hashed file in `/assets/`. So a complete version of the app is: the HTML of `/`, every `/assets/...` path in it, and a fixed list of fonts and icons.

The rule that matters most: **the cached HTML and its assets must always match.** Never store new HTML before all of its assets are stored.

1. One cache, `devilsear-v1`. A fixed list `STATIC`: the four Geist woff2 files in `public/fonts`, `/favicon.ico`, `/apple-touch-icon.png`, the three icons and the manifest.
2. `assetPaths(html)`: a pure function that returns the unique `/assets/....js` and `.css` paths in an HTML string.
3. `saveVersion(response)`: takes a fresh response for `/`. If it is not ok, was redirected, or is not `text/html`, do nothing. Otherwise read the text, fetch and store every asset path that is not in the cache yet, and throw if any of them fails. Only then store the HTML under `/`. Then delete cached `/assets/` entries that the new HTML does not name.
4. `install`: fetch `/` with `cache: "no-store"`, throw if it is not a clean HTML response, `saveVersion`, store `STATIC`, then `skipWaiting()`.
5. `activate`: delete other caches whose name starts with `devilsear-`, then `clients.claim()`.
6. `fetch`: only same origin GET. Anything else is left alone (no `respondWith`), and so is every path that starts with `/_vercel/`.
   - Navigation to `/`: network first. If the network fails or takes over 3 seconds, answer with the cached `/`. If there is no cached copy, keep waiting for the network. When the network answers, return it right away and run `saveVersion` on a clone inside `event.waitUntil`, with errors swallowed so a failed save keeps the old version. A slow network answer that arrives after the fallback is still saved.
   - Navigation to other paths: leave alone.
   - `/assets/...`: cache first, then network. Do not store here, `saveVersion` does that.
   - Paths in `STATIC`: cache first, then network.

At the end of the file, export the pure function for the test without breaking a classic worker: `if (typeof module !== "undefined") module.exports = { assetPaths };`

## Registration, `src/lib/register-sw.ts`

`registerServiceWorker()`: returns at once unless `import.meta.env.PROD` and `"serviceWorker" in navigator`. Registers `/sw.js` after the window `load` event (or at once if the page has already loaded). Swallows errors: Vercel previews sit behind a login and will refuse the file. Call it once from an effect in `RootComponent`.

## Test

`src/lib/sw.test.ts` with Bun: `assetPaths` finds each path once in HTML with duplicates, takes both js and css, ignores other paths, and returns an empty list for HTML without assets. The service worker calls `self.addEventListener` at the top level, so stub what the import needs.

## Style

Comments explain why, in plain English. No dashes in prose, no emoji.

## Done when

- `bun run check` passes.
- Report what you changed and anything you were unsure about.
