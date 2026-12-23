/** What the things are painted and scattered with. Used only while baking (tools/things.mjs). */
import * as THREE from 'three';
import type { Shape, V } from '../../src/render/sculpt';

export interface Spot { x: number; y: number; z: number; nx: number; ny: number; nz: number; /** 1 on sharp outside edges, -1 in creases. */ edge: number }
export interface Paint {
  color: THREE.Color;
  rough?: number;
  /** How much of the thing's own light this point gives off, before anything stands in the way. */
  glow?: number;
  /** How much it lights up when the totem starves. */
  crack?: number;
}
/** Hair, given as finished triangles. `tip`: 0 at the root, 1 at the end. */
export interface Tufts { position: number[]; normal: number[]; index: number[]; tip: number[] }
export interface Part {
  /** Used in place of the shape's own surface, and never thinned out. */
  tufts?: Tufts;
  shape: Shape;
  /** Which part of a moving thing this belongs to. */
  bone?: number;
  paint: (p: Spot & { tip?: number }) => Paint;
  /** Lights itself completely. */
  bright?: boolean;
  /** How far the finished surface may stray from the formula, in cells. */
  loose?: number;
  /** Finer or coarser than the rest. */
  cell?: number;
  /** How much of its own shade it takes, where round things would show the steps of it. */
  shade?: number;
  /** Does not darken what is next to it. */
  clear?: boolean;
}
export interface Thing {
  parts: Part[];
  lo: V;
  hi: V;
  cell: number;
  /** Where each bone turns. */
  bones?: V[];
  /** Points that light their surroundings: place, reach and strength. */
  lights?: { at: V; reach: number; power: number }[];
  /** How far crowding darkens. */
  crowd?: number;
}

export const { sin, cos, abs, hypot, min, max, floor, PI } = Math;
export const clamp = (v: number, a = 0, b = 1) => max(a, min(b, v));
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mixn = (a: number, b: number, t: number) => a + (b - a) * t;

export const hash = (x: number, y: number, z: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 - 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Soft bumps from 0 to 1. */
export function noise(x: number, y: number, z: number): number {
  const [i, j, k] = [floor(x), floor(y), floor(z)];
  const f = (v: number) => v * v * (3 - 2 * v);
  const [u, v, w] = [f(x - i), f(y - j), f(z - k)];
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(hash(i, j, k), hash(i + 1, j, k), u), l(hash(i, j + 1, k), hash(i + 1, j + 1, k), u), v),
    l(l(hash(i, j, k + 1), hash(i + 1, j, k + 1), u), l(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), u), v), w);
}
export const dice = (seed: number) => {
  let s = (seed * 7919 + 13) | 0;
  return (lo = 0, hi = 1) => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return lo + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (hi - lo);
  };
};

export const col = (hex: string) => new THREE.Color(hex);
export const blend = (a: THREE.Color, b: THREE.Color, t: number) => a.clone().lerp(b, clamp(t));

/** Many small shapes melted together, found quickly. */
export function swarm(items: { shape: Shape; at: V; r: number }[], k: number, reach = 0.09): Shape {
  const size = 0.12;
  const cells = new Map<number, Shape[]>();
  const key = (i: number, j: number, l: number) => (i + 512) * 1048576 + (j + 512) * 1024 + (l + 512);
  for (const { shape, at, r } of items) {
    const out = r + reach + k;
    const [a, b] = [at.map((v) => floor((v - out) / size)), at.map((v) => floor((v + out) / size))];
    for (let i = a[0]; i <= b[0]; i++) for (let j = a[1]; j <= b[1]; j++) for (let l = a[2]; l <= b[2]; l++) {
      const q = key(i, j, l);
      const list = cells.get(q);
      if (list) list.push(shape);
      else cells.set(q, [shape]);
    }
  }
  return (x, y, z) => {
    let d = reach;
    for (const f of cells.get(key(floor(x / size), floor(y / size), floor(z / size))) ?? []) {
      const e = f(x, y, z);
      const h = max(k - abs(d - e), 0) / k;
      d = min(d, e) - h * h * k * 0.25;
    }
    return d;
  };
}

/** Which way a surface faces. */
export function facing(s: Shape, x: number, y: number, z: number, e = 0.004): V {
  const [a, b, c] = [s(x + e, y, z) - s(x - e, y, z), s(x, y + e, z) - s(x, y - e, z), s(x, y, z + e) - s(x, y, z - e)];
  const l = hypot(a, b, c) || 1;
  return [a / l, b / l, c / l];
}
/** The first point of a surface seen from `from` along `way`. */
export function hit(s: Shape, from: V, way: V, far = 3): V | undefined {
  let t = 0;
  for (let i = 0; i < 120 && t < far; i++) {
    const p: V = [from[0] + way[0] * t, from[1] + way[1] * t, from[2] + way[2] * t];
    const d = s(...p);
    if (d < 0.0008) return p;
    t += d * 0.8;
  }
  return undefined;
}
/** Even points all round, as directions. */
export const around = (n: number): V[] => Array.from({ length: n }, (_, i) => {
  const y = 1 - ((i + 0.5) / n) * 2;
  const r = Math.sqrt(1 - y * y);
  return [cos(i * 2.399963) * r, y, sin(i * 2.399963) * r] as V;
});
