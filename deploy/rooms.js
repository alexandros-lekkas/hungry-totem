// The list of open rooms behind Play. A host says "here I am" at every change and every half minute, whoever looks for a game asks for the list.
// Safety: a word counts only when it is signed with the room's own key pair, from which its code is made (src/net/proof.ts). So nobody can list,
// change or remove a room of somebody else. Nothing about a sender is kept or shown. When the day's share is used up the list is empty, and codes work as before.
import { decent } from '../src/net/names';

export const ROOMS = {
  /** A room is gone so long after its last word. */
  life: 75_000,
  /** One answer serves everybody for so long. */
  fresh: 3000,
  /** Rooms in all, in one answer, and of one sender. */
  most: 150, shown: 50, each: 3,
  /** Rooms the list does not know yet: checking one is dear, so only so many a minute, from all and from one sender. */
  new: 60, newEach: 6,
  /** Questions and words of a day. Cloudflare gives the account 100,000 for nothing, and the log and the relay need theirs. */
  day: 45_000,
  /** How often a day the list is written down. The log may use up 97,000 of the 100,000 rows (test/log.test.mjs). */
  writes: 2500,
  /** Never written down more often than this, but for a room that comes or goes. */
  rest: 45_000,
};
/** Staging has a list of its own, and shares what is free. */
export const STAGING = { ...ROOMS, day: 5000, writes: 300 };
const TOO_LONG = 1500;
const SEATS = 8;

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const PAIR = { name: 'ECDSA', namedCurve: 'P-256' };
const bytes = (text) => new TextEncoder().encode(text);
const unhex = (text) => new Uint8Array(text.match(/../g).map((v) => parseInt(v, 16)));
/** The same as `proves` and `codeOf` in src/net/proof.ts. That file makes a key as it loads, which Cloudflare forbids here. `known`: this key made this code before. */
async function proves(key, sign, code, line, known) {
  if (!/^[0-9a-f]{130}$/.test(key) || !/^[0-9a-f]{128}$/.test(sign)) return false;
  try {
    const open = await crypto.subtle.importKey('raw', unhex(key), PAIR, false, ['verify']);
    if (!(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, open, unhex(sign), bytes(`${code} ${line}`)))) return false;
    if (known) return true;
    const from = await crypto.subtle.importKey('raw', unhex(key), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes('hungry totem room'), iterations: 100_000 }, from, 160);
    return Array.from(new Uint32Array(bits), (v) => LETTERS[v % LETTERS.length]).join('') === code;
  } catch { return false; }
}

const whole = (v, least, most) => (Number.isInteger(v) && v >= least && v <= most ? v : undefined);
/** What a host said, or nothing when it is not what a host says. */
function read(text) {
  try {
    const { code, n, gone, host, look, people, playing, build } = JSON.parse(text);
    if (typeof code !== 'string' || !/^[A-HJ-NP-Z]{5}$/.test(code) || whole(n, 1, Number.MAX_SAFE_INTEGER) === undefined) return undefined;
    if (gone === true) return { code, n, gone };
    if (whole(people, 1, SEATS) === undefined || whole(look, 0, 0xffffffff) === undefined || typeof playing !== 'boolean' || typeof build !== 'string' || !/^[\w.-]{1,60}$/.test(build)) return undefined;
    return { code, n, row: { host: decent(host), look, people, playing, build } };
  } catch { return undefined; }
}

/**
 * The list itself, in the one object that everybody's questions reach. Cloudflare throws its memory away after ten quiet seconds,
 * so a copy is written down: rooms only, never who sent them.
 */
export class Rooms {
  rooms = new Map();
  /** Rooms that said goodbye. An older word that comes late does not bring them back. */
  left = new Map();
  /** Who listed what, only in memory and only as a number that means nothing elsewhere. */
  salt = crypto.randomUUID();
  tries = { minute: 0, all: 0, by: new Map() };
  day = '';
  used = 0;
  writes = 0;
  saved = -Infinity;
  constructor(storage, most = ROOMS) { this.storage = storage; this.most = most; }

  wake() {
    return (this.woken ??= this.storage.get('rooms').then((kept) => {
      if (!kept) return;
      for (const [code, room] of kept.rooms) this.rooms.set(code, room);
      ({ day: this.day, used: this.used, writes: this.writes, saved: this.saved } = kept);
    }));
  }
  /** What is over goes. Says whether today's share is used up. */
  tidy(now, passed) {
    const day = new Date(now).toISOString().slice(0, 10);
    if (day !== this.day) Object.assign(this, { day, used: 0, writes: 0 });
    this.used += passed;
    for (const [code, room] of this.rooms) if (room.until <= now) this.rooms.delete(code);
    for (const [code, { until }] of this.left) if (until <= now) this.left.delete(code);
    return this.used > this.most.day;
  }
  save(now, atOnce) {
    if (this.writes >= this.most.writes || (!atOnce && now - this.saved < this.most.rest)) return;
    this.writes++;
    this.saved = now;
    void this.storage.put('rooms', { day: this.day, used: this.used, writes: this.writes, saved: now, rooms: [...this.rooms].map(([code, { from, ...room }]) => [code, room]) });
  }

  /** `passed`: how many requests came to the door since it last asked here, this one included. */
  async list(passed, now = Date.now()) {
    await this.wake();
    const had = this.rooms.size;
    if (this.tidy(now, passed)) return { full: true, rooms: [], wait: 600 };
    if (had && !this.rooms.size) this.save(now, true);
    const share = this.used / this.most.day;
    // Those who still wait come first. Among them nobody moves, or one would tap the wrong one.
    const rooms = [...this.rooms].sort(([, a], [, b]) => +a.playing - +b.playing || a.since - b.since)
      .map(([code, { host, look, people, playing, build }]) => ({ code, host, look, people, most: SEATS, playing, build }));
    return { rooms, wait: share < 0.5 ? 5 : share < 0.75 ? 10 : 20 };
  }

  /** Whether this sender may try with one more unknown room. */
  mayTry(from, now) {
    const minute = Math.floor(now / 60_000);
    if (this.tries.minute !== minute) this.tries = { minute, all: 0, by: new Map() };
    const mine = this.tries.by.get(from) ?? 0;
    if (mine >= this.most.newEach || this.tries.all >= this.most.new) return false;
    this.tries.by.set(from, mine + 1);
    this.tries.all++;
    return true;
  }
  /** Answers with a status, and with the number of the last word when this one is no newer. */
  async say({ text, key, sign }, sender, passed, site, now = Date.now()) {
    await this.wake();
    if (this.tidy(now, passed)) return { status: 429 };
    const word = read(text);
    if (!word) return { status: 400 };
    const from = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes(this.salt + sender)))].slice(0, 8).join('.');
    const known = this.rooms.get(word.code);
    if (!known && word.gone) return { status: 204 };
    const full = () => [...this.rooms].filter(([code, room]) => code !== word.code && room.from === from).length >= this.most.each || (!this.rooms.has(word.code) && this.rooms.size >= this.most.most);
    if (!word.gone && full()) return { status: 429 };
    if (known ? known.key !== key : !this.mayTry(from, now)) return { status: known ? 403 : 429 };
    if (!(await proves(key, sign, word.code, `list ${site} ${text}`, !!known))) return { status: 403 };
    // While that was looked into, others were heard.
    const old = this.rooms.get(word.code), last = Math.max(old?.n ?? 0, this.left.get(word.code)?.n ?? 0);
    if (word.n <= last) return { status: 409, last };
    if (word.gone) {
      this.rooms.delete(word.code);
      if (this.left.size < 1000) this.left.set(word.code, { n: word.n, until: now + this.most.life });
    } else {
      if (full()) return { status: 429 };
      this.left.delete(word.code);
      this.rooms.set(word.code, { ...word.row, key, n: word.n, from, since: old?.since ?? now, until: now + this.most.life });
    }
    this.save(now, !!word.gone || !old);
    return { status: 204 };
  }
}

// --- The door, in every place of Cloudflare's ---------------------------------------------------------------

/** The last answer here, and the requests nobody has counted yet. */
let seen = { at: -Infinity, rooms: [], wait: 5 };
let passed = 0;
let shut = 0;
export const forget = () => { seen = { at: -Infinity, rooms: [], wait: 5 }; passed = shut = 0; };
const counted = () => { const n = passed; passed = 0; return n; };

/** /rooms: GET is the list for one version of the game (?v=), POST a host's word. `door`: what worker.js uses for /log. */
export async function rooms(req, env, url, { none, sender, allowed, read: body }) {
  passed++;
  const now = Date.now(), list = () => env.LOGS.get(env.LOGS.idFromName('rooms'));
  if ((req.headers.get('sec-fetch-site') ?? 'same-origin') !== 'same-origin') return none(403);
  if (req.method === 'GET') {
    if (now >= shut && now - seen.at >= ROOMS.fresh) {
      const old = seen;
      // Whoever asks meanwhile gets the old answer.
      seen = { ...old, at: now };
      try {
        const { full, ...answer } = await list().listRooms(counted(), url.hostname);
        seen = { ...answer, at: now, heard: now };
        if (full) shut = now + 600_000;
      } catch { if (now - (old.heard ?? 0) > 20_000) seen = { at: now, rooms: [], wait: 30 }; }
    }
    const build = url.searchParams.get('v') ?? '', rows = seen.rooms.filter((r) => r.build === build).slice(0, ROOMS.shown).map(({ build: _, ...row }) => row);
    return Response.json({ rooms: rows, wait: seen.wait }, { headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
  }
  if (req.method !== 'POST') return none(405);
  if (req.headers.get('origin') !== url.origin) return none(403);
  if (!/^text\/plain\b/.test(req.headers.get('content-type') ?? '')) return none(415);
  if (now < shut) return none(429);
  // One home counts as one, and so does whoever owns a whole range of addresses.
  const who = sender(req, 3);
  if (!(await allowed(env.EACH, `rooms ${who}`)) || !(await allowed(env.ALL, 'rooms'))) return none(429);
  const text = await body(req, TOO_LONG);
  if (text === undefined) return none(413);
  let word;
  try {
    const said = JSON.parse(text);
    word = { text: said.text, key: said.key, sign: said.sign };
    if (!Object.values(word).every((v) => typeof v === 'string')) return none(400);
  } catch { return none(400); }
  const { status, last } = await list().hearRoom(word, who, counted(), url.hostname);
  return last ? Response.json({ last }, { status }) : none(status);
}
