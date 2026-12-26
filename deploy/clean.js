// What a device may tell the log, field by field. Whatever is not in this list is dropped, and nothing here is trusted: anybody can send to /log.
/** Text without control, direction or invisible characters, and without what follows # or ? in an address: an invitation has the room's code there. */
export const text = (most) => (v) => (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
  ? String(v).slice(0, most * 2).replace(/\S+/g, (w) => (w.includes('://') ? w.replace(/[?#][^:)]*/g, '') : w)).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]+/gu, ' ').slice(0, most) : undefined);
const number = (v) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e13 ? Math.round(v * 1000) / 1000 : undefined);
const yes = (v) => (typeof v === 'boolean' ? v : undefined);
const numbers = (most) => (v) => (Array.isArray(v) ? v.slice(0, most).map((a) => number(a) ?? 0) : undefined);
const parts = (fields) => (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out = {};
  for (const [name, rule] of Object.entries(fields)) {
    const good = Object.hasOwn(v, name) ? rule(v[name]) : undefined;
    if (good !== undefined) out[name] = good;
  }
  return out;
};
const word = text(24);
const only = (form) => (v) => (typeof v === 'string' && form.test(v) ? v : undefined);
const code = only(/^[a-z0-9]{1,16}$/), hex = only(/^[0-9a-f]{1,1024}$/);
/** Errors quote others: a relay that refuses somebody may say their address. */
const ADDRESS = /\b\d{1,3}(?:\.\d{1,3}){3}\b|(?<![\w:])(?:[0-9a-f]{0,4}:){3,7}[0-9a-f]{0,4}(?![\w:])/gi;
const quoted = (most) => (v) => text(most * 2)(v)?.replace(ADDRESS, '(address)').slice(0, most);
const fault = { text: quoted(400), where: text(120), stack: quoted(900) };
const KINDS = {
  viewport: { after: number, screen: numbers(2), inner: numbers(2), visual: numbers(5), dvh: number, safe: numbers(4), app: number, turn: number, box: numbers(4) },
  device: { browser: text(300), cores: number, memory: number, screen: numbers(3), window: numbers(2), touch: number, card: text(160) },
  error: fault, 'console-error': fault, 'console-warn': fault,
  unsent: { status: number }, 'graphics-lost': {}, 'graphics-back': {}, 'mouse-lock-refused': {},
  tab: { hidden: yes },
  back: { last: word, visits: number, matches: number, days: number },
  step: { what: word, ms: number },
  press: { what: word },
  screen: { what: word, people: number },
  stop: { ms: number, doing: word },
  voice: { on: yes, mic: yes, muted: yes, problem: word, friends: number, heard: number },
  // A moment that was shared: film or picture, and how it was made. Nothing of what is in it.
  clip: { gave: word, why: word, sound: word, chip: yes, ready: yes, again: yes, stopped: yes, ms: number, long: number, kb: number, wide: number, high: number },
  net: { trip: number, delay: number, far: number, snaps: number, broken: number },
  // How a line to a friend came about, or that it did not. Never an address.
  line: { way: only(/^(direct|relay|failed)$/), ms: number, had: yes },
  join: { ms: number, relays: number, failed: yes, why: word },
  // The match, from src/diary.ts. `m` is its time in seconds, `who` and `by` are seats.
  match: {
    id: code, map: number, me: number, host: yes, players: number, people: number, role: word, look: number, killer: word, lesson: yes, round: number, twist: word, m: number, parts: number,
    boat: numbers(2), half: number, land: hex, places: text(900), locks: text(120),
  },
  at: { m: number, p: numbers(40) },
  ev: { m: number, what: word, who: number, x: number, z: number, n: number, s: number, by: number, item: word, lock: number, way: word },
  sum: { m: number, who: number, up: number, hid: number, dull: number, camp: number, near: number, blows: number, hits: number, e: number, f: number, g: number, gate: number, first: numbers(12), vain: text(300) },
  end: { m: number, won: yes, state: word, away: number, by: number },
  leave: { m: number, state: word, how: word, s: number, n: number, lesson: yes },
  whole: { m: number, roles: numbers(10), states: numbers(10), bots: numbers(10), won: numbers(10) },
  phase: { phase: word, map: number, players: number, voice: parts({ on: yes, muted: yes, mic: yes, problem: text(40), friends: text(60) }) },
  speed: { phase: word, doing: word, level: word, step: number, stops: number, stood: number, fps: number, mid: number, p99: number, worst: number, slow: number, draw: parts({ calls: number, triangles: number, sharp: number }), heap: number, sound: parts({ state: word, gaps: number, lost: number }) },
  loaded: { build: text(40), down: number, paint: number, load: number, files: number, bytes: number },
};
/** The lines of one report, at most 400, as they may be kept. */
export function clean(lines) {
  const out = [];
  for (const line of lines.slice(0, 400)) {
    const kind = line && typeof line === 'object' && typeof line.kind === 'string' && Object.hasOwn(KINDS, line.kind) ? line.kind : undefined;
    if (kind) out.push({ t: number(line.t) ?? 0, kind, ...parts(KINDS[kind])(line) });
  }
  return out;
}
