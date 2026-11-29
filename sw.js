// Be happy service worker
// Updates happen on their own: there is no version number to change.
//  - The page itself (index.html) and messages.json: always fetched fresh when online,
//    saved for offline use.
//  - Everything else (icons, logo...): shown instantly from storage, and refreshed
//    in the background, so the next visit has the newest file.
const CACHE_NAME = "behappy-cache";
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./messages.json",
  "./privacy.html",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/logo-header.png",
  "./icons/favicon-32.png",
  "./icons/favicon-64.png"
];

self.addEventListener("install", (event) => {
  // Save each file on its own: one missing file must not break the whole app
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(ASSETS.map((url) => cache.add(new Request(url, { cache: "reload" })).catch(() => {})))
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

function saveCopy(request, response) {
  // Only keep good responses from our own site
  if (response && response.ok && response.type === "basic") {
    const copy = response.clone();
    caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
  }
  return response;
}

// Network first, but don't keep the user waiting on a very slow connection
function networkFirst(request, fallbackUrl) {
  return new Promise((resolve) => {
    let done = false;
    const fromCache = () =>
      caches.match(request).then((cached) => cached || (fallbackUrl ? caches.match(fallbackUrl) : undefined));
    const timer = setTimeout(() => {
      fromCache().then((cached) => {
        if (cached && !done) { done = true; resolve(cached); }
      });
    }, 4000);
    fetch(request, { cache: "no-cache" })
      .then((response) => {
        saveCopy(request, response);
        if (!done) { done = true; clearTimeout(timer); resolve(response); }
      })
      .catch(() => {
        clearTimeout(timer);
        if (!done) {
          fromCache().then((cached) => {
            done = true;
            resolve(cached || new Response("", { status: 504, statusText: "Offline" }));
          });
        }
      });
  });
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, "./index.html"));
    return;
  }
  if (url.pathname.endsWith("/messages.json")) {
    event.respondWith(networkFirst(request));
    return;
  }

  // Everything else: show the saved copy now, fetch a fresh one in the background
  event.respondWith(
    caches.match(request).then((cached) => {
      const fresh = fetch(request, { cache: "no-cache" })
        .then((response) => saveCopy(request, response))
        .catch(() => cached);
      if (cached) {
        event.waitUntil(fresh.catch(() => {}));
        return cached;
      }
      return fresh;
    })
  );
});

// ---------- Notifications ----------
// Tapping a reminder opens the app (or brings it to the front if it is already open)
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ("focus" in c) return c.focus();
      }
      return self.clients.openWindow("./");
    })
  );
});

// Ready for a reminder server later: a push message shows a note,
// either the one sent with it or one picked from the saved messages.
self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    let body = "";
    try { body = (event.data && event.data.json().body) || ""; } catch {
      try { body = event.data ? event.data.text() : ""; } catch {}
    }
    if (!body) {
      try {
        const langRes = await caches.match("./__lang");
        const lang = langRes ? (await langRes.text()) === "en" ? "en" : "ckb" : "ckb";
        const res = await caches.match("./messages.json");
        const data = res ? await res.json() : null;
        const list = data && Array.isArray(data[lang]) ? data[lang] : [];
        if (list.length) body = list[Math.floor(Math.random() * list.length)].text;
      } catch {}
    }
    await self.registration.showNotification("Be happy", {
      body: body || "🌞",
      icon: "./icons/icon-192.png",
      badge: "./icons/favicon-64.png",
      data: { url: "./" }
    });
  })());
});
