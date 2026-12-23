import { beforeAll, describe, expect, test } from "bun:test";

// sw.js is a classic worker script: it calls self.addEventListener at the top
// level, so self has to exist before the file is imported. Bun reads the
// module.exports line at the bottom of the file and offers assetPaths as a
// named export of the import.
Object.assign(globalThis, { self: { addEventListener: () => {} } });

let assetPaths: (html: string) => string[];

beforeAll(async () => {
  const sw = (await import("../../public/sw.js")) as {
    assetPaths: (html: string) => string[];
  };
  assetPaths = sw.assetPaths;
});

describe("assetPaths", () => {
  test("finds each path once when the HTML names it several times", () => {
    const html = `
      <script type="module" src="/assets/index-B92s.js"></script>
      <link rel="stylesheet" href="/assets/index-Cj2A.css" />
      <script type="module" src="/assets/index-B92s.js"></script>
      <link rel="stylesheet" href="/assets/index-Cj2A.css" />
    `;
    expect(assetPaths(html)).toEqual(["/assets/index-B92s.js", "/assets/index-Cj2A.css"]);
  });

  test("takes both js and css", () => {
    const html =
      '<script type="module" src="/assets/app-D4k9.js"></script>' +
      '<link rel="stylesheet" href="/assets/app-D4k9.css" />';
    expect(assetPaths(html)).toEqual(["/assets/app-D4k9.js", "/assets/app-D4k9.css"]);
  });

  test("ignores paths that are not hashed js or css assets", () => {
    const html = `
      <a href="/about">About</a>
      <img src="/og.png" />
      <link rel="manifest" href="/manifest.webmanifest" />
      <script src="/assets/index-B92s.js.map"></script>
      <link rel="preload" href="/fonts/geist-latin-wght-normal.woff2" as="font" />
    `;
    expect(assetPaths(html)).toEqual([]);
  });

  test("returns an empty list for HTML without assets", () => {
    expect(assetPaths("<html><body><h1>Devil's Ear</h1></body></html>")).toEqual([]);
    expect(assetPaths("")).toEqual([]);
  });
});
