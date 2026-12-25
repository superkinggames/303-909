const CACHE = "acid-303-909-v1";
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./css/styles.css",
  "./js/constants.js",
  "./js/patterns.js",
  "./js/state.js",
  "./js/audio-engine.js",
  "./js/synths.js",
  "./js/sequencer.js",
  "./js/lfo.js",
  "./js/midi.js",
  "./js/ui.js",
  "./js/main.js"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  e.respondWith(
    caches.match(e.request).then(
      (cached) => cached || fetch(e.request).catch(() => caches.match("./index.html"))
    )
  );
});