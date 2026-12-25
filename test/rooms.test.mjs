/** The list of open rooms (deploy/rooms.js): who may say what, for how long it stays, and that it never costs anything. */
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(state, env) { Object.assign(this, { ctx: state, env }); } } }));
const { default: site } = await import('../deploy/worker.js');
const { ROOMS, Rooms, STAGING, forget } = await import('../deploy/rooms.js');
const { codeOf } = await import('../src/net/proof');

const NOW = Date.parse('2026-12-25T12:00:00Z'), SITE = 'game.example', HOME = `https://${SITE}`;
const hex = (data) => Buffer.from(data).toString('hex');
/** A room with a real key pair. Making one is slow, so the tests share a few. */
const make = async () => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const key = hex(await crypto.subtle.exportKey('raw', pair.publicKey)), code = await codeOf(key);
  const word = async (n, more = {}, at = SITE) => {
    const text = JSON.stringify({ code, n, host: 'Ann', look: 3, people: 2, playing: false, build: 'index-a.js', ...more });
    const sign = hex(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, new TextEncoder().encode(`${more.code ?? code} list ${at} ${text}`)));
    return { text, key, sign };
  };
  return { code, key, word };
};
const made = await Promise.all(Array.from({ length: 8 }, make)), [a, b, c, d, e] = made;
const disk = () => { const kept = new Map(); return { kept, puts: 0, async get(k) { return structuredClone(kept.get(k)); }, async put(k, v) { this.puts++; kept.set(k, structuredClone(v)); } }; };
let store, list;
const say = (word, from = 'x', now = NOW, l = list) => l.say(word, from, 1, SITE, now);
const codes = async (now = NOW, l = list) => (await l.list(1, now)).rooms.map((r) => r.code);
beforeEach(() => { store = disk(); list = new Rooms(store); forget(); });

it('shows a room until 75 seconds after its last word, and no longer once it says goodbye', async () => {
  expect(await say(await a.word(1))).toEqual({ status: 204 });
  expect((await list.list(1, NOW)).rooms).toEqual([{ code: a.code, host: 'Ann', look: 3, people: 2, most: 8, playing: false, build: 'index-a.js' }]);
  await say(await a.word(3, { people: 4 }), 'x', NOW + 30_000);
  expect((await list.list(1, NOW + 104_000)).rooms[0].people).toBe(4);
  expect(await codes(NOW + 106_000)).toEqual([]);
  await say(await a.word(5), 'x', NOW + 110_000);
  expect(await say(await a.word(6, { gone: true }), 'x', NOW + 111_000)).toEqual({ status: 204 });
  expect(await codes(NOW + 111_000)).toEqual([]);
  // The word before the goodbye comes late.
  expect(await say(await a.word(5), 'x', NOW + 112_000)).toEqual({ status: 409, last: 6 });
  expect(await say(await a.word(7), 'x', NOW + 112_000)).toEqual({ status: 204 });
});
it('takes no word about a room from anybody but its host', async () => {
  await say(await a.word(1));
  const theirs = await b.word(9, { code: a.code });
  expect((await say(theirs, 'troll')).status).toBe(403);
  expect((await say({ ...await b.word(9, { code: a.code, gone: true }) }, 'troll')).status).toBe(403);
  // The right key, which anybody who joined has seen, with a signature of one's own.
  expect((await say({ ...theirs, key: a.key }, 'troll')).status).toBe(403);
  // A room that is not in the list: the key does not make that code.
  expect((await say(await b.word(9, { code: c.code }), 'troll')).status).toBe(403);
  // A real word, changed, or meant for staging, or said a second time.
  const real = await a.word(5);
  expect((await say({ ...real, text: real.text.replace('Ann', 'Bob') }, 'troll')).status).toBe(403);
  expect((await say(await a.word(5, {}, `staging-${SITE}`), 'troll')).status).toBe(403);
  await say(real);
  expect((await say(real, 'troll')).status).toBe(409);
  expect((await list.list(1, NOW)).rooms.map((r) => [r.code, r.host])).toEqual([[a.code, 'Ann']]);
});
it('takes only what a host can say, and no dirty names', async () => {
  for (const bad of [{ people: 0 }, { people: 9 }, { people: '2' }, { look: -1 }, { look: 1.5 }, { playing: 1 }, { build: '<b>' }, { build: 7 }, { n: -1 }, { n: 1e300 }, { code: 'abc' }]) expect((await say(await a.word(1, bad))).status, JSON.stringify(bad)).toBe(400);
  expect((await say({ text: '{', key: a.key, sign: 'ab' })).status).toBe(400);
  await say(await a.word(1, { host: 'Fuuuck', role: 'killer', seed: 5 }));
  expect((await list.list(1, NOW)).rooms).toEqual([{ code: a.code, host: '', look: 3, people: 2, most: 8, playing: false, build: 'index-a.js' }]);
  await say(await a.word(2, { host: 'A\u202E<b>nn' + 'x'.repeat(300) }));
  expect((await list.list(1, NOW)).rooms[0].host).toBe('Abnnxxxxxxxxxx');
});
it('leaves room for others when somebody floods it', async () => {
  for (const r of made.slice(0, 3)) expect((await say(await r.word(1), 'troll')).status).toBe(204);
  expect((await say(await d.word(1), 'troll')).status).toBe(429);
  expect((await say(await d.word(1), 'friend')).status).toBe(204);
  // Their own rooms still count for them while they change.
  expect((await say(await a.word(2), 'troll')).status).toBe(204);
  const small = new Rooms(disk(), { ...ROOMS, most: 2, newEach: 2, new: 4 });
  for (const r of [a, b]) await say(await r.word(1), r.code, NOW, small);
  expect((await say(await c.word(1), 'c', NOW, small)).status).toBe(429);
  expect((await say(await a.word(2), a.code, NOW, small)).status).toBe(204);
  // Guessing: every unknown room is looked into, so only so many a minute.
  const tried = new Rooms(disk(), { ...ROOMS, newEach: 2, new: 4 }), fake = await b.word(1, { code: c.code });
  expect([(await say(fake, 't', NOW, tried)).status, (await say(fake, 't', NOW, tried)).status, (await say(fake, 't', NOW, tried)).status]).toEqual([403, 403, 429]);
  expect((await say(await d.word(1), 'friend', NOW, tried)).status).toBe(204);
  expect((await say(await e.word(1), 't', NOW + 60_000, tried)).status).toBe(204);
});
it('still knows the rooms after Cloudflare forgot everything, and wrote down nothing about who sent them', async () => {
  for (let t = 0; t <= 600_000; t += 30_000) {
    // One host alone: the memory is gone every time.
    list = new Rooms(store);
    expect((await say(await a.word(t + 1), '203.0.113.7', NOW + t)).status).toBe(204);
    expect(await codes(NOW + t + 25_000, new Rooms(store))).toEqual([a.code]);
  }
  expect(store.puts).toBeLessThan(13);
  expect(JSON.stringify(store.kept.get('rooms'))).not.toMatch(/203\.0|from/);
  // They closed without a word: whoever asks next clears it away.
  expect(await codes(NOW + 800_000, new Rooms(store))).toEqual([]);
  expect(store.kept.get('rooms').rooms).toEqual([]);
});
it('is empty for the rest of the day when its share is used up, and asks everybody to come less often before', async () => {
  await say(await a.word(1));
  expect((await list.list(10, NOW)).wait).toBe(5);
  expect((await list.list(ROOMS.day * 0.6, NOW)).wait).toBe(10);
  expect(await list.list(ROOMS.day, NOW)).toEqual({ full: true, rooms: [], wait: 600 });
  expect((await say(await a.word(3))).status).toBe(429);
  expect((await list.list(1, NOW + 864e5)).full).toBeUndefined();
  // With the other list, and all the log may take (test/log.test.mjs), below 100,000 a day.
  expect(ROOMS.day + STAGING.day).toBeLessThanOrEqual(50_000);
  expect(ROOMS.writes + STAGING.writes).toBeLessThan(3000);
});
it('writes no more than its share', async () => {
  const l = new Rooms(store, { ...ROOMS, writes: 3 });
  for (let i = 0; i < 6; i++) await say(await a.word(i + 1, i % 2 ? { gone: true } : {}), 'x', NOW + i * 1000, l);
  expect(store.puts).toBe(3);
});

const env = () => {
  const l = new Rooms(store), names = [], calls = { list: 0, say: 0 };
  return { names, calls, LOGS: { idFromName: (n) => { names.push(n); return n; }, get: () => ({ listRooms: (p) => { calls.list++; return l.list(p); }, hearRoom: (w, f, p, s) => { calls.say++; return l.say(w, f, p, s); } }) } };
};
const ctx = { waitUntil() {} };
const post = (word, headers = {}) => new Request(`${HOME}/rooms`, { method: 'POST', body: typeof word === 'string' ? word : JSON.stringify(word), headers: { origin: HOME, 'content-type': 'text/plain', ...headers } });
it('opens only to its own page, and asks the list once for everybody', async () => {
  const at = env(), ask = (req) => site.fetch(req, at, ctx), get = (v = 'index-a.js') => ask(new Request(`${HOME}/rooms?v=${v}`));
  expect((await ask(post(await a.word(1), { origin: 'https://other.example' }))).status).toBe(403);
  expect((await ask(post(await a.word(1), { 'sec-fetch-site': 'cross-site' }))).status).toBe(403);
  expect((await ask(post(await a.word(1), { 'content-type': 'application/json' }))).status).toBe(415);
  expect((await ask(post('x'.repeat(3000)))).status).toBe(413);
  for (const bad of ['{', 'null', '{"text":1}', '[]']) expect((await ask(post(bad))).status).toBe(400);
  expect((await ask(new Request(`${HOME}/rooms`, { method: 'DELETE' }))).status).toBe(405);
  expect(at.calls).toEqual({ list: 0, say: 0 });
  expect((await ask(post(await a.word(1)))).status).toBe(204);
  const old = await ask(post(await a.word(1)));
  expect([old.status, await old.json()]).toEqual([409, { last: 1 }]);
  const all = await Promise.all(Array.from({ length: 20 }, () => get()));
  expect(at.calls.list).toBe(1);
  const last = await (await get()).json();
  expect(last).toEqual({ rooms: [{ code: a.code, host: 'Ann', look: 3, people: 2, most: 8, playing: false }], wait: 5 });
  expect(all[0].headers.get('cache-control')).toBe('no-store');
  // Another version of the game cannot come in, so it does not see the room.
  expect((await (await get('index-b.js')).json()).rooms).toEqual([]);
  expect(new Set(at.names)).toEqual(new Set(['rooms']));
});
