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
const fault = { text: text(400), where: text(120), stack: text(900) };
const KINDS = {
  device: { browser: text(300), cores: number, memory: number, screen: numbers(3), window: numbers(2), touch: number, card: text(160) },
  error: fault, 'console-error': fault, 'console-warn': fault,
  unsent: { status: number }, 'graphics-lost': {}, 'graphics-back': {}, 'mouse-lock-refused': {},
  tab: { hidden: yes },
  phase: { phase: word, map: number, players: number, voice: parts({ on: yes, muted: yes, mic: yes, problem: text(40), friends: text(60) }) },
  speed: { phase: word, fps: number, mid: number, p99: number, worst: number, slow: number, draw: parts({ calls: number, triangles: number, sharp: number }), heap: number },
  loaded: { build: text(40), load: number, files: number, bytes: number },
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
