// When you change any file, bump this version so users get the new files.
const CACHE_NAME = "behappy-v19";
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./messages.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/logo-header.png",
  "./icons/favicon-32.png",
  "./icons/favicon-64.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

function putInCache(request, response) {
  // Only cache good responses from our own site
  if (response && response.ok && response.type === "basic") {
    const copy = response.clone();
    caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Pages and the messages list: network first, so updates show up right away;
  // use the cache when offline
  if (request.mode === "navigate" || url.pathname.endsWith("/messages.json")) {
    event.respondWith(
      fetch(request)
        .then((response) => putInCache(request, response))
        .catch(() =>
          caches.match(request).then((cached) => cached || caches.match("./index.html"))
        )
    );
    return;
  }

  // Other files: cache first, then network
  event.respondWith(
    caches.match(request).then(
      (cached) => cached || fetch(request).then((response) => putInCache(request, response))
    )
  );
});
