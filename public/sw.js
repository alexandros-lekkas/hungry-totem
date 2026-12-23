// Keeps a copy of the game so Practice works offline and it can be installed.
// The build fills in the version and the file list (see vite.config.ts).
const CACHE = `hungry-totem-${'BUILD'}`;
const FILES = ['/'];

self.addEventListener('install', (e) => e.waitUntil((async () => {
  await (await caches.open(CACHE)).addAll(FILES);
  await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const [last, ...older] = (await caches.keys()).filter((name) => name !== CACHE).reverse();
  for (const name of older) await caches.delete(name);
  // A page of the version before may be open still. It may ask for more of its code, which the server no longer has.
  const before = last && await caches.open(last);
  for (const file of before ? await before.keys() : []) if (!/\/assets\/.+\.(js|css|wasm)$/.test(file.url)) await before.delete(file);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const as = { ignoreSearch: true, ignoreVary: true };
    const saved = await (await caches.open(CACHE)).match(e.request, as) ?? await caches.match(e.request, as);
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
