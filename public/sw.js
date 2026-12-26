// Keeps a copy of the game so Practice works offline and it can be installed.
// The build fills in the version and the file list (see vite.config.ts).
const CACHE = `hungry-totem-${'BUILD'}`;
const FILES = ['/'];
// The photograph behind the menu. There are many, and a device shows one: only that one is kept.
const PHOTO = /^\/art\/home-[a-z]+-\d\.webp$/;
const pathOf = (request) => new URL(request.url).pathname;
async function keepPhoto(path, file) {
  const cache = await caches.open(CACHE);
  await cache.put(path, file);
  for (const old of await cache.keys()) if (PHOTO.test(pathOf(old)) && pathOf(old) !== path) await cache.delete(old);
}
/** The same picture in another size will do, but not one cut for the other way up. */
async function likePhoto(path) {
  const plain = (name) => name.replace(/half|plain/, 'wide');
  const cache = await caches.open(CACHE);
  for (const one of await cache.keys()) if (PHOTO.test(pathOf(one)) && plain(pathOf(one)) === plain(path)) return cache.match(one);
}

self.addEventListener('install', (e) => e.waitUntil((async () => {
  await (await caches.open(CACHE)).addAll(FILES);
  await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const [last, ...older] = (await caches.keys()).filter((name) => name !== CACHE).reverse();
  for (const name of older) await caches.delete(name);
  // A page of the version before may be open still. It may ask for more of its code, which the server no longer has.
  const before = last && await caches.open(last);
  for (const file of before ? await before.keys() : []) if (PHOTO.test(pathOf(file))) await keepPhoto(pathOf(file), await before.match(file)).catch(() => undefined);
  for (const file of before ? await before.keys() : []) if (pathOf(file) !== '/' && !pathOf(file).startsWith('/assets/')) await before.delete(file);
  await self.clients.claim();
})()));
// The first page came before this worker and says which photograph it shows. The browser has it already: nothing is downloaded.
self.addEventListener('message', (e) => {
  const path = e.data?.photo;
  if (PHOTO.test(path)) e.waitUntil(fetch(path, { cache: 'only-if-cached', mode: 'same-origin' }).then((file) => file.ok && keepPhoto(path, file)).catch(() => undefined));
  // Everybody has their own pictures on the wheel of emotes. Kept are those of who you are, and of the killer you were last.
  const kind = /^\/art\/emotes-(\d|[a-z]+)\.webp$/.exec(e.data?.keep)?.[1];
  if (!kind) return;
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    if (!await cache.match(e.data.keep)) await cache.add(e.data.keep);
    for (const { url } of await cache.keys()) {
      const other = /\/art\/emotes-(\d|[a-z]+)\.webp$/.exec(url)?.[1];
      if (other && other !== kind && (other.length > 1) === (kind.length > 1)) await cache.delete(url);
    }
  })().catch(() => undefined));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    // A returning player left a one-use copy of the page that ran their match.
    if (e.request.mode === 'navigate' && url.pathname === '/' && url.searchParams.has('resume')) {
      const match = await caches.match(e.request, { ignoreVary: true });
      if (match) {
        for (const name of await caches.keys()) await (await caches.open(name)).delete(e.request, { ignoreVary: true });
        return match;
      }
    }
    const as = { ignoreSearch: true, ignoreVary: true };
    const saved = await (await caches.open(CACHE)).match(e.request, as) ?? await caches.match(e.request, as);
    // Built files have a hash in their name, so a saved copy is never out of date.
    if (saved && url.pathname.startsWith('/assets/')) return saved;
    try {
      const file = await fetch(e.request);
      if (file.ok && PHOTO.test(url.pathname)) e.waitUntil(keepPhoto(url.pathname, file.clone()).catch(() => undefined));
      return file;
    } catch (error) {
      const like = saved ?? (PHOTO.test(url.pathname) ? await likePhoto(url.pathname) : undefined);
      if (like) return like;
      throw error;
    }
  })());
});
