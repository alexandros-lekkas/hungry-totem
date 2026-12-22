// Keeps a copy of the game so Practice works offline and it can be installed.
const CACHE = 'hungry-totem';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Built files have a hash in their name, so a saved copy is never out of date.
    if (url.pathname.startsWith('/assets/')) {
      const saved = await cache.match(e.request);
      if (saved) return saved;
    }
    try {
      const fresh = await fetch(e.request);
      if (fresh.ok) await cache.put(e.request, fresh.clone());
      return fresh;
    } catch (error) {
      const saved = await cache.match(e.request, { ignoreSearch: true });
      if (saved) return saved;
      throw error;
    }
  })());
});
