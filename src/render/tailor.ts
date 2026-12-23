/** Bodies, clothes, hair and shoes to dress tourists with, shared by outfits.ts and outfits2.ts. */
import { facing, hand } from './arms';
import { rand, type Frame, type Outfit, type Part } from './dress';
import { above, below, both, brick, cut, egg, grow, join, limb, melt, mirror, orb, put, ring, type Shape, type V } from './sculpt';

export const TOURIST: Frame = {
  hip: [0.095, 0.5, 0], knee: [0.1, 0.29, 0.012], ankle: [0.104, 0.09, 0], shoulder: [0.212, 0.885, 0], elbow: [0.308, 0.715, 0],
  hand: [0.372, 0.525, 0.03], waist: 0.56, neck: 0.99,
};
export const HEAD: V = [0, 1.235, 0.01];
export const HEAD_SIZE: V = [0.236, 0.255, 0.23];
export const SKULL = melt(0.06, egg(HEAD, HEAD_SIZE), egg([0, 1.155, 0.018], [0.208, 0.182, 0.208]));

/** One arm on the +x side, from the shoulder to the wrist, with its hand. */
export function arm(f: Frame, r: number, k: number, shut: number, swell = 1): Shape {
  const [e, h] = [f.elbow, f.hand];
  const l = Math.hypot(h[0] - e[0], h[1] - e[1], h[2] - e[2]);
  const z: V = [(h[0] - e[0]) / l, (h[1] - e[1]) / l, (h[2] - e[2]) / l];
  // The back of the hand faces out and a little forwards.
  const out: V = [0.94, 0, 0.34];
  const d = out[0] * z[0] + out[1] * z[1] + out[2] * z[2];
  const y0: V = [out[0] - z[0] * d, out[1] - z[1] * d, out[2] - z[2] * d];
  const n = Math.hypot(...y0);
  const y: V = [y0[0] / n, y0[1] / n, y0[2] / n];
  const x: V = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]];
  const right = hand(shut);
  const left: Shape = (a, b, c) => right(-a, b, c);
  const back = (t: number): V => [h[0] - z[0] * t, h[1] - z[1] * t, h[2] - z[2] * t];
  const s: V = [f.shoulder[0] - 0.022, f.shoulder[1] - 0.012, f.shoulder[2]];
  const mid: V = [(s[0] + e[0]) / 2, (s[1] + e[1]) / 2, 0.004];
  return melt(0.045,
    melt(0.05, limb(s, mid, r * 1.14, r * 1.1 * swell), limb(mid, e, r * 1.1 * swell, r * 0.98), limb(e, back(l * 0.62), r * 0.98, r * (0.94 + swell * 0.08)), limb(back(l * 0.62), back(0.07 * k), r * (0.94 + swell * 0.08), 0.052 * k)),
    facing(left, h, x, y, z, k));
}

export function skin(color: string, { f = TOURIST, r = 0.072, swell = 1, k = 0.94, leg = 0.09, chest = false } = {}): Part[] {
  return [
    { color, stuff: 'skin', on: 'head', shape: melt(0.028, SKULL, mirror(cut(melt(0.02, egg([0.243, 1.21, -0.012], [0.034, 0.06, 0.04]), egg([0.218, 1.205, -0.005], [0.03, 0.04, 0.03])), egg([0.272, 1.212, 0.012], [0.016, 0.034, 0.02]))), egg([0, 1.182, 0.232], [0.026, 0.022, 0.022])) },
    { color, stuff: 'skin', shape: melt(0.05, limb([0, 0.9, 0], [0, 1.08, 0.004], chest ? 0.1 : 0.082), egg([0, 0.9, 0], [0.2, 0.075, 0.105]), ...(chest ? [egg([0, 0.88, 0], [0.27, 0.15, 0.15])] : []), mirror(arm(f, r, k, 0.42, swell))), fine: 0.72 },
    { color, stuff: 'skin', on: 'legs', shape: mirror(melt(0.05, limb(f.hip, f.knee, 0.1, leg * 0.94), limb(f.knee, f.ankle, leg, leg * 0.8))) },
  ];
}
export const torso = (fat = 0): Shape => melt(0.1, egg([0, 0.835, 0], [0.225 + fat * 0.6, 0.165, 0.152 + fat]), egg([0, 0.65, 0.008 + fat * 0.4], [0.2 + fat, 0.18, 0.16 + fat]));
/** Short sleeves with a turned hem. `to` is how far down the upper arm, 1 at the elbow. */
export const sleeve = (f: Frame, r: number, to: number, flare = 1.16): Shape => {
  const { shoulder: s, elbow: e } = f;
  const end: V = [s[0] + (e[0] - s[0]) * to, s[1] + (e[1] - s[1]) * to, 0];
  const l = Math.hypot(e[0] - s[0], e[1] - s[1]);
  const [dx, dy] = [(e[0] - s[0]) / l, (e[1] - s[1]) / l];
  const wide = r * flare;
  const past = (x: number, y: number) => (x - end[0]) * dx + (y - end[1]) * dy;
  const tube = limb([s[0] - 0.05, s[1] + 0.002, 0], [e[0] + dx * 0.2, e[1] + dy * 0.2, 0], r, wide * 1.18);
  return mirror((x, y, z) => {
    const t = past(x, y);
    const hem = 0.0055 * Math.max(0, 1 - Math.abs(t + 0.016) / 0.016);
    const d = tube(x, y, z) - hem;
    const h = Math.max(0.02 - Math.abs(d - t), 0);
    // Hollow at the end, so the arm comes out of an opening.
    return Math.max(Math.max(d, t) + h * h * 12.5, -Math.max(tube(x, y, z) + 0.014, -0.022 - t));
  });
};
/** Soft, broad folds: a few big ones where cloth hangs, never noise. */
export const drape = (a: Shape, deep = 0.006): Shape => grow(a, (x, y, z) => deep * Math.sin(Math.atan2(x, z) * 3 + y * 9) * Math.sin(y * 13 + x * 5 + 1) + deep * 0.5 * Math.sin(x * 21 + y * 15 + z * 6));
/** A band standing out where cloth ends, between two heights. */
export const band = (a: Shape, y: number, h: number, out: number): Shape => both(grow(a, out), brick([0, y, 0], [0.9, h, 0.9], 0.006));
export const neckline = (a: Shape, w = 0.112, deep = 0.09): Shape => cut(a, egg([0, 1.0, 0.045], [w, deep, 0.135]));
/** A rounded trim along the neckline. */
export const trim = (a: Shape, w = 0.112, deep = 0.09, r = 0.011): Shape => {
  const hole = egg([0, 1.0, 0.045], [w, deep, 0.135]);
  return (x, y, z) => Math.hypot(a(x, y, z) + 0.002, hole(x, y, z)) - r;
};
/** Cloth to the waist, hollow underneath so legs and belly never poke through. */
export const hang = (a: Shape, to: number): Shape => cut(above(a, to), below(grow(a, -0.024), to + 0.035));
export const shirt = (f: Frame, fat: number, r: number, to = 0.62, hem = 0.55): Shape => drape(neckline(hang(melt(0.045, torso(fat), sleeve(f, r, to), egg([0, 0.94, 0], [0.17, 0.05, 0.1])), hem)));
export const vest = (fat = 0, hem = 0.555, wide = 0.262): Shape => drape(cut(neckline(hang(melt(0.04, grow(torso(fat), 0.006), egg([0, 0.95, 0], [0.16, 0.05, 0.1])), hem), 0.115, 0.115), mirror(egg([wide, 0.94, 0], [0.09, 0.13, 0.25]))), 0.004);
export const legs = (wide: number, flare = 1.08): Shape => melt(0.05, egg([0, 0.55, 0.004], [0.213, 0.1, 0.167]), mirror(limb([0.098, 0.5, 0], [0.11, 0.14, 0.005], wide, wide * flare)));
export const shorts = (to = 0.31, wide = 0.12, flare = 1.08): Shape => {
  const a = legs(wide, flare);
  return drape(cut(above(a, to), below(mirror(limb([0.1, 0.5, 0], [0.11, 0.14, 0.005], wide - 0.016, wide * flare - 0.016)), to + 0.03)), 0.004);
};
/** A turned-up hem on shorts, and the seam down the front. */
export const cuffs = (to = 0.31, wide = 0.12, h = 0.017, flare = 1.08): Shape => band(mirror(limb([0.098, 0.5, 0], [0.11, 0.14, 0.005], wide, wide * flare)), to + h * 0.8, h, 0.008);
/** Bags sewn on the sides of the shorts. */
export const cargo = (y = 0.41, x = 0.228): Shape => mirror(join(brick([x, y, 0.012], [0.02, 0.05, 0.056], 0.016), brick([x + 0.006, y + 0.042, 0.012], [0.021, 0.016, 0.061], 0.01)));

export const shoe = (long = 0.075, wide = 0.083): Shape => above(mirror(melt(0.05, egg([0.107, 0.056, 0.04 + long * 0.4], [wide, 0.078, 0.092 + long]), limb([0.104, 0.06, -0.015], [0.104, 0.115, -0.015], 0.08))), 0.02);
export const sole = (long = 0.075, wide = 0.093, h = 0.02): Shape => mirror(both(egg([0.107, 0.02, 0.04 + long * 0.4], [wide, 0.24, 0.102 + long]), brick([0.105, h, 0.03], [0.2, h, 0.4], 0.01)));
export const tongue: Shape = mirror(put(egg([0, 0, 0], [0.036, 0.018, 0.05]), [0.105, 0.142, 0.062], [0.5, 0, 0]));
export const laces = (color: string): Part => ({
  color, on: 'legs', fine: 0.5, shape: mirror(join(
    ...[0, 1, 2].map((i) => limb([0.066, 0.148 - i * 0.014, 0.062 + i * 0.027], [0.146, 0.148 - i * 0.014, 0.062 + i * 0.027], 0.0095)),
    limb([0.105, 0.158, 0.055], [0.062, 0.162, 0.082], 0.0095), limb([0.105, 0.158, 0.055], [0.148, 0.162, 0.082], 0.0095))),
});
/** Bare feet with toes in flip-flops. */
export const flipflops = (color: string, bottom: string, strap: string): Part[] => [
  { color, stuff: 'skin', on: 'legs', shape: mirror(melt(0.012, melt(0.05, egg([0.107, 0.066, 0.05], [0.07, 0.05, 0.115]), limb([0.104, 0.07, -0.012], [0.104, 0.12, -0.012], 0.07)), ...[0, 1, 2, 3, 4].map((i) => egg([0.063 + i * 0.0225, 0.052, 0.168 - i * i * 0.0036], [i ? 0.0125 : 0.018, 0.018, 0.026])))), fine: 0.6 },
  { color: bottom, on: 'legs', shape: sole(0.085, 0.092, 0.017) },
  { color: strap, on: 'legs', shape: mirror(join(limb([0.084, 0.062, 0.156], [0.088, 0.105, 0.112], 0.012), limb([0.088, 0.106, 0.112], [0.044, 0.062, 0.05], 0.014, 0.012), limb([0.088, 0.106, 0.112], [0.172, 0.062, 0.05], 0.014, 0.012))), fine: 0.55 },
];
export const boots = (color: string, bottom: string, tie: string, high = 0.175): Part[] => [
  { color, stuff: 'leather', on: 'legs', shape: melt(0.012, shoe(0.07, 0.088), band(mirror(limb([0.102, 0.05, 0], [0.102, 0.3, 0], 0.092)), high - 0.05, 0.05, 0), mirror(put(ring([0, 0, 0], 0.09, 0.014), [0.102, high, 0]))) },
  { color: bottom, on: 'legs', shape: sole(0.07, 0.098, 0.022) }, laces(tie),
];
export const socks = (color: string, y: number): Part => ({ color, on: 'legs', shape: mirror(melt(0.012, limb([0.102, 0.1, 0], [0.101, y, 0], 0.083, 0.088), put(ring([0, 0, 0], 0.083, 0.013), [0.101, y, 0]), put(ring([0, 0, 0], 0.083, 0.012), [0.101, y - 0.026, 0]))) });

/** Hair or a cap following the skull, above a line that is `front` high at the forehead and `back` high at the nape. */
export const scalp = (front: number, back: number, by = 0.02): Shape => {
  const s = grow(SKULL, by);
  return (x, y, z) => {
    const t = Math.max(0, Math.min(1, (z + 0.12) / 0.3));
    const line = back + (front - back) * t * t * (3 - 2 * t);
    const d = s(x, y, z);
    const c = line - y;
    const h = Math.max(0.03 - Math.abs(d - c), 0);
    return Math.max(d, c) + h * h * 8.3;
  };
};
/** Big soft lumps of hair. */
export const lumps = (list: readonly (readonly [number, number, number, number])[], k = 0.02): Shape => melt(k, ...list.map(([x, y, z, r]) => orb([x, y, z], r)));
export const cloud = (n: number, r: number, wide: number, tall: number, y0: number, from: number, to: number): [number, number, number, number][] => Array.from({ length: n }, (_, i) => {
  const y = from + ((to - from) * (i + 0.5)) / n;
  const q = Math.sqrt(Math.max(0, 1 - y * y));
  const a = i * 2.39996 + 0.4;
  return [Math.cos(a) * q * wide, y0 + y * tall, -0.01 + Math.sin(a) * q * wide * 0.95, r * (0.88 + rand(i) * 0.26)];
});
export const FACE = egg([0, 1.13, 0.27], [0.196, 0.215, 0.2]);

export const shades = (y: number, z: number, tilt = 0, size = 1): Part[] => [
  { color: '#25211f', stuff: 'gloss', on: 'head', worn: 0, shape: put(join(
    mirror(cut(brick([0.1, 0, 0], [0.092, 0.066, 0.022], 0.03), brick([0.1, 0, 0.02], [0.07, 0.045, 0.022], 0.02))), brick([0, 0.02, 0], [0.024, 0.013, 0.016], 0.008),
    mirror(limb([0.186, 0.03, 0], [0.25, 0.0, -0.2], 0.017))), [0, y, z], [tilt, 0, 0], size), fine: 0.5 },
  { color: '#5b6b78', stuff: 'gloss', on: 'head', worn: 0, shape: put(mirror(brick([0.1, 0, 0.004], [0.074, 0.049, 0.012], 0.012)), [0, y, z], [tilt, 0, 0], size), fine: 0.55 },
];
export const EYES = { x: 0.082, y: 1.232, z: 0.228, w: 0.032, h: 0.05, glow: false };
export const base = (parts: Part[], extra: Partial<Outfit> = {}): Outfit => ({ frame: TOURIST, parts, eyes: EYES, rough: 0.7, ...extra });

export const pack = (color: string, roll: string, strap = '#5b3a24'): Part[] => [
  { color, stuff: 'leather', on: 'chest', worn: 0.25, shape: melt(0.02, brick([0, 0.79, -0.24], [0.165, 0.175, 0.085], 0.06), brick([0, 0.7, -0.325], [0.115, 0.08, 0.036], 0.032), mirror(brick([0.185, 0.71, -0.23], [0.03, 0.075, 0.055], 0.026))) },
  { color: strap, stuff: 'leather', on: 'chest', worn: 0.25, fine: 0.7, shape: join(both(grow(brick([0, 0.79, -0.24], [0.165, 0.175, 0.085], 0.06), 0.012), brick([0, 0.9, -0.3], [0.19, 0.05, 0.12], 0.02)), mirror(brick([0.075, 0.83, -0.338], [0.013, 0.075, 0.012], 0.006)),
    mirror(join(...[0, 1, 2, 3].map((i) => limb([0.132 + [0, 0.008, 0.016, 0.026][i], [0.985, 0.95, 0.84, 0.7][i], [0.0, 0.125, 0.168, 0.15][i]], [0.132 + [0.008, 0.016, 0.026, 0.04][i], [0.95, 0.84, 0.7, 0.62][i], [0.125, 0.168, 0.15, 0][i]], 0.02))))) },
  { color: roll, on: 'chest', worn: 0.25, shape: melt(0.006, limb([-0.205, 1.015, -0.235], [0.205, 1.015, -0.235], 0.076), mirror(put(ring([0, 0, 0], 0.045, 0.012), [0.272, 1.015, -0.235], [0, 0, Math.PI / 2]))) },
  { color: strap, on: 'chest', shape: mirror(put(ring([0, 0, 0], 0.076, 0.012), [0.1, 1.015, -0.235], [0, 0, Math.PI / 2])), fine: 0.7 },
];
export const hipbag = (color: string, dark: string, fat: number, x = 0): Part[] => [
  { color, on: 'body', worn: 0.2, fine: 0.7, shape: put(melt(0.01, brick([0, 0, 0], [0.112, 0.056, 0.05], 0.036), brick([0, -0.014, 0.046], [0.08, 0.032, 0.02], 0.018)), [x, 0.592, 0.2 + fat], [0, x * 2.4, -0.04]) },
  { color: dark, on: 'body', worn: 0.2, fine: 0.7, shape: join(both(grow(torso(fat), 0.022), brick([0, 0.6, 0], [0.5, 0.019, 0.5], 0.008)), put(brick([0, 0.026, 0.05], [0.088, 0.005, 0.006], 0.004), [x, 0.592, 0.202 + fat], [0, x * 2.4, -0.04])) },
];
export const belt = (color: string, buckle: string, fat = 0): Part[] => [
  { color, stuff: 'leather', on: 'body', worn: 0.2, fine: 0.7, shape: both(grow(melt(0.08, torso(fat), egg([0, 0.55, 0.004], [0.213, 0.1, 0.167])), 0.013), brick([0, 0.582, 0], [0.5, 0.021, 0.5], 0.008)) },
  { color: buckle, stuff: 'metal', on: 'body', worn: 0, fine: 0.5, shape: cut(brick([0, 0.582, 0.184 + fat * 1.3], [0.03, 0.026, 0.012], 0.008), brick([0, 0.582, 0.2 + fat * 1.3], [0.017, 0.013, 0.02], 0.004)) },
];
export const cord = (points: V[], r: number): Shape => join(...points.slice(1).map((p, i) => limb(points[i], p, r)));

// --- Measured shapes: numbers read straight off a picture ------------------------------------------------

const curve = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
/** Points between points, on a smooth line through them. */
export const smooth = (rows: readonly (readonly number[])[], each: number): number[][] => {
  const at = (i: number) => rows[Math.max(0, Math.min(rows.length - 1, i))];
  const out: number[][] = [];
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < each; j++) out.push(at(i).map((_, k) => curve(at(i - 1)[k] ?? 0, at(i)[k], at(i + 1)[k], at(i + 2)[k], j / each)));
  out.push([...at(rows.length - 1)]);
  return out;
};
/** A body or a piece of cloth from slices going up: [height, half width, half depth, middle x, middle z]. `p` 2 is round, more is squarer. */
export const loft = (rows: readonly (readonly number[])[], p = 2.2, round = 0.02): Shape => {
  const full = smooth(rows.map((r) => [r[0], r[1], r[2], r[3] ?? 0, r[4] ?? 0]), 12);
  const [lo, hi] = [full[0][0], full[full.length - 1][0]];
  const N = 160;
  const table = Array.from({ length: N + 1 }, (_, i) => {
    const y = lo + ((hi - lo) * i) / N;
    let k = 0;
    while (k < full.length - 2 && full[k + 1][0] < y) k++;
    const t = Math.max(0, Math.min(1, (y - full[k][0]) / (full[k + 1][0] - full[k][0] || 1)));
    return full[k].map((v, j) => v + (full[k + 1][j] - v) * t);
  });
  return (x, y, z) => {
    const f = Math.max(0, Math.min(N - 0.001, ((y - lo) / (hi - lo)) * N));
    const [a, b, t] = [table[f | 0], table[(f | 0) + 1], f - (f | 0)];
    const [w, d] = [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const u = Math.abs(x - a[3] - (b[3] - a[3]) * t) / w;
    const v = Math.abs(z - a[4] - (b[4] - a[4]) * t) / d;
    const q = (u ** p + v ** p) ** (1 / p);
    const slope = q < 0.05 ? 1 / Math.min(w, d) : q ** (1 - p) * Math.hypot(u ** (p - 1) / w, v ** (p - 1) / d);
    const side = Math.max(-Math.min(w, d), (q - 1) / slope) * 0.9 + round;
    const end = Math.max(lo - y, y - hi) + round;
    return Math.min(Math.max(side, end), 0) + Math.hypot(Math.max(side, 0), Math.max(end, 0)) - round;
  };
};
/** A soft tube through points: [x, y, z, radius]. */
export const tube = (rows: readonly (readonly number[])[], each = 8): Shape => {
  const p = smooth(rows, each);
  const all = join(...p.slice(1).map((b, i) => limb([p[i][0], p[i][1], p[i][2]], [b[0], b[1], b[2]], p[i][3], b[3])));
  const [lo, hi] = [-1, 1].map((s) => [0, 1, 2].map((k) => Math.max(...p.map((q) => s * q[k] + q[3])) * s));
  // Far away, the distance to its box will do. Sculpting takes a third of the time.
  return (x, y, z) => {
    const d = Math.hypot(Math.max(0, lo[0] - x, x - hi[0]), Math.max(0, lo[1] - y, y - hi[1]), Math.max(0, lo[2] - z, z - hi[2]));
    return d > 0.1 ? d : all(x, y, z);
  };
};
/** An arm with muscles. The first row leads to the ball of the shoulder; from there it is sliced straight across to the last: middle and thickness change smoothly on the way, so it can narrow between two swellings without a crease. */
export const swell = (all: readonly (readonly number[])[]): Shape => {
  const [ball, rows] = [tube(all.slice(0, 2)), all.slice(1)];
  const [a, b] = [rows[0], rows[rows.length - 1]];
  const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const way = [0, 1, 2].map((k) => (b[k] - a[k]) / long);
  const along = (x: number, y: number, z: number) => (x - a[0]) * way[0] + (y - a[1]) * way[1] + (z - a[2]) * way[2];
  const at = rows.map((r) => along(r[0], r[1], r[2]));
  const slope = rows.map((_, i) => { const [p, q] = [Math.max(0, i - 1), Math.min(rows.length - 1, i + 1)]; return rows[i].map((_, k) => (rows[q][k] - rows[p][k]) / (at[q] - at[p])); });
  const N = 256;
  const table = Array.from({ length: N + 1 }, (_, n) => {
    const s = (n / N) * long;
    const i = Math.max(0, Math.min(rows.length - 2, at.findIndex((v) => v > s) - 1 + (n === N ? rows.length : 0)));
    const h = at[i + 1] - at[i];
    const t = (s - at[i]) / h;
    return rows[i].map((v, k) => v * (1 + 2 * t) * (1 - t) ** 2 + slope[i][k] * h * t * (1 - t) ** 2 + rows[i + 1][k] * t * t * (3 - 2 * t) + slope[i + 1][k] * h * t * t * (t - 1));
  });
  return (x, y, z) => {
    const s = Math.max(0, Math.min(N - 1e-6, (along(x, y, z) / long) * N));
    const [p, q, t] = [table[s | 0], table[(s | 0) + 1], s % 1];
    const c = (k: number) => p[k] + (q[k] - p[k]) * t;
    return Math.min(ball(x, y, z), (Math.hypot(x - c(0), y - c(1), z - c(2)) - c(3)) * 0.8);
  };
};
/** A long soft arm on the +x side with an open hand. `rows` run from the shoulder to the wrist: [x, y, z, radius]. */
export const softArm = (f: Frame, rows: readonly (readonly number[])[], k: number, shut = 0.12, of = tube): Shape => {
  const h = f.hand;
  const w = rows[rows.length - 1];
  const l = Math.hypot(h[0] - w[0], h[1] - w[1], h[2] - w[2]);
  const z: V = [(h[0] - w[0]) / l, (h[1] - w[1]) / l, (h[2] - w[2]) / l];
  const out: V = [0.97, 0, 0.24];
  const d = out[0] * z[0] + out[1] * z[1] + out[2] * z[2];
  const y0 = [out[0] - z[0] * d, out[1] - z[1] * d, out[2] - z[2] * d];
  const n = Math.hypot(...y0);
  const y: V = [y0[0] / n, y0[1] / n, y0[2] / n];
  const x: V = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]];
  const right = hand(shut, 1);
  return melt(0.075, of(rows), facing((a, b, c) => right(-a, b, c), h, x, y, z, k));
};
/** Turns the feet out a little and puts them where they belong. */
export const feet = (a: Shape, x: number, z = 0, turn = 0.2, size = 1): Shape => mirror(put(a, [x, 0, z], [0, turn, 0], size));
/** The print of a shoe, from heel to toe, between two heights. */
export const print = (y0: number, y1: number, toe: number, heel: number, long: number, r = 0.012): Shape => {
  const flat = limb([0, 0, -0.035], [0, 0, long], heel, toe);
  return (x, y, z) => {
    const [a, b] = [flat(x, 0, z) + r, Math.max(y0 - y, y - y1) + r];
    return Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0)) - r;
  };
};
/** The line where two surfaces meet, as a round cord: piping, hems, necklines. */
export const seam = (a: Shape, b: Shape, r: number, out = 0): Shape => (x, y, z) => (Math.hypot(a(x, y, z) - out, b(x, y, z)) - r) * 0.8;
/** Where cloth ends at a height. `tilt` may move the line. */
export const level = (y0: number, tilt?: (x: number, z: number) => number): Shape => (x, y, z) => y0 + (tilt ? tilt(x, z) : 0) - y;
/** Turned-over edges: cloth is a little thicker within `wide` of where one of the `edges` cuts it. */
export const turned = (a: Shape, edges: Shape[], out = 0.0045, wide = 0.012): Shape => (x, y, z) => {
  const d = a(x, y, z);
  if (d > 0.04 || d < -0.04) return d;
  let t = 9;
  for (const e of edges) t = Math.min(t, Math.abs(e(x, y, z)));
  const u = Math.max(0, Math.min(1, (t - wide) / 0.014));
  return d - out * (1 - u * u * (3 - 2 * u));
};
/** Lays a front or back painting round a body, so prints do not smear at the sides. */
export const round = (deep = 0.16) => (x: number, y: number, z: number): [number, number] => [x + (x / (Math.abs(x) + 0.04)) * Math.max(0, deep - Math.abs(z)), y];
/** Folds: [x, y, z] of the middle, the direction it runs in, how long, how wide and how deep. Raised when `deep` is above 0. */
export const folds = (a: Shape, list: readonly { at: V; to: V; wide: number; deep: number }[]): Shape => {
  const lines = list.map((f) => ({ ...f, line: limb(f.at, f.to, 0.0001) }));
  return (x, y, z) => {
    const d = a(x, y, z);
    if (d > 0.05 || d < -0.05) return d;
    let by = 0;
    for (const f of lines) by += f.deep * Math.exp(-((f.line(x, y, z) / f.wide) ** 2));
    return (d - by) * 0.9;
  };
};
/** Hair that follows a skull, above a line that is `front` high over the face, `ear` high at the ears and `nape` high behind. */
export const mop = (skull: Shape, by: number, front: number, ear: number, nape: number, at = 0.07): Shape => {
  const step = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  return both(grow(skull, by), (x, y, z) => (nape + x * x * 2.6 * step(0.02, -0.07, z) + (ear - nape) * step(-0.09, -0.02, z) + (front - ear) * step(at - 0.012, at + 0.03, z) - y) * 0.5);
};
/** How far out a surface is in front at a point of the face. */
export const front = (a: Shape, x: number, y: number): number => {
  let z = 0.6;
  for (let i = 0; i < 60; i++) z -= a(x, y, z) * 0.8;
  return z;
};
type Wrap = (x: number, y: number, z: number) => [number, number];
/** Lines drawn on the front or back of cloth, as they lie on its painting. Left out where there is no cloth. */
export const onto = (body: Shape, wrap: Wrap, line: readonly (readonly number[])[], back = false): [number, number][][] => {
  const turn: Shape = back ? (x, y, z) => body(x, y, -z) : body;
  const out: [number, number][][] = [[]];
  for (const [x, y] of line) {
    const z = front(turn, x, y);
    if (Math.abs(turn(x, y, z)) < 0.004) out[out.length - 1].push(wrap(x, y, back ? -z : z));
    else if (out[out.length - 1].length) out.push([]);
  }
  return out.filter((l) => l.length > 1);
};
/** The seam that follows a hole in cloth, `by` outside it, as `onto` wants its lines. */
export const beside = (body: Shape, wrap: Wrap, hole: Shape, [cx, cy]: readonly [number, number], by: number, back = false): [number, number][][] => {
  const turn: Shape = back ? (x, y, z) => body(x, y, -z) : body;
  const line: number[][] = [];
  for (let i = 0; i <= 90; i++) {
    const a = (i / 90) * Math.PI * 2;
    let [r, z] = [0.02, 0.2];
    for (let k = 0; k < 14; k++) {
      const [x, y] = [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
      for (let j = 0; j < 4; j++) z = Math.max(-0.05, z - turn(x, y, z) * 0.8);
      r = Math.max(0.01, Math.min(0.4, r + (by - hole(x, y, back ? -z : z)) * 0.7));
    }
    line.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return onto(body, wrap, line, back);
};
/** White oval eyes lying on a face. */
export const eyesOn = (skull: Shape, x: number, y: number, w: number, h: number) => ({ x, y, z: front(skull, x, y) + 0.001, w, h, glow: false });
export const ear = (x: number, y: number, size = 1): Shape => mirror(put(cut(melt(0.02, egg([0, 0, 0], [0.026, 0.047, 0.034]), egg([-0.022, -0.004, 0.004], [0.024, 0.034, 0.024])), egg([0.022, 0.002, 0.018], [0.013, 0.027, 0.017])), [x, y, -0.005], [0, -0.25, -0.1], size));

export const bareFoot = melt(0.011, melt(0.05, egg([0, 0.062, 0.05], [0.066, 0.036, 0.08]), egg([0, 0.062, -0.03], [0.054, 0.045, 0.056])),
  ...[[-0.038, 0.13, 0.0245], [-0.002, 0.137, 0.0205], [0.027, 0.129, 0.019], [0.05, 0.114, 0.0175], [0.067, 0.094, 0.016]].map(([x, z, r]) => egg([x, 0.034 + r * 0.8, z], [r, r * 0.95, r * 1.35])));
/** Flip-flops for `bareFoot`, `x` from the middle. */
export const sandals = (bottom: string, top: string, strap: string, x: number, size = 1): Part[] => [
  { color: top, stuff: 'leather', on: 'legs', shape: feet(print(0.013, 0.031, 0.089, 0.068, 0.104, 0.008), x, 0, 0.29, size), fine: 0.7 },
  { color: bottom, stuff: 'leather', on: 'legs', shape: feet(print(0, 0.0175, 0.09, 0.069, 0.104, 0.008), x, 0, 0.29, size), fine: 0.7 },
  { color: strap, stuff: 'leather', on: 'legs', fine: 0.5, shape: feet(join(
    tube([[-0.017, 0.036, 0.156, 0.006], [-0.016, 0.074, 0.138, 0.0065], [-0.014, 0.096, 0.106, 0.0085]]),
    tube([[-0.014, 0.096, 0.106, 0.0085], [-0.05, 0.088, 0.08, 0.0112], [-0.073, 0.062, 0.055, 0.0112], [-0.076, 0.03, 0.034, 0.011]]),
    tube([[-0.014, 0.096, 0.106, 0.0085], [0.03, 0.09, 0.08, 0.0112], [0.066, 0.064, 0.055, 0.0112], [0.077, 0.03, 0.034, 0.011]])), x, 0, 0.29, size) },
];
/** The upper of a trainer, pointing along +z. */
export const upper = (by = 0): Shape => below(above(grow(melt(0.045, egg([0, 0.066, 0.09], [0.09, 0.06, 0.09]), egg([0, 0.07, -0.02], [0.066, 0.075, 0.078]), limb([0, 0.08, -0.014], [0, 0.17, -0.014], 0.064, 0.062), limb([0, 0.092, 0.075], [0, 0.128, 0.026], 0.052, 0.05)), by), 0.028), 0.158 + by);
export const collar = (r = 0.013): Shape => put(ring([0, 0, 0], 0.056, r, 1), [0, 0.157, -0.014], [0.08, 0, 0]);
export const lace = (n = 4, r = 0.0062): Shape => join(...Array.from({ length: n }, (_, i) => {
  const [y, z, w] = [0.184 - i * 0.0165, 0.06 + i * 0.0205, 0.034 + i * 0.0015];
  return tube([[-w, y - 0.012, z - 0.004, r], [-w * 0.5, y - 0.003, z + 0.004, r], [w * 0.5, y - 0.003, z + 0.004, r], [w, y - 0.012, z - 0.004, r]], 4);
}));
export const lip: Shape = put(egg([0, 0, 0], [0.038, 0.038, 0.016]), [0, 0.176, 0.05], [-0.5, 0, 0]);
/** A frame round a lens, lying in the xy plane. `r` is how round its corners are, `w` half its width. */
export const rim = (hx: number, hy: number, r: number, w: number, deep: number): Shape => (x, y, z) => {
  const [qx, qy] = [Math.abs(x) - hx + r, Math.abs(y) - hy + r];
  const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  return Math.hypot(Math.max(Math.abs(d) - w * 0.4, 0), Math.max(Math.abs(z) - deep, 0)) - w * 0.6;
};
