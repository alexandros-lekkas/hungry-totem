// The sea exactly as the graphics card draws it: placeAt() in the shader, on the triangles of the mesh.
import * as THREE from 'three';
import * as Sea from '../src/render/sea';
import { EDGE } from '../src/sim/island';
const DOWN = 0.17, UP = 0.09, GAP = 10.5, BEAT = 6.2, HIGH = 0.85;
const SWELL = ([[0.8, 0.6, 18, 0.3], [-0.35, 0.94, 11.5, 0.15], [0.98, -0.2, 7.1, 0.07], [-0.7, -0.71, 4.7, 0.035]] as const).map(([x, z, length, high]) => ({ x, z, k: (Math.PI * 2) / length, high, speed: Math.sqrt((9.8 * Math.PI * 2) / length) * 0.62 }));
const st = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const half = THREE.DataUtils.fromHalfFloat;
let bed: any;
export function ready() { for (const _ of Sea.paintFoam()); const g = (Sea as any).seabed(); let r; while (!(r = g.next()).done); [bed] = r.value.map((t: any) => ({ d: Float32Array.from(t.image.data, half), n: t.image.width })); }
const wrap = (i: number, n: number) => ((i % n) + n) % n;
function tex(d: ArrayLike<number>, n: number, c: number, k: number, u: number, v: number, loop: boolean) {
  const x = u * n - 0.5, y = v * n - 0.5, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const at = (a: number, b: number) => (loop ? d[(wrap(b, n) * n + wrap(a, n)) * c + k] : d[(Math.min(n - 1, Math.max(0, b)) * n + Math.min(n - 1, Math.max(0, a))) * c + k]);
  return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
}
const strength = (n: number, x: number, z: number) => (0.62 + 0.38 * Math.sin(n * 0.9)) * (0.78 + 0.28 * Math.sin(x * 0.21 + n * 2.1) + 0.28 * Math.sin(z * 0.18 + n * 1.3) + 0.17 * Math.sin(x * 0.6 - z * 0.52 + n * 1.7));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export function placeAt(x: number, z: number, time: number): [number, number, number] {
  const u = (x + EDGE + 0.5) / (2 * EDGE + 1), v = (z + EDGE + 0.5) / (2 * EDGE + 1);
  const b = [0, 1, 2, 3].map((k) => tex(bed.d, bed.n, 4, k, u, v, false));
  const s = b[0] < 0 ? -b[0] / DOWN : -b[0] / UP;
  const beat = time / BEAT + 0.2 * Math.sin(x * 0.06 + 1) + 0.2 * Math.sin(z * 0.051) + 0.11 * Math.sin((x + z) * 0.17);
  const n = Math.floor(s / GAP + beat), part = s / GAP + beat - n, bx = part * GAP, by = (1 - part) * GAP, bz = strength(n, x, z), bw = strength(n + 1, x, z);
  const grow = HIGH * st(18, 8, s) * (0.3 + 0.7 * st(0, 4.5, s)) * st(-1.5, 1, s);
  let high = (bz * Math.exp(-bx * bx * 0.17) + bw * Math.exp(-by * by * 1.5)) * grow * b[1];
  if (high > 0.08) {
    const F = (Sea as any).FOAM.image, g = tex(F.data, F.width, 4, 1, x * 0.07 + time * 0.007, z * 0.07 - time * 0.01, true) / 255;
    high *= 1 + 0.24 * Math.sin((g - 0.5) * 7) * Math.max(st(2, -2, s - mix(-0.5, 8, bw)) * Math.exp(-by * by), st(2, -2, s - mix(-0.5, 8, bz)) * Math.exp(-bx * bx * 0.3));
  }
  let sw = 0; for (const w of SWELL) sw += (Math.exp(Math.sin((x * w.x + z * w.z) * w.k + time * w.speed) - 1) - 0.466) * 2 * w.high;
  const y = sw * st(0.1, 2.6, -b[0]) * b[1] + high, l = high * st(1, 5, s);
  return [x + b[2] * l, y, z + b[3] * l];
}
/** Highest drawn water over a point. `size`: the mesh there. */
export function drawn(x: number, z: number, time: number, size = 0.5): number {
  let top = -99; const R = Math.ceil(1.6 / size), ci = Math.floor(x / size), cj = Math.floor(z / size); const P = new Map<number, number[]>();
  const at = (i: number, j: number) => { const k = (i - ci + 50) * 1000 + j - cj + 50; let p = P.get(k); if (!p) P.set(k, (p = placeAt(i * size, j * size, time))); return p; };
  const tri = (a: number[], b: number[], c: number[]) => { const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-9) return; const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d, w = 1 - u - v; if (u >= -1e-6 && v >= -1e-6 && w >= -1e-6) top = Math.max(top, u * a[1] + v * b[1] + w * c[1]); };
  for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) { tri(at(i, j), at(i, j + 1), at(i + 1, j)); tri(at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)); }
  return top;
}
