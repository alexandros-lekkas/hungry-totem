/**
 * Where the boat parts are, and the ways that lead to them.
 *
 * The host keeps `world.nests` (public: where a part lies or lay), and every browser draws a light over each (render/clues.ts).
 * Marks along the ways are shown only to somebody new: in the first match on their device. Everybody else is to look and think.
 * The ways also find good places to begin a match. Every browser works them out from the nests and the island alone: whole
 * numbers only in the search, and no chance.
 */
import { IN_BOAT, ON_GROUND, isPart, type PartKind, type World } from './game';
import { BLOCKED, BRIDGES, EDGE, GRID, HEIGHTS, MAP, PAVED, ROADS, clearLine, dist, floorAt, isBlocked, landHeight, type Vec2 } from './island';

export interface Nest extends Vec2 {
  y: number;
  /** Which item, and what kind. */
  item: number;
  kind: PartKind;
  /** The part is gone, and this is the way it was carried. */
  went?: number;
  /** Only a light, no marks lead there: the Junkman (gimmick.ts). */
  bare?: true;
}

export type MarkKind = PartKind | 'feet';
export interface Mark extends Vec2 {
  y: number;
  kind: MarkKind;
  /** Which way it points: towards the part. */
  yaw: number;
  /** Metres still to walk. */
  left: number;
  size: number;
  /** Which of the ways to the nest it belongs to. */
  way: number;
}

/** How far out the marks begin, in metres to walk. */
export const REACHES = 115;
/** Closer than this they are thick enough to follow with your eyes down. Further out there is one now and then, on roads. */
const THICK = 45;
/** A part that lies this far from its old place has a new one. */
const MOVED = 11;
const SETTLED = 5;

// --- The host's side --------------------------------------------------------------------------------

const near = (v: number) => Math.round(v * 10) / 10;
const lay = (world: World, id: number): Nest => {
  const { x, y, z, kind } = world.items[id];
  return { item: id, kind: kind as PartKind, x: near(x), y: near(y), z: near(z) };
};

export const firstNests = (world: World): Nest[] => {
  // Marks lie on crates too, and those of the match before stood elsewhere.
  kept.clear();
  return world.items.filter(isPart).map((i) => lay(world, i.id));
};

/** Keeps the nests true. A few times a second is enough. */
export class Nests {
  private still = new Map<number, number>();
  private clock = 0;

  step(world: World, dt: number): void {
    this.clock += dt;
    if (this.clock < 0.25) return;
    const gone = this.clock;
    this.clock = 0;
    for (const part of world.items) {
      if (!isPart(part)) continue;
      const nest = world.nests.findLast((n) => n.item === part.id);
      if (!nest) continue;
      const away = dist(part, nest);
      if (part.holder !== ON_GROUND || part.lost > 0) {
        this.still.set(part.id, 0);
        if (nest.went === undefined && (away > 6 || part.holder === IN_BOAT || part.lost > 0)) nest.went = Math.round(Math.atan2(part.x - nest.x, part.z - nest.z) * 100) / 100;
        continue;
      }
      const still = part.hot > 0 ? 0 : (this.still.get(part.id) ?? 0) + gone;
      this.still.set(part.id, still);
      if (still < SETTLED) continue;
      if (away > MOVED) {
        world.nests.push(lay(world, part.id));
        // One old place each is enough to remember.
        const old = world.nests.filter((n) => n.item === part.id && n !== nest).slice(0, -1);
        world.nests = world.nests.filter((n) => !old.includes(n));
      } else delete nest.went;
    }
  }
}

// --- Everybody's side: from a nest to marks ----------------------------------------------------------

const cell = (p: Vec2) => Math.min(GRID - 3, Math.max(2, Math.round(p.z + EDGE))) * GRID + Math.min(GRID - 3, Math.max(2, Math.round(p.x + EDGE)));
const spot = (c: number): Vec2 => ({ x: (c % GRID) - EDGE, z: Math.floor(c / GRID) - EDGE });
/** Scatter that is the same everywhere. */
const bits = (a: number, b: number) => {
  let h = Math.imul(a ^ (MAP * 31), 0x9e3779b1) ^ Math.imul(b + 77, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35);
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32;
};

let level: Float32Array | undefined;
let levelFor: Uint8Array | undefined;
/** How high feet are on each square. */
function levels(): Float32Array {
  if (level && levelFor === BLOCKED) return level;
  levelFor = BLOCKED;
  level = Float32Array.from(HEIGHTS);
  for (const b of BRIDGES) for (let along = -b.half; along <= b.half; along += 0.5) for (const side of [-0.7, 0, 0.7]) level[cell({ x: b.x + b.dx * along + b.dz * side, z: b.z + b.dz * along - b.dx * side })] = b.y;
  return level;
}

/** For each square: what the way there cost, the square before it, and tenths of a metre walked (-1: not reached). */
interface Reached { cost: Int32Array; back: Int32Array; walked: Int32Array }
let room: Reached | undefined;

const roomy = (n: number): Reached => ({ cost: new Int32Array(n), back: new Int32Array(n), walked: new Int32Array(n) });
/** So many squares are looked at in one step of a search that takes its time: about a millisecond. */
const STEP = 1200;

/** Walking distance from one spot, as far as `most` metres, and the way back to it. `ford`: through shallow water too. Good until the next search in the same room. */
function* flood(own: Reached | undefined, at: Vec2, most: number, ford = false): Generator<void, Reached> {
  const high = levels();
  if (!own && room?.cost.length !== high.length) room = roomy(high.length);
  const { cost, back, walked } = own ?? room!;
  let seen = 0;
  cost.fill(0x7fffffff);
  back.fill(-1);
  walked.fill(-1);
  const steps = [1, -1, GRID, -GRID, GRID + 1, GRID - 1, -GRID + 1, -GRID - 1];
  const start = cell(at);
  // Prices are small whole numbers, so a row of buckets does for a queue.
  const queue: (number[] | undefined)[] = [[start]];
  cost[start] = 0;
  walked[start] = 0;
  for (let price = 0; price < queue.length; price++) {
    const bucket = queue[price];
    if (!bucket) continue;
    if ((seen += bucket.length) > STEP) {
      seen = 0;
      yield;
    }
    for (let i = 0; i < bucket.length; i++) {
      const c = bucket[i];
      if (cost[c] !== price) continue;
      // Inside a house, on a rock or in a pond the part itself may lie on a blocked square: a few steps out are fine.
      const out = walked[c] > 40;
      for (let k = 0; k < 8; k++) {
        const to = c + steps[k];
        if (to < 0 || to >= high.length || (out && (BLOCKED[to] || high[to] < (ford ? -1.2 : 0.15) || Math.abs(high[to] - high[c]) > 0.9))) continue;
        const long = k < 4 ? 10 : 14;
        const far = walked[c] + long;
        if (far > most * 10) continue;
        // Whoever dragged it liked roads, and kept off trees.
        const rough = PAVED[to] > 100 ? 6 : 13 + Math.floor(bits(to >> 2, 5) * 8) + (BLOCKED[to] ? 40 : 0) + (high[to] < 0.15 ? 30 : 0);
        const next = price + Math.round((rough * long) / 10);
        if (next >= cost[to]) continue;
        cost[to] = next;
        back[to] = c;
        walked[to] = far;
        (queue[next] ??= []).push(to);
      }
    }
    queue[price] = undefined;
  }
  return { cost, back, walked };
}

const between = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const turn = (from: Vec2, to: Vec2) => Math.atan2(to.x - from.x, to.z - from.z);

/** From far out to the nest, corners taken off. */
function wayBack(from: number, back: Int32Array, end: Vec2): Vec2[] {
  const line: Vec2[] = [];
  for (let c = from; c >= 0; c = back[c]) line.push(spot(c));
  line[line.length - 1] = { x: end.x, z: end.z };
  return line.map((_, i) => {
    const part = line.slice(Math.max(0, i - 2), i + 3);
    return { x: part.reduce((n, p) => n + p.x, 0) / part.length, z: part.reduce((n, p) => n + p.z, 0) / part.length };
  });
}

/** Marks along a line that ends at the part: far apart at first, then closer and bigger. */
function along(line: Vec2[], kind: MarkKind, way: number, stop: number, even = 0): Mark[] {
  const marks: Mark[] = [];
  let left = 0;
  for (let i = 1; i < line.length; i++) left += dist(line[i - 1], line[i]);
  let next = 0;
  for (let i = 1; i < line.length && left > stop; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const step = dist(a, b);
    next -= step;
    left -= step;
    if (next > 0 || step === 0) continue;
    next = even || 1.5 + Math.min(1, left / THICK) * 1.9 + Math.max(0, left - THICK) * 0.07;
    const yaw = turn(line[Math.max(0, i - 2)], line[Math.min(line.length - 1, i + 2)]);
    const aside = even ? 0 : (bits(Math.round(b.x * 10), Math.round(b.z * 10)) - 0.5) * 0.9;
    const [x, z] = [b.x + Math.cos(yaw) * aside, b.z - Math.sin(yaw) * aside];
    marks.push({ x, z, y: floorAt(x, z, levels()[cell(b)] + 0.6, 0.2).y, kind, yaw, left, size: even ? 1 : 1.35 - 0.45 * Math.min(1, left / THICK), way });
  }
  return marks;
}

/** Every mark that belongs to a nest. */
export const marksOf = (nest: Nest): Mark[] => [...ways(nest), ...footsteps(nest)];

/** The marks that lead to it. Some 10 ms, so keep the answer. */
function ways(nest: Nest): Mark[] {
  const search = searching(nest);
  for (;;) {
    const { done, value } = search.next();
    if (done) return value;
  }
}

/** The same in small steps. Whoever stops between them needs a room of their own. */
function* searching(nest: Nest, own?: Reached): Generator<void, Mark[]> {
  let { back, walked } = yield* flood(own, nest, REACHES);
  // On an islet in the swamp. People wade there, so the marks lead to the water and go on behind it.
  const islet = !walked.some((far) => far > 600);
  if (islet) ({ back, walked } = yield* flood(own, nest, REACHES, true));
  yield;
  const marks: Mark[] = [];
  // Marks begin on roads, where people walk, on different sides.
  const starts: { c: number; from: number; score: number }[] = [];
  const add = (p: Vec2, bonus: number) => {
    const c = cell(p);
    const far = walked[c] / 10;
    if (far > 24) starts.push({ c, from: turn(nest, p), score: far + bonus });
  };
  for (const road of ROADS) for (let i = 0; i < road.length; i += 3) add(road[i], 0);
  if (starts.length < 12) for (let c = 0; c < walked.length; c += 7) if (walked[c] > 300) add(spot(c), -40);
  starts.sort((a, b) => b.score - a.score || a.c - b.c);
  const used: number[] = [];
  let last: Vec2[] = [];
  for (const s of starts) {
    if (used.length === 3) break;
    if (used.some((a) => between(a, s.from) < 1.25)) continue;
    used.push(s.from);
    yield;
    // Where two ways meet, one line of marks is enough.
    last = wayBack(s.c, back, nest);
    for (const m of along(last, nest.kind, used.length - 1, 1.3)) if ((!islet || m.y > 0.04) && marks.every((o) => dist(o, m) > 1.1)) marks.push(m);
  }
  // The last steps are the ones that count: nobody should have to guess there.
  if (last.length && !marks.some((m) => dist(m, nest) < 3)) {
    const end = along(last, nest.kind, used.length - 1, 0.6, 0.5).filter((m) => m.left < 3.5 && m.left > 0.9 && (!islet || m.y > 0.04)).at(-1);
    // Water all round: then on the dry spot itself, beside the part.
    const [x, z] = [1, -1].flatMap((d) => [[nest.x + d, nest.z], [nest.x, nest.z + d]]).sort((p, q) => landHeight(q[0], q[1]) - landHeight(p[0], p[1]))[0];
    marks.push({ ...(end ?? { x, z, y: floorAt(x, z, landHeight(x, z) + 0.6, 0.2).y, kind: nest.kind, yaw: turn({ x, z }, nest), left: 1, way: used.length - 1 }), size: 1.35 });
  }
  return marks;
}

/** The steps of whoever carried the part off. */
function footsteps(nest: Nest): Mark[] {
  const marks: Mark[] = [];
  if (nest.went !== undefined) {
    const line: Vec2[] = [];
    for (let d = 1; d < 17; d += 0.75) line.push({ x: nest.x + Math.sin(nest.went) * d, z: nest.z + Math.cos(nest.went) * d });
    let foot = 1;
    marks.push(...along(line, 'feet', 8, 0, 0.75).filter((m) => !BLOCKED[cell(m)] && levels()[cell(m)] > 0.1).map((m) => {
      foot = -foot;
      return { ...m, x: m.x + Math.cos(m.yaw) * 0.16 * foot, z: m.z - Math.sin(m.yaw) * 0.16 * foot, size: foot };
    }));
  }
  return marks;
}

const [kept, trails] = [new Map<string, Mark[]>(), new Map<string, Mark[]>()];
const named = (nest: Nest) => `${MAP}/${GRID}/${nest.item}/${nest.kind}/${nest.x}/${nest.z}`;

let search: { key: string; blocked: Uint8Array; steps: Generator<void, Mark[]> } | undefined;
let apart: Reached | undefined;
/**
 * One small step towards the way to a nest. True when it is known, and `clues` answers at once. For a picture, which must not
 * wait for all of it.
 */
export function seek(nest: Nest): boolean {
  const key = named(nest);
  if (trails.has(key)) return true;
  if (search?.key !== key || search.blocked !== BLOCKED) {
    if (apart?.cost.length !== HEIGHTS.length) apart = roomy(HEIGHTS.length);
    search = { key, blocked: BLOCKED, steps: searching({ ...nest }, apart) };
  }
  const { done, value } = search.steps.next();
  if (!done) return false;
  search = undefined;
  if (trails.size > 30) trails.clear();
  trails.set(key, value);
  return true;
}
/** Where a part that lies there will have its nest, once it has lain long enough. Nothing while it lies near its old one. */
export const nestOf = ({ nests, items }: Pick<World, 'nests' | 'items'>, id: number): Nest | undefined => {
  const old = nests.findLast((n) => n.item === id);
  return old && dist(items[id], old) > MOVED ? { ...old, x: near(items[id].x), y: near(items[id].y), z: near(items[id].z), went: undefined } : undefined;
};

/** The same, remembered while nothing about the nest changes. */
export function clues(nest: Nest): Mark[] {
  const key = named(nest);
  const all = `${key}/${nest.went ?? ''}`;
  let marks = kept.get(all);
  if (!marks) {
    if (kept.size > 60) kept.clear();
    // Somebody took the part or put it back: the way to it is the same.
    let to = trails.get(key);
    if (!to) {
      if (trails.size > 30) trails.clear();
      trails.set(key, (to = ways(nest)));
    }
    kept.set(all, (marks = [...to, ...footsteps(nest)]));
  }
  return marks;
}

/**
 * A place to begin the match: a few steps before one of the outermost marks, looking along the way. Whoever just walks on
 * comes nearer to a part, also where no marks are shown.
 */
export function beginBy(nests: Nest[], from: Vec2, ok: (p: Vec2) => boolean, faces: (p: Vec2 & { y: number }, yaw: number) => number | undefined = (_, yaw) => yaw): (Vec2 & { y: number; yaw: number }) | undefined {
  const marks = nests.flatMap(clues).filter((m) => m.way < 8 && m.left > 40).sort((a, b) => dist(a, from) - dist(b, from));
  // Straight behind it, or else a little nearer, further or to the side.
  for (const [back, turned] of [[6, 0], [4.5, 0], [7.5, 0], [6, 0.6], [6, -0.6]]) for (const m of marks) {
    const p = { x: m.x - Math.sin(m.yaw + turned) * back, z: m.z - Math.cos(m.yaw + turned) * back };
    const high = landHeight(p.x, p.z);
    if (high < 0.3 || Math.abs(high - m.y) > 1.5 || isBlocked(p.x, p.z) || !clearLine(p, m) || !ok(p)) continue;
    const at = { ...p, y: floorAt(p.x, p.z, high + 0.5, 0.3).y };
    const yaw = faces(at, turn(p, m));
    if (yaw !== undefined) return { ...at, yaw };
  }
  return undefined;
}
