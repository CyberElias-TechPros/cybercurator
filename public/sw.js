/* APK Vault service worker — hand-rolled (no Workbox dependency).
 *
 * Strategies:
 * - Navigations: network-first, falling back to the cached page, then
 *   /offline.html. Successful navigations are cached (bounded).
 * - Static assets (/_next/static, fonts, icons): stale-while-revalidate.
 * - Images (incl. /media/): stale-while-revalidate, bounded cache.
 * - /api/* and /admin/* are NEVER intercepted (auth + mutations).
 * Bump VERSION to invalidate every cache on deploy.
 */
const VERSION = "apkvault-v1";
const STATIC_CACHE = `${VERSION}-static`;
const IMAGE_CACHE = `${VERSION}-images`;
const PAGE_CACHE = `${VERSION}-pages`;
const OFFLINE_URL = "/offline.html";
const MAX_PAGES = 30;
const MAX_IMAGES = 80;
const MAX_STATIC = 200;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(PAGE_CACHE);
      await cache.add(OFFLINE_URL).catch(() => {});
      // Precache the home shell so an installed PWA launches offline even
      // before its first controlled navigation. Network-first still wins
      // whenever the device is online.
      await cache.add("/").catch(() => {});
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

async function trimCache(cache, maxEntries) {
  const keys = await cache.keys();
  if (keys.length > maxEntries) {
    await Promise.all(
      keys.slice(0, keys.length - maxEntries).map((k) => cache.delete(k))
    );
  }
}

async function staleWhileRevalidate(request, cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) {
    fetch(request)
      .then((res) => {
        if (res.ok) {
          cache.put(request, res.clone());
          trimCache(cache, maxEntries);
        }
      })
      .catch(() => {});
    return cached;
  }
  const res = await fetch(request);
  if (res.ok) {
    cache.put(request, res.clone());
    trimCache(cache, maxEntries);
  }
  return res;
}

async function networkFirst(request) {
  const cache = await caches.open(PAGE_CACHE);
  try {
    const res = await fetch(request);
    if (res.ok) {
      cache.put(request, res.clone());
      trimCache(cache, MAX_PAGES);
    }
    return res;
  } catch {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    const offline = await cache.match(OFFLINE_URL);
    if (offline) return offline;
    throw new Error("offline and no cache");
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/admin")) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request));
    return;
  }
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(staleWhileRevalidate(request, STATIC_CACHE, MAX_STATIC));
    return;
  }
  if (
    request.destination === "image" ||
    url.pathname.startsWith("/media/") ||
    /\.(png|jpe?g|webp|gif|svg|ico)$/i.test(url.pathname)
  ) {
    event.respondWith(staleWhileRevalidate(request, IMAGE_CACHE, MAX_IMAGES));
    return;
  }
  event.respondWith(staleWhileRevalidate(request, STATIC_CACHE, MAX_STATIC));
});
