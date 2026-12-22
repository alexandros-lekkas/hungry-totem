// Keeps a copy of the game so Practice works offline and it can be installed.
// The build fills in the version and the file list (see vite.config.ts).
const CACHE = `hungry-totem-${'BUILD'}`;
const FILES = ['/'];

self.addEventListener('install', (e) => e.waitUntil((async () => {
  await (await caches.open(CACHE)).addAll(FILES);
  await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const saved = await caches.match(e.request, { ignoreSearch: true, ignoreVary: true });
    // Built files have a hash in their name, so a saved copy is never out of date.
    if (saved && url.pathname.startsWith('/assets/')) return saved;
    try {
      return await fetch(e.request);
    } catch (error) {
      if (saved) return saved;
      throw error;
    }
  })());
});
