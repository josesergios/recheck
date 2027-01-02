/**
 * CheckSync — Service Worker (PWA 100% Offline)
 * - Stale-While-Revalidate para assets estáticos locais
 * - Network-First com fallback para index.html na navegação
 */

const CACHE_NAME = "checksync-static-v19";

const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./manifest.json",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png"
];

const OPTIONAL_ASSETS = [
  "./firebase-applet-config.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(async (cache) => {
        await Promise.all(
          STATIC_ASSETS.map(async (url) => {
            const resp = await fetch(new Request(url, { cache: "reload" }));
            if (!resp.ok) throw new Error(`Failed to cache ${url}: ${resp.status}`);
            await cache.put(url, resp);
          })
        );
        await Promise.allSettled(
          OPTIONAL_ASSETS.map(async (url) => {
            const resp = await fetch(new Request(url, { cache: "reload" }));
            if (resp.ok) await cache.put(url, resp);
          })
        );
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((oldKey) => caches.delete(oldKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  // Ignora métodos diferentes de GET (POST/PUT/DELETE do Firestore etc.)
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Nunca intercepta origens externas (Firebase Firestore, gstatic, Google Fonts, etc.)
  if (url.origin !== self.location.origin) {
    return;
  }

  // Navegação (ex.: ./ ou ./?id=CODIGO): Network-First com fallback para index.html
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.ok) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put("./index.html", copy));
          }
          return networkResponse;
        })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }

  // Assets estáticos locais: Stale-While-Revalidate (instantâneo + atualiza em segundo plano)
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(request).then((cachedResponse) => {
        const networkFetch = fetch(request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.ok && networkResponse.type === "basic") {
              cache.put(request, networkResponse.clone());
            }
            return networkResponse;
          })
          .catch(() => cachedResponse);

        return cachedResponse || networkFetch;
      })
    )
  );
});
