/** Surfaces of different colour that lie in the same plane and over each other: they flicker as the camera moves. Run by fights.mjs. */
import * as THREE from 'three';
import * as I from '../src/sim/island';
import { Clay } from '../src/render/clay';
import { makeBuildings } from '../src/render/buildings';

/** Closer than this the card cannot tell which one is in front, at some 15 m. */
const SAME = 0.0008;
type Tri = { v: number; out: number; p: number[]; c: number[]; n: [number, number, number]; d: number };
/** Which line of the builders made each vertex. */
const made = new Map<object, [to: number, by: string][]>();
let inside = 0;
for (const k of Object.getOwnPropertyNames(Clay.prototype)) {
  const d = Object.getOwnPropertyDescriptor(Clay.prototype, k)!;
  if (typeof d.value !== 'function' || ['constructor', 'at', 'in', 'part', 'geometry', 'mesh', 'pick', 'rand', 'paint'].includes(k)) continue;
  const real = d.value;
  (Clay.prototype as any)[k] = function (this: any, ...a: unknown[]) {
    if (inside) return real.apply(this, a);
    const by = new Error().stack!.split('\n')[2] ?? '';
    inside++;
    try { return real.apply(this, a); } finally { inside--; const list = made.get(this) ?? []; made.set(this, list); list.push([this.pos.length / 3, `${k} ${by.trim()}`]); }
  };
}
export interface Fight { by: string[]; x: number; y: number; z: number; area: number; gap: number; colours: string; at: string; up: number }
const cut = (poly: number[][], a: number[], b: number[], sign: number) => {
  const side = (q: number[]) => ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) * sign, out: number[][] = [];
  poly.forEach((q, i) => { const r = poly[(i + 1) % poly.length], [s, t] = [side(q), side(r)]; if (s >= 0) out.push(q); if (s * t < 0) { const k = s / (s - t); out.push([q[0] + (r[0] - q[0]) * k, q[1] + (r[1] - q[1]) * k]); } });
  return out;
};
const area = (p: number[][]) => Math.abs(p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0)) / 2;

export function fights(map: number, players: number): Fight[] {
  I.buildIsland(map, I.sizeFor(players));
  const parts: THREE.BufferGeometry[] = [];
  const own = Clay.prototype.geometry;
  Clay.prototype.geometry = function (...a) { const g = own.apply(this, a); g.userData.made = made.get(this); parts.push(g); return g; };
  for (const _ of makeBuildings());
  Clay.prototype.geometry = own;
  const out: Fight[] = [];
  const by = (g: THREE.BufferGeometry, v: number) => { const list = g.userData.made as [number, string][]; let [a, b] = [0, list.length - 1]; while (a < b) { const m = (a + b) >> 1; if (list[m][0] > v) b = m; else a = m + 1; } return list[a][1]; };
  for (const g of parts) {
    const { position: P, color: C, normal: N } = g.attributes, index = g.index;
    const planes = new Map<string, Tri[]>(), n = new THREE.Vector3(), [a, b, c, e] = [0, 1, 2, 3].map(() => new THREE.Vector3());
    /** Closed boxes and turned shapes, to tell what is buried in another. */
    const shut: number[] = [];
    const buried = (q: THREE.Vector3) => {
      // A crooked ray, so it meets no edge. Into a shape counts one down, out of it one up.
      const w = new THREE.Vector3(0.137, 0.971, 0.196).normalize(); let deep = 0;
      const [px, py, pz, wx, wy, wz] = [q.x, q.y, q.z, w.x, w.y, w.z];
      for (let i = 0; i < shut.length; i += 10) {
        const [ax, ay, az] = [shut[i], shut[i + 1], shut[i + 2]];
        const t0 = ax - px, t2 = az - pz; if (Math.abs(t0) > 9 || Math.abs(t2) > 9) continue;
        const [e1x, e1y, e1z, e2x, e2y, e2z] = [shut[i + 3] - ax, shut[i + 4] - ay, shut[i + 5] - az, shut[i + 6] - ax, shut[i + 7] - ay, shut[i + 8] - az];
        const [hx, hy, hz] = [wy * e2z - wz * e2y, wz * e2x - wx * e2z, wx * e2y - wy * e2x], det = e1x * hx + e1y * hy + e1z * hz;
        if (Math.abs(det) < 1e-12) continue;
        const [sx, sy, sz] = [px - ax, py - ay, pz - az], u = (sx * hx + sy * hy + sz * hz) / det; if (u < 0 || u > 1) continue;
        const [qx, qy, qz] = [sy * e1z - sz * e1y, sz * e1x - sx * e1z, sx * e1y - sy * e1x], v = (wx * qx + wy * qy + wz * qz) / det; if (v < 0 || u + v > 1) continue;
        const far = (e2x * qx + e2y * qy + e2z * qz) / det; if (far <= 0) continue;
        // The normal's side: `det` tells how the ray meets the winding, the sign how the winding lies to the normal.
        deep += (det < 0 ? 1 : -1) * shut[i + 9];
      }
      return deep > 0;
    };
    const count = index ? index.count : P.count;
    for (let i = 0; i < count; i += 3) {
      const [i0, i1, i2] = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
      a.fromBufferAttribute(P as THREE.BufferAttribute, i0); b.fromBufferAttribute(P as THREE.BufferAttribute, i1); c.fromBufferAttribute(P as THREE.BufferAttribute, i2);
      n.subVectors(b, a).cross(e.subVectors(c, a));
      const size = n.length() / 2;
      if (/^(box|beam|lathe|blob|stones)/.test(by(g, i0))) shut.push(...a.toArray(), ...b.toArray(), ...c.toArray(), Math.sign(n.x * N.getX(i0) + n.y * N.getY(i0) + n.z * N.getZ(i0)) || 1);
      // Small ones are not worth it.
      if (size < 0.002) continue;
      n.normalize();
      if (n.y < -1e-3 || (Math.abs(n.y) <= 1e-3 && (n.x < -1e-3 || (Math.abs(n.x) <= 1e-3 && n.z < 0)))) n.negate();
      const t: Tri = { v: i0, out: Math.sign(n.x * N.getX(i0) + n.y * N.getY(i0) + n.z * N.getZ(i0)), p: [...a.toArray(), ...b.toArray(), ...c.toArray()], c: [C.getX(i0), C.getY(i0), C.getZ(i0)], n: n.toArray(), d: n.dot(a) };
      // In squares of half a metre, so only what is near each other is compared.
      const [m, q] = [[a, b, c].map((v) => v.toArray()), 1];
      const [lo, hi] = [[0, 1, 2].map((k) => Math.floor(Math.min(...m.map((v) => v[k])) / q)), [0, 1, 2].map((k) => Math.floor(Math.max(...m.map((v) => v[k])) / q))];
      if ((hi[0] - lo[0] + 1) * (hi[1] - lo[1] + 1) * (hi[2] - lo[2] + 1) > 400) continue;
      for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
        // Only cells its plane goes through.
        if (Math.abs(n.x * (x + 0.5) + n.y * (y + 0.5) + n.z * (z + 0.5) - t.d) > 0.87) continue;
        const key = `${x},${y},${z},${Math.round(n.x * 20)},${Math.round(n.y * 20)},${Math.round(n.z * 20)}`;
        const list = planes.get(key); if (list) list.push(t); else planes.set(key, [t]);
      }
    }
    const pairs = new Map<Tri, Set<Tri>>();
    for (const list of planes.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const [s, t] = [list[i], list[j]];
      if (s.n[0] * t.n[0] + s.n[1] * t.n[1] + s.n[2] * t.n[2] < 0.99999) continue;
      // Back to back two boxes touch, and nobody sees where.
      if (s.out !== t.out) continue;
      const gap = Math.max(...[0, 3, 6].map((k) => Math.abs(s.n[0] * t.p[k] + s.n[1] * t.p[k + 1] + s.n[2] * t.p[k + 2] - s.d)));
      if (gap > SAME) continue;
      const light = Math.max(...s.c.map((v, k) => Math.abs(v - t.c[k]))), full = Math.max(...s.c, ...t.c);
      // The same paint may lie on itself.
      if (light < 0.02 || light / full < 0.35) continue;
      if (pairs.get(s)?.has(t)) continue;
      pairs.set(s, (pairs.get(s) ?? new Set()).add(t));
      const u = new THREE.Vector3(...s.n), v = Math.abs(u.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      const right = v.clone().cross(u).normalize(), up = u.clone().cross(right), o = s.p;
      const flat = (q: number[]) => [0, 3, 6].map((k) => { const w = new THREE.Vector3(q[k] - o[0], q[k + 1] - o[1], q[k + 2] - o[2]); return [w.dot(right), w.dot(up)]; });
      const [A, B] = [flat(s.p), flat(t.p)], sign = Math.sign((B[1][0] - B[0][0]) * (B[2][1] - B[0][1]) - (B[1][1] - B[0][1]) * (B[2][0] - B[0][0])) || 1;
      let poly = A; for (let k = 0; k < 3 && poly.length; k++) poly = cut(poly, B[k], B[(k + 1) % 3], sign);
      const over = poly.length > 2 ? area(poly) : 0;
      if (over < 0.0015) continue;
      const mid = poly.reduce((q, r) => [q[0] + r[0] / poly.length, q[1] + r[1] / poly.length], [0, 0]);
      const at = new THREE.Vector3(...(o.slice(0, 3) as [number, number, number])).addScaledVector(right, mid[0]).addScaledVector(up, mid[1]);
      if (buried(at.clone().addScaledVector(u, s.out * 0.006))) continue;
      const hex = (q: number[]) => new THREE.Color(q[0], q[1], q[2]).getHexString();
      const spot = [...I.SPOTS].sort((q, r) => Math.hypot(q.x - at.x, q.z - at.z) - Math.hypot(r.x - at.x, r.z - at.z))[0];
      const [sn, cs] = [Math.sin(spot.turn), Math.cos(spot.turn)], [dx, dz] = [at.x - spot.x, at.z - spot.z];
      out.push({ by: [by(g, s.v), by(g, t.v)], x: at.x, y: at.y, z: at.z, area: over, gap, up: s.n[1], colours: [hex(s.c), hex(t.c)].sort().join(' '), at: `${spot.kind} ${(dx * cs - dz * sn).toFixed(1)}, ${(at.y - spot.y).toFixed(1)}, ${(dx * sn + dz * cs).toFixed(1)}` });
    }
  }
  return out;
}
