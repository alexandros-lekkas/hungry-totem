// Serves the game: static files, plus a small store for how it runs on each device (sent by public/playlog.js).
// Anybody can send to /log, so it is guarded: see `take` for the door and `Logs` for what the store lets in at most.
// The game never needs an answer from here: static files do not pass through this script.
import { DurableObject } from 'cloudflare:workers';
import { ROOMS, Rooms, STAGING, rooms } from './rooms.js';
import { clean } from './clean.js';
import { ICE, hand, watch } from './ice.js';
const TOO_MUCH = 60_000;
const MB = 1e6;
/** Together with the store of staging (wrangler.jsonc) below what Cloudflare gives an account for nothing (100,000 rows written a day, 5 GB): a report writes three rows, and two when it and its visit go. One of our tests writes six. */
const LIMITS = {
  /** Reports and bytes of a day, and of one share of the senders (see `share`). */
  rows: 11_000, bytes: 20 * MB, shareRows: 4000, shareBytes: 6 * MB,
  /** One visit, for as long as it lasts. */
  visit: 1.5 * MB,
  /** Our own test browsers: reports a day, and how many of them are kept. */
  tests: 3000, testsKept: 600,
  /** Days a report is kept. A day's bytes times this stays under `total`, so a flood cannot push out earlier days. */
  days: 95, total: 2000 * MB,
  /** The whole file, whatever is in it: from here on nothing is taken in. */
  file: 3000 * MB,
  /** Accesses to the relay (ice.js): of a day, of one share of the senders a day, and of 31 days. */
  ice: 2000, iceShare: 300, iceMonth: 20_000,
};
const none = (status) => new Response(null, { status });
/** Static files answer a request for a part of a file with the whole of it, and Apple's link preview then drops the film. */
async function part(req, file) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });
  const headers = new Headers(file.headers);
  headers.set('x-content-type-options', 'nosniff'); // public/_headers does not reach what comes from here.
  headers.set('accept-ranges', 'bytes');
  const [, a, b] = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '') ?? [];
  if (file.status !== 200 || !(a || b)) return new Response(req.method === 'HEAD' ? null : file.body, { status: file.status, headers });
  const all = await file.arrayBuffer(), size = all.byteLength;
  const from = a ? Number(a) : Math.max(0, size - Number(b)), to = a && b ? Math.min(Number(b), size - 1) : size - 1;
  headers.delete('content-length');
  if (from > to) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
  headers.set('content-range', `bytes ${from}-${to}/${size}`);
  return new Response(req.method === 'HEAD' ? null : all.slice(from, to + 1), { status: 206, headers });
}

export class Logs extends DurableObject {
  constructor(state, env) {
    super(state, env);
    this.storage = state.storage;
    this.sql = state.storage.sql;
    this.most = { ...LIMITS, ...JSON.parse(env.LIMITS ?? '{}') };
    // `logs` is the store up to 23 December 2026. It is only read now.
    this.sql.exec('CREATE TABLE IF NOT EXISTS logs (n INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, id TEXT, body TEXT)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS reports (n INTEGER PRIMARY KEY, at TEXT, id TEXT, test INTEGER, body TEXT)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS tests ON reports (n) WHERE test = 1');
    this.sql.exec('CREATE TABLE IF NOT EXISTS days (day TEXT, share INTEGER, rows INTEGER, bytes INTEGER, PRIMARY KEY (day, share)) WITHOUT ROWID');
    this.sql.exec('CREATE TABLE IF NOT EXISTS visits (id TEXT PRIMARY KEY, day TEXT, bytes INTEGER) WITHOUT ROWID');
    this.sql.exec('CREATE TABLE IF NOT EXISTS ice (day TEXT, share INTEGER, given INTEGER, PRIMARY KEY (day, share)) WITHOUT ROWID');
    this.sql.exec('CREATE TABLE IF NOT EXISTS relayed (one INTEGER PRIMARY KEY, at INTEGER, month INTEGER, day INTEGER)');
  }
  /** What Cloudflare says went through the relay (`watch` in ice.js). */
  iceCounted({ month, day }, now = Date.now()) {
    this.sql.exec('INSERT INTO relayed VALUES (1, ?1, ?2, ?3) ON CONFLICT (one) DO UPDATE SET at = ?1, month = ?2, day = ?3', now, month, day);
    const before = (ago) => new Date(now - ago * 864e5).toISOString().slice(0, 10);
    this.sql.exec('DELETE FROM ice WHERE day < ?', before(30));
    // Of the days before only their sums stay, so that `iceGive` reads little.
    for (const d of this.sql.exec('SELECT day, SUM(given) AS given FROM ice WHERE day < ? GROUP BY day HAVING COUNT(*) > 1', before(0)).toArray()) {
      this.sql.exec('DELETE FROM ice WHERE day = ?', d.day);
      this.sql.exec('INSERT INTO ice VALUES (?, 0, ?)', d.day, d.given);
    }
  }
  /** May one more access be given? It is counted before it is made. 'stale': nobody knows what went through. */
  iceGive(share, now = Date.now()) {
    const { most } = this, last = this.one('SELECT at, month, day FROM relayed');
    if (!last || now - last.at > ICE.stale) return 'stale';
    if (last.month >= ICE.month || last.day >= ICE.day) return 'full';
    const day = new Date(now).toISOString().slice(0, 10);
    const { all, today, mine } = this.one('SELECT COALESCE(SUM(given), 0) AS "all", COALESCE(SUM(CASE WHEN day = ?1 THEN given END), 0) AS today, COALESCE(SUM(CASE WHEN day = ?1 AND share = ?2 THEN given END), 0) AS mine FROM ice', day, share);
    if (all >= most.iceMonth || today >= most.ice || mine >= most.iceShare) return 'full';
    this.sql.exec('INSERT INTO ice VALUES (?, ?, 1) ON CONFLICT (day, share) DO UPDATE SET given = given + 1', day, share);
    return 'ok';
  }
  /** The list of open rooms (rooms.js) lives in an instance of its own, `rooms`, far from the reports. */
  open(site) { return (this.rooms ??= new Rooms(this.storage, site.startsWith('staging') ? STAGING : ROOMS)); }
  listRooms(passed, site) { return this.open(site).list(passed); }
  hearRoom(word, from, passed, site) { return this.open(site).say(word, from, passed, site); }
  one(query, ...values) { return this.sql.exec(query, ...values).toArray()[0]; }
  /** Takes one report in, or says why not: 'day' (full for today), 'share' (this part of the senders had enough today), 'visit'. */
  add(report, now = Date.now()) {
    try {
      return this.storage.transactionSync(() => this.put(report, now));
    } catch (e) {
      this.sums = undefined;
      throw e;
    }
  }
  put({ id, body, test, share }, now) {
    const { most } = this, at = new Date(now).toISOString(), day = at.slice(0, 10), size = new TextEncoder().encode(body).length;
    if (this.sql.databaseSize > most.file) return 'day';
    if (this.sums?.day !== day) this.wake(day, now);
    const { sums } = this, key = test ? -1 : share;
    const mine = sums.shares.get(key) ?? { rows: 0, bytes: 0 };
    if (test ? mine.rows >= most.tests || mine.bytes + size > most.shareBytes : sums.rows >= most.rows || sums.bytes + size > most.bytes) return test ? 'share' : 'day';
    if (!test && (mine.rows >= most.shareRows || mine.bytes + size > most.shareBytes)) return 'share';
    const visit = (this.one('SELECT bytes FROM visits WHERE id = ?', id)?.bytes ?? 0) + size;
    if (visit > most.visit) return 'visit';
    if (!test && sums.total + size > most.total && !this.room(size)) return 'day';
    this.sql.exec('INSERT INTO reports (n, at, id, test, body) VALUES (?, ?, ?, ?, ?)', ++sums.last, at, id, test ? 1 : 0, body);
    this.sql.exec('INSERT INTO visits VALUES (?1, ?2, ?3) ON CONFLICT (id) DO UPDATE SET day = ?2, bytes = ?3', id, day, visit);
    mine.rows++; mine.bytes += size;
    sums.shares.set(key, mine);
    this.sql.exec('INSERT INTO days VALUES (?1, ?2, ?3, ?4) ON CONFLICT (day, share) DO UPDATE SET rows = ?3, bytes = ?4', day, key, mine.rows, mine.bytes);
    if (test) this.sql.exec('DELETE FROM reports WHERE test = 1 AND n <= (SELECT n FROM reports WHERE test = 1 ORDER BY n DESC LIMIT 1 OFFSET ?)', most.testsKept);
    else { sums.rows++; sums.bytes += size; sums.total += size; }
    return 'ok';
  }
  /** The first report of a day: what is too old goes, and of the days before only their sums stay. This reads whole tables, so never after every rest. */
  tidy(day, now) {
    this.forget(new Date(now - this.most.days * 864e5).toISOString().slice(0, 10));
    this.sql.exec('DELETE FROM visits WHERE day < ?', new Date(now - 2 * 864e5).toISOString().slice(0, 10));
    this.sql.exec('DELETE FROM days WHERE day < ? AND share < 0', day);
    for (const d of this.sql.exec('SELECT day, SUM(rows) AS rows, SUM(bytes) AS bytes FROM days WHERE day < ? GROUP BY day HAVING COUNT(*) > 1', day).toArray()) {
      this.sql.exec('DELETE FROM days WHERE day = ?', d.day);
      this.sql.exec('INSERT INTO days VALUES (?, 0, ?, ?)', d.day, d.rows, d.bytes);
    }
  }
  /** Counts what is there: on the first report after a rest, which is every few seconds when one person plays, and on the first of a day. */
  wake(day, now) {
    if (!this.one('SELECT day FROM days WHERE day = ? LIMIT 1', day)) this.tidy(day, now);
    const shares = new Map(this.sql.exec('SELECT share, rows, bytes FROM days WHERE day = ?', day).toArray().map((s) => [s.share, { rows: s.rows, bytes: s.bytes }]));
    const real = [...shares].filter(([k]) => k >= 0).map(([, s]) => s);
    this.sums = {
      day, shares, rows: real.reduce((a, s) => a + s.rows, 0), bytes: real.reduce((a, s) => a + s.bytes, 0),
      total: this.one('SELECT COALESCE(SUM(bytes), 0) AS b FROM days WHERE share >= 0').b,
      last: Math.max(this.one('SELECT COALESCE(MAX(n), 0) AS n FROM logs').n, this.one('SELECT COALESCE(MAX(n), 0) AS n FROM reports').n),
    };
  }
  /** Everything from before that day goes. Reports lie in the order of time, so the first to stay ends the search. */
  forget(day) {
    const first = this.one('SELECT n FROM reports WHERE at >= ? ORDER BY n LIMIT 1', day);
    this.sql.exec('DELETE FROM reports WHERE n < ?', first?.n ?? Number.MAX_SAFE_INTEGER);
    this.sql.exec('DELETE FROM days WHERE day < ?', day);
  }
  /** Full: first our own tests go, then the oldest day, and so on. Says whether there is room now. */
  room(size) {
    this.sql.exec('DELETE FROM reports WHERE test = 1');
    for (let left = 400; left > 0 && this.sums.total + size > this.most.total; left--) {
      const next = this.one('SELECT day FROM days WHERE day > (SELECT MIN(day) FROM days WHERE share >= 0) AND share >= 0 ORDER BY day LIMIT 1');
      if (!next) return false;
      this.forget(next.day);
      this.sums.total = this.one('SELECT COALESCE(SUM(bytes), 0) AS b FROM days WHERE share >= 0').b;
    }
    return this.sums.total + size <= this.most.total;
  }
  /** The number before the first report of that time, by halving: reports lie in the order of time. */
  before(table, at) {
    let low = 0, high = this.one(`SELECT COALESCE(MAX(n), 0) AS n FROM ${table}`).n;
    while (low < high) {
      const n = Math.floor((low + high) / 2), row = this.one(`SELECT n, at FROM ${table} WHERE n > ? ORDER BY n LIMIT 1`, n);
      if (row && row.at < at) low = row.n;
      else high = n;
    }
    return low;
  }
  /** Up to 200 reports after number n, those of the old store first. `days`: none that are older. */
  since(n, days = 0, now = Date.now()) {
    const at = days > 0 && days < 1000 ? new Date(now - days * 864e5).toISOString() : '';
    const out = [];
    let size = 0;
    for (const table of ['logs', 'reports']) {
      for (const row of this.sql.exec(`SELECT * FROM ${table} WHERE n > ? ORDER BY n LIMIT ${200 - out.length}`, at ? Math.max(n, this.before(table, at)) : n)) {
        out.push(row);
        if ((size += row.body.length) > 8 * MB) return out;
      }
      if (out.length >= 200) break;
    }
    return out;
  }
}

/** Whom a limit counts as one: an address, or the network of one home where there are endless addresses. Used for counting only, never kept. */
export function sender(req, groups = 4) {
  const ip = req.headers.get('cf-connecting-ip') ?? '';
  if (!ip.includes(':')) return ip || 'unknown';
  const [a, b] = ip.split('::'), left = a ? a.split(':') : [], right = b ? b.split(':') : [];
  const all = b === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return all.slice(0, groups).map((g) => Number.parseInt(g, 16).toString(16)).join(':');
}
/** One of 64 shares of all senders. The store counts by share, so one sender cannot use up the day, and a share says nothing about who it was. */
export function share(req) {
  let h = 2166136261;
  for (const c of sender(req, 3)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h ^ (h >>> 15)) >>> 26;
}
const allowed = async (limiter, key, delta = 1) => !limiter || (await limiter.limit({ key, delta })).success;
/** The body, or nothing once it is longer than it may be. It is not trusted to say its own length. */
async function read(req, most) {
  if (!req.body) return '';
  const reader = req.body.getReader(), chunks = [];
  const late = setTimeout(() => reader.cancel().catch(() => {}), 15_000);
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > most) { reader.cancel().catch(() => {}); return undefined; }
      chunks.push(value);
    }
  } finally { clearTimeout(late); }
  return new TextDecoder().decode(await new Blob(chunks).arrayBuffer());
}
/** Until when the store need not be asked, because it said it is full: for all, or for one share. */
const full = new Map();
const isFull = (key, now) => (full.get(key) ?? 0) > now;

/** The door of /log. The cheap questions come first, and the store is woken last. */
async function take(req, env, url, logs) {
  if (req.method !== 'POST') return none(405);
  // Browsers say where a request comes from. Others can lie, so this keeps out only other websites.
  if (req.headers.get('origin') !== url.origin || (req.headers.get('sec-fetch-site') ?? 'same-origin') !== 'same-origin') return none(403);
  if (!/^(text\/plain|application\/json)\b/.test(req.headers.get('content-type') ?? '')) return none(415);
  if (Number(req.headers.get('content-length') ?? 0) > TOO_MUCH) return none(413);
  const now = Date.now(), group = share(req);
  if (isFull('day', now) || isFull(group, now)) return none(429);
  if (!(await allowed(env.EACH, sender(req))) || !(await allowed(env.ALL, 'log'))) return none(429);
  const body = await read(req, TOO_MUCH);
  if (body === undefined) return none(413);
  let report;
  try {
    const { id, n, lines, test } = JSON.parse(body);
    if (typeof id !== 'string' || !/^[a-z0-9]{6,20}$/.test(id) || !Array.isArray(lines)) return none(400);
    const kept = clean(lines);
    if (!kept.length) return none(400);
    report = { id, share: group, test: test === true || /Headless/.test(req.headers.get('user-agent') ?? ''), body: JSON.stringify({ n: Math.min(1e6, Math.max(0, Math.trunc(Number(n)) || 0)), lines: kept }) };
  } catch { return none(400); }
  const answer = await logs().add(report);
  if (answer === 'ok') return none(204);
  if (answer === 'day' || (answer === 'share' && !report.test)) full.set(answer === 'day' ? 'day' : group, now + 300_000);
  return none(429);
}
/** /ice: the relay's servers for our own page, or an empty list. */
async function ice(req, env, url, logs) {
  if (req.method !== 'GET') return none(405);
  // A page that asks its own site sends no Origin. Browsers without Sec-Fetch-Site still say which page it was.
  const from = req.headers.get('origin') ?? url.origin, site = req.headers.get('sec-fetch-site');
  if (from !== url.origin || (site ? site !== 'same-origin' : !(req.headers.get('referer') ?? '').startsWith(`${url.origin}/`))) return none(403);
  const may = await allowed(env.ICE_EACH, sender(req)) && await allowed(env.ICE_ALL, 'ice');
  return Response.json({ iceServers: may ? await hand(env, logs(), share(req)) : [] }, { headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
}
/** Compares without telling by the time it takes how much of the key was right. */
async function same(a, b) {
  const [x, y] = await Promise.all([a, b].map(async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))));
  return x.reduce((off, v, i) => off | (v ^ y[i]), 0) === 0;
}
/** /logs, only for whoever has the key. A wrong key counts for twelve requests: ten a minute, then nothing. */
async function show(req, env, url, logs) {
  if (!env.LOG_KEY || req.method !== 'GET') return none(404);
  if (!(await allowed(env.READ, sender(req)))) return none(429);
  if (!(await same(req.headers.get('authorization') ?? '', `Bearer ${env.LOG_KEY}`))) {
    await allowed(env.READ, sender(req), 11);
    return none(404);
  }
  return Response.json(await logs().since(Number(url.searchParams.get('since')) || 0, Number(url.searchParams.get('days')) || 0), { headers: { 'cache-control': 'no-store' } });
}
export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const logs = () => env.LOGS.get(env.LOGS.idFromName('all'));
    if (url.pathname === '/art/cover.mp4') return part(req, await env.ASSETS.fetch(url));
    try {
      if (url.pathname === '/rooms') {
        const said = rooms(req, env, url, { none, sender, allowed, read });
        ctx.waitUntil(said.catch(() => {}));
        return await said;
      }
      if (url.pathname === '/log') {
        // A page that closes sends its last report and is gone. Without waitUntil Cloudflare then drops what is not done yet.
        const taken = take(req, env, url, logs);
        ctx.waitUntil(taken.catch(() => {}));
        return await taken;
      }
      if (url.pathname === '/ice') return await ice(req, env, url, logs);
      if (url.pathname === '/logs') return await show(req, env, url, logs);
    } catch { return none(503); }
    return none(404);
  },
  async scheduled(_, env) { await watch(env, env.LOGS.get(env.LOGS.idFromName('all'))); },
};
