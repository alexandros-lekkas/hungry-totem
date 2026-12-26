/**
 * The bridges over the ravine, looks only. The rules walk on nine flat steps (buildBridges in sim/island.ts). What is drawn is one
 * smooth line through them: ropes and boards that hang, or a stone arch. `deckAt` puts people and things onto that line.
 * The section of the rope bridge that can break (sim/traps.ts) is made here too: `section`, `shard` and `loose`.
 */
import { BRIDGES, landHeight, type Spot } from '../sim/island';
import type { Clay, Chunk, P3 } from './clay';
import { CANVAS, PLANKS, SMOOTH, STONE } from './patterns';

type Bridge = (typeof BRIDGES)[number];
/** Steps of a bridge, as in the rules. */
const STEPS = 9;
/** Warm brown, after `tone` has pulled them towards red. */
const WOOD = ['#8c744a', '#776440', '#9e7751', '#6d5a3c', '#846e43'];
/** Grey wood going green. */
const ROTTEN = ['#97988a', '#a6a697', '#878a7b'];
const RAW = '#b99c6c';
const OAK = '#604d2f';
const ROPE = '#c9aa72';
const ROCK = '#786d63';
const { abs, atan, cos, max, min, PI, round, sin } = Math;

const long = (b: Bridge) => (b.half * 2 + 0.8) / STEPS;
/** The middle of a step along the bridge. */
const middle = (b: Bridge, step: number) => (step - (STEPS - 1) / 2) * long(b);
export const stepOf = (b: Bridge, along: number) => round(along / long(b) + (STEPS - 1) / 2);
/** The middle and half the length of a step, along the bridge. */
export const placeOf = (b: Bridge, step: number) => ({ z: middle(b, step), r: long(b) / 2 });
/** The drawn walking line. */
const line = (b: Bridge, z: number, stone: boolean) => {
  const y = (stone ? 0.3 : -0.42) * (1 - min(1, (z / b.half) ** 2)) + 0.02;
  const banks = banksOf(b);
  const at = max(0, min(banks.length - 1.001, (z / b.half + 1.2) / 0.02));
  const bank = banks[Math.floor(at)] + (banks[Math.floor(at) + 1] - banks[Math.floor(at)]) * (at % 1);
  // Over the bank, not into it: from one to the other without an edge.
  const k = max(0, 0.08 - abs(y - bank)) / 0.08;
  return min(max(y, bank) + k * k * 0.02, y + 0.3);
};
/** How high the ground comes under the first and last boards, along the bridge. */
const known = new WeakMap<Bridge, number[]>();
function banksOf(b: Bridge): number[] {
  let list = known.get(b);
  if (!list) {
    list = Array.from({ length: 121 }, (_, i) => {
    const z = (i * 0.02 - 1.2) * b.half;
    return max(...[-1.2, -0.6, 0, 0.6, 1.2].map((x) => landHeight(b.x + b.dx * z + b.dz * x, b.z + b.dz * z - b.dx * x))) - b.y + 0.03;
    });
    // A board is straight, so the way up onto the bank must be gentle.
    const around = (l: number[], f: (a: number, m: number, c: number) => number) => l.map((m, i) => f(l[max(0, i - 1)], m, l[min(l.length - 1, i + 1)]));
    for (let k = 0; k < 4; k++) list = around(list, (a, m, c) => max(a, m, c));
    for (let k = 0; k < 10; k++) list = around(list, (a, m, c) => (a + 2 * m + c) / 4);
    known.set(b, list);
  }
  return list;
}
/** How steep it is there. */
const slope = (b: Bridge, z: number, stone: boolean) => atan(line(b, z + 0.05, stone) * 10 - line(b, z - 0.05, stone) * 10);

/** Rotten boards hang through a little, and so do the feet on them. */
let soft: { b: Bridge; at: number; r: number } | undefined;
const give = (z: number, at: number, r: number) => (abs(z - at) < r ? 0.05 * cos(((z - at) / r) * (PI / 2)) ** 2 : 0);

/** How high to draw what stands on a bridge at height `y` in the rules. Everywhere else `y` itself. */
export function deckAt(x: number, z: number, y: number): number {
  for (let i = 0; i < BRIDGES.length; i++) {
    const b = BRIDGES[i];
    const [px, pz] = [x - b.x, z - b.z];
    const along = px * b.dx + pz * b.dz;
    if (abs(along) > b.half + 0.45 || abs(px * b.dz - pz * b.dx) > b.wide + 0.2) continue;
    const top = b.y + line(b, along, i > 0) - (soft?.b === b ? give(along, soft.at, soft.r) : 0);
    return abs(top - y) < 0.32 ? top : y;
  }
  return y;
}

/** The same for things that lie there, whose `y` is their middle: up or down by as much as the boards under them. */
export function lieAt(x: number, z: number, y: number): number {
  for (let i = 0; i < BRIDGES.length; i++) {
    const b = BRIDGES[i];
    const [px, pz] = [x - b.x, z - b.z];
    const along = px * b.dx + pz * b.dz;
    if (abs(along) > b.half + 0.4 || abs(px * b.dz - pz * b.dx) > b.wide) continue;
    const step = b.y + line(b, middle(b, max(0, min(STEPS - 1, stepOf(b, along)))), i > 0);
    if (y > step - 0.05 && y < step + 0.7) return y + deckAt(x, z, step) - step;
  }
  return y;
}

// --- Rope and boards -----------------------------------------------------------------------------------

/** The hand rope: from post to post in one line, a little slack from knot to knot. */
const hand = (b: Bridge, s: number, z: number): P3 => {
  const t = (z / (b.half + 0.3)) ** 2;
  const k = (z / long(b)) * 2 - 0.5;
  const slack = 0.055 * (0.75 + 0.45 * sin(Math.floor(k) * 2.3 + s)) * sin(k * PI) ** 2;
  return [s * (b.wide + 0.13 + 0.1 * t), 0.44 + 0.62 * t - slack, z];
};
const edge = (b: Bridge, s: number, z: number): P3 => [s * (b.wide + 0.03), line(b, z, false) - 0.07, z];
/** One painted board between two dark grooves, as high as in the picture. Wound round and round it is a strand of a rope. */
const GROOVE = 1 / 0.55 / 5;
/** A twisted rope through these points. `open`: its ends are inside something. */
function cord(c: Clay, line: readonly P3[], r: number | ((t: number) => number), { sides = 6, color = ROPE, open = true }: { sides?: number; color?: string; open?: boolean } = {}): void {
  const n = line.length - 1;
  const size = typeof r === 'number' ? () => r : r;
  const run = [0];
  const rings = line.map((p, i) => {
    const [a, b] = [line[max(0, i - 1)], line[min(n, i + 1)]];
    const w = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(...w) || 1;
    const [wx, wy, wz] = [w[0] / l, w[1] / l, w[2] / l];
    if (i) run.push(run[i - 1] + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1], p[2] - line[i - 1][2]));
    const k = Math.hypot(1 - wx * wx, wx * wy, wx * wz) || 1;
    const x = [(1 - wx * wx) / k, (-wx * wy) / k, (-wx * wz) / k];
    return { x, y: [wy * x[2] - wz * x[1], wz * x[0] - wx * x[2], wx * x[1] - wy * x[0]] };
  });
  const lay = size(0.3) * 2.3;
  c.sheet((u, v) => {
    const i = round(v * n);
    const k = open || i < n ? size(i / n) : 0;
    const [p, { x, y }, ca, sa] = [line[i], rings[i], cos(u * 2 * PI) * k, sin(u * 2 * PI) * k];
    return [p[0] + x[0] * ca + y[0] * sa, p[1] + x[1] * ca + y[1] * sa, p[2] + x[2] * ca + y[2] * sa];
  }, sides, n, { color, pattern: PLANKS, round: true, rest: (u, v) => { const h = GROOVE * (3 * u + run[round(v * n)] / lay); return [u * 0.1, h, h]; } });
}
const strand = (c: Clay, f: (z: number) => P3, from: number, to: number, r: number, sides = 6, every = 0.95): void => {
  const n = max(2, round((to - from) / every));
  cord(c, Array.from({ length: n + 1 }, (_, i) => f(from + ((to - from) * i) / n)), r, { sides });
};
/** For something wound round: `n` turns side by side. */
const turns = (along: number, n: number): P3 => [along, GROOVE * n, GROOVE * n];
/** Two turns round a rope that runs along the bridge. */
const knot = (c: Clay, p: P3, r: number): Clay => c.sheet((u, v) => {
  const i = round(v * 3);
  const k = r * [0.62, 1, 1, 0.62][i];
  return [p[0] + cos(u * 2 * PI) * k, p[1] + sin(u * 2 * PI) * k, p[2] + r * [-1.15, -0.6, 0.6, 1.15][i] + r * 0.3 * cos(u * 2 * PI)];
}, 8, 3, { color: ROPE, pattern: PLANKS, round: true, light: (_u, v) => (v % 1 ? 1.08 : 0.55), rest: (u, v) => turns(u * 0.5, 3 * v) });

interface Board { z: number; wide: number; reach: number; turn: number; tilt: number; tone: number }
/** The boards of one step, side by side from its beginning to its end. */
function boardsOf(c: Clay, b: Bridge, step: number): Board[] {
  const n = round(long(b) / 0.38);
  const parts = Array.from({ length: n }, () => c.rand(0.78, 1.22));
  const all = parts.reduce((x, y) => x + y, 0);
  let z = middle(b, step) - long(b) / 2;
  return parts.map((p) => {
    const wide = (p / all) * long(b);
    z += wide;
    // Now and then one that has slipped.
    const odd = c.chance(0.22);
    return { z: z - wide / 2, wide: wide - (odd ? 0.07 : 0.035), reach: c.rand(-0.1, 0.16), turn: odd ? (c.chance(0.5) ? 0.06 : -0.06) : c.rand(-0.022, 0.022), tilt: c.rand(-0.004, 0.004), tone: c.rand() };
  });
}

/** Two ropes on each side with what hangs between them, and the two that carry the boards. */
function ropes(c: Clay, b: Bridge, from: number, to: number): void {
  for (const s of [-1, 1]) {
    strand(c, (z) => hand(b, s, z), from, to, 0.062, 6, long(b) / 4);
    c.part(1, () => strand(c, (z) => edge(b, s, z), max(from, -b.half - 0.4), min(to, b.half + 0.4), 0.042, 4, 1.6));
    c.part(1, () => strand(c, (z) => [s * 0.8, line(b, z, false) - 0.17, z], max(from, -b.half - 0.4), min(to, b.half + 0.4), 0.055, 3, 1.6));
  }
}
/** `dip`: how much lower the right hand rope hangs there. */
function hangers(c: Clay, b: Bridge, step: number, dip: (z: number) => number = () => 0): void {
  for (const s of [-1, 1]) for (const k of [-0.25, 0.25]) {
    const z = middle(b, step) + k * long(b);
    const [x, y] = hand(b, s, z);
    const [p, q] = [[x, y - (s > 0 ? dip(z) : 0), z] as P3, edge(b, s, z + c.rand(-0.05, 0.05))];
    // Not quite straight, tied on with two turns and a loose end.
    const [mx, mz] = [c.rand(0.01, 0.05) * s, c.rand(-0.05, 0.05)];
    c.part(1, () => cord(c, [p, [(p[0] + q[0]) / 2 + mx, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2 + mz], q], 0.038, { sides: 3 }));
    if (k > 0 && step % 2) c.part(2, () => cord(c, [[p[0] + s * 0.07, p[1], p[2]], [p[0] + s * 0.12, p[1] - 0.09, p[2] + mz], [p[0] + s * 0.1, p[1] - c.rand(0.15, 0.24), p[2] + mz * 2]], 0.021, { sides: 3, open: false }));
    c.part(2, () => knot(c, p, 0.092));
  }
}

function sound(c: Clay, b: Bridge, step: number): void {
  for (const o of boardsOf(c, b, step)) {
    c.box([c.rand(-0.09, 0.09), line(b, o.z, false) - c.rand(0.051, 0.054), o.z], [b.wide * 2 + o.reach, 0.12, o.wide], { color: WOOD[Math.floor(o.tone * WOOD.length)], pattern: PLANKS, bevel: 0.045, grain: 0, vary: 0.1, turn: [-slope(b, o.z, false), o.turn, o.tilt] });
  }
}

/** Splinters where wood broke, pointing to `s`. */
const torn = (c: Clay, p: P3, s: number, wide: number, turn: P3): void => {
  c.at(p, turn, () => { for (let k = 0; k < 3; k++) c.box([s * c.rand(0.03, 0.09), c.rand(-0.015, 0.015), (k - 1) * wide * 0.3], [c.rand(0.16, 0.34), 0.05, wide * 0.24], { color: RAW, pattern: PLANKS, bevel: 0.015, grain: 0 }); });
};
const mossy = (c: Clay, p: P3, r: number) => c.blob(p, [r, 0.03, r * 0.8], { color: c.pick(['#6d8a3c', '#5f7c35']), fine: 7, lump: 0.16 });

export type State = 'whole' | 'rotten' | 'split' | 'broken';
/** One step of the rope bridge with its ropes, in the bridge's own turned space: x across, z along, 0 at `b.y`. Broken, its ropes are `loose`. */
export function section(c: Clay, b: Bridge, step: number, state: State): void {
  const [at, r] = [middle(b, step), long(b) / 2];
  soft = state === 'whole' ? undefined : { b, at, r };
  if (state === 'whole') { sound(c, b, step); ropes(c, b, at - r, at + r); hangers(c, b, step); return; }
  const boards = boardsOf(c, b, step);
  const gone = Math.floor(boards.length / 2);
  boards.forEach((o, i) => {
    const look: Chunk = { color: ROTTEN[i % 3], pattern: PLANKS, bevel: 0.035, grain: 0, rough: 0.012, vary: 0.1 };
    const y = line(b, o.z, false) - 0.06 - give(o.z, at, r);
    const lean = -slope(b, o.z, false);
    const wide = o.wide - 0.05;
    if (state === 'broken') {
      // At both ends of the hole a board holds on, bitten off.
      if (i && i < boards.length - 1) return;
      const cut = c.rand(-0.5, 0.5);
      for (const s of [-1, 1]) {
        const end = cut + s * c.rand(0.25, 0.5);
        const l = b.wide - s * end;
        c.box([s * (b.wide - l / 2), y, o.z], [l, 0.11, wide], { ...look, turn: [lean, s * 0.05, s * 0.05] });
        torn(c, [end, y - 0.02, o.z], -s, wide, [lean, 0, s * 0.05]);
      }
      return;
    }
    if (i === gone) {
      // One is missing but for its end.
      c.box([-b.wide + 0.22, y - 0.03, o.z], [0.42, 0.1, wide * 0.8], { ...look, turn: [lean, 0.12, -0.22] });
      torn(c, [-b.wide + 0.42, y - 0.07, o.z], 1, wide * 0.8, [lean, 0.12, -0.22]);
      return;
    }
    const drop = abs(i - gone) === 1 ? (state === 'split' ? 0.13 : 0.035) : state === 'split' ? 0.05 : 0.008;
    if (abs(i - gone) !== 1 && state === 'rotten') { c.box([c.rand(-0.05, 0.05), y, o.z], [b.wide * 2 + o.reach - 0.1, 0.11, wide], { ...look, turn: [lean, o.turn * 2, o.tilt * 2] }); return; }
    // Cracked right through: two halves that lean on each other.
    const cut = (i < gone ? 1 : -1) * c.rand(0.1, 0.35);
    for (const s of [-1, 1]) {
      const l = b.wide - s * cut - 0.035;
      const tip = drop / l;
      c.box([s * (b.wide - l / 2), y - drop / 2, o.z], [l, 0.11, wide], { ...look, turn: [lean, o.turn * 2, s * tip] });
      torn(c, [cut + s * 0.06, y - drop + 0.034, o.z], -s, wide, [lean, 0, s * tip]);
    }
  });
  for (let i = 0; i < 7; i++) {
    const s = i % 2 ? 1 : -1;
    const o = state === 'broken' ? boards[i % 4 < 2 ? 0 : boards.length - 1] : boards[(i * 2) % boards.length];
    if (o === boards[gone]) continue;
    mossy(c, [s * c.rand(0.85, 1.15), line(b, o.z, false) - give(o.z, at, r), o.z], c.rand(0.16, 0.27));
  }
  if (state === 'broken') return;
  const dip = (z: number) => give(z, at, r) * 5;
  hangers(c, b, step, dip);
  for (const s of [-1, 1]) {
    strand(c, (z) => edge(b, s, z), at - r, at + r, 0.042, 5);
    if (s < 0) { strand(c, (z) => hand(b, s, z), at - r, at + r, 0.052, 6, r / 2); continue; }
    // This one is worn to a thread, and its strands stand off.
    const f = (z: number): P3 => { const p = hand(b, s, z); return [p[0], p[1] - dip(z), z]; };
    const at2 = (t: number) => f(at + (t * 2 - 1) * r);
    cord(c, Array.from({ length: 11 }, (_, k) => at2(k / 10)), (t) => 0.052 - 0.037 * max(0, 1 - abs(t - 0.5) * 4));
    for (let k = 0; k < 9; k++) {
      const p = f(at + c.rand(-0.24, 0.24) * r);
      c.tube([p, [p[0] + c.rand(-0.1, 0.1), p[1] + c.rand(-0.02, 0.09), p[2] + c.rand(-0.13, 0.13)], [p[0] + c.rand(-0.14, 0.14), p[1] - c.rand(0.02, 0.14), p[2] + c.rand(-0.22, 0.22)]], (t) => 0.019 * (1.2 - t), { color: '#c9b183', pattern: CANVAS, sides: 3, steps: 3 });
    }
  }
}

/** Once it broke, what is left of the ropes on one side, to swing about the line from post to post. 0 is that line's height, given back. */
export function loose(c: Clay, b: Bridge, step: number, s: number): { x: number; y: number } {
  const [at, r] = [middle(b, step), long(b) / 2];
  const o = hand(b, s, at);
  const rel = (p: P3): P3 => [p[0] - o[0], p[1] - o[1], p[2]];
  if (s < 0) {
    // One holds, longer than before, and what hung from it hangs free.
    const f = (z: number): P3 => { const p = rel(hand(b, s, z)); return [p[0], p[1] - 0.18 * cos(((z - at) / r) * (PI / 2)), z]; };
    strand(c, f, at - r, at + r, 0.052, 6, r / 4);
    for (const k of [-0.5, 0.5]) {
      const p = f(at + k * r);
      const l = c.rand(0.65, 0.95);
      cord(c, [p, [p[0] + 0.04, p[1] - l * 0.35, p[2] + 0.03], [p[0] - 0.02, p[1] - l * 0.7, p[2] + 0.06], [p[0] + 0.03, p[1] - l, p[2] + 0.02]], 0.03, { sides: 4, open: false });
      knot(c, p, 0.092);
    }
  } else for (const e of [-1, 1]) {
    const p = rel(hand(b, s, at + e * r));
    const l = c.rand(0.75, 1.15);
    cord(c, [p, [p[0], p[1] - l * 0.1, p[2] - e * 0.13], [p[0] + 0.02, p[1] - l * 0.35, p[2] - e * 0.19], [p[0] + 0.04, p[1] - l * 0.7, p[2] - e * 0.17], [p[0], p[1] - l, p[2] - e * 0.13]], (t) => 0.052 - 0.015 * t);
    for (let k = 0; k < 4; k++) cord(c, [[p[0], p[1] - l + 0.03, p[2] - e * 0.13], [p[0] + c.rand(-0.09, 0.09), p[1] - l - 0.16, p[2] - e * 0.13 + c.rand(-0.09, 0.09)]], 0.016, { sides: 3, open: false });
  }
  for (const e of [-1, 1]) {
    const p = rel(edge(b, s, at + e * r));
    cord(c, [p, [p[0], p[1] - 0.09, p[2] - e * 0.08], [p[0] + 0.02, p[1] - 0.32, p[2] - e * 0.1], [p[0], p[1] - 0.6, p[2] - e * 0.07]], 0.036, { sides: 5, open: false });
  }
  return { x: o[0], y: o[1] };
}

/** A piece of a broken board, around 0. */
export function shard(c: Clay, b: Bridge, i: number): void {
  const [l, wide] = [c.rand(0.65, 1.15) * b.wide * 0.8, long(b) / round(long(b) / 0.38) - 0.08];
  c.box([0, 0, 0], [l, 0.11, wide], { color: ROTTEN[i % 3], pattern: PLANKS, bevel: 0.035, grain: 0, rough: 0.012 });
  for (const s of i % 3 ? [1] : [-1, 1]) torn(c, [(s * l) / 2, 0, 0], s, wide, [0, 0, 0]);
  if (i % 2) mossy(c, [-l * 0.2, 0.055, 0], 0.15);
}

function post(c: Clay, b: Bridge, s: number, e: number): void {
  const [x, z] = [s * (b.wide + 0.25), e * (b.half + 0.3)];
  c.at([x, 0, z], [0.03, (e > 0 ? 0 : PI) + c.rand(-0.12, 0.12), -s * e * 0.02], () => {
    const form = [[0.22, -0.8], [0.205, 1.15], [0.165, 1.2], [0.17, 1.23], [0.215, 1.27], [0.225, 1.36], [0.215, 1.49], [0.17, 1.58], [0.095, 1.62], [0, 1.63]];
    const n = form.length - 1;
    // Its grain stands up.
    c.sheet((u, v) => { const [r, y] = form[round(v * n)]; return [cos(-u * 2 * PI) * r, y, sin(-u * 2 * PI) * r]; }, 12, n, {
      color: OAK, pattern: PLANKS, round: true, light: (_u, v) => [0.8, 1.05, 0.6, 0.6, 1.1, 1.2, 1.2, 1.25, 1.25, 1.25][round(v * n)], rest: (u, v) => [form[round(v * n)][1], GROOVE * (0.5 + 0.38 * sin(u * 2 * PI)), GROOVE * (0.5 + 0.38 * cos(u * 2 * PI))],
    });
    // A carved face that looks at whoever comes: eyes shut to slits under one heavy brow, and a mouth drawn down.
    const cut = (turn: number, y: number, wide: number, high: number, fall: number) => c.sheet((u, v) => {
      const [a, up] = [cos(u * 2 * PI) * v, sin(u * 2 * PI) * v];
      return [sin(turn + a * wide) * 0.229, y + up * high - fall * a * (turn || a), cos(turn + a * wide) * 0.229];
    }, 9, 1, { color: '#0e0b0a', pattern: SMOOTH, round: true });
    c.part(1, () => {
      cut(-0.42, 1.42, 0.29, 0.027, -0.03);
      cut(0.42, 1.42, 0.29, 0.027, 0.03);
      cut(0, 1.315, 0.3, 0.014, 0.022);
      c.sheet((u, v) => { const i = round(v * 3); const k = i % 3 ? 0.262 : 0.2; return [cos(-u * 2 * PI) * k, 0.92 + [0, 0.015, 0.205, 0.22][i], sin(-u * 2 * PI) * k]; }, 11, 3, { color: ROPE, pattern: PLANKS, round: true, light: (_u, v) => (v % 1 ? 1.05 : 0.55), rest: (u, v) => turns(u * 1.6, 3 * v) });
    });
  });
  knot(c, [x - s * 0.04, 1.04, z - e * 0.25], 0.1);
  // Held back by a rope to a stake among stones.
  const [ax, az] = [s * (b.wide + 0.5), e * (b.half + 1.75)];
  const g = landHeight(b.x + b.dx * az + b.dz * ax, b.z + b.dz * az - b.dx * ax) - b.y;
  const tie = (t: number): P3 => [x + (ax - x) * t, 1.04 + (g + 0.14 - 1.04) * t - 0.16 * t * (1 - t), z + e * 0.2 + (az - z - e * 0.2) * t];
  cord(c, [0, 0.35, 0.7, 1].map(tie), 0.048, { sides: 5 });
  c.tube([[ax, g - 0.3, az - e * 0.05], [ax + s * 0.03, g + 0.36, az + e * 0.1]], 0.085, { color: OAK, pattern: PLANKS, sides: 6 });
  c.part(1, () => knot(c, [ax, g + 0.17, az], 0.12));
  for (const [dx, dz, r] of [[0.24, 0.12, 0.4], [-0.14, 0.26, 0.33]]) c.box([ax + s * dx, g + r * 0.22, az + e * dz], [r * 1.25, r * 0.8, r], { color: ROCK, pattern: STONE, bevel: 0.1, rough: 0.03, turn: [c.rand(-0.15, 0.15), c.rand(0, 3), c.rand(-0.15, 0.15)] });
}

function hanging(c: Clay, b: Bridge, apart: number): void {
  for (let k = 0; k < STEPS; k++) if (k !== apart) { sound(c, b, k); hangers(c, b, k); }
  const end = b.half + 0.3;
  const [from, to] = [middle(b, apart) - long(b) / 2, middle(b, apart) + long(b) / 2];
  if (apart < 0) ropes(c, b, -end, end);
  else { ropes(c, b, -end, from); ropes(c, b, to, end); }
  for (const e of [-1, 1]) {
    // The log the last boards lie on.
    c.tube([[-b.wide - 0.2, -0.24, e * (b.half + 0.28)], [b.wide + 0.2, -0.24, e * (b.half + 0.28)]], 0.13, { color: OAK, pattern: PLANKS, sides: 8 });
    for (const s of [-1, 1]) post(c, b, s, e);
  }
  // A lantern on an arm, on the side of this end that has no torch.
  const [lx, lz] = [b.wide + 0.25, -b.half - 0.3];
  c.tube([[lx, 1.21, lz], [lx - 0.02, 1.29, lz - 0.25], [lx - 0.02, 1.26, lz - 0.52]], 0.035, { color: OAK, pattern: PLANKS, sides: 6, steps: 4 });
  cord(c, [[lx - 0.02, 1.27, lz - 0.47], [lx - 0.02, 1.12, lz - 0.47]], 0.016, { sides: 4 });
  c.lamp([lx - 0.02, 1.11, lz - 0.47], 1.4);
  for (let i = 0; i < 8; i++) {
    const [s, k] = [i % 2 ? 1 : -1, (i * 5) % STEPS];
    if (k === apart) continue;
    const z = middle(b, k) + c.rand(-0.4, 0.4) * long(b);
    const [x, y] = edge(b, s, z);
    c.part(1, () => c.blob([x - s * 0.03, y + 0.03, z], [0.11, 0.075, c.rand(0.16, 0.34)], { color: c.pick(['#5c7d33', '#66863a', '#54742f']), fine: 5, lump: 0.14 }));
    c.vine([x, y, z], c.rand(0.4, 1.1), 0.095);
  }
}

// --- Stone ---------------------------------------------------------------------------------------------

function arch(c: Clay, b: Bridge): void {
  const l = long(b);
  const lean = (z: number) => -slope(b, z, true);
  const under = (z: number) => -0.42 - 1.55 * (z / b.half) ** 2;
  const n = 2 * STEPS;
  for (let i = 0; i < n; i++) {
    const z = ((i + 0.5) / n - 0.5) * l * STEPS;
    const d = (l * STEPS) / n;
    // Paving in two stones, the joint now left, now right.
    const cut = (i % 2 ? 0.35 : -0.35) + c.rand(-0.15, 0.15);
    for (const s of [-1, 1]) {
      const w = b.wide - s * cut;
      c.box([s * (b.wide - w / 2), line(b, z, true) - 0.13, z], [w - 0.03, 0.28, d - 0.03], { color: '#a39380', pattern: STONE, bevel: 0.06, vary: 0.1, turn: [lean(z), 0, 0] });
    }
    // The ring of the arch, each stone square to it, and what fills it up to the paving.
    const u = under(z);
    const tilt = atan((3.1 * z) / b.half ** 2);
    c.box([0, u + 0.24, z], [b.wide * 2 + 0.34, 0.5, (d / cos(tilt)) * 1.02 - 0.03], { color: ROCK, pattern: STONE, bevel: 0.08, vary: 0.13, turn: [tilt, 0, 0] });
    const high = line(b, z, true) - 0.26 - (u + 0.36);
    if (high > 0.1) c.box([0, u + 0.36 + high / 2, z], [b.wide * 2 + 0.2, high, d - 0.02], { color: '#6c6259', pattern: STONE, bevel: 0.06, vary: 0.12 });
  }
  for (const s of [-1, 1]) for (let k = 0; k < STEPS; k++) if (k % 3 !== 1) for (const j of [-0.25, 0.25]) {
    const z = middle(b, k) + j * l;
    c.box([s * (b.wide + 0.1), line(b, z, true) + 0.06, z], [0.4, 1.14 + c.rand(-0.03, 0.03), l / 2 - 0.025], { color: ROCK, pattern: STONE, bevel: 0.12, rough: 0.015, vary: 0.14, turn: [lean(z), 0, 0] });
    if (c.chance(0.5)) c.part(1, () => c.blob([s * (b.wide + 0.14), line(b, z, true) + 0.61, z], [0.2, 0.07, c.rand(0.22, 0.42)], { color: c.pick(['#5c7d33', '#66863a']), fine: 8, lump: 0.14 }));
    if (c.chance(0.6)) c.vine([s * (b.wide + 0.32), line(b, z, true) + 0.5, z], c.rand(0.5, 1.2), 0.085);
  }
  for (const s of [-1, 1]) for (const e of [-1, 1]) {
    const p: P3 = [s * (b.wide + 0.25), 0, e * (b.half + 0.3)];
    c.box([p[0], 0.32, p[2]], [0.44, 1.85, 0.44], { color: ROCK, pattern: STONE, bevel: 0.09, soft: true, rough: 0.015, grain: 1 });
    c.at([p[0], 1.07, p[2]], PI / 4, () => c.lathe([0, 0, 0], [[0.3, 0], [0.34, 0.04], [0.34, 0.12], [0.32, 0.15]], 4, { color: '#c19b5c', pattern: SMOOTH }));
    c.box([p[0], 1.3, p[2]], [0.58, 0.2, 0.58], { color: '#857a6e', pattern: STONE, bevel: 0.08, soft: true });
  }
}

/** Draws a bridge. False when this place is none. */
export function bridge(c: Clay, spot: Spot): boolean {
  const i = BRIDGES.findIndex((o) => o.x === spot.x && o.z === spot.z);
  if (i < 0) return false;
  const b = BRIDGES[i];
  if (!i) soft = undefined;
  // The step that can break is drawn by traps.ts.
  const apart = spot.blocks.filter((o) => o.hx === b.wide).findIndex((o) => 'apart' in o && o.apart);
  c.at([b.x, b.y, b.z], spot.turn, () => (i ? arch(c, b) : hanging(c, b, apart)));
  return true;
}
