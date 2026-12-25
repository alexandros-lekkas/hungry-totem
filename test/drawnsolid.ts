/** Lays what is drawn over what one bumps into, seen from above, at the height of a body. */
import * as THREE from 'three';
import { gapTo, type Solid } from '../src/sim/island';

/** Low enough to step over, and as high as a head. */
export const [LOW, HIGH] = [0.42, 1.6];
/** What sticks out by less than this is right, in any direction. */
export const NEAR = 0.08;
const CELL = 0.04;

export interface Fit {
  /** Metres one stops before anything drawn, and how much ground that is. */
  air: number; airArea: number; airAt: [number, number];
  /** Metres one gets into what is drawn. */
  through: number; throughArea: number; throughAt: [number, number];
  /** The drawn top above (+) or below (-) where the feet stand, where both are: the median. */
  top: number; solidTop: number;
}
export interface Map2 { x0: number; z0: number; w: number; h: number; on: Uint8Array; more: Uint8Array; high: Float32Array }

/** Every triangle of a mesh, cut to the slab between two heights and seen from above; `more` leaves out what is only just higher than the lower one. Holes nobody gets into are filled. */
export function shadow(tris: Float32Array, low: number, high: number, box: [number, number, number, number], topMost = 3.2): Map2 {
  const [x0, z0, x1, z1] = box;
  const [w, h] = [Math.ceil((x1 - x0) / CELL), Math.ceil((z1 - z0) / CELL)];
  const on = new Uint8Array(w * h), more = new Uint8Array(w * h), tops = new Float32Array(w * h).fill(-99);
  for (let i = 0; i < tris.length; i += 9) {
    const ys = [tris[i + 1], tris[i + 4], tris[i + 7]];
    if (Math.min(...ys) > topMost) continue;
    const a = [tris[i], tris[i + 1], tris[i + 2]], b = [tris[i + 3], tris[i + 4], tris[i + 5]], c = [tris[i + 6], tris[i + 7], tris[i + 8]];
    if (Math.max(a[0], b[0], c[0]) < x0 || Math.min(a[0], b[0], c[0]) > x1 || Math.max(a[2], b[2], c[2]) < z0 || Math.min(a[2], b[2], c[2]) > z1) continue;
    const long = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]), Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]));
    const n = Math.min(400, Math.ceil(long / (CELL * 0.7)));
    for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) {
      const [p, q] = [u / n, v / n], r = 1 - p - q;
      const y = a[1] * r + b[1] * p + c[1] * q;
      if (y > topMost) continue;
      const gx = Math.floor((a[0] * r + b[0] * p + c[0] * q - x0) / CELL), gz = Math.floor((a[2] * r + b[2] * p + c[2] * q - z0) / CELL);
      if (gx < 0 || gz < 0 || gx >= w || gz >= h) continue;
      const k = gz * w + gx;
      if (y > low && y < high) { on[k] = 1; if (y > low + NEAR) more[k] = 1; }
      if (y > tops[k]) tops[k] = y;
    }
  }
  return { x0, z0, w, h, on: fill(on, w, h), more: fill(more, w, h), high: tops };
}
function fill(on: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  const list: number[] = [];
  const go = (k: number) => { if (!out[k] && !on[k]) { out[k] = 1; list.push(k); } };
  for (let i = 0; i < w; i++) { go(i); go((h - 1) * w + i); }
  for (let j = 0; j < h; j++) { go(j * w); go(j * w + w - 1); }
  for (let k = list.pop(); k !== undefined; k = list.pop()) { const i = k % w; if (i) go(k - 1); if (i < w - 1) go(k + 1); if (k >= w) go(k - w); if (k < w * (h - 1)) go(k + w); }
  return out.map((v) => 1 - v) as Uint8Array;
}
/** How far each point is from the nearest one that is set. */
function away(on: Uint8Array, w: number, h: number): Float32Array {
  const d = new Float32Array(w * h).fill(1e6);
  for (let k = 0; k < d.length; k++) if (on[k]) d[k] = 0;
  const [s, t] = [CELL, CELL * Math.SQRT2];
  const see = (k: number, i: number, j: number, di: number, dj: number, c: number) => { const [a, b] = [i + di, j + dj]; if (a >= 0 && b >= 0 && a < w && b < h) d[k] = Math.min(d[k], d[b * w + a] + c); };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = j * w + i; see(k, i, j, -1, 0, s); see(k, i, j, 0, -1, s); see(k, i, j, -1, -1, t); see(k, i, j, 1, -1, t); }
  for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) { const k = j * w + i; see(k, i, j, 1, 0, s); see(k, i, j, 0, 1, s); see(k, i, j, 1, 1, t); see(k, i, j, -1, 1, t); }
  return d;
}

export function solidMap(m: Map2, solids: readonly Solid[], low: number, high: number): { on: Uint8Array; top: Float32Array } {
  const on = new Uint8Array(m.w * m.h), top = new Float32Array(m.w * m.h).fill(-99);
  for (const o of solids) {
    const r = o.r || Math.hypot(o.hx, o.hz);
    const [i0, i1] = [o.x - r, o.x + r].map((v) => Math.floor((v - m.x0) / CELL)), [j0, j1] = [o.z - r, o.z + r].map((v) => Math.floor((v - m.z0) / CELL));
    for (let j = Math.max(0, j0); j <= Math.min(m.h - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(m.w - 1, i1); i++) {
      if (gapTo(o, m.x0 + (i + 0.5) * CELL, m.z0 + (j + 0.5) * CELL) > 0) continue;
      const k = j * m.w + i;
      if (o.y1 > low && o.y0 < high) on[k] = 1;
      top[k] = Math.max(top[k], o.y1);
    }
  }
  return { on, top };
}

export function compare(tris: Float32Array, solids: readonly Solid[], ground: number, box: [number, number, number, number]): Fit {
  // Drawn a little higher than one steps, over a solid one steps on: that is no fault, nor is the other way round.
  const m = shadow(tris, ground + LOW, ground + HIGH, box);
  const [s, s2] = [solidMap(m, solids, ground + LOW, ground + HIGH), solidMap(m, solids, ground + LOW + NEAR, ground + HIGH)];
  const [toDrawn, toSolid] = [away(m.on, m.w, m.h), away(s.on, m.w, m.h)];
  const f: Fit = { air: 0, airArea: 0, airAt: [0, 0], through: 0, throughArea: 0, throughAt: [0, 0], top: 0, solidTop: -99 };
  const tops: number[] = [];
  for (let k = 0; k < m.on.length; k++) {
    const at: [number, number] = [m.x0 + (k % m.w) * CELL, m.z0 + Math.floor(k / m.w) * CELL];
    if (s2.on[k] && toDrawn[k] > NEAR) { f.airArea += CELL * CELL; if (toDrawn[k] > f.air) { f.air = Math.min(9, toDrawn[k]); f.airAt = at; } }
    if (m.more[k] && toSolid[k] > NEAR) { f.throughArea += CELL * CELL; if (toSolid[k] > f.through) { f.through = Math.min(9, toSolid[k]); f.throughAt = at; } }
    if (s.top[k] > ground + 0.3 && s.top[k] < ground + 2.8 && m.high[k] > ground + 0.1) tops.push(m.high[k] - s.top[k]);
    f.solidTop = Math.max(f.solidTop, s.top[k] - ground);
  }
  tops.sort((a, b) => a - b);
  f.top = tops.length ? tops[tops.length >> 1] : 0;
  return f;
}

/** The triangles of a shape or of everything under an object, where they stand. */
export function trisOf(what: THREE.BufferGeometry | THREE.Object3D, place = new THREE.Matrix4()): Float32Array {
  const list: Float32Array[] = [];
  const v = new THREE.Vector3();
  const add = (g: THREE.BufferGeometry, m: THREE.Matrix4) => {
    const p = g.attributes.position, n = g.index ? g.index.count : p.count, out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) v.fromBufferAttribute(p as THREE.BufferAttribute, g.index ? g.index.getX(i) : i).applyMatrix4(m).toArray(out, i * 3);
    list.push(out);
  };
  if (what instanceof THREE.BufferGeometry) add(what, place);
  else { what.updateMatrixWorld(true); what.traverse((o) => { if (o instanceof THREE.Mesh) add(o.geometry, o.matrixWorld); }); }
  const all = new Float32Array(list.reduce((n, l) => n + l.length, 0));
  let at = 0;
  for (const l of list) { all.set(l, at); at += l.length; }
  return all;
}
