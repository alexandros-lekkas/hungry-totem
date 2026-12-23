/** From formulas to a finished mesh: thinned out, painted, and with its own soft shade and glow. */
import { polygonize, type Shape, type V } from '../../src/render/sculpt';
import type { ThingMesh } from '../../src/render/thingfile';
import { around, clamp, hypot, max, min, smooth, type Part, type Spot, type Thing } from './clay';

interface Thinner {
  simplifyWithAttributes(index: Uint32Array, position: Float32Array, stride: number, extra: Float32Array, width: number, weights: number[], lock: null, target: number, error: number, flags: string[]): [Uint32Array, number];
}
const RAYS = around(44), FEW = around(16);

export function bake(thing: Thing, thinner: Thinner, rough = 1): ThingMesh {
  const { parts, lo, hi, crowd = 0.3, lights = [] } = thing;
  const solid = parts.filter((p) => !p.clear);
  const meshes = new Map(parts.map((p) => [p, p.tufts ? { position: new Float32Array(p.tufts.position), normal: new Float32Array(p.tufts.normal), index: new Uint32Array(p.tufts.index) } : polygonize(p.shape, lo, hi, (p.cell ?? thing.cell) * rough)]));
  const boxes = solid.map((p) => {
    const at = meshes.get(p)!.position;
    const [a, b] = [[9, 9, 9], [-9, -9, -9]];
    for (let i = 0; i < at.length; i++) { a[i % 3] = min(a[i % 3], at[i]); b[i % 3] = max(b[i % 3], at[i]); }
    return { shape: p.shape, a, b };
  });
  // Parts further off than what was already found need no asking.
  const all: Shape = (x, y, z) => {
    let d = 1e9;
    for (const { shape, a, b } of boxes) {
      const out = hypot(max(a[0] - x, 0, x - b[0]), max(a[1] - y, 0, y - b[1]), max(a[2] - z, 0, z - b[2]));
      if (out < d) d = min(d, shape(x, y, z));
    }
    return d;
  };
  const pos: number[] = [], nor: number[] = [], color: number[] = [], extra: number[] = [], index: number[] = [];
  for (const part of parts) {
    const cell = (part.cell ?? thing.cell) * rough;
    const m = meshes.get(part)!;
    const count = m.position.length / 3;
    const spots: (Spot & { tip?: number })[] = [];
    const guess = new Float32Array(count * 7);
    const own = new Float32Array(count);
    const buried = new Uint8Array(count);
    const mates = solid.filter((p) => p !== part && (p.bone ?? 0) === (part.bone ?? 0));
    const h = cell * 2.2;
    for (let i = 0; i < count; i++) {
      const [x, y, z] = [m.position[i * 3], m.position[i * 3 + 1], m.position[i * 3 + 2]];
      const s = part.shape;
      const bend = (s(x + h, y, z) + s(x - h, y, z) + s(x, y + h, z) + s(x, y - h, z) + s(x, y, z + h) + s(x, y, z - h) - 6 * s(x, y, z)) / h;
      const spot: Spot & { tip?: number } = { x, y, z, tip: part.tufts?.tip[i], nx: m.normal[i * 3], ny: m.normal[i * 3 + 1], nz: m.normal[i * 3 + 2], edge: clamp(bend * 1.1, -1, 1) };
      spots.push(spot);
      const p = part.paint(spot);
      own[i] = p.glow ?? 0;
      for (const l of lights) own[i] += l.power * lit(all, spot, l.at, l.reach);
      guess.set([spot.nx, spot.ny, spot.nz, Math.sqrt(p.color.r), Math.sqrt(p.color.g), Math.sqrt(p.color.b), Math.sqrt(clamp(own[i]))], i * 7);
      if (!part.tufts && mates.some((o) => o.shape(x, y, z) < -cell * 1.6)) buried[i] = 1;
    }
    const shown: number[] = [];
    for (let i = 0; i < m.index.length; i += 3) if (!(buried[m.index[i]] && buried[m.index[i + 1]] && buried[m.index[i + 2]])) shown.push(m.index[i], m.index[i + 1], m.index[i + 2]);
    const thin = part.tufts ? shown : thinner.simplifyWithAttributes(new Uint32Array(shown), m.position, 3, guess, 7, [0.026, 0.026, 0.026, 0.055, 0.055, 0.055, 0.04].map((w) => w * Math.max(1, part.loose ?? 1)), null, 0, cell * 0.17 * (part.loose ?? 1), ['ErrorAbsolute'])[0];
    const fresh = new Map<number, number>();
    for (const old of thin) {
      let now = fresh.get(old);
      if (now === undefined) {
        fresh.set(old, (now = pos.length / 3));
        const s = spots[old];
        const p = part.paint(s);
        const open = part.bright || rough > 2 ? 1 : openness(all, s, crowd, rough > 1 ? FEW : RAYS);
        const shade = 1 - 0.8 * (1 - open) * (part.shade ?? 1);
        pos.push(s.x, s.y, s.z);
        nor.push(s.nx, s.ny, s.nz);
        color.push(p.color.r * shade, p.color.g * shade, p.color.b * shade, part.bright ? 10 : 0);
        extra.push(Math.round(clamp(p.rough ?? 0.85) * 255), Math.round(clamp(own[old]) * 255), (part.bone ?? 0) + Math.round(clamp(p.crack ?? 0) * 31) * 8);
      }
      index.push(now);
    }
  }
  return { position: new Float32Array(pos), normal: new Float32Array(nor), color: new Float32Array(color), extra: new Uint8Array(extra), index: new Uint32Array(index) };
}

/** How much sky a point sees, from 0 to 1. */
function openness(all: Shape, s: Spot, far: number, rays: V[]): number {
  let sum = 0;
  let weight = 0;
  const start = far * 0.03;
  for (const r of rays) {
    const facing = r[0] * s.nx + r[1] * s.ny + r[2] * s.nz;
    if (facing < 0.08) continue;
    weight += facing;
    let t = start;
    let clear = 1;
    for (let i = 0; i < 14 && t < far; i++) {
      const d = all(s.x + s.nx * start + r[0] * t, s.y + s.ny * start + r[1] * t, s.z + s.nz * start + r[2] * t);
      if (d < far * 0.006) { clear = t / far; break; }
      t += max(d, far * 0.03);
    }
    sum += facing * clear;
  }
  return sum / weight;
}

/** Light from a point close by, stopped by whatever is in between. */
function lit(all: Shape, s: Spot, at: V, reach: number): number {
  const [dx, dy, dz] = [at[0] - s.x, at[1] - s.y, at[2] - s.z];
  const d = hypot(dx, dy, dz);
  if (d > reach * 3) return 0;
  const facing = (dx * s.nx + dy * s.ny + dz * s.nz) / (d || 1);
  if (facing < -0.25) return 0;
  let shadow = 1;
  for (let t = reach * 0.06; t < d - reach * 0.12; ) {
    const e = all(s.x + (dx / d) * t + s.nx * 0.004, s.y + (dy / d) * t + s.ny * 0.004, s.z + (dz / d) * t + s.nz * 0.004);
    if (e < 0.0005) return 0;
    shadow = min(shadow, (e / t) * 7);
    t += max(e, reach * 0.03);
  }
  const k = d / reach;
  return (smooth(-0.25, 0.6, facing) * shadow) / (1 + k * k * 4) * (1 - smooth(1.8, 3, k));
}
export type { Part };
