/** The hungry one: a dead stone idol, cut from two courses of rock, that watches. Small enough to carry, or as old as the island. */
import { both, cut, egg, grow, join, limb, melt, mirror, type Shape, type V } from '../../src/render/sculpt';
import { abs, around, blend, col, dice, facing, floor, hash, hit, hypot, max, min, mixn, noise, sin, cos, smooth, type Paint, type Part, type Spot, type Thing, type Tufts } from './clay';

const STONE = col('#6c636b'), PALE = col('#9a9092'), DEEP = col('#322c34'), WARMER = col('#74625c'), BLACK = col('#070608');
const MOSS = col('#3b4e29'), MOSS_TIP = col('#5d7039'), MOSS_DEEP = col('#16220f');

/** Bones: 5 the head, 6 what grows from the collar up to it, 0 the collar, 1 jaw, 2 and 3 what glows far inside the eyes, 4 what drips. The left one of each pair is on +x. Pivots are in things.ts. */
const EYE: V = [0.19, 0.886, 0.16];

/** The larger of many distances, with the edges between them broken by `k`. */
const chisel = (k: number, ...planes: [n: V, at: V][]): Shape => {
  const flat = planes.map(([n, p]) => { const l = hypot(...n); const u = n.map((v) => v / l); return [u[0], u[1], u[2], u[0] * p[0] + u[1] * p[1] + u[2] * p[2]]; });
  return (x, y, z) => {
    let d = -9;
    for (const [a, b, c, e] of flat) {
      const f = a * x + b * y + c * z - e;
      const h = max(k - abs(d - f), 0) / k;
      d = max(d, f) + h * h * k * 0.25;
    }
    return d;
  };
};

export function totem(old = false, hairs = 1): Thing {
  const roll = dice(old ? 5 : 3);
  // --- The head: flat planes, a little out of true, narrower above ---
  const block = chisel(0.06, [[0, -1, 0], [0, old ? 0.08 : 0.2, 0]],
    [[0.02, 0.11, 1], [0, 0.3, 0.425]], [[-0.01, 0.1, -1], [0, 0.3, -0.42]], [[1, 0.13, 0.02], [0.475, 0.3, 0]], [[-1, 0.12, -0.03], [-0.475, 0.3, 0]],
    [[1, 0.12, 1.0], [0.435, 0.3, 0.385]], [[-1, 0.13, 0.9], [-0.44, 0.3, 0.385]], [[1, 0.1, -1.1], [0.425, 0.3, -0.37]], [[-1, 0.1, -1], [-0.425, 0.3, -0.37]],
    [[0.05, 1, 0.02], [0, 1.27, 0]], [[0.05, 1, 0.6], [0, 1.225, 0.2]], [[0.62, 1, 0.1], [0.24, 1.2, 0]], [[-0.55, 1, 0.1], [-0.26, 1.2, 0]], [[0, 1, -0.55], [0, 1.22, -0.2]], [[1, 0.8, 0.9], [0.31, 1.12, 0.24]], [[-1, 0.9, 0.8], [-0.31, 1.12, 0.25]]);
  /** Far from the stone a rough answer will do, and is many times quicker. */
  const near = (guard: Shape, s: Shape): Shape => (x, y, z) => { const d = guard(x, y, z); return d > 0.3 ? d - 0.17 : s(x, y, z); };
  const wave = (x: number, z: number) => (noise(x * 3 + 5, 2, z * 3) - 0.5) * 0.05;
  const SEAM = 0.7;
  // The lower course stands a finger proud of the upper one: a ledge for moss.
  const lower = both(grow(block, 0.024), (x, y, z) => y - SEAM - wave(x, z));
  // The forehead is one slab whose hard lower edge hangs over the eyes.
  const slab = both(grow(block, 0.034), (x, y, z) => max(1.05 + (noise(x * 2.4 + 3, 1, 2) - 0.5) * 0.02 - y, 0.12 - z));
  // Short, flat and knocked off at the tip.
  const nose = chisel(0.03, [[0, -1, 0.1], [0, 0.735, 0.4]], [[0, 0.24, 1], [0, 0.8, 0.497]], [[0.3, -0.75, 0.8], [0, 0.775, 0.49]], [[1, 0.3, 0.3], [0.074, 0.76, 0.44]], [[-1, 0.3, 0.3], [-0.074, 0.76, 0.44]], [[0, 1, 0.8], [0, 0.965, 0.44]], [[0, 0, -1], [0, 0.8, 0.25]]);
  const sockets = mirror(melt(0.02, egg([0.196, 0.888, 0.42], [0.152, 0.152, 0.2]), limb([0.196, 0.888, 0.4], [0.19, 0.886, 0.1], 0.146, 0.112)));
  // Sides: a long ear carved in its niche.
  const niche = mirror((x, y, z) => max(abs(z + 0.03) - 0.135 + max(0, y - 0.93) * 0.9, 0.56 - y, y - 1.06, 0.405 - x + (y - 0.6) * -0.12));
  const ear = mirror(melt(0.02, both(grow(block, 0.012), (x, y, z) => max(hypot((z + 0.03) / 0.075, (y - 0.86) / 0.17) * 0.075 - 0.075, 0.3 - x)), both(grow(block, 0.02), (x, y, z) => max(hypot(z + 0.03, y - 0.65) - 0.055, 0.3 - x))));
  // --- The mouth: one broken gap, corners down ---
  const jag = (x: number, seed: number) => (noise(x * 6 + seed, 1, 1) - 0.5) * 0.022;
  const lipTop = (x: number) => 0.655 - 1.62 * x * x + jag(x, 3.35);
  const lipLow = (x: number) => 0.474 - 0.62 * x * x + jag(x, 8.8) * 0.4;
  /** Half as wide as the slab is at this height: it stands on a broad foot. */
  const chin = (y: number) => 0.262 + max(0, 0.45 - max(y, old ? 0 : 0.24)) * 0.3;
  // Behind the slab it goes on down, so that there is room for it to move. The corners hook down past it.
  const mouth: Shape = (x, y, z) => max((y - lipTop(x)) * 0.7, min(max(abs(x) - 0.335, (lipTop(x) - 0.062 + abs(x) * 0.06 - y) * 0.7, 0.3 - z), max(abs(x) - chin(y) - 0.01, min(max(0.02 - z, 0.4 - y), max(0.17 - z, 0.3 - y)))));
  const crack = (seed: number, x0: number, y0: number, lean: number): Shape => (x, y, z) => abs((x - x0) + (y - y0) * lean + (noise(seed, y * 7, z * 4) - 0.5) * 0.12 + (abs(((y * 9 + seed) % 1 + 1) % 1 - 0.5) - 0.25) * 0.045);
  // Three good ones, and one on the back.
  const [c1, c2, c3] = [crack(3, 0.27, 1.1, 0.3), crack(9, -0.36, 0.62, -0.35), crack(14, 0.12, 0.7, -0.5)];
  /** Breaks in the stone. When it starves they light up. */
  const cracks: Shape = (x, y, z) => min(
    z > 0.1 ? min(max(c1(x, y, z), 0.98 - y), max(c2(x, y, z), y - 0.74, 0.28 - y)) : 1, z < -0.1 ? max(c3(x, y, z), y - 0.68) : 1);
  const joints: Shape = (x, y, z) => min(abs(y - SEAM - wave(x, z)), z < -0.2 && y < SEAM ? abs(x + 0.06) : 1);
  // One old sign, cut deep and wide into the back: a sun.
  const carve: Shape = (x, y, z) => {
    if (z > -0.2) return 1;
    const [cx, cy] = [x, y - 0.89];
    const r = hypot(cx, cy);
    const ray = abs((((Math.atan2(cx, cy) / 6.2832) * 8 + 8.5) % 1) - 0.5) * 0.7854 * r;
    return min(abs(r - 0.082), hypot(ray, max(0, abs(r - 0.16) - 0.026)));
  };
  const chip = (at: V, way: V): [V, V] => [way, at];
  const chips = [
    chip([0.44, 0.97, 0.33], [1, 0.4, 1]), chip([-0.45, 0.665, 0.4], [-1, 0.9, 1.2]), chip([-0.42, 1.14, -0.3], [-1, 0.6, -1]), chip([0.45, 0.6, -0.39], [1, 0.3, -1]),
    ...(old ? [chip([0.34, 1.1, 0.24], [1, 0.8, 0.7]), chip([-0.49, 0.5, 0.36], [-1, -0.2, 0.8]), chip([0.03, 0.735, 0.53], [0.5, -0.9, 1]), chip([0.46, 0.8, -0.3], [1, 0.1, -0.7])] : []),
  ].map(([n, p]) => { const flat = chisel(0.001, [n, p]); return (x: number, y: number, z: number) => min(flat(x, y, z), 0.15 - hypot(x - p[0], y - p[1], z - p[2])); });
  /** Knocked off where a corner was hit, no further than a hand around it. */
  const chipped = (s: Shape): Shape => (x, y, z) => { let d = s(x, y, z); for (const c of chips) { const e = c(x, y, z); if (e > -0.03) { const h = max(0.012 - abs(d - e), 0); d = max(d, e) + h * h * 20; } } return d; };
  const swell: Shape = (x, y, z) => (noise(x * 2.7 + 4, y * 2.7, z * 2.7) - 0.5) * 0.026;
  const groove = (s: Shape, line: Shape, wide: number, deep: number): Shape => (x, y, z) => {
    const d = s(x, y, z);
    return abs(d) > 0.07 ? d : d + deep * smooth(wide, wide * 0.2, line(x, y, z));
  };
  const head = grow(chipped(join(cut(join(block, lower), sockets), cut(slab, grow(sockets, -0.022)), nose)), swell);

  const holed = cut(cut(head, cut(niche, ear)), mouth);
  const carved = near(block, groove(groove(groove(holed, joints, 0.02, 0.02), cracks, old ? 0.021 : 0.018, old ? 0.034 : 0.026), carve, 0.03, 0.034));
  // --- The slab for a lower lip ---
  const jaw = near(block, grow(both(grow(block, (x, y) => 0.012 + 0.03 * smooth(0.16, 0.02, lipLow(x) - y) * smooth(0.3, 0.1, abs(x))), (x, y, z) => max((y - lipLow(x)) * 0.9, abs(x) - chin(y), (old ? 0.17 : 0.09) - y, 0.2 - z)), swell));
  // --- The collar: big cut stones ---
  const TURNS = 7;
  const slot = (x: number, z: number) => Math.atan2(x, z) / 6.2832 * TURNS + TURNS + 0.62;
  const collar = chisel(0.06, [[0, 0.24, 1], [0, 0, 0.575]], [[0, 0.24, -1], [0, 0, -0.56]], [[1, 0.24, 0], [0.63, 0, 0]], [[-1, 0.24, 0], [-0.63, 0, 0]], [[1, 0.24, 1], [0.48, 0, 0.49]], [[-1, 0.24, 1], [-0.48, 0, 0.49]], [[1, 0.24, -1], [0.48, 0, -0.48]], [[-1, 0.24, -1], [-0.48, 0, -0.48]], [[0, 1, 0.12], [0, 0.262, 0.5]], [[0, -1, 0], [0, 0, 0]]);
  const step = chisel(0.04, [[0, 0.1, 1], [0, 0, 0.7]], [[0, 0.1, -1], [0, 0, -0.69]], [[1, 0.1, 0], [0.75, 0, 0]], [[-1, 0.1, 0], [-0.75, 0, 0]], [[1, 0, 1], [0.6, 0, 0.6]], [[-1, 0, 1], [-0.6, 0, 0.6]], [[1, 0, -1], [0.6, 0, -0.6]], [[-1, 0, -1], [-0.6, 0, -0.6]], [[0, 1, 0.06], [0, 0.07, 0.6]], [[0, -1, 0], [0, -0.09, 0]]);
  const seams: Shape = (x, y, z) => abs((((slot(x, z) + (noise(x * 2, y * 7, z * 2) - 0.5) * 0.12) % 1) + 1) % 1 - 0.5) * 0.52;
  const base = near(old ? step : collar, groove(grow(old ? join(grow(collar, -0.01), step) : collar, (x, y, z) => swell(x + 3, y, z) + (noise(Math.round(slot(x, z)) * 7.7, 1.5, 0.5) - 0.5) * 0.045), seams, 0.03, 0.045));

  // --- Moss: a thin mat on whatever lies flat, fingers of it down the cracks ---
  const body = join(carved, base);
  const hem = (x: number, z: number) => {
    const a = Math.atan2(x, z);
    const finger = smooth(0.62, 0.86, noise(a * 5.5 + 20, old ? 4 : 2, 0)) * (z < -0.2 && abs(x) < 0.26 ? 0 : z > 0.2 && abs(x) < 0.3 ? 0.05 : 0.3);
    return 1.12 + smooth(0.3, 0.18, abs(x)) * smooth(-0.15, -0.25, z) * 0.12 + (z > 0.2 && abs(x) < 0.36 ? 0.035 : 0) + (noise(a * 2.2 + 9, 1, 3) - 0.5) * 0.14 - finger - (abs(x) > 0.3 ? 0.05 : 0) - (old ? 0.03 : 0);
  };
  const mat = (x: number, y: number, z: number) => {
    const cap = smooth(-0.015, 0.03, y - hem(x, z));
    const n = noise(x * 4.3 + (old ? 7 : 2), 3, z * 4.3 + 1);
    const drop = smooth(0.55, 0.8, noise(x * 9 + 2, 5, z * 9)) * 0.13;
    const out = max(abs(x) / 0.45, abs(z) / 0.41);
    const ledge = smooth(SEAM - 0.03 - drop, SEAM - 0.01 - drop, y) * smooth(SEAM + 0.035, SEAM + 0.015, y) * smooth(0.42, 0.52, n + (abs(x) > 0.1 ? 0.08 : -0.3)) * smooth(0.8, 0.9, out);
    const low = drop * (z > 0.2 && abs(x) < 0.45 ? 0.3 : 1);
    const sill = smooth(0.19 - low, 0.215 - low, y) * smooth(0.34, 0.3, y) * smooth(0.36, 0.46, n + 0.1 + (abs(x) > 0.3 || z < 0 ? 0.08 : -0.06)) * smooth(0.96, 1.05, out);
    // The holes stay bare and black.
    return max(cap, ledge, sill) * smooth(-0.004, 0.012, min(sockets(x, y, z), mouth(x, y, z)));
  };
  /** Cushions grown into each other, as moss does: 1 in the middle of one, 0 where two meet. */
  const cushion: Shape = (x, y, z) => {
    const [a, b, c] = [x / 0.115, y / 0.095, z / 0.115];
    const [i, j, k] = [floor(a), floor(b), floor(c)];
    let near1 = 9;
    for (let u = i - 1; u <= i + 1; u++) for (let v = j - 1; v <= j + 1; v++) for (let w = k - 1; w <= k + 1; w++) near1 = min(near1, hypot(a - u - hash(u, v, w), b - v - hash(v, w, u + 9), c - w - hash(w, u + 5, v)));
    return max(0, 1 - near1 * near1 * 1.35);
  };
  const lumps: Shape = (x, y, z) => cushion(x, y, z) * mixn(0.018, 0.04, smooth(0.9, 1.1, y)) - 0.012;
  /** A thick cap, and only a skin of it further down. */
  const thick = (y: number) => mixn(0.02, 0.046, smooth(0.9, 1.1, y));
  const smoothBody = join(grow(join(block, lower), swell), slab, collar, ...(old ? [step] : []));
  const moss: Shape = (x, y, z) => {
    const rough = body(x, y, z);
    if (abs(rough) > 0.12) return rough * 0.6;
    // It lies over small breaks without following them in.
    const d = min(rough, max(smoothBody(x, y, z) + 0.012, rough - 0.022));
    const m = mat(x, y, z);
    // Kept small, because its edges come suddenly and must not be stepped over.
    return (d - mixn(-0.05, thick(y), m) - (m > 0 ? lumps(x, y, z) * m : 0)) * 0.6;
  };
  const tufts: Tufts = { position: [], normal: [], index: [], tip: [] };
  const spike = (from: V, n: V, way: V, wide: number, long: number, bends: number, start = 0.25) => {
    if (min(sockets(...from), mouth(...from)) < 0.03) return;
    // Three-sided and tapering. It takes its light from the mat it grows on, so it reads as fuzz and not as thorns.
    const up = way.map((v) => v / (hypot(...way) || 1)) as unknown as V;
    let side: V = [up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]];
    const l = hypot(...side) || 1;
    side = [side[0] / l, side[1] / l, side[2] / l];
    const first = tufts.position.length / 3;
    let p = from;
    for (let j = 0; j <= bends; j++) {
      const t = j / bends;
      const w = j === bends ? 0 : wide * (bends === 1 ? 1 : (j ? 1 : 0.7) + 0.22 * sin(j * 2.6 + from[0] * 40) * (j ? 1 : 0));
      for (const [a, b] of j === bends ? [[0, 0]] : [[-1, -0.25], [1, -0.25], [0, 0.8]]) {
        tufts.position.push(p[0] + side[0] * w * a + n[0] * w * b, p[1] + side[1] * w * a + n[1] * w * b, p[2] + side[2] * w * a + n[2] * w * b);
        const q = [n[0] + side[0] * a * 0.5, n[1] + side[1] * a * 0.5 + 0.12, n[2] + side[2] * a * 0.5];
        const k = hypot(...q);
        tufts.normal.push(q[0] / k, q[1] / k, q[2] / k);
        tufts.tip.push(mixn(start, 1, t));
      }
      // The last piece is short, so that it ends blunt.
      const s = bends === 1 ? long : (long / (bends - 0.6)) * (j === bends - 1 ? 0.4 : 1);
      p = [p[0] + up[0] * s * (1 - t * 0.6), p[1] + up[1] * s - s * t * 0.45, p[2] + up[2] * s * (1 - t * 0.6)];
    }
    for (let j = 0; j < bends; j++) for (let e = 0; e < 3; e++) {
      const [a, b] = [first + j * 3 + e, first + j * 3 + ((e + 1) % 3)];
      if (j === bends - 1) tufts.index.push(a, b, first + bends * 3);
      else tufts.index.push(a, b, b + 3, a, b + 3, a + 3);
    }
  };
  const comb = (p: V, n: V, size: number) => {
    const out = 0.1;
    spike([p[0] - n[0] * 0.008, p[1] - n[1] * 0.008, p[2] - n[2] * 0.008], n, [n[0] * out + p[0] * n[1] * 1.6 + roll(-0.35, 0.35), n[1] * out * 0.8 - 0.75 * (1 - max(0, n[1]) * 0.7), n[2] * out + p[2] * n[1] * 1.6 + roll(-0.35, 0.35)], size * 0.36, size, 2, 0.2 + 0.3 * smooth(0.9, 0.3, n[1]));
  };
  const thread = (p: V, n: V, long: number) => spike([p[0] - n[0] * 0.006, p[1] + 0.02, p[2] - n[2] * 0.006], n, [n[0] * 0.22 + roll(-0.1, 0.1), -1, n[2] * 0.22 + roll(-0.1, 0.1)], roll(0.011, 0.02), long, 3, 0);
  const mossy = (p: V, need: number) => mat(p[0], p[1], p[2]) > need && abs(moss(...p)) < 0.01;
  for (const way of around(Math.round((old ? 900 : 620) * hairs))) {
    const p = hit(moss, [way[0] * 1.6, 0.8 + way[1] * 1.6, way[2] * 1.6], [-way[0], -way[1], -way[2]]);
    if (p && p[1] > 0.6 && mossy(p, 0.5)) comb(p, facing(moss, ...p, 0.02), roll(0.036, 0.058));
  }
  // The rims, where it thickens and lets threads down.
  const rim = Math.round(120 * hairs);
  for (let i = 0; i < rim; i++) {
    const a = (i / rim) * 6.2832 + roll(-0.02, 0.02);
    const n: V = [sin(a), 0, cos(a)];
    for (const [top, bottom, keep, long] of [[1.2, 0.8, 0.62, 0.23], [0.735, 0.56, 0.3, 0.11], [0.31, 0.06, 0.45, 0.11]]) {
      // Down the wall until the mat ends.
      let last: V | undefined;
      for (let y = top; y > bottom; y -= 0.012) {
        const p = hit(moss, [n[0] * 1.5, y, n[2] * 1.5], [-n[0], 0, -n[2]]);
        if (p && mossy(p, 0.5)) last = p; else if (last) break;
      }
      if (!last) continue;
      const m = facing(moss, ...last, 0.02);
      comb([last[0], last[1] + roll(0, 0.02), last[2]], [m[0], max(0.1, m[1]), m[2]], roll(0.042, 0.062));
      // None across the face itself: it has to be read.
      const face = last[2] > 0.25 && abs(last[0]) < 0.36 && last[1] > 0.5;
      // The sign on the back stays clear.
      if (last[2] < -0.2 && abs(last[0]) < 0.27 && last[1] > 0.8) continue;
      if (roll() < keep * (face ? 0.5 : 1)) thread(last, n, long * roll(0.35, face ? 0.5 : 1) * (roll() < 0.3 ? 1.7 : 1));
    }
  }
  for (let i = 0; i < 130 * hairs; i++) {
    const a = roll(0, 6.2832);
    const k = roll(0.44, 0.66);
    const p = hit(moss, [sin(a) * k * 1.05, 0.6, cos(a) * k], [0, -1, 0]);
    if (p && p[1] > 0.1 && p[1] < 0.36 && mossy(p, 0.5)) comb(p, facing(moss, ...p, 0.02), roll(0.036, 0.055));
  }

  // --- Paint ---
  /** Green tears under the eyes and the corners of the mouth. */
  const green = (p: Spot) => p.z < 0.2 ? 0 : smooth(0.42, 0.62, noise(p.x * 16, p.y * 1.6, 7)) * 1.3 * max(smooth(0.1, 0.02, abs(abs(p.x) - 0.2)) * smooth(0.6, 0.76, p.y) * smooth(0.8, 0.74, p.y), smooth(0.07, 0.02, abs(abs(p.x) - 0.3)) * smooth(0.28, 0.46, p.y) * smooth(0.52, 0.46, p.y));
  const stone = (dark = 1, own?: Shape) => (p: Spot): Paint => {
    const broad = noise(p.x * 2.6 + 7, p.y * 2.6, p.z * 2.6);
    let c = blend(blend(STONE, WARMER, smooth(0.4, 0.7, noise(p.x * 3.3, p.y * 3.3 + 9, p.z * 3.3))), PALE, smooth(0.46, 0.66, broad) * 0.55);
    c = blend(c, PALE, max(0, p.edge) * 0.7);
    c = blend(c, DEEP, max(0, -p.edge) * 0.8);
    // Rain has drawn dark streaks down the walls, and green has crept in under the moss.
    c = blend(c, DEEP, smooth(0.5, 0.72, noise(p.x * 8, p.y * 0.9, p.z * 8)) * (1 - abs(p.ny)) * 0.5);
    const near = moss(p.x, p.y, p.z);
    c = blend(c, blend(MOSS, MOSS_DEEP, 0.45), max(smooth(0.06, 0.0, near) * 0.55, smooth(0.5, 0.7, noise(p.x * 4 + 30, p.y * 1.9, p.z * 4)) * 0.5, smooth(0.3, 0.8, p.ny) * 0.5, green(p) * 0.6));
    const deep = own ? 1 : min(cracks(p.x, p.y, p.z), joints(p.x, p.y, p.z), p.y < 0.28 ? seams(p.x, p.y, p.z) : 1);
    c = blend(c, BLACK, smooth(0.015, 0.004, deep) * 0.75);
    const mark = own ? 0 : smooth(0.026, 0.01, carve(p.x, p.y, p.z)) * smooth(0.3, 0.7, -p.nz);
    c = blend(c, DEEP, mark * 0.75);
    return { color: c.multiplyScalar(dark), rough: 0.84, glow: mark * 0.08, crack: own ? 0 : max(smooth(0.013, 0.003, cracks(p.x, p.y, p.z)) * smooth(0.28, 0.33, p.y), mark * 0.45) };
  };
  const plain = stone();
  /** Far back in the dark something smoulders, round the coal. */
  const smoulder = (p: Spot) => old || p.z > 0.3 ? 0 : Math.exp(-(((abs(p.x) - EYE[0]) / 0.07) ** 2 + ((p.y - EYE[1]) / 0.07) ** 2));
  const headPaint = (p: Spot): Paint => {
    const made = plain(p);
    // Black inside. A breath of green is left in the bottom of the eyes, as in old wells.
    const eye = smooth(0.012, -0.004, sockets(p.x, p.y, p.z) - 0.004) * smooth(0.40, 0.27, p.z);
    const gap = smooth(0.012, -0.004, mouth(p.x, p.y, p.z) - 0.004) * smooth(0.405, 0.33, p.z);
    return { ...made, color: blend(blend(made.color, blend(BLACK, MOSS_DEEP, smooth(0.2, 0.32, p.z) * 0.7), eye * 0.96), BLACK, gap * 0.96), rough: mixn(0.84, 1, max(eye, gap)),
      // The light never reaches the dark. It only touches the inner rim, from below.
      glow: (made.glow ?? 0) + smooth(0.012, 0, sockets(p.x, p.y, p.z)) * smooth(0.27, 0.36, p.z) * smooth(0.43, 0.39, p.z) * (old ? 0.3 : 0.2) + eye * smoulder(p), crack: (made.crack ?? 0) * (1 - max(eye, gap)) + gap * 0.2 * smooth(0.12, 0.02, p.z) * smooth(0.62, 0.45, p.y) };
  };
  const mossPaint = (p: Spot & { tip?: number }): Paint => {
    let c = blend(MOSS_DEEP, MOSS, p.tip === undefined ? 0.15 + smooth(0.05, 0.6, cushion(p.x, p.y, p.z)) * 0.8 : mixn(0.3, 1, smooth(0, 0.6, p.tip)));
    c = blend(c, MOSS_TIP, (p.tip === undefined ? 0.16 : 0.1 + p.tip * 0.28) + smooth(0.45, 0.62, noise(p.x * 3.4, p.y * 3.4, p.z * 3.4)) * 0.45);
    return { color: c.multiplyScalar(mixn(0.84, 1.08, noise(p.x * 7, p.y * 7, p.z * 7))), rough: 1 };
  };
  /** Not a pupil: a coal, round and small, far back in the dark. */
  const coal = (s: number): Shape => egg([EYE[0] * s, EYE[1], EYE[2]], old ? [0.017, 0.017, 0.011] : [0.012, 0.012, 0.009]);
  const cell = 0.0092;
  const parts: Part[] = [
    { shape: carved, paint: headPaint, bone: old ? 0 : 5, loose: 2.2 },
    { shape: base, paint: stone(0.92), loose: 3.4 },
    { shape: moss, paint: mossPaint, bone: old ? 0 : 6, loose: 3.2 },
    { shape: moss, tufts, paint: mossPaint, bone: old ? 0 : 6, clear: true, shade: 0.55 },
    { shape: jaw, paint: stone(0.97, jaw), bone: 1, loose: 2.6 },
    // What runs out of the gap when it is hungry. The old one ran dry long ago.
    ...(old ? [] : [{ shape: melt(0.02, limb([0.13, 0.475, 0.455], [0.13, 0.36, 0.474], 0.008, 0.006), egg([0.13, 0.352, 0.475], [0.011, 0.018, 0.011])), paint: () => ({ color: col('#0d0f0a'), rough: 0.1, glow: 0.25 }), bone: 4, clear: true, cell: 0.006, loose: 0.8 }] as Part[]),
    ...[1, -1].map((s, i): Part => ({ shape: coal(s), paint: () => ({ color: col('#b9d98a'), rough: 0.5, glow: 1 }), bone: 2 + i, bright: true, clear: true, cell: 0.003, loose: 0.25 })),
  ];
  return {
    parts, cell, lo: [-0.82, -0.1, -0.78], hi: [0.82, 1.36, 0.78], crowd: 0.26,
  };
}
