// Wordmoor service worker: precaches the built game so offline battles work after one visit.
// Never caches API/WebSocket traffic (authoritative server data must always be live).
// v4 (2026-11-30): data files (manifest, walk / occlusion / object outlines) are fetched fresh when online - with
// cache-first they kept their old content across builds (same file names), so a fix to the town's occlusion did not
// reach a browser that had played before. Only build files with a content hash in the name stay cache-first.
const CACHE = "wordmoor-v4";
// Big pictures load on demand (art/lazy.ts) and are cached the first time they are shown; the meadow field is kept
// up front so an offline battle always has a background.
const SHELL = ["/", "/index.html", "/manifest.webmanifest", "/icon.svg", "/icon-192.png", "/icon-512.png", "/assets/manifest.json", "/assets/backgrounds/battle-meadow.webp"];

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    let files = [];
    try { files = (await (await fetch("/precache.json", { cache: "no-store" })).json()).files; } catch { /* dev server */ }
    await cache.addAll([...SHELL, ...files].filter((f, i, a) => a.indexOf(f) === i));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/") || url.pathname.startsWith("/matchmake/")) return;
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).catch(async () => (await caches.match("/index.html")) || Response.error()));
    return;
  }
  // hashed build files (index-AbC123.js) never change: cache first
  if (/-[A-Za-z0-9_-]{8,}\.(js|css)$/.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      })),
    );
    return;
  }
  // everything else (pictures, data files): the network first, the cache when offline
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(async () => (await caches.match(req)) || Response.error()),
  );
});
