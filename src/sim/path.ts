/**
 * Finds ways round walls, trees and water for computer players.
 *
 * Searches run a little at a time (see Planner), so a long walk never holds up a frame.
 */
import { BLOCKED, BRIDGES, EDGE, GRID, HEIGHTS, MAP, PAVED, SPOTS, STEP, alongPier, dist, fits, floorHeight, landHeight, roofAt, storey, PIER_SIZE, type Vec2 } from './island';
import { holds } from './move';

export interface Step extends Vec2 {
  /** Reached by climbing through a window: stand here first, then go over there. */
  leap?: { before: Vec2; middle: Vec2 };
  y?: number;
  /** Pulled up onto by the arms, from the step before. */
  climb?: boolean;
}
type High = Vec2 & { y: number };

export interface Wish {
  /** May climb through windows, which the killer cannot. */
  windows?: boolean;
  /** Keep away from here if there is any other way. */
  shun?: Vec2;
  /** Better a way well round here, and rather along the sand. */
  round?: Vec2;
  /** Too broad for some gaps that people slip through. */
  big?: boolean;
  /** From the goal to him, and only where he fits. */
  back?: boolean;
}

// Not Float32: rounding would make equal routes look shorter and be searched again and again.
let cost = new Float64Array(0);
let from = new Int32Array(0);
let stamp = new Uint32Array(0);
/** 1 beside something solid, so people keep off walls when there is room. */
let tight = new Uint8Array(0);
/** How high feet are on each square: the ground, or the deck of a bridge or the pier. */
let level = new Float32Array(0);
/** Bodies slide back down anything steeper than this, in metres up per metre along. */
const CLIMB = 1.15;
/** How far round somebody they go who has only heard about him. */
const WELL_ROUND = 45;
/** What a metre costs here: roads are quick, walls and edges close by are a bother. */
let toll = new Float64Array(0);
/** Ways through windows: from one square to another. */
let windows = new Map<number, Pane[]>();
interface Pane {
  to: number;
  after: Vec2;
  before: Vec2;
  middle: Vec2;
}
/** Beside walls: 1 the killer fits through here, 2 he does not, 0 nobody has asked yet. */
let broad = new Uint8Array(0);
function narrow(c: number): boolean {
  if (!broad[c]) {
    const p = { ...spotOf(c), y: level[c] };
    p.y = Math.max(p.y, floorHeight(p.x, p.z, p.y, 0.5));
    broad[c] = fits(p, 0.5, 2.45) ? 1 : 2;
  }
  return broad[c] === 2;
}
let round = 0;
let island = -1;
let built: Uint8Array | undefined;

const cellOf = (p: Vec2) => {
  const i = Math.min(GRID - 2, Math.max(1, Math.round(p.x + EDGE)));
  const j = Math.min(GRID - 2, Math.max(1, Math.round(p.z + EDGE)));
  return j * GRID + i;
};
const spotOf = (c: number): Vec2 => ({ x: (c % GRID) - EDGE, z: Math.floor(c / GRID) - EDGE });
export const open = (p: Vec2) => !BLOCKED[cellOf(p)];

/** Gets the grids ready for this match's island. Cheap when they already are. */
export function survey(): void {
  for (const _ of surveying());
}
/** The same in pieces. Gives up when it was done meanwhile, or the island is another one. */
export function* surveying(): Generator<void, void> {
  if (island === MAP && built === BLOCKED) return;
  const [map, mine] = [MAP, BLOCKED];
  const over = () => MAP !== map || BLOCKED !== mine || (island === map && built === mine);
  island = -1;
  round = 0;
  cost = new Float64Array(BLOCKED.length);
  from = new Int32Array(BLOCKED.length);
  stamp = new Uint32Array(BLOCKED.length);
  tight = new Uint8Array(BLOCKED.length);
  broad = new Uint8Array(BLOCKED.length);
  for (let c = GRID + 1; c < BLOCKED.length - GRID - 1; c++) {
    if (BLOCKED[c]) continue;
    if (BLOCKED[c - 1] || BLOCKED[c + 1] || BLOCKED[c - GRID] || BLOCKED[c + GRID]
      || BLOCKED[c - GRID - 1] || BLOCKED[c - GRID + 1] || BLOCKED[c + GRID - 1] || BLOCKED[c + GRID + 1]) tight[c] = 1;
  }
  yield;
  if (over()) return;
  level = new Float32Array(BLOCKED.length);
  for (let c = 0; c < level.length; c++) level[c] = Math.max(HEIGHTS[c], -0.3);
  for (const b of BRIDGES) {
    for (let along = -b.half; along <= b.half; along += 0.5) {
      for (const side of [-0.7, 0, 0.7]) level[cellOf({ x: b.x + b.dx * along + b.dz * side, z: b.z + b.dz * along - b.dx * side })] = b.y;
    }
  }
  // Nor do they walk along the very edge of a cliff.
  for (let j = 3; j < GRID - 3; j++) {
    if (j % 48 === 0) {
      yield;
      if (over()) return;
    }
    for (let i = 3; i < GRID - 3; i++) {
      const c = j * GRID + i;
      if (BLOCKED[c]) continue;
      if (Math.hypot(level[c + 1] - level[c - 1], level[c + GRID] - level[c - GRID]) > 2 * CLIMB - 0.2) tight[c] = 5;
      if (level[c] < 2.5) continue;
      const low = Math.min(level[c - 2], level[c + 2], level[c - 2 * GRID], level[c + 2 * GRID], level[c - GRID - 1], level[c - GRID + 1], level[c + GRID - 1], level[c + GRID + 1]);
      if (level[c] - low > 2.8) tight[c] = 4;
    }
  }
  for (const b of BRIDGES) for (let along = -b.half - 3; along <= b.half + 3; along += 0.5) tight[cellOf({ x: b.x + b.dx * along, z: b.z + b.dz * along })] = 0;
  yield;
  if (over()) return;
  toll = new Float64Array(BLOCKED.length);
  for (let c = 0; c < BLOCKED.length; c++) toll[c] = (PAVED[c] / 255 > 0.4 ? 0.72 : 1) + tight[c] * 0.7;
  windows = new Map();
  for (const s of SPOTS) {
    const at = (x: number, z: number): Vec2 => ({
      x: s.x + x * Math.cos(s.turn) + z * Math.sin(s.turn), z: s.z - x * Math.sin(s.turn) + z * Math.cos(s.turn),
    });
    for (const g of s.gaps) {
      if (g.y0 < 0.6 || g.y0 > 1.4) continue;
      const side = (k: number) => (g.side ? at(g.x + k, g.z) : at(g.x, g.z + k));
      const middle = side(0);
      const [one, two] = [side(1.25), side(-1.25)];
      const [a, b] = [cellOf(one), cellOf(two)];
      if (a === b || BLOCKED[a] || BLOCKED[b]) continue;
      windows.set(a, [...(windows.get(a) ?? []), { to: b, before: one, after: two, middle }]);
      windows.set(b, [...(windows.get(b) ?? []), { to: a, before: two, after: one, middle }]);
    }
  }
  island = map;
  built = mine;
}

/** The nearest square that can be stood on. From the foot of a cliff that is not the top of it. */
function freeCell(p: Vec2 & { y?: number }): number {
  const at = cellOf(p);
  if (!BLOCKED[at]) return at;
  const height = p.y ?? level[at];
  for (let r = 1; r < 14; r++) {
    let best = -1;
    let near = Infinity;
    for (let j = -r; j <= r; j++) {
      for (let i = -r; i <= r; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        const c = at + j * GRID + i;
        if (c < 0 || c >= BLOCKED.length || BLOCKED[c]) continue;
        if (r < 9 && level[c] - height > r * CLIMB + 0.3) continue;
        const d = dist(spotOf(c), p);
        if (d < near) {
          near = d;
          best = c;
        }
      }
    }
    if (best >= 0) return best;
  }
  return -1;
}

/** Out where only swimmers get? */
export const atSea = (p: Vec2) => !open(p) && landHeight(p.x, p.z) < -1.05;

/** Where to go into the water for something out there, or out of it again: the nearest low ground, or the pier. */
export function shoreOf(p: Vec2): Vec2 | undefined {
  const at = cellOf(p);
  let best: Vec2 | undefined;
  let near = 46;
  for (let r = 1; r <= near; r++) {
    for (let j = -r; j <= r; j++) {
      for (let i = -r; i <= r; i += Math.abs(j) === r ? 1 : 2 * r) {
        const x = (at % GRID) + i;
        const z = Math.floor(at / GRID) + j;
        if (x < 1 || z < 1 || x > GRID - 2 || z > GRID - 2) continue;
        const c = z * GRID + x;
        if (BLOCKED[c] || level[c] > 1.3) continue;
        const spot = spotOf(c);
        if (dist(spot, p) < near) {
          near = dist(spot, p);
          best = spot;
        }
      }
    }
  }
  return best;
}

/** Is the straight line between two points free on the map of squares? Quick and rough. */
export function clearWalk(a: Vec2, b: Vec2): boolean {
  const n = Math.ceil(dist(a, b) / 0.45);
  let last = cellOf(a);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const c = cellOf({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    if (BLOCKED[c]) return false;
    // Going cornerwise, both squares beside the corner have to be free too.
    const step = c - last;
    const side = Math.abs(step) === GRID + 1 ? Math.sign(step) : Math.abs(step) === GRID - 1 ? -Math.sign(step) : 0;
    if (side && (BLOCKED[last + side] || BLOCKED[c - side])) return false;
    if (level[c] - level[last] > (side ? CLIMB * 1.414 : CLIMB)) return false;
    last = c;
  }
  return true;
}

/** Could a body walk straight from here to there? Follows the floor up steps and along piers. */
export function walkable(a: High, b: Vec2 & { y?: number }, radius: number, tall: number): boolean {
  const length = dist(a, b);
  const n = Math.ceil(length / 0.5);
  let y = a.y;
  const at = { x: 0, z: 0, y };
  for (let i = 1; i <= n; i++) {
    at.x = a.x + ((b.x - a.x) * i) / n;
    at.z = a.z + ((b.z - a.z) * i) / n;
    const floor = floorHeight(at.x, at.z, y, radius);
    if (floor < -0.75 && a.y > -0.75) return false;
    if (floor > y + 0.62 || floor < y - 0.7) return false;
    // Across a steep bank you slide down it, whichever way you were going.
    if (floor - landHeight(at.x, at.z) < 0.05) {
      const gx = landHeight(at.x + 0.4, at.z) - landHeight(at.x - 0.4, at.z);
      const gz = landHeight(at.x, at.z + 0.4) - landHeight(at.x, at.z - 0.4);
      if (Math.hypot(gx, gz) > 0.8 * CLIMB) return false;
    }
    at.y = y = floor;
    if (i < n && !fits(at, radius, tall)) return false;
  }
  return b.y === undefined || Math.abs(b.y - y) < 1;
}

/** Standing on something the squares know nothing about, such as an upstairs floor? */
export function upstairs(p: High): boolean {
  if (p.y < Math.max(landHeight(p.x, p.z), -1) + 1.5) return false;
  const { out, side } = alongPier(p);
  return !(out > -2 && out < PIER_SIZE.length + 1 && Math.abs(side) < PIER_SIZE.halfWidth + 1);
}

/** A queue that always gives the smallest number first. */
class Heap {
  private ids: number[] = [];
  private ranks: number[] = [];
  get size() {
    return this.ids.length;
  }
  clear(): void {
    this.ids.length = this.ranks.length = 0;
  }
  push(id: number, rank: number): void {
    const { ids, ranks } = this;
    let i = ids.length;
    ids.push(id);
    ranks.push(rank);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (ranks[up] <= rank) break;
      ids[i] = ids[up];
      ranks[i] = ranks[up];
      i = up;
    }
    ids[i] = id;
    ranks[i] = rank;
  }
  pop(): number {
    const { ids, ranks } = this;
    const top = ids[0];
    const id = ids.pop()!;
    const rank = ranks.pop()!;
    const n = ids.length;
    if (!n) return top;
    let i = 0;
    for (;;) {
      let kid = i * 2 + 1;
      if (kid >= n) break;
      if (kid + 1 < n && ranks[kid + 1] < ranks[kid]) kid++;
      if (ranks[kid] >= rank) break;
      ids[i] = ids[kid];
      ranks[i] = ranks[kid];
      i = kid;
    }
    ids[i] = id;
    ranks[i] = rank;
    return top;
  }
}

interface Search {
  /** Works for a while. True when finished. */
  run(steps: number): boolean;
  path(): Step[];
}

const heap = new Heap();

/** Across the island, over squares of a metre. Only one of these may run at a time: they share the grids. */
class Wide implements Search {
  private end = -1;
  private ex = 0;
  private ey = 0;
  private found = false;
  private leaps = new Map<number, Pane>();
  /** Straight on, then cornerwise. */
  private steps = [1, -1, GRID, -GRID, GRID + 1, GRID - 1, -GRID + 1, -GRID - 1];

  private round = 0;

  constructor(private a: Vec2, private b: Vec2, private wish: Wish = {}) {
    this.begin();
  }

  private begin(): void {
    const { a, b } = this;
    survey();
    this.round = ++round;
    this.leaps.clear();
    heap.clear();
    const start = freeCell(a);
    this.end = freeCell(b);
    this.ex = this.end % GRID;
    this.ey = Math.floor(this.end / GRID);
    if (start < 0 || this.end < 0) return;
    cost[start] = 0;
    from[start] = -1;
    stamp[start] = round;
    heap.push(start, this.guess(start));
  }

  private guess(c: number): number {
    return Math.hypot((c % GRID) - this.ex, Math.floor(c / GRID) - this.ey) * 0.95;
  }

  private visit(c: number, n: number, length: number, pane?: Pane): void {
    let g = cost[c] + length * toll[n];
    // Too steep to walk up. Not closed: a hop may do it when there is no other way.
    const { shun, round: about, big, back } = this.wish;
    if ((back ? level[c] - level[n] : level[n] - level[c]) > CLIMB * length) g += 40;
    if (big && tight[n] && narrow(n)) {
      // Too tight for him, but where he stands he did get to.
      if (back && Math.max(Math.abs((n % GRID) - this.ex), Math.abs(Math.floor(n / GRID) - this.ey)) > 3) return;
      g += 25;
    }
    if (about) {
      const d = Math.hypot((n % GRID) - EDGE - about.x, Math.floor(n / GRID) - EDGE - about.z);
      if (d < WELL_ROUND) g += (1 - d / WELL_ROUND) * 2.5 * length;
      if (level[n] < 1.35 && level[n] > 0.05) g -= 0.25 * length * toll[n];
    }
    if (shun) {
      const d = Math.hypot((n % GRID) - EDGE - shun.x, Math.floor(n / GRID) - EDGE - shun.z);
      if (d < 10) g += (10 - d) * 1.6 * length;
    }
    if (stamp[n] === round && cost[n] <= g) return;
    stamp[n] = round;
    cost[n] = g;
    from[n] = c;
    if (pane) this.leaps.set(n, pane);
    else if (this.leaps.size) this.leaps.delete(n);
    heap.push(n, g + this.guess(n));
  }

  run(steps: number): boolean {
    // Another search wrote over the squares, for they are everybody's: from the beginning, and in one go.
    if (this.round !== round) {
      this.begin();
      steps = Infinity;
    }
    while (heap.size) {
      if (steps-- <= 0) return false;
      const c = heap.pop();
      if (c === this.end) {
        this.found = true;
        return true;
      }
      for (let i = 0; i < 8; i++) {
        const d = this.steps[i];
        const n = c + d;
        if (BLOCKED[n]) continue;
        // No squeezing through corners.
        if (i > 3) {
          const side = Math.abs(d) === GRID + 1 ? Math.sign(d) : -Math.sign(d);
          if (BLOCKED[c + side] || BLOCKED[c + Math.sign(d) * GRID]) continue;
        }
        this.visit(c, n, i > 3 ? 1.414 : 1);
      }
      if (this.wish.windows) for (const pane of windows.get(c) ?? []) this.visit(c, pane.to, 5, pane);
    }
    return true;
  }

  /** Where it has been, when there was no way: a room without a door for him. */
  seen(): Set<number> {
    const all = new Set<number>();
    for (let c = 0; c < stamp.length; c++) if (stamp[c] === round) all.add(c);
    return all;
  }

  path(): Step[] {
    if (!this.found) return [];
    const list: Step[] = [];
    for (let c = this.end; c >= 0; c = from[c]) {
      const pane = this.leaps.get(c);
      list.push(pane ? { ...pane.after, leap: { before: pane.before, middle: pane.middle } } : spotOf(c));
    }
    return list.reverse();
  }
}

/** Nearby, over real floors and stairs. Slower, so only for upstairs and for getting unstuck. */
class Close implements Search {
  private nodes: (High & { g: number; from: number })[] = [];
  private best = new Map<number, number>();
  private heap = new Heap();
  private end = -1;
  private nearest = 0;
  private near = Infinity;

  /** Going up: the stairs, or the search looks everywhere under the goal first. */
  private climbs: { top: High; foot: High }[];
  /** From upstairs to somewhere below: down first, whichever way. The squares know the rest. */
  private off: boolean;

  constructor(a: High, private b: High, private radius: number, private tall: number, low = false) {
    this.off = (!!storey(a) || (!low && raised(a))) && !upstairs(b);
    this.climbs = SPOTS.find((s) => s.climbs && dist(s, b) < 16 && Math.abs(s.climbs[0].top.y - b.y) < 1)?.climbs ?? [];
    this.add(a, 0, -1);
  }

  private add(p: High, g: number, parent: number): void {
    const key = (Math.round(p.x * 2) + 2000) * 5000 + Math.round(p.z * 2) + 2000 + Math.round(p.y / 1.3 + 40) * 25000000;
    const old = this.best.get(key);
    if (old !== undefined && old <= g) return;
    this.best.set(key, g);
    this.nodes.push({ x: p.x, y: p.y, z: p.z, g, from: parent });
    let togo = dist(p, this.b) + Math.abs(p.y - this.b.y) * 1.5;
    if (this.climbs.length && p.y < this.b.y - 1.2) togo = Math.min(...this.climbs.map(({ top, foot }) => (p.y < foot.y + 0.7 ? dist(p, foot) + dist(foot, top) : dist(p, top)) + Math.abs(p.y - top.y) * 1.5 + dist(top, this.b)));
    if (togo < this.near) {
      this.near = togo;
      this.nearest = this.nodes.length - 1;
    }
    this.heap.push(this.nodes.length - 1, g + togo * 1.2);
  }

  run(steps: number): boolean {
    // Every step here looks at real walls and costs about as much as twenty on the squares.
    for (let left = Math.ceil(steps / 20); this.heap.size && this.nodes.length < 5000; left--) {
      if (left <= 0) return false;
      const at = this.heap.pop();
      const p = this.nodes[at];
      if ((dist(p, this.b) < 0.6 && Math.abs(p.y - this.b.y) < 1) || (this.off && !upstairs(p) && !BLOCKED[cellOf(p)])) {
        this.end = at;
        return true;
      }
      for (const [dx, dz] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) {
        const n = { x: p.x + dx, z: p.z + dz, y: p.y };
        const y = floorHeight(n.x, n.z, p.y, this.radius);
        if (y < -0.75 || y < p.y - 4.5 || y - p.y > STEP + 0.05) continue;
        n.y = y;
        // Falling: the body has to fit beside the edge first.
        if (!fits(n, this.radius, this.tall) || (y < p.y - 0.5 && !fits({ ...n, y: p.y }, this.radius, this.tall))) continue;
        this.add(n, p.g + 0.5 + (y < p.y - 1 ? 2 : 0), at);
      }
    }
    return true;
  }

  path(): Step[] {
    const list: Step[] = [];
    for (let i = this.end >= 0 ? this.end : this.nearest; i >= 0; i = this.nodes[i].from) list.push({ x: this.nodes[i].x, z: this.nodes[i].z, y: this.nodes[i].y });
    return list.reverse();
  }
}

/** Does this stand on something the squares know nothing about: a roof, a crate, a rock, a floor upstairs? */
export const raised = (p: High): boolean => level.length > 0 && p.y > level[cellOf(p)] + 1;

/** Tries for so many ticks to pull itself up from the first point onto the second. Undefined: not yet done. */
export type Grip = (foot: High, to: High, ticks: number) => boolean | undefined;

const AROUND = Array.from({ length: 8 }, (_, i) => ({ x: Math.round(Math.sin((i * Math.PI) / 4) * 1000) / 1000, z: Math.round(Math.cos((i * Math.PI) / 4) * 1000) / 1000 }));

/**
 * Up to somebody on a roof, a crate, a rock or a floor upstairs. Looks from them down to where one can walk, since up there is little room and
 * down here is all of the island: over steps, stairs and lower things, and down edges the arms reach. Then over the squares to that place.
 */
class Rise implements Search {
  private nodes: (High & { g: number; to: number; climb: boolean })[] = [];
  private best = new Map<number, number>();
  private heap = new Heap();
  private foot = -1;
  private walk?: Wide;
  /** So many squares, and it is no way: not the whole island for somebody ten steps away. */
  private purse = 0;
  private here = false;
  private bad: High[] = [];
  private tests = 0;

  constructor(private a: High, private b: High, private radius: number, private tall: number, private up: number, private not: Vec2[] = [], private grip?: Grip) {
    this.begin();
  }

  private begin(): void {
    const { b, radius, tall } = this;
    this.nodes = [];
    this.best.clear();
    this.heap.clear();
    this.foot = -1;
    // Beside them will do, and one step lower: they may stand on a bed.
    for (const far of [0, 0.5, 1, 1.5]) {
      for (const d of far ? AROUND : [{ x: 0, z: 0 }]) {
        const p = { x: b.x + d.x * far, z: b.z + d.z * far, y: b.y };
        p.y = floorHeight(p.x, p.z, b.y, radius);
        if (Math.abs(p.y - b.y) < 1.4 && fits(p, radius, tall)) this.add(p, far * 2, -1);
      }
    }
  }

  private key(p: High): number {
    return (Math.round(p.x * 2) + 2000) * 5000 + Math.round(p.z * 2) + 2000 + Math.round(p.y / 0.7 + 40) * 25000000;
  }

  /** Does the body really get up the next edge of this way? If not, it looks for another way. */
  private proven(steps: number): boolean {
    for (let i = this.foot; i >= 0; i = this.nodes[i].to) {
      const [p, next] = [this.nodes[i], this.nodes[this.nodes[i].to]];
      if (!p.climb || this.good.has(i)) continue;
      const up = this.grip!(p, next, Math.ceil(steps / 6));
      if (up === undefined) return false;
      if (up) this.good.add(i);
      else {
        this.bad.push(p);
        this.good.clear();
        this.begin();
      }
      return false;
    }
    return true;
  }
  private good = new Set<number>();
  private way: Step[] = [];
  private shut: Set<number>[] = [];

  private add(p: High, g: number, to: number, climb = false): void {
    const key = this.key(p);
    if (climb && this.bad.some((q) => dist(p, q) < 0.8 && Math.abs(p.y - q.y) < 0.7)) return;
    const old = this.best.get(key);
    if (old !== undefined && old <= g) return;
    this.best.set(key, g);
    this.nodes.push({ x: p.x, y: p.y, z: p.z, g, to, climb });
    this.heap.push(this.nodes.length - 1, g + dist(p, this.a) * 0.9);
  }

  run(steps: number): boolean {
    if (this.walk) {
      if (!this.walk.run(steps) && (this.purse -= steps) > 0) return false;
      this.way = this.walk.path().reverse();
      if (this.way.length || this.shut.length > 3) return true;
      this.shut.push(this.walk.seen());
      this.walk = undefined;
      this.foot = -1;
      return false;
    }
    if (this.foot >= 0) {
      if (this.grip && this.tests++ < 150 && !this.proven(steps)) return false;
      if (this.foot < 0) return false;
      if (this.here) return true;
      this.walk = new Wide(this.nodes[this.foot], this.a, { big: this.radius > 0.4, back: true });
      this.purse = Math.max(6000, 3 * (dist(this.nodes[this.foot], this.a) * 1.5 + 15) ** 2);
      return false;
    }
    const { radius, tall, up } = this;
    for (let left = Math.ceil(steps / 15); this.heap.size && this.nodes.length < 2500; left--) {
      if (left <= 0) return false;
      const at = this.heap.pop();
      const p = this.nodes[at];
      const c = cellOf(p);
      const here = dist(p, this.a) < 0.7 && Math.abs(p.y - this.a.y) < 0.6;
      if (here || (!BLOCKED[c] && Math.abs(level[c] - p.y) < 0.5 && !this.shut.some((s) => s.has(c)))) {
        this.foot = at;
        this.here = here;
        return false;
      }
      for (const d of AROUND) {
        const n = { x: p.x + d.x * 0.5, z: p.z + d.z * 0.5, y: 0 };
        n.y = floorHeight(n.x, n.z, p.y, radius);
        if (n.y > p.y - STEP - 0.03) {
          if (fits(n, radius, tall)) this.add(n, p.g + 0.5, at);
          continue;
        }
        const foot = holds(p, d, radius, tall, up);
        if (foot && !this.not.some((m) => dist(m, foot) < 0.7)) this.add(foot, p.g + 3 + p.y - foot.y, at, true);
        // Down onto it from something higher, a bank or the next roof.
        const over = floorHeight(n.x, n.z, p.y + 3, radius);
        if (over > p.y + STEP && fits({ ...n, y: over }, radius, tall) && fits({ ...p, y: over }, radius, tall) && roofAt(p.x, p.z, p.y + 0.05, radius) > over + tall) this.add({ ...n, y: over }, p.g + 2, at);
      }
    }
    return true;
  }

  path(): Step[] {
    if (this.foot < 0) return [];
    const list: Step[] = this.way;
    if (this.walk && !list.length) return [];
    let climb = false;
    for (let i = this.foot; i >= 0; i = this.nodes[i].to) {
      const { x, y, z } = this.nodes[i];
      list.push(climb ? { x, y, z, climb } : { x, y, z });
      climb = this.nodes[i].climb;
    }
    return list;
  }
}

export interface Ask extends Wish {
  /** How high the arms get, for a way up to somebody who stands on something. */
  up?: number;
  /** Edges below which it stood in vain. */
  not?: Vec2[];
  grip?: Grip;
  /** Off a crate or a rock as if it were the ground. */
  low?: boolean;
  a: High;
  b: High;
  close: boolean;
  radius: number;
  tall: number;
  urgent: boolean;
  done: (path: Step[]) => void;
}

/** Shares a fixed amount of searching per tick between everyone who wants a way somewhere. */
export class Planner {
  private queue = new Map<number, Ask>();
  private now?: { id: number; ask: Ask; search: Search };

  busy(id: number): boolean {
    return this.queue.has(id) || this.now?.id === id;
  }

  ask(id: number, ask: Ask): void {
    this.queue.set(id, ask);
  }

  tick(steps = 240): void {
    for (let turn = 0; turn < 2; turn++) {
      if (!this.now) {
        let pick: [number, Ask] | undefined;
        for (const q of this.queue) if (!pick || (q[1].urgent && !pick[1].urgent)) pick = q;
        if (!pick) return;
        const [id, ask] = pick;
        this.queue.delete(id);
        this.now = { id, ask, search: ask.up ? new Rise(ask.a, ask.b, ask.radius, ask.tall, ask.up, ask.not, ask.grip) : ask.close ? new Close(ask.a, ask.b, ask.radius, ask.tall, ask.low) : new Wide(ask.a, ask.b, ask) };
      }
      if (!this.now.search.run(steps)) return;
      const { ask, search } = this.now;
      this.now = undefined;
      ask.done(search.path());
      steps = Math.floor(steps / 2);
    }
  }
}

/** The whole way at once, as corners to walk through. Empty when there is none. For tests and tools. */
export function findPath(a: Vec2, b: Vec2): Vec2[] {
  const search = new Wide(a, b);
  search.run(Infinity);
  const cells = search.path();
  const path: Vec2[] = [];
  let i = 0;
  while (i < cells.length - 1) {
    let next = Math.min(cells.length - 1, i + 14);
    while (next > i + 1 && !clearWalk(cells[i], cells[next])) next--;
    path.push(cells[next]);
    i = next;
  }
  if (!path.length && cells.length) path.push(cells[0]);
  return path;
}
