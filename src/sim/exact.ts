/**
 * Maths that gives exactly the same answer in every browser. Math.sin, cos, atan2, exp, pow and hypot do not:
 * each engine rounds them its own way. The island is built with these instead, using only + - * / and sqrt.
 */
const HALF_PI = 1.5707963267948966;
const HALF_PI_REST = 6.123233995736766e-17;

const sinPart = (r: number) => {
  const s = r * r;
  return r + r * s * (-1 / 6 + s * (1 / 120 + s * (-1 / 5040 + s * (1 / 362880 + s * (-1 / 39916800 + s / 6227020800)))));
};
const cosPart = (r: number) => {
  const s = r * r;
  return 1 + s * (-0.5 + s * (1 / 24 + s * (-1 / 720 + s * (1 / 40320 + s * (-1 / 3628800 + s / 479001600)))));
};

function turn(x: number, quarter: number): number {
  const n = Math.floor(x / HALF_PI + 0.5);
  const r = x - n * HALF_PI - n * HALF_PI_REST;
  switch ((((n + quarter) % 4) + 4) % 4) {
    case 0: return sinPart(r);
    case 1: return cosPart(r);
    case 2: return -sinPart(r);
    default: return -cosPart(r);
  }
}
export const sin = (x: number) => turn(x, 0);
export const cos = (x: number) => turn(x, 1);
export const hypot = (x: number, z: number) => Math.sqrt(x * x + z * z);

function atan(t: number): number {
  // Halve the angle twice, then a short series is enough.
  let v = t / (1 + Math.sqrt(1 + t * t));
  v = v / (1 + Math.sqrt(1 + v * v));
  const s = v * v;
  return 4 * v * (1 + s * (-1 / 3 + s * (1 / 5 + s * (-1 / 7 + s * (1 / 9 + s * (-1 / 11 + s * (1 / 13 + s * (-1 / 15 + s / 17))))))));
}
export function atan2(y: number, x: number): number {
  if (x === 0 && y === 0) return 0;
  const [a, b] = [Math.abs(x), Math.abs(y)];
  let r = b > a ? HALF_PI - atan(a / b) : atan(b / a);
  if (x < 0) r = 2 * HALF_PI - r;
  return y < 0 ? -r : r;
}

export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const smooth = (t: number) => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function hash(x: number, z: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(z, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function noise(x: number, z: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const u = smooth(x - xi);
  const v = smooth(z - zi);
  const top = hash(xi, zi) * (1 - u) + hash(xi + 1, zi) * u;
  const bottom = hash(xi, zi + 1) * (1 - u) + hash(xi + 1, zi + 1) * u;
  return top * (1 - v) + bottom * v;
}
