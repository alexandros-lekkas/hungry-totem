/**
 * Parts that want thinking where they lie, in any place. Whoever stands at a part works on the side of it they stand on, so a thumb
 * never has to aim. Logs lie crossed over the propeller, and only the one on top comes off. A wrong pull shakes the heap, and nothing goes back. Three pointers stand round the fuel can:
 * all must point at it, and turning one turns another as well.
 *
 * Everything there is to know is `stuck`, and the number of the island: how far it has come, and which way the handles lie, chosen once by
 * the host. So every screen draws the same, whatever stands about there by now, and nothing more is sent.
 */
import { ON_GROUND, isJammed, isLocked, type Game, type Item, type Player, type World } from './game';
import { cos, sin } from './exact';
import { DECOR, dist, fits, floorHeight, makeRng, type DecorKind } from './island';
import { angleBetween, canTouch, reach } from './move';
import { LONG } from './toll';

export const LOGS = 4;
export const POINTERS = 3;
/** From this number on a sign's `item` is a handle: ten times the part, and which log or pointer. */
export const HANDLES = 1000;
const REACH = 2.1;
/** Seconds between two turns or pulls at one part. */
const PAUSE = 0.35;
/** And after a wrong pull, for whoever pulled: looking is quicker than trying them all. */
const WRONG = 1;
/** How far round the heap, in radians, the next log may lie once the one on your side is gone. */
const BESIDE = 1.2;

/** The first night's island (FIRST_MAP in school/first.ts) teaches, and leaves them out. */
const FIRST = 89;
type Seen = Pick<World, 'map' | 'players' | 'items'> & Partial<Pick<World, 'vaults' | 'duel' | 'lesson' | 'props'>>;
const luck = (map: number, id: number) => makeRng(((map % 900007) + 7) * 31 + id * 977);

/** Added to `stuck` while a part is a riddle, so every guest can tell from what they are sent anyway. */
export const TIED = 100;
export const isKnot = (i: Pick<Item, 'stuck'>): boolean => i.stuck > TIED;
/** Below this is how far it has come, above it which way each handle lies. */
const STATES = 128, SHOOK = 8, STEPS = 24, STEP = 6.283185307 / STEPS;
const left = (stuck: number): number => Math.max(0, Math.round(stuck) - TIED) % STATES;
const code = (stuck: number): number => Math.floor((Math.round(stuck) - TIED) / STATES) * STATES;

/** Things that are drawn wider than what stops you: how far their middle has to be away, or logs would stick in them. */
const WIDE: Partial<Record<DecorKind, number>> = { trampoline: 2.9, hammock: 2.8, rowboat: 2.4, locker: 1.7, dummy: 1.6, dead: 1.4, fern: 1.6, flower: 1.6, bush: 1.9, reeds: 1.5 };
/** Nor under the edge of the circus tent, where its curtains hang. */
const free = (i: Item): boolean => DECOR.every((d) => (d.kind === 'bigtop' ? Math.abs(dist(d, i) - 10.7) > 1.6 : dist(d, i) > (WIDE[d.kind] ?? 0) * d.scale));

/** One hard riddle a night for up to four, two from five on. A locked house is one of them. The other part comes loose as ever, and so does one in a cramped place. */
function riddles(w: Seen): Item[] {
  if (w.duel || w.lesson || w.map === FIRST) return [];
  const most = (w.players.length < 5 ? 1 : 2) - (w.vaults?.length ?? 0);
  // Six and more look for four parts: of two alike only the first.
  const found = w.items.filter((i) => (isJammed(i) || isLocked(i)) && w.items.find((o) => o.kind === i.kind && !w.vaults?.some((v) => v.item === o.id)) === i
    && fits({ x: i.x, y: i.y, z: i.z }, i.kind === 'propeller' ? 0.6 : 1, 1.5) && free(i));
  if (luck(w.map, 99)() < 0.5) found.reverse();
  return found.slice(0, Math.max(0, most));
}

/** The logs from the top down, or the pointers in the order in which each turns the next. */
export function orderOf(w: Seen, i: Item): number[] {
  const dice = luck(w.map, i.id);
  const order = Array.from({ length: i.kind === 'propeller' ? LOGS : POINTERS }, (_, k) => k);
  for (let k = order.length - 1; k > 0; k--) { const j = Math.floor(dice() * (k + 1)); [order[k], order[j]] = [order[j], order[k]]; }
  return order;
}

/** Quarter turns of each pointer away from the can. */
export const turnsOf = (stuck: number): number[] => { const n = Math.max(0, left(stuck) - 1); return [n % 4, (n >> 2) % 4, n >> 4]; };
const packed = (t: number[]): number => (t.some(Boolean) ? 1 + t[0] + t[1] * 4 + t[2] * 16 : 0);
/** The next bit up only turns with every wrong pull, so that every screen shows it. */
export const logsOn = (stuck: number): number => Math.min(LOGS, left(stuck) % SHOOK);

/** The next pointer to turn, or log to pull. */
export function nextOf(w: Seen, i: Item): number {
  const order = orderOf(w, i);
  if (i.kind === 'propeller') return order[LOGS - logsOn(i.stuck)];
  const t = turnsOf(i.stuck);
  return order.find((k) => t[k]) ?? order[0];
}

/** What one press at side `k` makes of it. */
export function pressed(w: Seen, i: Item, k: number): number {
  const order = orderOf(w, i);
  if (i.kind === 'propeller') {
    const on = logsOn(i.stuck), shook = left(i.stuck) - on;
    if (order[LOGS - on] !== k) return TIED + code(i.stuck) + on + (shook ? 0 : SHOOK);
    return on > 1 ? TIED + code(i.stuck) + shook + on - 1 : 0;
  }
  const t = turnsOf(i.stuck);
  t[k] = (t[k] + 1) % 4;
  const next = order[order.indexOf(k) + 1];
  if (next !== undefined) t[next] = (t[next] + 1) % 4;
  return packed(t) && TIED + code(i.stuck) + packed(t);
}

/** Flat on whatever is under it, since nothing moves it from here on (`hold` in physics.ts). */
export function layDown(i: Item): void {
  const under = (x: number, z: number) => floorHeight(i.x + x, i.z + z, i.y, 0.05);
  const at = 0.2, [c, e, w, s, n] = [under(0, 0), under(at, 0), under(-at, 0), under(0, at), under(0, -at)];
  let [dx, dz] = [(e - w) / (2 * at), (n - s) / (2 * at)];
  i.y = Math.max(c, (e + w) / 2, (s + n) / 2);
  // Over an edge or a step it lies level, on the highest.
  if (i.y - Math.min(c, (e + w) / 2, (s + n) / 2) > 0.07 || Math.max(Math.abs(dx), Math.abs(dz)) > 0.9) [dx, dz, i.y] = [0, 0, Math.max(c, e, w, s, n)];
  const up = 1 / Math.sqrt(1 + dx * dx + dz * dz), long = Math.sqrt(2 + 2 * up);
  i.q = [(dz * up) / long, 0, (dx * up) / long, long / 2];
}

/** How it lies when the night begins: never nearly done. */
export function tieKnots(w: Seen): void {
  for (const i of riddles(w)) {
    const base = TIED + STATES * layOut(w, i).reduceRight((sum, k) => sum * STEPS + k, 0);
    layDown(i);
    if (i.kind === 'propeller') { i.stuck = base + LOGS; continue; }
    const dice = luck(w.map, i.id + 40);
    const t = [0, 0, 0];
    // From the solution backwards, so many turns by the right order.
    for (const k of orderOf(w, i)) t[k] = 1 + Math.floor(dice() * 3);
    i.stuck = base + packed(t);
  }
}

/** Which way each log or pointer shall lie, in steps of 15 degrees: only where somebody can stand, and as far apart as there is room. Asked once, by the host. */
function layOut(w: Seen, i: Item): number[] {
  const n = i.kind === 'propeller' ? LOGS : POINTERS;
  const from = Math.floor(luck(w.map, i.id + 80)() * STEPS);
  const seat = { x: i.x, y: floorHeight(i.x, i.z, i.y + 0.4, 0.2), z: i.z };
  const free = Array.from({ length: STEPS }, (_, k) => (from + k) % STEPS).filter((k) => {
    const at = { x: i.x + sin(k * STEP) * 1.25, z: i.z + cos(k * STEP) * 1.25, y: 0 };
    at.y = floorHeight(at.x, at.z, seat.y + 0.7, 0.3);
    return Math.abs(at.y - seat.y) < 0.8 && fits(at, 0.34, 1.6) && canTouch(at, seat);
  });
  // Rather not where a barrel stands, though that can be moved.
  const bare = free.filter((k) => !w.props?.some((o) => dist(o, { x: i.x + sin(k * STEP) * 1.25, z: i.z + cos(k * STEP) * 1.25 }) < 0.85 && Math.abs(o.y - seat.y) < 1.5));
  const room = (list: number[], k: number) => Math.min(...list.map((b) => Math.abs(angleBetween(k * STEP, b * STEP))));
  const spread = (from: number[]) => {
    const list = [from[0]];
    while (list.length < n) list.push(from.reduce((best, k) => (room(list, k) > room(list, best) + 0.001 ? k : best), from[0]));
    return list;
  };
  const wide = (list: number[]) => list.every((k, at) => list.every((o, j) => j === at || Math.abs(angleBetween(k * STEP, o * STEP)) > 0.7));
  if (bare.length) { const list = spread(bare); if (wide(list)) return list; }
  return free.length ? spread(free) : Array.from({ length: n }, (_, k) => (from + Math.round((k * STEPS) / n)) % STEPS);
}
const sides = new Map<number, number[]>();
/** Which way from the part each log or pointer lies. It is in `stuck`, so everybody has the same. */
export function sidesOf(i: Pick<Item, 'stuck' | 'kind'>): number[] {
  let code = Math.floor(Math.max(0, Math.round(i.stuck) - TIED) / STATES);
  const key = code * 2 + (i.kind === 'propeller' ? 1 : 0);
  let list = sides.get(key);
  if (list) return list;
  list = [];
  for (let k = i.kind === 'propeller' ? LOGS : POINTERS; k > 0; k--) { list.push((code % STEPS) * STEP); code = Math.floor(code / STEPS); }
  if (sides.size > 60) sides.clear();
  sides.set(key, list);
  return list;
}

/** The part somebody works on or could work on, and the side of it they stand on: -1 where nothing is left to pull. */
export function knotFor(w: Seen, p: Player): { item: Item; k: number } | undefined {
  if (p.role === 'killer' || p.status !== 'up' || p.carry >= 0 || p.grip >= 0 || p.hiding >= 0 || p.seat) return undefined;
  const item = w.items.find((i) => i.stuck > 0 && i.holder === ON_GROUND && reach(p, i) < REACH && isKnot(i));
  if (!item) return undefined;
  const a = Math.atan2(p.x - item.x, p.z - item.z);
  const off = sidesOf(item).map((b) => Math.abs(angleBetween(a, b)));
  let k = off.indexOf(Math.min(...off));
  if (item.kind === 'propeller') {
    // A log that is off is gone. The nearest that still lies there, if it is on this side.
    const gone = orderOf(w, item).slice(0, LOGS - logsOn(item.stuck));
    if (gone.includes(k)) {
      const rest = off.map((o, n) => (gone.includes(n) ? 9 : o));
      k = Math.min(...rest) < BESIDE ? rest.indexOf(Math.min(...rest)) : -1;
    }
  }
  return { item, k };
}
/** Somebody stands at it with their hands free, and does not only run past. The same on every screen. */
export const knotting = (w: Seen, p: Player): Item | undefined => (p.speed < 1.5 ? knotFor(w, p)?.item : undefined);

const last = new WeakMap<Item, number>();
const wrong = new WeakMap<Player, number>();
const within = (now: number, then = -9, pause: number): boolean => Math.abs(now - then) < pause;
/** One press of E, and at what. */
export function tapKnot(game: Game, p: Player): Item | undefined {
  const w = game.world;
  const at = knotFor(w, p);
  if (!at || at.k < 0) return undefined;
  const { item, k } = at;
  if (within(w.time, last.get(item), PAUSE) || within(w.time, wrong.get(p), WRONG)) return item;
  last.set(item, w.time);
  const before = item.stuck;
  item.stuck = pressed(w, item, k);
  const off = item.kind === 'fuel can' || logsOn(item.stuck) < logsOn(before);
  if (!off) wrong.set(p, w.time);
  game.sound(item.stuck <= 0 ? 'unlock' : item.kind === 'fuel can' ? 'clang' : off ? 'pull' : 'creak', item, item.stuck > 0 ? LONG : 0);
  return item;
}

interface Mark { x: number; y: number; z: number }
const marks = new Map<string, Mark[]>();
/** What of it somebody has to see: the middle, and the end of every log or the head of every pointer. */
export function marksOf(i: Item): Mark[] {
  const all = sidesOf(i), key = `${i.kind} ${i.x.toFixed(1)} ${i.z.toFixed(1)} ${all[0]} ${all[1]} ${all[2]}`;
  let list = marks.get(key);
  if (list) return list;
  const [far, high] = i.kind === 'propeller' ? [1.05, 0.35] : [0.82, 0.6];
  list = [{ x: i.x, y: i.y + 0.4, z: i.z }, ...all.map((a) => ({ x: i.x + sin(a) * far, y: i.y + high, z: i.z + cos(a) * far }))];
  if (marks.size > 60) marks.clear();
  marks.set(key, list);
  return list;
}
