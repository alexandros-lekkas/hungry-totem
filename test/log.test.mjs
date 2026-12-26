/** The log cannot be flooded (deploy/worker.js), and what it takes is cut to what is known (deploy/clean.js). `node tools/flood.mjs` tries the same on a real copy. */
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, expect, it, vi } from 'vitest';
import { clean } from '../deploy/clean.js';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(state, env) { Object.assign(this, { ctx: state, env }); } } }));
const { default: site, Logs, sender, share } = await import('../deploy/worker.js');

const DAY = 864e5, NOW = Date.parse('2026-12-23T12:00:00Z');
const HOME = 'https://game.example';
let db, asked = [];
const store = (most = {}) => {
  const sql = {
    databaseSize: 0,
    exec: (query, ...values) => {
      asked.push(query);
      const rows = db.prepare(query).all(...values);
      return Object.assign(rows[Symbol.iterator](), { toArray: () => rows });
    },
  };
  return new Logs({ storage: { sql, transactionSync: (f) => f() } }, { LIMITS: JSON.stringify(most) });
};
const count = (where = '1') => db.prepare(`SELECT COUNT(*) AS c FROM reports WHERE ${where}`).get().c;
const report = (i, more) => ({ id: `visit${i}`, body: 'x'.repeat(100), test: false, share: i % 64, ...more });
beforeEach(() => { db = new DatabaseSync(':memory:'); });

it('keeps what was in the old store and goes on after it', () => {
  store();
  db.exec("INSERT INTO logs (n, at, id, body) VALUES (7001, '2026-12-22', 'old', '{}')");
  const logs = store();
  expect(logs.add(report(1), NOW)).toBe('ok');
  expect(logs.since(0).map((r) => [r.n, r.id])).toEqual([[7001, 'old'], [7002, 'visit1']]);
  expect(logs.since(7001)).toHaveLength(1);
});
it('takes so much a day and no more, also after a rest, and again tomorrow', () => {
  const most = { rows: 10 };
  let logs = store(most);
  for (let i = 0; i < 10; i++) expect(logs.add(report(i), NOW)).toBe('ok');
  expect(logs.add(report(11), NOW)).toBe('day');
  logs = store(most);
  expect(logs.add(report(11), NOW)).toBe('day');
  expect(logs.add(report(11), NOW + DAY)).toBe('ok');
  expect(store({ bytes: 1150 }).add(report(1, { body: 'x'.repeat(1200) }), NOW + 2 * DAY)).toBe('day');
});
it('leaves room for others when one sender or one visit has had enough', () => {
  const logs = store({ shareRows: 5, visit: 250 });
  for (let i = 0; i < 5; i++) logs.add(report(i, { share: 3 }), NOW);
  expect(logs.add(report(9, { share: 3 }), NOW)).toBe('share');
  expect(logs.add(report(9, { share: 4 }), NOW)).toBe('ok');
  expect(logs.add(report(9, { share: 4 }), NOW)).toBe('ok');
  expect(logs.add(report(9, { share: 4 }), NOW)).toBe('visit');
});
it('keeps real visits for three months, whatever comes, and only the last of our own tests', () => {
  const logs = store({ testsKept: 4, rows: 3 });
  for (let day = 0; day < 120; day++) {
    for (let i = 0; i < 5; i++) logs.add(report(i, { test: true }), NOW + day * DAY);
    for (let i = 0; i < 9; i++) logs.add(report(i), NOW + day * DAY);
  }
  expect(count('test = 1')).toBe(4);
  expect(count('test = 0')).toBe(96 * 3);
  expect(db.prepare('SELECT MIN(at) AS a FROM reports').get().a.slice(0, 10)).toBe(new Date(NOW + 24 * DAY).toISOString().slice(0, 10));
  expect(db.prepare('SELECT COUNT(*) AS c FROM visits').get().c).toBeLessThan(9);
});
it('reads little after a rest, however much came in the days before', () => {
  for (let day = 0; day < 3; day++) { const logs = store(); for (let i = 0; i < 200; i++) logs.add(report(`${day}x${i}`, { share: i % 64 }), NOW + day * DAY); }
  const logs = store(), bytes = db.prepare('SELECT SUM(bytes) AS b FROM days').get().b;
  asked = [];
  expect(logs.add(report('last', { share: 0 }), NOW + 2 * DAY)).toBe('ok');
  const plans = asked.flatMap((q) => db.prepare(`EXPLAIN QUERY PLAN ${q}`).all(...Array(q.match(/\?(?!\d)/g)?.length ?? 0).fill(0)).map((p) => p.detail));
  expect(plans.filter((p) => /^SCAN (visits|reports)/.test(p))).toEqual([]);
  // Two days before as one line each, and the 64 shares of today.
  expect(db.prepare('SELECT COUNT(*) AS c FROM days').get().c).toBe(2 + 64);
  expect([bytes, logs.sums.total]).toEqual([600 * 100, 601 * 100]);
});
it('makes room when it is full: our own tests first, then the oldest day, never today', () => {
  const logs = store({ total: 1000 });
  for (let day = 0; day < 3; day++) for (let i = 0; i < 3; i++) logs.add(report(i), NOW + day * DAY);
  logs.add(report(1, { test: true }), NOW + 2 * DAY);
  expect(logs.add(report(5), NOW + 3 * DAY)).toBe('ok');
  expect(logs.add(report(6), NOW + 3 * DAY)).toBe('ok');
  expect(count('test = 1')).toBe(0);
  expect(count(`at < '${new Date(NOW + DAY).toISOString().slice(0, 10)}'`)).toBe(0);
  expect(count()).toBe(8);
  expect(store({ total: 1000 }).add(report(7, { body: 'x'.repeat(1001) }), NOW + 3 * DAY)).toBe('day');
  const whole = store();
  whole.sql.databaseSize = 4e9;
  expect(whole.add(report(8), NOW)).toBe('day');
});
it('stays with both stores together below what the account has for nothing', () => {
  const staging = JSON.parse(/"LIMITS": ("(?:\\.|[^"])*")/.exec(readFileSync('wrangler.jsonc', 'utf8'))?.[1] ?? '"{}"');
  const both = [store().most, store(JSON.parse(staging)).most], sum = (f) => both.reduce((a, m) => a + f(m), 0);
  expect(sum((m) => m.rows * 5 + m.tests * 6)).toBeLessThan(100_000);
  expect(sum((m) => m.file)).toBeLessThan(5e9);
});

const line = { t: 1, kind: 'graphics-lost' };
const post = (body, more = {}, headers = {}) => new Request(`${HOME}/log`, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { origin: HOME, 'content-type': 'text/plain', ...headers }, ...more });
const ctx = { waitUntil() {} };
const env = (more) => {
  const added = [];
  return { added, LOG_KEY: 'right', LOGS: { idFromName: () => 0, get: () => ({ add: async (r) => { added.push(r); return 'ok'; }, since: async () => [{ n: 1 }] }) }, ...more };
};
it('keeps only numbers from the phone viewport before and after a turn', async () => {
  const e = env();
  const lines = [0, 1].map((after) => ({ t: 1, kind: 'viewport', after, screen: [440, 956], inner: [956, 378], visual: [956, 378, 0, 0, 1], dvh: 378, safe: [0, 62, 21, 62], app: 1, turn: -90, box: [378, 440, after ? 440 : 378, 550] }));
  expect((await site.fetch(post({ id: 'abcdef1', n: 1, lines: lines.map((l) => ({ ...l, text: 'drop' })) }), e, ctx)).status).toBe(204);
  expect(JSON.parse(e.added[0].body).lines).toEqual(lines);
  expect(clean([{ kind: 'viewport', app: 'yes', visual: ['secret'] }])).toEqual([{ t: 0, kind: 'viewport', visual: [0] }]);
});
it('opens only for a small report from its own page', async () => {
  const e = env(), ask = async (req) => (await site.fetch(req, e, ctx)).status;
  const good = { id: 'abcdef1', n: 0, lines: [line] };
  expect(await ask(new Request(`${HOME}/log`))).toBe(405);
  expect(await ask(post(good, {}, { origin: 'https://other.example' }))).toBe(403);
  expect(await ask(post(good, {}, { 'sec-fetch-site': 'cross-site' }))).toBe(403);
  expect(await ask(post(good, {}, { 'content-type': 'multipart/form-data' }))).toBe(415);
  expect(await ask(post('x'.repeat(60_001)))).toBe(413);
  for (const bad of ['{', 'null', '[]', '{"id":"abcdef1"}', JSON.stringify({ ...good, id: '../../x' }), JSON.stringify({ ...good, lines: [{ kind: 'made-up' }, null, 3] })]) expect(await ask(post(bad))).toBe(400);
  expect(e.added).toHaveLength(0);
  expect(await ask(post(good))).toBe(204);
  expect(await ask(post({ ...good, test: true }))).toBe(204);
  expect(e.added.map((r) => r.test)).toEqual([false, true]);
});
it('stops reading a body that never ends', async () => {
  let read = 0;
  const body = new ReadableStream({ pull(c) { read++; c.enqueue(new Uint8Array(10_000)); } });
  expect((await site.fetch(post('', { body, duplex: 'half' }), env(), ctx)).status).toBe(413);
  expect(read).toBeLessThan(12);
});
it('says no before the store is woken, and never breaks', async () => {
  const good = { id: 'abcdef1', n: 0, lines: [line] };
  const e = env({ EACH: { limit: async () => ({ success: false }) } });
  const answer = await site.fetch(post(good), e, ctx);
  expect([answer.status, await answer.text(), e.added.length]).toEqual([429, '', 0]);
  const broken = env({ LOGS: { idFromName: () => 0, get: () => ({ add: async () => { throw new Error('full'); } }) } });
  expect((await site.fetch(post(good), broken, ctx)).status).toBe(503);
});
it('holds on until the report is in, also when the page is gone', async () => {
  const held = [], good = { id: 'abcdef1', n: 0, lines: [line] };
  let done;
  const slow = env({ LOGS: { idFromName: () => 0, get: () => ({ add: () => new Promise((r) => { done = () => r('ok'); }) }) } });
  const answer = site.fetch(post(good), slow, { waitUntil: (p) => held.push(p) });
  while (!done) await new Promise((r) => { setTimeout(r); });
  expect(held).toHaveLength(1);
  expect(await Promise.race([held[0].then(() => 'in'), new Promise((r) => { setTimeout(r, 20, 'waiting'); })])).toBe('waiting');
  done();
  await held[0];
  expect((await answer).status).toBe(204);
});
it('shows the log only for the key, and tires of wrong ones', async () => {
  let used = 0;
  const e = env({ READ: { limit: async ({ delta = 1 }) => (used < 120 ? ((used += delta), { success: true }) : { success: false }) } });
  const ask = async (key) => (await site.fetch(new Request(`${HOME}/logs`, { headers: { authorization: `Bearer ${key}` } }), e)).status;
  expect(await ask('right')).toBe(200);
  const wrong = [];
  for (let i = 0; i < 12; i++) wrong.push(await ask('wrong'));
  expect(wrong).toEqual([...Array(10).fill(404), 429, 429]);
  expect(await ask('right')).toBe(429);
});
it('counts one home as one sender, and tells the store no address', () => {
  const from = (ip) => new Request(HOME, { headers: { 'cf-connecting-ip': ip } });
  expect(sender(from('2001:db8:1:2:aaaa::1'))).toBe(sender(from('2001:0db8:1:2::ffff')));
  expect(sender(from('2001:db8::1'))).toBe('2001:db8:0:0');
  expect(sender(from('192.0.2.7'))).toBe('192.0.2.7');
  const shares = new Set(Array.from({ length: 2000 }, (_, i) => share(from(`192.0.${i >> 8}.${i & 255}`))));
  expect([shares.size, Math.min(...shares), Math.max(...shares)]).toEqual([64, 0, 63]);
});
it('keeps only known fields, cut, without a room code or anything that steers a terminal', () => {
  expect(clean([{ t: 1.23456, kind: 'error', text: `bad\x1b[2J\u202e at https://game.example/?a=1#ABCDE:3 ${'y'.repeat(900)}`, name: 'someone', where: { x: 1 } }])[0]).toEqual({ t: 1.235, kind: 'error', text: `bad [2J  at https://game.example/:3 ${'y'.repeat(900)}`.slice(0, 400) });
  expect(clean([{ t: 'x', kind: 'speed', fps: Infinity, draw: { calls: 5, evil: 1 }, phase: 'play' }, { kind: '__proto__' }, { kind: 'constructor' }, ...Array(600).fill(line)])).toHaveLength(398);
  expect(clean([{ kind: 'speed', fps: Infinity, draw: { calls: 5, evil: 1 } }])[0]).toEqual({ t: 0, kind: 'speed', draw: { calls: 5 } });
});
it('keeps no address that an error quotes, and leaves the rest of it alone', () => {
  const said = (v) => clean([{ kind: 'console-warn', text: v, stack: v }]).flatMap((l) => [l.text, l.stack]);
  for (const ip of ['203.0.113.77', '2001:db8:12:34::9', '2001:DB8::1', '2001:db8:1:2:3:4:5:6']) expect(said(`relay failure from wss://relay.example - rate-limited: ${ip} slow down`)).toEqual(Array(2).fill('relay failure from wss://relay.example - rate-limited: (address) slow down'));
  expect(said(`${'x'.repeat(390)} 203.0.113.77`)[0]).not.toMatch(/203/);
  for (const fine of ['at f (https://game.example/assets/index-a1b2.js:12:3456)', 'at 12:30:11 version 1.2.3', 'std::a::b']) expect(said(fine)).toEqual([fine, fine]);
  expect(clean([{ kind: 'device', browser: 'Chrome/143.0.0.0' }])[0].browser).toBe('Chrome/143.0.0.0');
});

/** public/playlog.js in a page that is only pretended. `answer`: what the server does. */
const page = (answer, more = {}) => {
  const every = [], sent = [], heard = {};
  const world = {
    window: {}, document: { addEventListener() {}, querySelector: () => null, createElement: () => ({ getContext: () => null }) }, navigator: { userAgent: 'x', ...more }, location: { search: '' }, screen: {}, innerWidth: 1, innerHeight: 1, devicePixelRatio: 1,
    localStorage: { kept: {}, getItem(k) { return this.kept[k] ?? null; }, setItem(k, v) { this.kept[k] = v; } }, addEventListener: (what, f) => { heard[what] = f; }, requestAnimationFrame() {}, setTimeout() {}, setInterval: (f, ms) => every.push([f, ms]), console: { error() {}, warn() {} }, performance: { now: () => 1, getEntriesByType: () => [] },
    fetch: (_, { body, signal }) => { sent.push(JSON.parse(body)); return answer(sent.length, signal); }, AbortSignal: { timeout: () => AbortSignal.abort() }, // Time is up at once.
  };
  new Function(...Object.keys(world), readFileSync('public/playlog.js', 'utf8'))(...Object.values(world));
  const turn = async () => { world.console.error('again'); for (const [f] of every) f(); await new Promise((r) => { setImmediate(r); }); };
  return { sent, turn, world, heard };
};
it('is quiet after one no, and after three times without an answer', async () => {
  const refused = page(async () => ({ ok: false })), blocked = page(async () => { throw new Error('blocked'); }), fine = page(async () => ({ ok: true }), { webdriver: true });
  for (let i = 0; i < 6; i++) { await refused.turn(); await blocked.turn(); await fine.turn(); }
  expect([refused.sent.length, blocked.sent.length, fine.sent.length]).toEqual([1, 3, 6]);
  expect([refused.sent[0].test, fine.sent[0].test]).toEqual([undefined, true]);
});
it('goes on after the store was away for a moment, says so, and gives up when it stays away', async () => {
  const back = page(async (n) => ({ ok: n !== 2, status: n === 2 ? 503 : 204 })), gone = page(async () => ({ ok: false, status: 503 }));
  for (let i = 0; i < 6; i++) { await back.turn(); await gone.turn(); }
  expect([back.sent.length, gone.sent.length]).toEqual([6, 3]);
  expect(back.sent.map((s) => clean(s.lines).filter((l) => l.kind === 'unsent').map((l) => l.status))).toEqual([[], [], [503], [], [], []]);
});
it('gives up as well when the store takes the report and never answers', async () => {
  const silent = page((_, signal) => new Promise((_done, no) => { if (signal?.aborted) no(signal.reason); }));
  for (let i = 0; i < 6; i++) await silent.turn();
  expect(silent.sent.length).toBe(3);
});
it('says which picture stands there when it is another one, and which setting was touched but not how', async () => {
  const p = page(async () => ({ ok: true })), stands = async (what, people) => { p.world.window.game = () => ({ doing: 'menu', where: { what, people, code: 'ABCDE' } }); await p.turn(); };
  await p.turn();
  await stands('home');
  await stands('home');
  await stands('room', 1);
  await stands('room', 2);
  p.heard.change({ target: { id: 'set-music', value: '0.3' } });
  p.heard.change({ target: { id: 'name', value: 'Anna' } });
  // The last look is on the way out, before the last report goes.
  p.world.window.game = () => ({ where: { what: 'results' } });
  p.heard.pagehide();
  const raw = p.sent.flatMap((s) => s.lines), lines = clean(raw);
  expect(lines.filter((l) => l.kind === 'screen').map((l) => [l.what, l.people])).toEqual([['opening', undefined], ['home', undefined], ['room', 1], ['room', 2], ['results', undefined]]);
  expect(lines.filter((l) => l.kind === 'press').map((l) => l.what)).toEqual(['set-music']);
  expect(JSON.stringify(raw)).not.toMatch(/ABCDE|Anna|0\.3/);
  // Only the one word stays in the browser for the next time.
  expect(JSON.parse(p.world.localStorage.kept.visits)).toEqual({ visits: 1, day: expect.any(Number), last: 'results' });
});
