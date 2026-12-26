/** Leaves, trunks and crowns: smooth ribbons and tubes with their light and shade painted in. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FOLIAGE, LIVING } from './patterns';
import type { V } from './sculpt';

export const roll = (i: number) => {
  const s = Math.sin(i * 91.17 + 4.3) * 24634.6345;
  return s - Math.floor(s);
};
const { min, max, sin, cos, PI } = Math;
export const mixed = (a: string, b: string, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t);
export const step = (a: number, b: number, x: number) => {
  const t = max(0, min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Indexed pieces joined into one, keeping shared corners. */
export function bundle(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  for (const g of parts) {
    g.deleteAttribute('uv');
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
  }
  return mergeGeometries(parts)!;
}

class Sheet {
  pos: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  add(p: THREE.Vector3, c: THREE.Color, k: number, kind: number): number {
    this.col.push(c.r * k, c.g * k, c.b * k, kind);
    return this.pos.push(p.x, p.y, p.z) / 3 - 1;
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 4));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

export interface LeafLook {
  /** Splits along each side, and how deep they go. Pointed splits make palms and ferns, round ones monstera. */
  splits?: number;
  deep?: number;
  round?: boolean;
  /** Fewer points along each finger, for plants there are many of. */
  light?: boolean;
  /** How far the sides hang below the middle, and how far split ends sweep forwards. */
  fold?: number;
  sweep?: number;
  /** Rows along the leaf when it has no splits. */
  rows?: number;
  /** More rows towards the tip, so it ends round. */
  blunt?: boolean;
  /** Pull the two outer corners of the final row back to round the end without another row. */
  shoulder?: number;
  /** Points halfway to the edge, for a curved leaf, and a pale vein down the middle. */
  curved?: boolean;
  vein?: boolean;
  tip?: string;
  /** Darkness at the root, where leaves crowd each other. */
  root?: number;
  /** How far the root and the tip swing in the wind, up to 0.95. */
  sway?: [number, number];
  /** All leaves of a crown share its round shape as their light, by this much. */
  lit?: { from: THREE.Vector3; much: number };
  side?: THREE.Vector3;
}

/** A leaf along some points. `wide` is half its width, from 0 at the root to 1 at the tip. */
export function leaf(points: V[], wide: (t: number) => number, color: string, look: LeafLook = {}): THREE.BufferGeometry {
  const { splits = 0, deep = 0.5, round = false, light = false, fold = 0.35, sweep = 0.5, rows = 4, blunt = false, curved = false, vein = false, tip, root = 0.55, sway = [0.05, 0.6], lit, side } = look;
  const path = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.5);
  const stops: [t: number, w: number, on: number][] = [];
  if (!splits) for (let i = 0; i <= rows; i++) stops.push([blunt ? 1 - (1 - i / rows) ** 1.6 : (i / rows) ** 1.15, 1, 0]);
  else for (let k = 0; k < splits; k++) {
    stops.push([k / splits, k ? 1 - deep : 1, 0]);
    if (round) for (const [at, w, on] of light ? [[0.1, 0.88, 0.18], [0.45, 1, 0.5], [0.88, 0.88, 0.78]] : [[0.06, 0.82, 0.13], [0.2, 0.97, 0.28], [0.45, 1, 0.45], [0.74, 0.98, 0.65], [0.93, 0.82, 0.74]]) stops.push([(k + at) / splits, w, on]);
    else stops.push([(k + 0.3) / splits, 1, 1]);
  }
  if (splits) stops.push([1, 1, 0]);
  const sheet = new Sheet();
  const cols = vein ? [-1, -0.55, -0.05, 0, 0.05, 0.55, 1] : curved ? [-1, -0.55, 0, 0.55, 1] : [-1, 0, 1];
  const [a, b] = [new THREE.Color(color), new THREE.Color(tip ?? color)];
  const up = new THREE.Vector3(0, 1, 0);
  stops.forEach(([t, w, on], r) => {
    const here = path.getPoint(t);
    const way = path.getTangent(min(0.995, max(0.005, t)));
    const out = side ? side.clone() : new THREE.Vector3().crossVectors(up, way);
    if (out.lengthSq() < 1e-4) out.set(1, 0, 0);
    out.addScaledVector(way, -out.dot(way)).normalize();
    const above = new THREE.Vector3().crossVectors(way, out);
    const c = a.clone().lerp(b, t * t);
    const shade = root + (1 - root) * step(0, 0.45, t);
    const shoulder = t === 1 ? look.shoulder ?? 0 : 0;
    const full = wide(t);
    const width = shoulder || full * w;
    for (const s of cols) {
      const x = Math.abs(s);
      const p = here.clone().addScaledVector(out, s * width).addScaledVector(above, -fold * width * x * (0.5 + 0.5 * x)).addScaledVector(way, x * x * full * sweep * (on - (splits ? 0.2 : 0)));
      if (shoulder && x) p.addScaledVector(way, -shoulder * 0.54);
      sheet.add(p, c, shade * (vein && !x ? 2.1 : x < 0.1 ? 1.08 : splits && !on && x > 0.9 ? 0.72 : lit ? 0.84 + 0.38 * x * x : round && x > 0.1 && x < 0.9 ? (Math.abs(on - 0.45) < 0.02 ? 1.3 : on > 0.7 || on < 0.15 ? 0.82 : 0.96) : 0.92 + 0.1 * x), FOLIAGE + min(0.95, sway[0] + (sway[1] - sway[0]) * t * t + 0.02));
    }
    if (!r) return;
    const n = cols.length;
    const base = r * n;
    for (let i = 0; i < n - 1; i++) {
      const [p, q, u, v] = [base - n + i, base - n + i + 1, base + i, base + i + 1];
      // Folding each quad outwards from the middle keeps both halves the same.
      if (i < (n - 1) / 2) sheet.idx.push(p, q, v, p, v, u);
      else sheet.idx.push(p, q, u, q, v, u);
    }
  });
  const g = sheet.build();
  const normal = g.attributes.normal;
  const n = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let i = 0; i < normal.count; i++) {
    n.fromBufferAttribute(normal, i);
    if (lit) {
      p.fromBufferAttribute(g.attributes.position, i).sub(lit.from).normalize();
      if (n.dot(p) < 0) n.negate();
      n.lerp(p, lit.much);
    }
    else if (!side) {
      if (n.y < 0) n.negate();
      n.y += 0.35;
    }
    n.normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}

/** Leaf outlines, as half widths from root to tip. */
export const oval = (w: number) => (t: number) => w * sin(PI * (0.04 + 0.96 * t) ** 0.72) ** 0.62 + 0.003;
export const heart = (w: number) => (t: number) => w * (t < 0.16 ? 0.35 + 0.65 * Math.sqrt(t / 0.16) : 1) * (1 - ((t - 0.3) / 0.7) ** 2 * (t > 0.3 ? 1 : 0)) ** 0.6 + 0.004;

/** Rises, then hangs over. */
export const bow = (a: number, out: number, up: number, drop: number, from: V = [0, 0, 0], n = 4): V[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return [from[0] + sin(a) * out * sin(t * PI * 0.5) ** 0.9, from[1] + up * sin(t * PI * 0.62) - drop * t ** 2.2, from[2] + cos(a) * out * sin(t * PI * 0.5) ** 0.9] as V;
  });

/** A smooth tube whose thickness can change along it (0 to 1) and around it (an angle). */
export function stem(points: V[], thick: (t: number, a: number) => number, paint: (t: number, a: number, r: number) => THREE.Color, { sides = 10, rows = 8, stops = undefined as number[] | undefined, kind = LIVING, more = undefined as ((t: number, a: number) => number) | undefined, along = undefined as ((t: number) => number) | undefined, cap = true, sway = 0 } = {}): THREE.BufferGeometry {
  const path = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.5);
  if (stops) rows = stops.length - 1;
  const sheet = new Sheet();
  const way0 = path.getTangent(0.5);
  const ref = Math.abs(way0.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  for (let j = 0; j <= rows; j++) {
    const t = stops ? stops[j] : j / rows;
    const at = along ? along(t) : t;
    const here = path.getPoint(at);
    const way = path.getTangent(at);
    const u = new THREE.Vector3().crossVectors(way, ref).normalize();
    const v = new THREE.Vector3().crossVectors(u, way).normalize();
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * PI * 2;
      const r = thick(t, a);
      sheet.add(here.clone().addScaledVector(u, sin(a) * r).addScaledVector(v, cos(a) * r), paint(t, a, r), 1, sway ? kind + min(0.95, sway * t) : kind + (more ? more(t, a) : 0));
      if (!j) continue;
      const [p, q] = [j * sides + i, j * sides + ((i + 1) % sides)];
      sheet.idx.push(p, p - sides, q - sides, p, q - sides, q);
    }
  }
  if (cap) {
    const top = sheet.add(path.getPoint(1).addScaledVector(path.getTangent(1), thick(1, 0) * 0.45), paint(1, 0, 0), 1, kind);
    for (let i = 0; i < sides; i++) sheet.idx.push(top, rows * sides + i, rows * sides + ((i + 1) % sides));
  }
  const g = sheet.build();
  return g;
}

/** A surface spun round an upright line: [radius, height, colour]. */
export function spun(rows: [number, number, string][], kind: number, sides = 14, at: V = [0, 0, 0], wobble = 0): THREE.BufferGeometry {
  const sheet = new Sheet();
  rows.forEach(([r, y, color], j) => {
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * PI * 2;
      const w = r * (1 + wobble * sin(a * 3 + y * 2));
      sheet.add(new THREE.Vector3(at[0] + sin(a) * w, at[1] + y, at[2] + cos(a) * w), new THREE.Color(color), 1, kind);
      if (!j) continue;
      const [p, q] = [j * sides + i, j * sides + ((i + 1) % sides)];
      sheet.idx.push(p, p - sides, q - sides, p, q - sides, q);
    }
  });
  return sheet.build();
}

export type Puff = readonly [at: V, size: V];
export interface CrownLook {
  /** Leaves on each puff, and how long they are. */
  leaves: number;
  long: number;
  /** Half width against length. */
  wide?: number;
  seed: number;
  dark: string;
  light: string;
  core?: [sides: number, rows: number];
  sway?: number;
}

/** A leafy crown: soft round puffs, each covered in broad leaves that overlap like roof tiles. */
export function crown(puffs: Puff[], { leaves, long, wide = 0.3, seed, dark, light, core = [10, 7], sway = 0.35 }: CrownLook): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const lows = min(...puffs.map(([c, r]) => c[1] - r[1]));
  const highs = max(...puffs.map(([c, r]) => c[1] + r[1]));
  const inside = (x: number, y: number, z: number, but: number, room: number) => puffs.some(([c, r], i) => i !== but && ((x - c[0]) / r[0]) ** 2 + ((y - c[1]) / r[1]) ** 2 + ((z - c[2]) / r[2]) ** 2 < room);
  puffs.forEach(([c, r], b) => {
    // The dark heart of the puff, seen between the leaves.
    const heartOf = new THREE.SphereGeometry(1, core[0], core[1]);
    const n = heartOf.attributes.position.count;
    const col = new Float32Array(n * 4);
    const at = heartOf.attributes.position;
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
      const q = 0.8 + 0.05 * sin(x * 5 + b) * sin(z * 5 + y * 3);
      at.setXYZ(i, c[0] + x * r[0] * q, c[1] + y * r[1] * q * (y < 0 ? 0.92 : 1), c[2] + z * r[2] * q);
      const m = mixed(dark, light, 0.24 + 0.24 * max(0, y)).multiplyScalar(1.15 - 0.15 * step(-0.6, 0.3, y));
      col.set([m.r, m.g, m.b, FOLIAGE + sway * 0.4], i * 4);
    }
    heartOf.setAttribute('color', new THREE.BufferAttribute(col, 4));
    parts.push(heartOf);
    const middle = new THREE.Vector3(c[0], c[1] - r[1] * 0.35, c[2]);
    for (let i = 0; i < leaves; i++) {
      const k = seed + b * 131 + i;
      const up = 1 - (2 * (i + 0.5)) / leaves;
      const a = i * 2.39996 + b * 1.7 + (roll(k) - 0.5) * 0.5;
      const flat = Math.sqrt(1 - up * up);
      const dir = new THREE.Vector3(sin(a) * flat, up, cos(a) * flat);
      const from = new THREE.Vector3(c[0] + dir.x * r[0] * 0.88, c[1] + dir.y * r[1] * 0.88, c[2] + dir.z * r[2] * 0.88);
      if (inside(from.x, from.y, from.z, b, 0.72)) continue;
      const l = long * (0.95 + 0.45 * roll(k + 7));
      // Outwards and then down over the leaf below.
      const spin = a + (roll(k + 3) - 0.5) * 0.6;
      // It follows the round of the puff, and only its tip stands off, so a crown reads as a few smooth masses.
      const tilt = Math.acos(up);
      // Below, all lie one way instead of meeting in a star.
      const under = 1 - step(-0.75, -0.45, up);
      const [ex, ez] = [sin(b * 2.1 + seed + roll(k + 5) * 1.4), cos(b * 2.1 + seed + roll(k + 5) * 1.4)];
      const along = (part: number, off: number) => {
        if (under > 0.5) {
          const d = new THREE.Vector3(dir.x + (ex * (part - 0.4) * l) / r[0], dir.y, dir.z + (ez * (part - 0.4) * l) / r[2]).normalize();
          return new THREE.Vector3(c[0] + d.x * r[0] * off, c[1] + d.y * r[1] * off, c[2] + d.z * r[2] * off);
        }
        const b2 = tilt + (part * l * 2) / (r[0] + r[1]);
        const turned = a + (spin - a) * part;
        return new THREE.Vector3(c[0] + sin(turned) * sin(min(b2, 3)) * r[0] * off, c[1] + cos(min(b2, 3)) * r[1] * off, c[2] + cos(turned) * sin(min(b2, 3)) * r[2] * off);
      };
      // Like roof tiles: each tip lies over the root of the next, so no leaf cuts through another.
      const mid = along(0.5, 1.01 + 0.09 * roll(k + 21));
      const end = along(1, 1.12);
      // Large leaves hang by their weight, so a crown is no ball.
      if (under < 0.5) end.y -= l * l * 0.3 * (1 - max(0, up) * 0.6);
      const high = (from.y - lows) / (highs - lows);
      const t = min(1, 0.1 + 0.62 * high * high + 0.38 * roll(k + 11) * (0.35 + high) + 0.12 * max(0, up));
      const color = `#${mixed(dark, light, t).getHexString()}`;
      parts.push(leaf([(under > 0.5 ? along(0, 0.9) : from).toArray() as unknown as V, mid.toArray() as unknown as V, end.toArray() as unknown as V], oval(l * wide), color, { rows: core[0] > 7 ? 3 : 2, blunt: true, fold: under > 0.5 ? 0.12 : 0.32, root: 0.5, sway: [sway * 0.5, sway], lit: { from: middle, much: 0.82 } }));
    }
  });
  return parts;
}

/** A jungle crown: every mass is a dark heart under long pointed leaves that arch out and hang over its edge. */
export function plumes(puffs: Puff[], { leaves, seed, dark, light, rows = 4, wide = 0.2, canopy = false }: { canopy?: boolean; leaves: number; seed: number; dark: string; light: string; rows?: number; wide?: number }): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const lows = min(...puffs.map(([c, r]) => c[1] - r[1]));
  const highs = max(...puffs.map(([c, r]) => c[1] + r[1]));
  puffs.forEach(([c, r], b) => {
    // Inside hangs a dark skirt with a torn hem, so between the leaves there are only more leaves.
    const skirt = new Sheet();
    const sides = leaves > 24 ? 18 : rows > 2 ? 10 : 8;
    const ring = [[0, 0.94, 0.5], [0.34, 0.78, 0.42], [0.6, 0.36, 0.26], [0.7, -0.08, 0.1]];
    ring.forEach(([out, high, t], j) => {
      const shade = mixed(dark, light, t * 0.8);
      for (let i = 0; i <= sides; i++) {
        const [w, n] = [((i % sides) / sides) * PI * 2, seed + b * 57 + (i % sides) * 3 + 900];
        const torn = j < 3 ? 0 : i % 2 ? 0.34 + 0.45 * roll(n) : -0.12 * roll(n);
        const o = out * (1 + (j ? 0.16 * (roll(n + j) - 0.5) : 0) + (j === 3 && i % 2 ? 0.12 : 0));
        skirt.add(new THREE.Vector3(c[0] + sin(w) * r[0] * o, c[1] + r[1] * (high - torn), c[2] + cos(w) * r[2] * o), shade, 1, FOLIAGE + (canopy ? 0.16 : 0.2));
      }
      if (j) for (let i = 0; i < sides; i++) {
        const [p, q] = [(j - 1) * (sides + 1) + i, j * (sides + 1) + i];
        skirt.idx.push(p, q, q + 1, p, q + 1, p + 1);
      }
    });
    parts.push(skirt.build());
    const middle = new THREE.Vector3(c[0], c[1] - r[1] * 0.6, c[2]);
    for (let i = 0; i < leaves; i++) {
      const k = seed + b * 131 + i;
      const t = (i + 0.5) / leaves;
      const a = i * 2.39996 + b * 1.7;
      const variety = roll(k + 2);
      const long = 0.86 + 0.34 * variety;
      // The first ones lie on top, the last ones hang from the lower edge.
      const [out, high, drop] = [0.5 + 0.62 * t ** 0.6, 1.02 - 0.92 * t, 0.3 + 0.6 * t + 0.4 * roll(k + 9)];
      const p = (far: number, up: number): V => {
        const turn = a + (roll(k + 5) - 0.5) * 0.5 * far;
        return [c[0] + sin(turn) * r[0] * out * far, c[1] + r[1] * up, c[2] + cos(turn) * r[2] * out * far];
      };
      const tone = min(1, 0.08 + 0.7 * ((c[1] + high * r[1] - lows) / (highs - lows)) ** 1.6 * (0.55 + 0.45 * high) + 0.22 * roll(k + 11));
      const color = mixed(dark, light, tone);
      parts.push(leaf([p(0.2 + 0.3 * t, high * 0.92), p(0.72, high + 0.1), p(1.02, high - 0.1 * long), p(1.16, high - drop * long)], (u) => r[0] * wide * sin(PI * (0.1 + 0.9 * u) ** 0.85) ** 0.62 + 0.004, `#${color.getHexString()}`,
        { rows, blunt: true, shoulder: canopy && i % 4 === 0 ? r[0] * wide * 0.58 : 0, fold: canopy ? 0.29 : 0.4, tip: `#${color.clone().multiplyScalar(1.5).getHexString()}`, root: 0.22, sway: canopy ? [0.16, 0.24 + 0.18 * variety] : [0.12, 0.42], lit: { from: middle, much: canopy ? 0.88 : 0.6 } }));
    }
  });
  return parts;
}

/** Moss and creepers hanging from a point: a soft leafy rope. */
export function hanging(at: V, long: number, seed: number, color = '#34512b', tip = '#5a773c', wide = 0.13): THREE.BufferGeometry {
  const a = roll(seed) * 6.28;
  const drift = 0.05 + 0.04 * long * roll(seed + 1);
  const end: V[] = [at, [at[0] + sin(a) * drift, at[1] - long * 0.45, at[2] + cos(a) * drift], [at[0] - sin(a) * drift * 0.4, at[1] - long, at[2] + cos(a) * drift * 0.7]];
  // A thin stalk with small drooping leaves on all sides, smaller towards its end.
  const path = new THREE.CatmullRomCurve3(end.map((p) => new THREE.Vector3(...p)));
  const swing = min(0.95, 0.3 + long * 0.2);
  const dark = new THREE.Color(color);
  const parts = [stem(end, (t) => 0.012 * (1 - 0.6 * t), () => dark, { sides: 3, rows: 4, kind: FOLIAGE, cap: false, sway: swing })];
  const n = max(4, Math.round(long * (wide > 0.1 ? 7 : 9)));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.4) / n;
    const at1 = path.getPoint(t);
    const b = seed + i * 2.2;
    const l = wide * (1.5 - 0.75 * t) * (0.8 + 0.4 * roll(seed + i));
    const go = (out: number, down: number): V => [at1.x + sin(b) * out * l, at1.y - down * l, at1.z + cos(b) * out * l];
    const s = 0.02 + (swing - 0.02) * t * t;
    parts.push(leaf([go(0, 0), go(0.55, 0.3), go(0.75, 1.15)], oval(l * 0.4), `#${mixed(color, tip, t * 0.7 + 0.3 * roll(i + seed)).getHexString()}`, { rows: 3, fold: 0.3, root: 0.8, sway: [s, s] }));
  }
  return bundle(parts);
}
