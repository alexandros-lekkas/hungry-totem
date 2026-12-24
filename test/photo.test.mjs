import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, test } from 'vitest';

const AT = 'https://game.test';

/** The real public/sw.js, with a browser made of maps. `web`: what the server has. `had`: what the browser has downloaded before. */
function browser() {
  const stores = new Map();
  const web = new Map([['/', 'page']]);
  const had = new Set();
  const asked = [];
  const line = { on: true };
  const path = (r) => new URL(typeof r === 'string' ? r : r.url, AT).pathname;
  const open = (name) => {
    const kept = stores.get(name) ?? stores.set(name, new Map()).get(name);
    return {
      put: async (r, file) => void kept.set(path(r), file),
      match: async (r) => kept.get(path(r))?.clone(),
      delete: async (r) => kept.delete(path(r)),
      keys: async () => [...kept.keys()].map((p) => new Request(AT + p)),
      addAll: async (files) => { for (const f of files) kept.set(f, new Response(web.get(f))); },
    };
  };
  const caches = {
    open: async (name) => open(name),
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
    match: async (r) => { for (const name of stores.keys()) { const it = await open(name).match(r); if (it) return it; } },
  };
  const get = async (r, how) => {
    const p = path(r);
    if (how?.cache === 'only-if-cached') { if (!had.has(p)) throw new TypeError('not here'); return new Response(web.get(p)); }
    if (!line.on) throw new TypeError('no line');
    asked.push(p);
    had.add(p);
    return web.has(p) ? new Response(web.get(p)) : new Response('', { status: 404 });
  };
  /** A worker of this version. */
  const worker = (version) => {
    const on = {};
    const self = { addEventListener: (kind, f) => void (on[kind] = f), skipWaiting: async () => undefined, clients: { claim: async () => undefined } };
    runInNewContext(readFileSync('public/sw.js', 'utf8').replace("'BUILD'", JSON.stringify(version)), { self, caches, fetch: get, URL, location: { origin: AT } });
    const tell = async (kind, more = {}) => {
      const waits = [];
      let answer;
      on[kind]?.({ ...more, waitUntil: (p) => void waits.push(p), respondWith: (p) => void (answer = p) });
      const text = await answer?.then((r) => r.text(), () => 'broken');
      await Promise.all(waits);
      return text;
    };
    return { start: async () => { await tell('install'); await tell('activate'); }, say: (photo) => tell('message', { data: { photo } }), get: (p) => tell('fetch', { request: new Request(AT + p) }) };
  };
  const photos = () => [...stores.values()].flatMap((s) => [...s.keys()]).filter((p) => p.includes('/home-'));
  for (const kind of ['half', 'wide', 'plain', 'tall']) for (const n of [0, 3]) web.set(`/art/home-${kind}-${n}.webp`, `${kind} ${n}`);
  return { web, had, asked, line, worker, photos, get };
}

describe("the menu's photograph without a line", () => {
  test('one visit is enough, and nothing more is downloaded', async () => {
    const b = browser();
    await b.get('/art/home-half-3.webp');
    const w = b.worker('1');
    await w.start();
    b.asked.length = 0;
    await w.say('/art/home-half-3.webp');
    expect(b.asked).toEqual([]);
    b.line.on = false;
    expect(await w.get('/art/home-half-3.webp')).toBe('half 3');
  });
  test('what the browser no longer has is not downloaded for it, and nothing else can be asked for', async () => {
    const b = browser();
    const w = b.worker('1');
    await w.start();
    await w.say('/art/home-half-3.webp');
    await w.say('/art/cover.mp4');
    await w.say(undefined);
    expect(b.asked).toEqual([]);
    expect(b.photos()).toEqual([]);
  });
  test('only the last one shown is kept', async () => {
    const b = browser();
    const w = b.worker('1');
    await w.start();
    for (const p of ['half-3', 'half-0', 'tall-0', 'wide-3']) await w.get(`/art/home-${p}.webp`);
    expect(b.photos()).toEqual(['/art/home-wide-3.webp']);
  });
  test('another size of the same picture will do; another person or the other way up will not', async () => {
    const b = browser();
    const w = b.worker('1');
    await w.start();
    await w.get('/art/home-half-3.webp');
    b.line.on = false;
    expect(await w.get('/art/home-plain-3.webp')).toBe('half 3');
    expect(await w.get('/art/home-tall-3.webp')).toBe('broken');
    expect(await w.get('/art/home-half-0.webp')).toBe('broken');
  });
  test('it goes along into the next version', async () => {
    const b = browser();
    const old = b.worker('1');
    await old.start();
    await old.get('/art/home-half-3.webp');
    const w = b.worker('2');
    await w.start();
    b.line.on = false;
    expect(b.photos()).toEqual(['/art/home-half-3.webp']);
    expect(await w.get('/art/home-half-3.webp')).toBe('half 3');
  });
  test('a missing one is not kept', async () => {
    const b = browser();
    const w = b.worker('1');
    await w.start();
    b.web.delete('/art/home-half-3.webp');
    await w.get('/art/home-half-3.webp');
    expect(b.photos()).toEqual([]);
  });
});

test('a photograph that does not come shows the blur, not a broken frame', () => {
  const page = readFileSync('index.html', 'utf8');
  const script = page.slice(page.indexOf('id="photo"')).match(/<script>([\s\S]*?)<\/script>/)[1];
  const parts = { photo: { style: {} }, upright: { style: {} } };
  const window = {};
  runInNewContext(script, { window, document: { getElementById: (id) => parts[id] }, matchMedia: () => ({ matches: false }), localStorage: { getItem: () => '3', setItem: () => undefined } });
  parts.photo.onerror?.();
  expect(parts.photo.style.visibility).toBe('hidden');
  parts.photo.onload?.();
  expect(parts.photo.style.visibility).toBe('');
});
