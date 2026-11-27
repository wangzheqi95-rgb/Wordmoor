// Wordmoor service worker: precaches the built game so offline battles work after one visit.
// Never caches API/WebSocket traffic (authoritative server data must always be live).
const CACHE = "wordmoor-v3";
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
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    })),
  );
});
