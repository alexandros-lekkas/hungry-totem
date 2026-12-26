/**
 * Builds chunky, rounded models piece by piece: beams, boards, stones, ropes, cloth, vines and moss, all in one mesh.
 * Every piece keeps its own pattern coordinates, so grain runs along each board however it is turned.
 */
import * as THREE from 'three';
import { CANVAS, FOLIAGE, GLOW, MOSSY, PLANKS, STONE } from './patterns';
import { tone } from './sculpt';
import { rimmed } from './surface';
import { slim, thrifty } from './thrift';

export type P3 = readonly [x: number, y: number, z: number];
/** Pushes shadows back a little, so flat walls do not get stripes of their own shadow. */
export const shadowy = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2.5, polygonOffsetUnits: 4 });
/** For meshes made by Clay. */
export const clayed = rimmed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), 0.14, { rest: true });

/** One painted plank is this many metres high in the picture, and there are five of them. */
export const PLANK = 1 / 0.55 / 5;

// A box with cut corners has 24 points: three at every corner, one for each side that meets there.
const CHUNK: number[] = [];
{
  const id = (corner: number, axis: number) => corner * 3 + axis;
  const place = (v: number) => [0, 1, 2].map((a) => ((v / 3) >> a & 1 ? 1 : -1) * (a === v % 3 ? 1 : 0.8));
  const tri = (a: number, b: number, c: number) => {
    const [p, q, r] = [place(a), place(b), place(c)].map((v) => new THREE.Vector3(...v));
    const out = q.clone().sub(p).cross(r.clone().sub(p)).dot(p.clone().add(q).add(r)) > 0;
    CHUNK.push(a, ...(out ? [b, c] : [c, b]));
  };
  const quad = (a: number, b: number, c: number, d: number) => { tri(a, b, c); tri(a, c, d); };
  for (let a = 0; a < 3; a++) {
    const [b, c] = [(a + 1) % 3, (a + 2) % 3];
    for (const s of [0, 1]) {
      const k = (i: number, j: number) => id((s << a) | (i << b) | (j << c), a);
      quad(k(0, 0), k(1, 0), k(1, 1), k(0, 1));
      for (const t of [0, 1]) {
        const [e0, e1] = [(s << a) | (t << b), (s << a) | (t << b) | (1 << c)];
        quad(id(e0, a), id(e1, a), id(e1, b), id(e0, b));
      }
    }
  }
  for (let c = 0; c < 8; c++) tri(id(c, 0), id(c, 1), id(c, 2));
}

export interface Look {
  color?: string;
  pattern?: number;
}
export interface Chunk extends Look {
  turn?: P3;
  bevel?: number;
  /** Which way the wood grain runs. The longest side if left out. */
  grain?: 0 | 1 | 2;
  /** How far corners stray, in metres. */
  rough?: number;
  /** Size of the top compared with the bottom. */
  taper?: number;
  /** The same, but only for the width: a stone for an arch. */
  wedge?: number;
  /** Really round edges, for stones you see from nearby. More than twice the triangles. */
  soft?: boolean;
  /** How much the shade differs from piece to piece. */
  vary?: number;
}

let turn = 0;
/** A hair to take off a box's size, another for each of seven in a row: two faces in one plane flicker. */
export const thinner = () => (turn = (turn + 1) % 7) * 0.0024;
/** What is indoors gets less of the night's light. Kept with the pattern of a point, in three steps: see surface.ts. */
export const indoors = (dark: number) => Math.round(dark * 3) * 32;

export class Clay {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private rest: number[] = [];
  /** Triangles by how much they matter: 0 also throws shadows, 1 is seen from afar, 2 only from nearby. */
  private lists: number[][] = [[], [], []];
  private level = 0;
  private spot = new THREE.Matrix4();
  private seed: number;
  private v = new THREE.Vector3();
  private n = new THREE.Vector3();
  private paints = new Map<string, THREE.Color>();
  /** Darkness from things nearby, by place in the model. */
  shade: (x: number, y: number, z: number) => number = () => 1;
  /** How dark the room is, from 0 to 1, by place in the model. */
  room?: (x: number, y: number, z: number) => number;

  constructor(seed = 1) {
    this.seed = (seed * 7919) | 0;
  }

  private get index(): number[] {
    return this.lists[this.level];
  }

  /** Everything built inside `make` is at least this unimportant. See `lists`. */
  part(level: number, make: () => void): this {
    const before = this.level;
    this.level = Math.max(before, level);
    make();
    this.level = before;
    return this;
  }

  /** Always the same numbers in the same order. */
  rand(lo = 0, hi = 1): number {
    let t = (this.seed = (this.seed + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return lo + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (hi - lo);
  }
  chance(p: number): boolean {
    return this.rand() < p;
  }
  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.rand() * list.length)];
  }

  /** The same in pieces. Nothing else may use this clay until it is done. */
  *along(p: P3, turn: number, make: () => Generator<void, void>): Generator<void, void> {
    const before = this.spot.clone();
    this.spot.multiply(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn, 0)), new THREE.Vector3(1, 1, 1)));
    yield* make();
    this.spot.copy(before);
  }
  /** Everything built inside `make` is moved and turned together. */
  at(p: P3, turn: P3 | number, make: () => void, size: number | P3 = 1): this {
    const before = this.spot.clone();
    const e = typeof turn === 'number' ? new THREE.Euler(0, turn, 0) : new THREE.Euler(turn[0], turn[1], turn[2], 'YXZ');
    const s = typeof size === 'number' ? new THREE.Vector3(size, size, size) : new THREE.Vector3(...size);
    this.spot.multiply(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(e), s));
    make();
    this.spot.copy(before);
    return this;
  }

  private paint(color: string): THREE.Color {
    let c = this.paints.get(color);
    if (!c) this.paints.set(color, (c = tone(color)));
    return c;
  }

  private point(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: THREE.Color, light: number, pattern: number, u: number, v: number, w: number, m = this.spot): number {
    const { v: p, n } = this;
    p.set(x, y, z).applyMatrix4(m);
    n.set(nx, ny, nz).transformDirection(m);
    if (!n.lengthSq()) n.y = 1;
    const l = pattern === GLOW ? light : light * this.shade(p.x, p.y, p.z);
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.col.push(c.r * l, c.g * l, c.b * l, pattern + (this.room ? indoors(this.room(p.x, p.y, p.z)) : 0));
    this.rest.push(u, v, w);
    return this.pos.length / 3 - 1;
  }

  /** Adds triangles, each turned so that its front is where its points say it faces. The other way round it would shine. */
  private faces(...list: number[]): void {
    const { pos: p, nor: n } = this;
    for (let i = 0; i < list.length; i += 3) {
      const [a, b, c] = [list[i] * 3, list[i + 1] * 3, list[i + 2] * 3];
      const [ux, uy, uz, vx, vy, vz] = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2], p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
      const front = (uy * vz - uz * vy) * (n[a] + n[b] + n[c]) + (uz * vx - ux * vz) * (n[a + 1] + n[b + 1] + n[c + 1]) + (ux * vy - uy * vx) * (n[a + 2] + n[b + 2] + n[c + 2]);
      this.index.push(list[i], list[front < 0 ? i + 2 : i + 1], list[front < 0 ? i + 1 : i + 2]);
    }
  }

  /** A box with soft edges. `p` is its middle and `s` its full size. */
  box(p: P3, s: P3, { turn, color = '#6d5437', pattern = PLANKS, bevel = 0.05, grain, rough = 0, taper = 1, wedge = 1, soft = false, vary = 0.12 }: Chunk = {}): this {
    const h = [s[0] / 2, s[1] / 2, s[2] / 2];
    const e = Math.min(bevel, Math.min(...h) * 0.62);
    const m = new THREE.Matrix4().makeTranslation(...p);
    if (turn) m.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(turn[0], turn[1], turn[2], 'YXZ')));
    m.premultiply(this.spot);
    const c = this.paint(color);
    const light = 1 + this.rand(-vary, vary);
    const g = grain ?? (h[0] >= h[1] && h[0] >= h[2] ? 0 : h[1] >= h[2] ? 1 : 2);
    const [a, b] = [(g + 1) % 3, (g + 2) % 3];
    const wood = pattern === PLANKS;
    const plank = (Math.floor(this.rand() * 5) + 0.5) * PLANK;
    const slide = this.rand(0, 9);
    const at = [0, 0, 0];
    const first = this.pos.length / 3;
    const r = [0, 0, 0];
    if (soft) {
      const lump = [0, 0, 0, 0, 0, 0, 0, 0].map(() => [this.rand(-rough, rough), this.rand(-rough, rough), this.rand(-rough, rough)]);
      const n = [0, 0, 0];
      const E = Math.min(e * 1.45, Math.min(...h) * 0.8);
      for (let face = 0; face < 6; face++) {
        const [axis, out] = [face >> 1, face & 1 ? 1 : -1];
        const [i1, i2] = [(axis + 1) % 3, (axis + 2) % 3];
        const start = this.pos.length / 3;
        for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
          const raw = [0, 0, 0];
          raw[axis] = out * h[axis];
          raw[i1] = [-h[i1], -(h[i1] - E), h[i1] - E, h[i1]][i];
          raw[i2] = [-h[i2], -(h[i2] - E), h[i2] - E, h[i2]][j];
          const inner = raw.map((v, k) => Math.max(-(h[k] - E), Math.min(h[k] - E, v)));
          const l = Math.hypot(raw[0] - inner[0], raw[1] - inner[1], raw[2] - inner[2]) || 1;
          const corner = lump[(raw[0] > 0 ? 1 : 0) + (raw[1] > 0 ? 2 : 0) + (raw[2] > 0 ? 4 : 0)];
          for (let k = 0; k < 3; k++) { n[k] = (raw[k] - inner[k]) / l; at[k] = inner[k] + n[k] * E; }
          const up = (at[1] / h[1] + 1) / 2;
          at[0] = at[0] * (1 + (taper * wedge - 1) * up) + corner[0];
          at[2] = at[2] * (1 + (taper - 1) * up) + corner[2];
          at[1] += corner[1];
          for (let k = 0; k < 3; k++) r[k] = wood ? (k === 0 ? at[g] + slide : plank + Math.max(-0.155, Math.min(0.155, k === 1 ? at[a] : at[b]))) : at[k] + p[k] + (pattern === STONE ? slide : 0);
          this.point(at[0], at[1], at[2], n[0], n[1], n[2], c, light * (n[1] < -0.7 ? 0.7 : 1), pattern, r[0], r[1], r[2], m);
        }
        for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
          const q = start + j * 4 + i;
          if (out > 0) this.index.push(q, q + 1, q + 5, q, q + 5, q + 4);
          else this.index.push(q, q + 5, q + 1, q, q + 4, q + 5);
        }
      }
      return this;
    }
    for (let corner = 0; corner < 8; corner++) {
      const off = rough ? [this.rand(-rough, rough), this.rand(-rough, rough), this.rand(-rough, rough)] : [0, 0, 0];
      const narrow = corner & 2 ? taper : 1;
      const fan = corner & 2 ? wedge : 1;
      for (let axis = 0; axis < 3; axis++) {
        for (let k = 0; k < 3; k++) at[k] = (corner >> k & 1 ? 1 : -1) * (h[k] - (k === axis ? 0 : e)) * (k === 1 ? 1 : narrow) * (k === 0 ? fan : 1) + off[k];
        if (wood) {
          r[0] = at[g] + slide;
          // One board shows one painted plank. Something wide shows several.
          r[1] = plank + (h[a] > 0.4 ? at[a] : (at[a] / h[a]) * Math.min(0.155, h[a]));
          r[2] = plank + (h[b] > 0.4 ? at[b] : (at[b] / h[b]) * Math.min(0.155, h[b]));
        } else for (let k = 0; k < 3; k++) r[k] = at[k] + p[k] + (pattern === STONE ? slide : 0);
        const out = corner >> axis & 1 ? 1 : -1;
        this.point(at[0], at[1], at[2], axis === 0 ? out : 0, axis === 1 ? out : 0, axis === 2 ? out : 0, c, light * (axis === 1 && out < 0 ? 0.7 : 1), pattern, r[0], r[1], r[2], m);
      }
    }
    for (const i of CHUNK) this.index.push(first + i);
    return this;
  }

  /** A beam from one point to another. */
  beam(a: P3, b: P3, wide: number, deep = wide, look: Chunk = {}): this {
    const way = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const long = way.length();
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize()), 'YXZ');
    return this.box([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [wide, long, deep], { ...look, turn: [e.x, e.y, e.z] });
  }

  /** One roof tile: lower left, lower right, upper right, upper left, and how thick its lower edge is. */
  tile(a: P3, b: P3, c: P3, d: P3, thick: number, { color = '#6d5437', pattern = PLANKS, vary = 0.16 }: Chunk = {}): this {
    const at = (p: P3) => new THREE.Vector3(...p);
    const [p, q, r, s] = [at(a), at(b), at(c), at(d)];
    const n = q.clone().sub(p).cross(s.clone().sub(p)).normalize();
    const down = p.clone().sub(s).normalize();
    const edge = n.clone().multiplyScalar(0.65).add(down);
    const paint = this.paint(color);
    const light = 1 + this.rand(-vary, vary);
    const plank = (Math.floor(this.rand() * 5) + 0.5) * PLANK;
    const long = p.distanceTo(s);
    const slide = this.rand(0, 9);
    const put = (v: THREE.Vector3, m: THREE.Vector3, k: number, u: number, w: number) => this.point(v.x, v.y, v.z, m.x, m.y, m.z, paint, light * k, pattern, slide + u * long, plank + w * 0.14, plank);
    const low = (v: THREE.Vector3) => v.clone().addScaledVector(n, -thick).addScaledVector(down, thick * 0.3);
    const soft = n.clone().addScaledVector(down, 0.35);
    const [A, B, C, D] = [put(p, soft, 1.12, 0, -1), put(q, soft, 1.12, 0, 1), put(r, n, 0.62, 1, 1), put(s, n, 0.62, 1, -1)];
    const [E, F] = [put(low(p), edge, 0.6, -0.1, -1), put(low(q), edge, 0.6, -0.1, 1)];
    this.index.push(A, B, C, A, C, D, E, F, B, E, B, A, E, A, D, B, F, C);
    return this;
  }

  /** Any smooth surface, given as a function of two numbers from 0 to 1. */
  sheet(f: (u: number, v: number) => P3, nu: number, nv: number, { color = '#8a7a5c', pattern = CANVAS, round = false, light, rest, flip = false }: Look & {
    /** u = 1 meets u = 0 again. */
    round?: boolean; light?: (u: number, v: number) => number; rest?: (u: number, v: number, p: P3) => P3; flip?: boolean;
  } = {}): this {
    const c = this.paint(color);
    const grid: P3[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) grid.push(f(i / nu, j / nv));
    const at = (i: number, j: number) => grid[Math.max(0, Math.min(nv, j)) * (nu + 1) + (round ? (i + nu) % nu : Math.max(0, Math.min(nu, i)))];
    const first = this.pos.length / 3;
    const [du, dv] = [new THREE.Vector3(), new THREE.Vector3()];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const [l, r, d, t] = [at(i - 1, j), at(i + 1, j), at(i, j - 1), at(i, j + 1)];
      du.set(r[0] - l[0], r[1] - l[1], r[2] - l[2]);
      dv.set(t[0] - d[0], t[1] - d[1], t[2] - d[2]);
      if (du.lengthSq() < 1e-10) {
        // At a tip, use the ring next to it.
        const near = j ? j - 1 : 1;
        const [p, q] = [at(i - 1, near), at(i + 1, near)];
        du.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
      }
      if (dv.lengthSq() < 1e-10) dv.set(-du.z, 0.01, du.x);
      du.cross(dv);
      // Never a normal without a direction: it would light up as a white dot.
      if (du.lengthSq() < 1e-14) du.set(0, flip ? -1 : 1, 0);
      du.normalize();
      if (flip) du.negate();
      const p = grid[j * (nu + 1) + i];
      const [u, v] = [i / nu, j / nv];
      const w = rest?.(u, v, p) ?? p;
      this.point(p[0], p[1], p[2], du.x, du.y, du.z, c, light?.(u, v) ?? 1, pattern, w[0], w[1], w[2]);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = first + j * (nu + 1) + i;
      const [b, d, e] = [a + 1, a + nu + 1, a + nu + 2];
      if (flip) this.index.push(a, e, b, a, d, e);
      else this.index.push(a, b, e, a, e, d);
    }
    return this;
  }

  /** A rope, pipe, log or branch along some points. */
  tube(line: P3[], radius: number | ((t: number) => number), { color = '#9a8458', pattern = CANVAS, sides = 6, steps = line.length > 2 ? (line.length - 1) * 3 : 1, light }: Look & { sides?: number; steps?: number; light?: (u: number, v: number) => number } = {}): this {
    const curve = line.length > 2 ? new THREE.CatmullRomCurve3(line.map((p) => new THREE.Vector3(...p))) : new THREE.LineCurve3(new THREE.Vector3(...line[0]), new THREE.Vector3(...line[1]));
    const size = typeof radius === 'number' ? () => radius : radius;
    const spots = Array.from({ length: steps + 1 }, (_, i) => curve.getPoint(i / steps));
    const ways = spots.map((_, i) => spots[Math.min(steps, i + 1)].clone().sub(spots[Math.max(0, i - 1)]).normalize());
    const side = new THREE.Vector3(1, 0, 0);
    if (Math.abs(ways[0].x) > 0.8) side.set(0, 0, 1);
    const frames = ways.map((w) => {
      side.addScaledVector(w, -side.dot(w)).normalize();
      return [side.clone(), new THREE.Vector3().crossVectors(w, side)] as const;
    });
    const long = spots[0].distanceTo(spots[steps]);
    const plank = (Math.floor(this.rand() * 5) + 0.5) * PLANK;
    // The first and last rings close the ends.
    const nv = steps + 2;
    return this.sheet((u, v) => {
      const j = Math.round(v * nv);
      const k = Math.max(0, Math.min(steps, j - 1));
      const r = j === 0 || j === nv ? 0 : size(k / steps);
      const [a, b] = frames[k];
      const [x, y] = [Math.cos(u * Math.PI * 2) * r, Math.sin(u * Math.PI * 2) * r];
      const p = spots[k];
      return [p.x + a.x * x + b.x * y, p.y + a.y * x + b.y * y, p.z + a.z * x + b.z * y];
    }, sides, nv, {
      color, pattern, round: true, light,
      rest: pattern === PLANKS ? (u, v) => [v * long, plank + Math.cos(u * 6.283) * 0.14, plank + Math.sin(u * 6.283) * 0.14] : undefined,
    });
  }

  /** A round thing turned on a lathe: a list of [radius, height] from bottom to top. */
  lathe(p: P3, outline: readonly (readonly [number, number])[], sides: number, look: Look & { light?: (u: number, v: number) => number; wobble?: number } = {}): this {
    const n = outline.length - 1;
    return this.sheet((u, v) => {
      const [r, y] = outline[Math.round(v * n)];
      const a = -u * Math.PI * 2;
      const k = r * (1 + (look.wobble ?? 0) * Math.sin(a * 3 + y * 2));
      return [p[0] + Math.cos(a) * k, p[1] + y, p[2] + Math.sin(a) * k];
    }, sides, n, { ...look, round: true });
  }

  /** A lump: a stone, a cushion or a pad of moss. */
  blob(p: P3, r: P3, { color = '#40522a', pattern = MOSSY, lump = 0.12, fine = 8, turn }: Look & { lump?: number; fine?: number; turn?: P3 } = {}): this {
    const s = this.rand(0, 50);
    const make = () => {
      this.sheet((u, v) => {
        const [a, b] = [-u * Math.PI * 2, (v - 0.5) * Math.PI];
        const [x, y, z] = [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)];
        const k = 1 + lump * (Math.sin(x * 3.1 + s) + Math.sin(y * 3.7 + s * 2) + Math.sin(z * 3.3 + s * 3));
        return [x * r[0] * k, y * r[1] * k, z * r[2] * k];
      }, fine, Math.max(4, Math.ceil(fine * 0.6)), { color, pattern, round: true, light: (_u, v) => 0.66 + 0.4 * Math.min(1, v * 1.6), rest: (_u, _v, q) => [q[0] + p[0] + s, q[1] + p[1], q[2] + p[2]] });
    };
    return this.at(p, turn ?? 0, make);
  }

  /** Thick moss lying over an edge. It hugs the top, and hangs down the side that faces away from the middle of the model. */
  moss(a: P3, b: P3, thick = 0.14, hang = 0): this {
    const way = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const long = Math.hypot(...way);
    const flat = Math.hypot(way[0], way[2]) || 1;
    let [sx, sz] = [-way[2] / flat, way[0] / flat];
    const off = ((a[0] + b[0]) / 2) * sx + ((a[2] + b[2]) / 2) * sz;
    const both = Math.abs(off) < 0.08;
    const turned = !both && off < 0;
    if (turned) [sx, sz] = [-sx, -sz];
    const s = this.rand(0, 60);
    const tongues = (): [number, number, number][] => Array.from({ length: Math.ceil(long / (thick * 2.1)) }, () => [this.rand(0, long), thick * this.rand(0.8, 1.7), thick * this.rand(0.4, 1.6) + hang * this.rand(0, 0.5) ** 1.5]);
    const drops = [tongues(), both ? tongues() : []];
    const drop = (x: number, k: number) => thick * 0.75 + drops[k].reduce((m, [at, w, l]) => Math.max(m, l * Math.sqrt(Math.max(0, 1 - ((x - at) / w) ** 2))), 0);
    const puff = (x: number, k: number) => 0.72 + 0.34 * Math.abs(Math.sin((x / thick) * 0.75 + s + k * 2)) + 0.16 * Math.sin((x / thick) * 0.41 + s * 3 + k);
    const n = Math.min(64, Math.max(6, Math.ceil(long / (thick * 0.6))));
    const over: [number, number][] = [[0.35, 0.92], [0.8, 0.3], [0.72, -0.45], [0.5, -0.86], [0.02, -1]];
    const [tops, sides] = [[0.86, 1, 0.94, 0.86, 0.72], [0.6, 0.8, 0.92]];
    const last = both ? 9 : 7;
    this.part(1, () => this.sheet((u, v) => {
      const x = u * long;
      const e = Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, Math.min(u, 1 - u) * long / (thick * 1.8))) ** 2));
      let k = Math.round(v * last);
      let way2 = 1;
      let p: [number, number];
      if (both) { if (k < 5) { way2 = -1; k = 4 - k; } else k -= 5; p = over[k]; } else p = k < 3 ? ([[-2.1, -0.15], [-1.45, 0.52], [-0.5, 0.95]] as [number, number][])[k] : over[k - 3];
      const t = thick * puff(x, k > 2 ? 0 : 1) * e;
      const across = p[0] * t * (both ? way2 * 1.5 : 1);
      const up = p[1] < 0 && (both || k > 2) ? p[1] * drop(x, way2 < 0 ? 0 : both ? 1 : 0) * e : p[1] * t;
      return [a[0] + way[0] * u + sx * across, a[1] + way[1] * u + up, a[2] + way[2] * u + sz * across];
    }, n, last, {
      color: this.pick(['#5c7d33', '#54742f', '#66863a']), pattern: MOSSY, flip: turned,
      light: (_u, v) => { const k = Math.round(v * last); return both ? tops[k < 5 ? 4 - k : k - 5] : k < 3 ? sides[k] : tops[k - 3]; },
    }));
    // Small leaves in clumps on top, so it is never one smooth sheet.
    const col = this.paint(this.pick(['#658a3c', '#6e913f', '#5a7c35']));
    const size = Math.min(0.2, thick * 0.95);
    const lay = (side: number, u: number, q: number): [number, number, number] => {
      // q runs from the inner top, 0, over the edge, 1, to the end of the hanging part, 2.
      const x = Math.max(0, Math.min(1, u)) * long;
      const e = Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, Math.min(u, 1 - u) * long / (thick * 1.8))) ** 2));
      const t = thick * puff(x, 0) * e;
      const [k, d] = [side * (both ? 1.5 : 1), drop(x, both && side > 0 ? 1 : 0) * e];
      const c = q < 1 ? [-1.1 + 1.95 * q, 0.95 - 0.6 * q * q] : [0.82 - 0.35 * (q - 1) ** 2, 0];
      const up = q < 1 ? c[1] * t : 0.35 * t - (q - 1) * (d + 0.35 * t);
      return [c[0] * t * (both && q < 1 ? 1.5 * Math.max(0, q) / 1 * side : k), up, x];
    };
    const count = Math.min(170, Math.round((long / size) * (hang > 0.3 ? 4.4 : 3)));
    this.part(2, () => { for (let i = 0; i < count; i++) {
      const side = both && this.chance(0.5) ? -1 : 1;
      const u = this.rand(0.02, 0.98);
      const q = this.rand(-0.1, 1.75);
      const l = size * this.rand(0.75, 1.3);
      const [m, n2] = [lay(side, u, q), lay(side, u + this.rand(-0.4, 0.4) * l / long, q + 0.3)];
      const [dx, dy, dz] = [n2[0] - m[0], n2[1] - m[1], n2[2] - m[2]];
      const dl = Math.hypot(dx, dy, dz) || 1;
      // Outward from the moss, across the fall of the leaf.
      const out = [side * (q < 1 ? 0.25 + 0.6 * Math.max(0, q) : 0.95), q < 1 ? 0.95 - 0.6 * Math.max(0, q) : 0.12];
      const put = (along: number, wide: number, lift: number, light: number) => {
        const w = m[0] + (dx / dl) * along * l + out[0] * lift * l;
        const y = m[1] + (dy / dl) * along * l + out[1] * lift * l;
        const x = m[2] + (dz / dl) * along * l + wide * l;
        const t = x / long;
        return this.point(a[0] + way[0] * t + sx * w, a[1] + way[1] * t + y, a[2] + way[2] * t + sz * w, sx * out[0] + (way[0] / long) * wide, out[1] + 0.25, sz * out[0] + (way[2] / long) * wide, col, light, MOSSY, x, y, w);
      };
      const g = this.rand(0.8, 1.12);
      const [top, l1, r1, mid, l2, r2, tip] = [put(0, 0, 0.02, 0.6 * g), put(0.3, -0.3, 0.1, 0.8 * g), put(0.3, 0.3, 0.1, 0.8 * g), put(0.5, 0, 0.3, 0.95 * g), put(0.75, -0.27, 0.17, 0.98 * g), put(0.75, 0.27, 0.17, 0.98 * g), put(1.05, 0, 0.12, 1.06 * g)];
      this.faces(top, l1, mid, top, mid, r1, l1, l2, mid, r1, mid, r2, l2, tip, mid, tip, r2, mid);
    } });
    if (hang > 0.3) for (let i = 0; i < long / 0.7; i++) {
      const t = this.rand(0.08, 0.92);
      this.vine([a[0] + way[0] * t + sx * thick * 0.6, a[1] + way[1] * t - thick * 0.6, a[2] + way[2] * t + sz * thick * 0.6], hang * this.rand(0.4, 1.2));
    }
    return this;
  }

  /** A flat, uneven patch on any surface. `f` turns a place in a circle of size 1 into a point. */
  patch(f: (x: number, y: number, lift: number) => P3, { color = '#586b32', pattern = MOSSY }: Look = {}): this {
    const s = this.rand(0, 60);
    return this.part(1, () => this.sheet((u, v) => {
      const a = u * Math.PI * 2;
      const k = v * (0.74 + 0.16 * Math.sin(a * 3 + s) + 0.11 * Math.sin(a * 5 + s * 2) + 0.13 * Math.abs(Math.sin(a * 6 + s * 3)));
      const bump = 0.8 + 0.28 * Math.sin(Math.cos(a) * k * 6 + s) * Math.sin(Math.sin(a) * k * 7 + s * 2);
      return f(Math.cos(a) * k, Math.sin(a) * k, v > 0.99 ? -0.25 : bump * (1 - v ** 4 * 0.45));
    }, 16, 4, { color, pattern, round: true, light: (_u, v) => (v > 0.99 ? 0.45 : 1 - v * v * 0.3) }));
  }

  /** Ivy: pointed leaves scattered over a surface. `f` gives a point on it and the way it faces. */
  ivy(f: () => { p: P3; n: P3 }, count: number, size = 0.26): this {
    return this.part(1, () => {
    const [x, y, z] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < count; i++) {
      const { p, n } = f();
      z.set(n[0], n[1] + 0.35, n[2]).normalize();
      x.set(this.rand(-0.7, 0.7), 0, 0).add(new THREE.Vector3(z.z, 0, -z.x)).normalize();
      y.crossVectors(z, x);
      const c = this.paint(this.pick(['#4c6030', '#3f5229', '#5b6e36', '#384a24']));
      const k = size * this.rand(0.6, 1.15);
      const at = (a: number, b: number, up: number, light: number) => this.point(p[0] + (x.x * a + y.x * b + z.x * up) * k, p[1] + (x.y * a + y.y * b + z.y * up) * k, p[2] + (x.z * a + y.z * b + z.z * up) * k, z.x + x.x * a * 1.4 - y.x * b * 0.5, z.y + x.y * a * 1.4 - y.y * b * 0.5, z.z + x.z * a * 1.4 - y.z * b * 0.5, c, light, FOLIAGE, a, b, 0);
      // Three round lobes, cupped.
      const mid = at(0, -0.05, 0.34, 1.02);
      const ring = [[0, 0.36, 0.1, 0.72], [-0.3, 0.42, 0.12, 0.8], [-0.52, 0.12, 0.08, 0.95], [-0.34, -0.14, 0.18, 1], [-0.26, -0.42, 0.14, 1.1], [0, -0.68, 0.06, 1.22], [0.26, -0.42, 0.14, 1.1], [0.34, -0.14, 0.18, 1], [0.52, 0.12, 0.08, 0.95], [0.3, 0.42, 0.12, 0.8]].map((q) => at(q[0], q[1], q[2], q[3]));
      ring.forEach((r, j) => this.faces(mid, r, ring[(j + 1) % ring.length]));
    }
    });
  }

  /** A strand of leaves hanging straight down. */
  vine(top: P3, long: number, wide = 0.075): this {
    const n = Math.max(3, Math.min(16, Math.round(long / 0.11)));
    const turn = this.rand(0, 3.14);
    const [sx, sz] = [Math.cos(turn), Math.sin(turn)];
    const bend = this.rand(-0.12, 0.12) * long;
    const c = this.paint(this.pick(['#43542a', '#3a4b25', '#4c5c2d']));
    const at = (v: number) => [top[0] + bend * v * (1 - v) * 2, top[1] - v * long, top[2] + bend * v * v * 0.4];
    return this.part(2, () => {
      const [p, q] = [at(0), at(1)];
      const stem = [[p, -1], [p, 1], [q, 0]].map(([m, k]) => this.point((m as number[])[0] + sx * 0.022 * (k as number), (m as number[])[1], (m as number[])[2] + sz * 0.022 * (k as number), -sz, 0.2, sx, c, 0.6, MOSSY, 0, (m as number[])[1], 0));
      this.faces(stem[0], stem[2], stem[1]);
      // Small round leaves, left and right in turn.
      for (let i = 0; i < n; i++) {
        const v = (i + 0.4) / n;
        const m = at(v);
        const s = (i % 2 ? 1 : -1) * wide * (1.25 - v * 0.55) * this.rand(0.85, 1.2);
        const l = 0.8 + v * 0.45;
        const put = (a: number, b: number, up: number, k: number) => this.point(m[0] + sx * a * s - sz * up, m[1] + b * Math.abs(s), m[2] + sz * a * s + sx * up, -sz + sx * a * 0.4, -0.1, sx + sz * a * 0.4, c, l * k, MOSSY, m[0] + a * 0.1, m[1] + b * 0.1, m[2]);
        const [o, u, t, d] = [put(0, 0.1, 0, 0.7), put(0.85, 0.35, 0.02, 1), put(1.5, -0.75, 0.03, 1.2), put(0.45, -0.85, 0.02, 1)];
        this.faces(o, d, u, u, d, t);
      }
    });
  }

  /** A rope that hangs between two points. */
  rope(a: P3, b: P3, sag: number, r = 0.035, color = '#a08a5e'): this {
    const n = 7;
    return this.tube(Array.from({ length: n }, (_, i) => {
      const t = i / (n - 1);
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t] as P3;
    }), r, { color, sides: 5, steps: 9 });
  }

  /** A net between four corners, sagging in the middle. `f` gives a point on it. */
  net(f: (u: number, v: number) => P3, across: number, down: number, wide = 0.035, color = '#94835c'): this {
    return this.part(2, () => {
    const strand = (g: (t: number) => P3, n: number) => {
      for (const flat of [0, 1]) this.sheet((u, v) => {
        const p = g(v);
        const w = (u - 0.5) * wide;
        return flat ? [p[0], p[1], p[2] + w] : [p[0] + w, p[1] + w, p[2]];
      }, 1, n, { color });
    };
    for (let i = 0; i <= across; i++) strand((t) => f(Math.max(0, Math.min(1, (i + 0.35 * Math.sin(t * 9 + i)) / across)), t), down);
    for (let j = 0; j <= down; j++) strand((t) => f(t, Math.max(0, Math.min(1, (j + 0.35 * Math.sin(t * 8 + j * 2)) / down))), across);
    });
  }

  /** Stones laid in rows, filling a box. */
  stones(p: P3, s: P3, { turn = 0, color = '#746a60', size = 0.75, rough = 0.03, gap = 0.02, broken = 0, soft = false, rows = Math.max(1, Math.round(s[1] / (size * 0.62))) }: { rows?: number; soft?: boolean; turn?: number; color?: string; size?: number; rough?: number; gap?: number; broken?: number } = {}): this {
    // A wall that runs along z is a wall along x, turned.
    if (s[2] > s[0] * 1.3 && s[1] > size * 1.15) return this.stones(p, [s[2], s[1], s[0]], { turn: turn + Math.PI / 2, color, size, rough, gap, broken, soft });
    if (s[1] > size * 1.15 && s[2] < size * 2.4 && s[0] > size * 1.2) return this.fitted(p, s, turn, color, size, rough, gap);
    return this.at(p, turn, () => {
      const deep = Math.max(1, Math.round(s[2] / (size * 1.15)));
      const h = s[1] / rows;
      for (let j = 0; j < rows; j++) for (let k = 0; k < deep; k++) {
        const n = Math.max(1, Math.round(s[0] / size));
        // Every other row starts with half a stone.
        const odd = (j + k) % 2;
        const count = n + (odd && n > 1 ? 1 : 0);
        const cuts = [0];
        for (let i = 1; i < count; i++) cuts.push((i - (odd ? 0.5 : 0) + this.rand(-0.13, 0.13)) / n);
        cuts.push(1);
        const inner = k > 0 && k < deep - 1 && j < rows - 1;
        for (let i = 0; i < count; i++) {
          if (inner && i > 0 && i < count - 1) continue;
          if (broken && j === rows - 1 && this.chance(broken)) continue;
          const w = (cuts[i + 1] - cuts[i]) * s[0];
          const d = s[2] / deep;
          this.box([((cuts[i] + cuts[i + 1]) / 2 - 0.5) * s[0], (j + 0.5) * h - s[1] / 2, (k + 0.5) * d - s[2] / 2], [w - gap, h - gap, d - gap], { color, pattern: STONE, bevel: Math.min(0.11, h * 0.24), rough, vary: 0.16, soft, turn: [this.rand(-0.015, 0.015), this.rand(-0.03, 0.03), this.rand(-0.015, 0.015)] });
        }
      }
    });
  }

  /** A square pier: courses of all heights, some of one stone and some of two, none quite on top of the last. */
  pier(p: P3, s: P3, { turn = 0, color = '#746a60', gap = 0.008 }: { turn?: number; color?: string; gap?: number } = {}): this {
    return this.at([p[0], p[1] - s[1] / 2, p[2]], turn, () => {
      for (let y = 0, i = 0; y < s[1] - 0.05; i++) {
        const left = s[1] - y;
        const h = left < 0.95 ? left : Math.min(left - 0.35, this.rand(0.36, 0.86));
        const look: Chunk = { color, pattern: STONE, soft: true, rough: 0.045, vary: 0.17, bevel: Math.min(0.095, h * 0.17) };
        const [dx, dz, a] = [this.rand(-0.04, 0.04), this.rand(-0.04, 0.04), this.rand(-0.04, 0.04)];
        if (h > 0.7 || this.chance(0.2)) this.box([dx, y + h / 2, dz], [s[0] - gap + this.rand(-0.07, 0.03), h - gap, s[2] - gap + this.rand(-0.07, 0.03)], { ...look, turn: [0, a, this.rand(-0.012, 0.012)] });
        else {
          const cut = this.rand(0.34, 0.66);
          const side = i % 2;
          const w = s[side ? 2 : 0];
          for (const [from, to] of [[0, cut], [cut, 1]]) {
            const m = ((from + to) / 2 - 0.5) * w;
            const l = (to - from) * w - gap;
            const o = this.rand(-0.03, 0.03);
            this.box(side ? [o, y + h / 2, m] : [m, y + h / 2, o], side ? [s[0] - gap, h - gap, l] : [l, h - gap, s[2] - gap], { ...look, turn: [0, this.rand(-0.03, 0.03), 0] });
          }
        }
        y += h;
      }
    });
  }

  /** A wall of blocks of all sizes that fit together: the wall is cut in two again and again. */
  private fitted(p: P3, s: P3, turn: number, color: string, size: number, rough: number, gap: number): this {
    return this.at(p, turn, () => {
      const layers = s[2] > size * 1.35 ? 2 : 1;
      const d = s[2] / layers;
      const cut = (x0: number, x1: number, y0: number, y1: number, z: number) => {
        const [w, h] = [x1 - x0, y1 - y0];
        const big = this.rand(0.75, 1.35) * size;
        if (h > big * 1.02 && h > w * 0.62) {
          const y = y0 + h * (h < size * 1.7 ? this.rand(0.36, 0.64) : this.rand(0.3, 0.7));
          cut(x0, x1, y0, y, z);
          cut(x0, x1, y, y1, z);
        } else if (w > big * 1.55) {
          const x = x0 + w * (w < size * 2.4 ? this.rand(0.34, 0.66) : this.rand(0.28, 0.72));
          cut(x0, x, y0, y1, z);
          cut(x, x1, y0, y1, z);
        } else {
          const out = layers > 1 ? 0 : this.rand(-0.045, 0.045);
          this.box([(x0 + x1) / 2 - s[0] / 2, (y0 + y1) / 2 - s[1] / 2, z + out], [w - gap, h - gap, d - gap + this.rand(0, 0.05)], { color, pattern: STONE, bevel: Math.min(0.15, Math.min(w, h) * 0.2), rough: rough * 1.2, vary: 0.17, soft: true, turn: [0, this.rand(-0.02, 0.02), this.rand(-0.012, 0.012)] });
        }
      };
      for (let k = 0; k < layers; k++) cut(0, s[0], 0, s[1], (k + 0.5) * d - s[2] / 2);
    });
  }

  /** A ring of wedge stones over a gap: half as wide as `w`, `h` high, standing on `y`. */
  arch(p: P3, w: number, h: number, thick: number, deep: number, count: number, color = '#807469'): this {
    for (let i = 0; i < count; i++) {
      const [a0, a1] = [(i / count) * Math.PI, ((i + 1) / count) * Math.PI];
      const at = (a: number, r: number) => [-Math.cos(a) * (w + r), Math.sin(a) * (h + r)];
      const key = i === (count - 1) / 2;
      const t = thick * (key ? 1.3 : this.rand(0.94, 1.06));
      const [i0, i1, o0, o1] = [at(a0, 0), at(a1, 0), at(a0, t), at(a1, t)];
      const [ix, iy, ox, oy] = [(i0[0] + i1[0]) / 2, (i0[1] + i1[1]) / 2, (o0[0] + o1[0]) / 2, (o0[1] + o1[1]) / 2];
      const [low, top] = [Math.hypot(i1[0] - i0[0], i1[1] - i0[1]) + 0.02, Math.hypot(o1[0] - o0[0], o1[1] - o0[1]) + 0.035];
      this.box([p[0] + (ix + ox) / 2, p[1] + (iy + oy) / 2, p[2]], [low, Math.hypot(ox - ix, oy - iy), deep * (key ? 1.12 : this.rand(0.97, 1.04))], { turn: [0, 0, -Math.atan2(ox - ix, oy - iy)], wedge: top / low, color, pattern: STONE, bevel: 0.09, rough: 0.015, vary: 0.12, soft: true });
    }
    return this;
  }

  /** A flame behind glass, with a cap and a ring. `y` is where it hangs from. */
  lamp(p: P3, k = 1): this {
    return this.part(1, () => this.at(p, this.rand(0, 1), () => {
      this.lathe([0, -0.42, 0], [[0, 0], [0.13, 0], [0.14, 0.05], [0.1, 0.07], [0, 0.07]], 8, { color: '#2f2a26', pattern: 0.05 });
      this.lathe([0, -0.35, 0], [[0, 0], [0.085, 0.01], [0.1, 0.1], [0.08, 0.2], [0, 0.21]], 8, { color: '#ffb04e', pattern: GLOW });
      this.lathe([0, -0.15, 0], [[0.13, 0], [0.13, 0.03], [0.06, 0.1], [0.03, 0.13], [0, 0.13]], 8, { color: '#2f2a26', pattern: 0.05 });
      for (let i = 0; i < 4; i++) {
        const [x, z] = [Math.cos(i * 1.571) * 0.105, Math.sin(i * 1.571) * 0.105];
        this.beam([x, -0.37, z], [x, -0.13, z], 0.022, 0.022, { color: '#2f2a26', pattern: 0.05 });
      }
      this.tube([[0, -0.03, 0], [0, 0.02, 0]], 0.012, { color: '#2f2a26', pattern: 0.05, sides: 4 });
    }, k));
  }

  /** Adds a finished model made elsewhere. */
  add(g: THREE.BufferGeometry): this {
    const first = this.pos.length / 3;
    const { position: p, normal: n, color: c } = g.attributes;
    for (let i = 0; i < p.count; i++) {
      this.v.fromBufferAttribute(p, i).applyMatrix4(this.spot);
      this.n.fromBufferAttribute(n, i).transformDirection(this.spot);
      this.pos.push(this.v.x, this.v.y, this.v.z);
      this.nor.push(this.n.x, this.n.y, this.n.z);
      this.col.push(c.getX(i), c.getY(i), c.getZ(i), c.getW(i));
      this.rest.push(p.getX(i), p.getY(i), p.getZ(i));
    }
    if (g.index) for (const i of g.index.array) this.index.push(first + i);
    else for (let i = 0; i < p.count; i++) this.index.push(first + i);
    return this;
  }

  /** All of another one as well, moved and turned. */
  take(o: Clay, m: THREE.Matrix4): this {
    const first = this.pos.length / 3;
    for (let i = 0; i < o.pos.length; i += 3) {
      const [p, n] = [this.v.fromArray(o.pos, i).applyMatrix4(m), this.n.fromArray(o.nor, i).transformDirection(m)];
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(n.x, n.y, n.z);
    }
    for (const c of o.col) this.col.push(c);
    for (const r of o.rest) this.rest.push(r);
    o.lists.forEach((l, k) => { for (const i of l) this.lists[k].push(first + i); });
    return this;
  }

  get empty(): boolean {
    return !this.lists.some((l) => l.length);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 4));
    g.setAttribute('rest', new THREE.Float32BufferAttribute(this.rest, 3));
    // Copy the three detail levels straight into the final buffer. WebGL reserves index 65535.
    const [shadow, far, near] = this.lists;
    const count = shadow.length + far.length + near.length;
    const wide = this.pos.length > 65535 * 3 && this.lists.some((list) => list.some((i) => i >= 65535));
    const index = wide ? new Uint32Array(count) : new Uint16Array(count);
    index.set(shadow);
    index.set(far, shadow.length);
    index.set(near, shadow.length + far.length);
    g.setIndex(new THREE.BufferAttribute(index, 1));
    return g;
  }

  /** How much of the list of triangles throws shadows, and how much counts from further off. */
  get cuts(): [cast: number, far: number] {
    return [this.lists[0].length, this.lists[0].length + this.lists[1].length];
  }

  mesh(): THREE.Mesh {
    const mesh = new THREE.Mesh(this.geometry(), clayed);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.customDepthMaterial = shadowy;
    const [cast, far] = this.cuts;
    const { geometry: g } = mesh;
    g.computeBoundingSphere();
    // Fog hides the small things from 14 m on, and simpler triangles do for the rest (thrift.ts).
    slim(g, { far, cast });
    thrifty(mesh);
    return mesh;
  }
}
