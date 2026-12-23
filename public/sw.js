// Service worker for Devil's Ear. Plain script, no imports and no build step.
//
// The whole app offline is three things: the HTML of /, every hashed file
// that HTML names under /assets/, and a fixed list of fonts and icons. The
// one rule that matters is that cached HTML and its assets always match, so
// new HTML is stored only after every asset it names is safely in the cache.

// Raise the number when a file in STATIC changes. Those are served from the
// cache for good, so without a new name nobody would ever see the new file.
const CACHE = "devilsear-v1";

// Files whose names never change. The hashed /assets/ files are not listed
// here; they are discovered from the HTML itself, see assetPaths.
const STATIC = [
  "/fonts/geist-latin-wght-normal.woff2",
  "/fonts/geist-latin-ext-wght-normal.woff2",
  "/fonts/geist-mono-latin-wght-normal.woff2",
  "/fonts/geist-mono-latin-ext-wght-normal.woff2",
  "/favicon.ico",
  "/apple-touch-icon.png",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-512.png",
  "/manifest.webmanifest",
];

// The hashed js and css files an HTML string names, each once, in order of
// first appearance. Pure, so the test can check it without a browser.
function assetPaths(html) {
  // The lookahead stops a match inside a longer name, so index.js.map does
  // not count as the js file index.js.
  const matches = html.match(/\/assets\/[\w.-]+\.(?:js|css)(?![\w.-])/g) || [];
  return [...new Set(matches)];
}

// Store one complete version of the app from a fresh response for /.
// Anything that is not a clean HTML answer is ignored. Assets go into the
// cache first and the HTML goes in last, so a cached page never names a file
// that is missing. If any asset fails to fetch, this throws before the HTML
// is stored and the previous version stays untouched.
async function saveVersion(response) {
  const type = response.headers.get("content-type") || "";
  if (!response.ok || response.redirected || !type.includes("text/html")) {
    return;
  }

  const html = await response.text();
  const paths = assetPaths(html);
  const cache = await caches.open(CACHE);

  await Promise.all(
    paths.map(async (path) => {
      // A hashed file already in the cache is the same file, so only fetch
      // what is missing.
      if (await cache.match(path)) return;
      const asset = await fetch(path);
      if (!asset.ok) {
        throw new Error(`Asset ${path} answered ${asset.status}`);
      }
      await cache.put(path, asset);
    }),
  );

  // HTML last, with fresh headers so no stale encoding information rides
  // along with the decoded body.
  await cache.put(
    "/",
    new Response(html, {
      headers: { "content-type": "text/html; charset=utf-8" },
    }),
  );

  // Drop hashed files the new HTML no longer names.
  const named = new Set(paths);
  const stored = await cache.keys();
  await Promise.all(
    stored.map((request) => {
      const path = new URL(request.url).pathname;
      if (path.startsWith("/assets/") && !named.has(path)) {
        return cache.delete(request);
      }
    }),
  );
}

// Cache first, then network. This handler never writes to the cache:
// saveVersion stores the /assets/ files and install stores STATIC, so a
// cached file is always a complete file.
async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  return fetch(request);
}

// The page itself: network first, so a connection always wins. If the
// network fails or takes more than three seconds, the cached copy answers
// instead, which is what saves a rehearsal room with no signal. If there is
// no cached copy at all, keep waiting for the network rather than fail.
async function pageResponse(fromNetwork) {
  let timer = null;
  const slow = new Promise((resolve) => {
    timer = setTimeout(resolve, 3000);
  });

  const outcome = await Promise.race([
    fromNetwork.then(
      (response) => ({ response }),
      () => ({ failed: true }),
    ),
    slow.then(() => ({ slow: true })),
  ]);
  clearTimeout(timer);

  if (outcome.response) return outcome.response;

  // ignoreSearch, so /?source=home still matches the cached /.
  const cached = await caches.match("/", { ignoreSearch: true });
  if (cached) return cached;

  // No cached copy: the network is the only source, so wait for it. If it
  // already failed, this rejects and the browser shows its own error.
  return fromNetwork;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      // no-store, so install sees the version that is live right now and not
      // whatever an HTTP cache decided to keep.
      const response = await fetch("/", { cache: "no-store" });
      const type = response.headers.get("content-type") || "";
      if (!response.ok || response.redirected || !type.includes("text/html")) {
        throw new Error("Cannot install: / did not answer with clean HTML");
      }
      await saveVersion(response);
      const cache = await caches.open(CACHE);
      await cache.addAll(STATIC);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Caches from older versions of this worker are dead weight now that
      // this one is active.
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith("devilsear-") && name !== CACHE)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Vercel's own infrastructure paths must always reach the network.
  if (url.pathname.startsWith("/_vercel/")) return;

  if (request.mode === "navigate") {
    // Only the app page is handled here. Other navigations stay on the
    // network.
    if (url.pathname !== "/") return;

    const fromNetwork = fetch(request);
    // Register the save while the event is still active, so it also runs
    // when the cached fallback answered first and the network was slow.
    // Errors are swallowed on purpose: a failed save keeps the old version.
    event.waitUntil(fromNetwork.then((response) => saveVersion(response.clone())).catch(() => {}));
    event.respondWith(pageResponse(fromNetwork));
    return;
  }

  if (url.pathname.startsWith("/assets/") || STATIC.includes(url.pathname)) {
    event.respondWith(cacheFirst(request));
  }
});

// Export the pure helper for the Bun test. In the browser module is
// undefined, so a classic worker ignores this line.
if (typeof module !== "undefined") module.exports = { assetPaths };
