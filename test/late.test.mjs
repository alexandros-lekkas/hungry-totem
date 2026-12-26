/** A page that was open before a release: its later pieces may be gone from the server, and the version before is still in the saved copy. */
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/reel/reel', () => ({
  get Reel() { return class { find = async () => true; offered() {} forget() {} }; },
}));

describe('the best moments', () => {
  const knob = { hidden: true };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('document', { createElement: () => knob });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const door = async () => {
    const { Door } = await import('../src/reel/door');
    return new Door({}, {}, { before() {} });
  };

  it('are fetched before anybody needs them', async () => {
    const d = await door();
    expect(Reflect.get(d, 'code')).toBeUndefined();
    await vi.advanceTimersByTimeAsync(8000);
    expect(Reflect.get(d, 'code')).toBeDefined();
  });
  it('are left out when their file is gone, and come back when it does', async () => {
    const d = await door();
    // What `fetch` leaves behind when the import fails.
    vi.spyOn(d, 'fetch').mockResolvedValueOnce(undefined);
    const first = d.offer();
    await vi.advanceTimersByTimeAsync(5000);
    await first;
    expect(knob.hidden).toBe(true);
    const second = d.offer();
    await vi.advanceTimersByTimeAsync(5000);
    await second;
    expect(knob.hidden).toBe(false);
  });
});

describe('the saved copy', () => {
  /** The service worker with a shelf of saved versions, oldest first. */
  const run = (shelf, build, online = {}) => {
    const path = (r) => new URL(typeof r === 'string' ? r : r.url, 'https://x').pathname;
    const open = async (name) => {
      if (!shelf.has(name)) shelf.set(name, new Map());
      const files = shelf.get(name);
      return {
        addAll: async (list) => { for (const f of list) files.set(f, `${name}:${f}`); },
        keys: async () => [...files.keys()].map((f) => ({ url: `https://x${f}` })),
        delete: async (r) => files.delete(path(r)),
        match: async (r) => files.get(path(r)),
      };
    };
    const caches = {
      open, keys: async () => [...shelf.keys()], delete: async (name) => shelf.delete(name),
      match: async (r) => [...shelf.values()].map((f) => f.get(path(r))).find(Boolean),
    };
    const on = {};
    const code = readFileSync('public/sw.js', 'utf8').replace("'BUILD'", `'${build}'`).replace("['/']", JSON.stringify(['/', `/assets/reel-${build}.js`, `/assets/body-${build}.bin`]));
    runInNewContext(code, {
      caches, URL, location: { origin: 'https://x' },
      self: { addEventListener: (kind, f) => (on[kind] = f), skipWaiting: async () => undefined, clients: { claim: async () => undefined } },
      fetch: async (r) => { const body = online[path(r)]; if (!body) throw new Error('offline'); return body; },
    });
    const start = async () => { for (const kind of ['install', 'activate']) await new Promise((done, bad) => on[kind]({ waitUntil: (p) => p.then(done, bad) })); };
    const get = (file) => new Promise((done, bad) => on.fetch({ request: { method: 'GET', url: `https://x${file}` }, respondWith: (p) => p.then(done, bad) }));
    return { start, get };
  };

  it('still has the code of the version before, and nothing older', async () => {
    const shelf = new Map ();
    for (const build of ['one', 'two', 'three']) await run(shelf, build).start();
    expect([...shelf.keys()]).toEqual(['hungry-totem-two', 'hungry-totem-three']);
    expect([...shelf.get('hungry-totem-two') .keys()]).toEqual(['/', '/assets/reel-two.js', '/assets/body-two.bin']);
    expect(await run(shelf, 'three').get('/assets/reel-two.js')).toBe('hungry-totem-two:/assets/reel-two.js');
  });
  it('opens the newest page without a connection', async () => {
    const shelf = new Map ();
    await run(shelf, 'one').start();
    // The copy of the version before may still be whole.
    const two = run(shelf, 'two');
    await two.start();
    shelf.get('hungry-totem-one') .set('/', 'old page');
    expect(await two.get('/')).toBe('hungry-totem-two:/');
  });
});
