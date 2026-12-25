/**
 * How well skin follows bones: stretch, limb length, and parts sinking into each other, for every body in every move.
 * `check` runs without a browser (tools/rig.mjs). In a browser (tools/rig.html) it draws set poses, with bones on top if asked.
 */
import * as THREE from 'three';
import { Person, bodiesReady, makeBody } from '../src/render/person';
import { Motion } from '../src/render/motion';
import type { Player } from '../src/sim/game';
import { MOVES, cast } from './reel';

type Move = (typeof MOVES)[string];
interface Inner { mesh: THREE.SkinnedMesh; weapon?: THREE.Mesh; rest: THREE.Vector3[]; hands: THREE.Vector3[]; size: number; f: { hand: number[]; shoulder: number[]; waist: number; neck: number } }
export const BODIES = ['0', '1', '2', '3', '4', '5', '6', '7', 'fisherman', 'clown', 'hermit'];
const KILLERS = BODIES.slice(8);
const DT = 1 / 60;
const { min, max, hypot, abs } = Math;

const still = (ps: Player[]) => { for (const p of ps) { p.vx = p.vz = p.speed = 0; } };
const lit = ([p]: Player[]) => { p.lantern = true; };
/** Poses of the menu, the room and the results, and the killers' trick and catch. */
const MORE: Record<string, Move> = {
  'lamp-idle': { who: ['0'], secs: 9, step: still, setup: lit },
  'lamp-walk': { who: ['0'], secs: 3, step: MOVES.walk.step, setup: lit },
  'lamp-run': { who: ['0'], secs: 3, step: MOVES.run.step, setup: lit },
  'lamp-jump': { who: ['0'], secs: 2.4, step: MOVES.jump.step, setup: lit },
  'lamp-punch': { who: ['0'], secs: 2, step: MOVES.punch.step, setup: lit },
  'menu-warm': { who: ['0'], secs: 4, step: still, setup: ([p]) => { p.hold = 1; } },
  'menu-warm-lamp': { who: ['0'], secs: 4, step: still, setup: ([p]) => { p.hold = 1; p.lantern = true; } },
  'menu-talk': { who: ['0'], secs: 4, step: still, setup: lit, mood: () => ({ scared: 0, act: 'talk' }) },
  'room-cheer-lamp': { who: ['0'], secs: 4, step: still, setup: lit, mood: () => ({ scared: 0, act: 'win' }) },
  'room-lose-lamp': { who: ['0'], secs: 4, step: still, setup: lit, mood: () => ({ scared: 0, act: 'lose' }) },
  'room-afraid-lamp': { who: ['0'], secs: 4, step: still, setup: lit, mood: () => ({ scared: 0.6, look: { x: 2, y: 0, z: 2 } }) },
  snared: { who: ['0'], secs: 3, step: still, setup: ([p]) => { (p as unknown as { snared: number }).snared = 3; } },
};
const CATCH: Record<string, Move> = {
  'killer-idle': MOVES.idle, 'killer-walk': { ...MOVES.idle, secs: 4, step: MOVES['clown-walk'].step }, 'killer-run': { ...MOVES.idle, secs: 4, step: MOVES['clown-run'].step },
  'killer-swing': MOVES['clown-swing'], 'killer-swing-run': MOVES['clown-swing-run'], 'killer-stunned': MOVES['clown-stunned'], 'killer-hit': MOVES['clown-hit'],
  'killer-knocked': MOVES['killer-knocked'], 'killer-hunt': MOVES['killer-hunt'], 'killer-win': MOVES['killer-win'], 'killer-lose': MOVES['killer-lose'],
  'killer-jump': MOVES.jump, 'killer-fall': MOVES.fall, 'killer-climb': MOVES.climb, 'killer-swim': MOVES.swim,
  'killer-grab': { who: ['clown', '4'], secs: 3, setup: ([a, b]) => { a.grip = 1001; b.heldBy = 0; b.z = 1.4; }, step: still },
  'killer-lift': { ...MOVES.carried, who: ['clown', '5'] },
  'killer-cast': { who: ['fisherman'], secs: 2.6, step: ([p], t, dt) => { if (t >= 1 && t - dt < 1) p.windup = 0.55; const was = p.windup; p.windup = max(0, p.windup - dt); if (was > 0 && p.windup <= 0) p.swings++; } },
};
/** Every move one body makes, and which of the people in it that body is. */
function movesOf(key: string): [string, Move][] {
  const killer = KILLERS.includes(key);
  const all: [string, Move][] = killer ? Object.entries(CATCH) : [...Object.entries(MOVES).filter(([n, m]) => !n.startsWith('fp-') && !m.who.some((w) => KILLERS.includes(w))), ...Object.entries(MORE)];
  return all.map(([n, m]) => [n, { ...m, who: m.who.map((w, i) => (i === (n === 'held' ? 1 : 0) ? key : w)) }]);
}

/** Runs a move and calls back after every frame that counts. */
function play(key: string, move: Move, every: number, seen: (person: Person, t: number) => void): void {
  const people = cast(move);
  const ps = people.map((a) => a.p);
  const me = Math.max(0, move.who.indexOf(key));
  for (let n = 0; n * DT < move.secs; n++) {
    const t = n * DT;
    move.step(ps, t, DT);
    people.forEach(({ p, person }, i) => person.update(p, DT, t, move.mood?.(i, t, ps)));
    if (t > 0.35 && n % every === 0 && people[me].person.root.visible) seen(people[me].person, t);
  }
}

// --- Measuring ------------------------------------------------------------------------------------------------

/** Extra bones and the two they stand between (see src/render/weights.ts). The loose ones hang from one. */
const PARENTS = [[0, 0], [2, 2], [1, 1], ...[[1, 3], [1, 4], [3, 5], [4, 6], [0, 7], [0, 8], [7, 9], [8, 10]]];

/** The outline of a part, measured on the resting mesh: how far out the surface is, by height and direction. */
class Hull {
  private far: Float32Array;
  constructor(private from: THREE.Vector3, private to: THREE.Vector3, points: THREE.Vector3[], private rows = 12, private ball = false) {
    this.far = new Float32Array(rows * 24);
    // The surface, not the odd strap, brim or pocket that stands out of it.
    const seen: number[][] = Array.from({ length: rows * 24 }, () => []);
    for (const p of points) { const c = this.cell(p); if (c) seen[c.at].push(c.r); }
    seen.forEach((l, i) => { if (l.length) this.far[i] = l.sort((a, b) => a - b)[Math.floor(l.length * 0.7)]; });
    // A direction nobody looked in takes the nearest it knows.
    for (let r = 0; r < rows; r++) for (let i = 0; i < 24; i++) if (!this.far[r * 24 + i]) this.far[r * 24 + i] = min(...[1, 2, 3].flatMap((d) => [this.far[r * 24 + ((i + d) % 24)], this.far[r * 24 + ((i + 24 - d) % 24)]]).filter((v) => v > 0), 9) % 9;
  }
  private cell(p: THREE.Vector3): { at: number; r: number } | undefined {
    const d = p.clone().sub(this.from);
    let v: number; let r: number; let turn: number;
    if (this.ball) {
      r = d.length();
      v = (d.y / (r || 1) + 1) / 2;
      turn = Math.atan2(d.x, d.z);
    } else {
      const way = this.to.clone().sub(this.from);
      const long = way.length();
      way.divideScalar(long);
      const y = d.dot(way);
      v = y / long;
      d.addScaledVector(way, -y);
      r = d.length();
      turn = Math.atan2(d.x, d.z);
    }
    if (v < 0 || v > 1) return undefined;
    return { at: min(this.rows - 1, Math.floor(v * this.rows)) * 24 + Math.floor((turn / (Math.PI * 2) + 1) * 24 + 0.5) % 24, r };
  }
  /** How deep inside a point is, in metres. */
  deep(p: THREE.Vector3): number { const c = this.cell(p); return c && this.far[c.at] ? this.far[c.at] - c.r : -1; }
}

interface Line { name: string; stretch: number; worst: number; many: number; limb: number; where: string; sunk: number; sunkIn: string; held: number; heldIn: string; at: number; folds: number; foldAt: string }

class Gauge {
  private skin: THREE.SkinnedMesh;
  private pos: Float32Array;
  private index: ArrayLike<number>;
  private si: ArrayLike<number>;
  private sw: ArrayLike<number>;
  private main: Uint8Array;
  private out: Float32Array;
  private tris: number[] = [];
  private edges: number[] = [];
  /** Neighbouring triangles on arms, legs and round the joints, that lie nearly flat at rest. */
  private pairs: number[] = [];
  private hulls: { name: string; bone: number; hull: Hull }[] = [];
  private arms: { v: number; rest: number[] }[] = [];
  private shins: { v: number; rest: number[] }[] = [];
  private tool: { p: THREE.Vector3 }[] = [];
  private size: number;
  /** A bag on the back is no part of the trunk. */
  private bag = new Set<number>();
  constructor(person: Person) {
    const inner = person as unknown as Inner;
    this.size = inner.size;
    this.skin = inner.mesh;
    const g = this.skin.geometry;
    this.pos = g.getAttribute('position').array as Float32Array;
    this.si = g.getAttribute('skinIndex').array;
    this.sw = g.getAttribute('skinWeight').array;
    this.index = whole(g);
    const n = this.pos.length / 3;
    this.out = new Float32Array(n * 3);
    this.main = new Uint8Array(n);
    for (let v = 0; v < n; v++) {
      const sum = new Float32Array(13);
      for (let k = 0; k < 4; k++) {
        const b = this.si[v * 4 + k];
        const w = this.sw[v * 4 + k];
        if (b < 13) sum[b] += w; else for (const q of PARENTS[b - 13] ?? [2]) sum[q] += w / 2;
      }
      this.main[v] = sum.indexOf(max(...sum));
      if ([0, 1, 2, 3].some((k) => this.si[v * 4 + k] === 15 && this.sw[v * 4 + k] > 0.4)) this.bag.add(v);
    }
    for (let i = 0; i < this.index.length; i += 3) {
      const t = [this.index[i], this.index[i + 1], this.index[i + 2]];
      const e = [0, 1, 2].map((k) => this.gap(this.pos, t[k], t[(k + 1) % 3]));
      this.tris.push(...t);
      this.edges.push(...e);
    }
    const share = new Map<string, number>();
    const spot = (v: number) => `${Math.round(this.pos[v * 3] * 5000)},${Math.round(this.pos[v * 3 + 1] * 5000)},${Math.round(this.pos[v * 3 + 2] * 5000)}`;
    for (let i = 0; i < this.tris.length; i += 3) for (let k = 0; k < 3; k++) {
      const [a, b] = [spot(this.tris[i + k]), spot(this.tris[i + ((k + 1) % 3)])];
      const j = share.get(`${b}|${a}`);
      if (j === undefined) share.set(`${a}|${b}`, i);
      else if (this.lean(this.pos, i, j) > 0.7 && [i, j].every((t) => max(...[0, 1, 2].map((e) => this.edges[t + e])) > 0.008)) this.pairs.push(i, j);
    }
    // What the parts look like at rest, for finding out what sinks into what.
    const R = inner.rest;
    const at = (v: number) => new THREE.Vector3(this.pos[v * 3], this.pos[v * 3 + 1], this.pos[v * 3 + 2]);
    const of = (...bones: number[]) => { const l: THREE.Vector3[] = []; for (let v = 0; v < n; v++) if (bones.includes(this.main[v]) && !this.bag.has(v)) l.push(at(v)); return l; };
    const spine = (y0: number, y1: number, bone: number, name: string) => this.hulls.push({ name, bone, hull: new Hull(new THREE.Vector3(0, y0, 0), new THREE.Vector3(0, y1, 0), of(0, 1), 10) });
    const { f } = inner;
    spine(f.waist, f.shoulder[1] - 0.05, 1, 'chest');
    spine(R[7].y, f.waist, 0, 'hips');
    this.hulls.push({ name: 'head', bone: 2, hull: new Hull(new THREE.Vector3(0, f.neck + 0.2, 0), new THREE.Vector3(0, 9, 0), of(2), 14, true) });
    for (const s of [0, 1]) {
      this.hulls.push({ name: `thigh${s}`, bone: 7 + s, hull: new Hull(R[7 + s], R[9 + s], of(7 + s)) });
      this.hulls.push({ name: `shin${s}`, bone: 9 + s, hull: new Hull(R[9 + s], R[11 + s], of(9 + s)) });
    }
    for (let v = 0; v < n; v += 3) {
      const m = this.main[v];
      if (m !== 5 && m !== 6 && m !== 9 && m !== 10) continue;
      const rest = this.hulls.map((h) => max(0, h.hull.deep(at(v))));
      if (m < 7) this.arms.push({ v, rest }); else this.shins.push({ v, rest });
    }
    if (inner.weapon) {
      const p = inner.weapon.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i += 4) {
        const q = new THREE.Vector3().fromBufferAttribute(p, i);
        // The fist itself is round the handle.
        if (hypot(q.x, q.y, q.z) > 0.13) this.tool.push({ p: q });
      }
    } else for (let i = 0; i < 24; i++) this.tool.push({ p: new THREE.Vector3(Math.sin(i * 0.785) * 0.075, -0.1 - Math.floor(i / 8) * 0.11, Math.cos(i * 0.785) * 0.075) });
  }
  private normal(a: Float32Array, i: number): number[] {
    const [p, q, r] = [this.tris[i] * 3, this.tris[i + 1] * 3, this.tris[i + 2] * 3];
    const [ux, uy, uz, vx, vy, vz] = [a[q] - a[p], a[q + 1] - a[p + 1], a[q + 2] - a[p + 2], a[r] - a[p], a[r + 1] - a[p + 1], a[r + 2] - a[p + 2]];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = hypot(...n) || 1;
    return [n[0] / l, n[1] / l, n[2] / l];
  }
  /** 1 when two triangles lie flat, -1 when one is folded onto the other. */
  private lean(a: Float32Array, i: number, j: number): number {
    const [p, q] = [this.normal(a, i), this.normal(a, j)];
    return p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  }
  private gap(a: Float32Array, i: number, j: number): number { return hypot(a[i * 3] - a[j * 3], a[i * 3 + 1] - a[j * 3 + 1], a[i * 3 + 2] - a[j * 3 + 2]); }

  measure(name: string, move: Move, key: string, hist: Float64Array): Line {
    const { pos, out, si, sw, tris, edges, main } = this;
    const line: Line = { name, stretch: 0, worst: 0, many: 0, limb: 0, where: '', sunk: 0, sunkIn: '', held: 0, heldIn: '', at: 0, folds: 0, foldAt: '' };
    const own = new Float64Array(200);
    const bad = new Set<number>();
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    play(key, move, 4, (person, t) => {
      const inner = person as unknown as Inner;
      const { bones, boneInverses } = inner.mesh.skeleton;
      const mats = bones.map((b, i) => new THREE.Matrix4().compose(b.position, b.quaternion, b.scale).multiply(boneInverses[i]).elements);
      for (let v = 0; v < main.length; v++) {
        const [x, y, z] = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
        let ox = 0; let oy = 0; let oz = 0;
        for (let k = 0; k < 4; k++) {
          const w = sw[v * 4 + k];
          if (!w) continue;
          const e = mats[si[v * 4 + k]];
          ox += w * (e[0] * x + e[4] * y + e[8] * z + e[12]);
          oy += w * (e[1] * x + e[5] * y + e[9] * z + e[13]);
          oz += w * (e[2] * x + e[6] * y + e[10] * z + e[14]);
        }
        out[v * 3] = ox; out[v * 3 + 1] = oy; out[v * 3 + 2] = oz;
      }
      for (let i = 0; i < tris.length; i += 3) {
        let r = 0; let long = 0;
        for (let k = 0; k < 3; k++) {
          const l = this.gap(out, tris[i + k], tris[i + ((k + 1) % 3)]);
          r = max(r, l / max(edges[i + k], 0.004));
          long = max(long, l);
        }
        const bin = min(199, Math.floor(r * 50));
        own[bin]++;
        hist[bin]++;
        // Slivers shorter than this cannot be seen.
        if (long < 0.015) continue;
        if (r > 1.8) bad.add(i);
        if (r > line.worst) {
          line.worst = r;
          const v = tris[i];
          line.where = `${BONE[main[v]]}/${BONE[main[tris[i + 1]]]} y${pos[v * 3 + 1].toFixed(2)} x${pos[v * 3].toFixed(2)} z${pos[v * 3 + 2].toFixed(2)}`;
          line.at = t;
        }
      }
      let folds = 0; let first = -1;
      for (let i = 0; i < this.pairs.length; i += 2) if (this.lean(out, this.pairs[i], this.pairs[i + 1]) < -0.25) { folds++; if (first < 0) first = tris[this.pairs[i]]; }
      if (folds > line.folds) { line.folds = folds; line.foldAt = `${BONE[main[first]]} y${pos[first * 3 + 1].toFixed(2)} x${pos[first * 3].toFixed(2)} z${pos[first * 3 + 2].toFixed(2)} @${t.toFixed(2)}`; }
      // Limbs, from joint to joint as the skin sees them.
      const joint = (bone: number, rest: THREE.Vector3) => p.copy(rest).applyMatrix4(m.fromArray(mats[bone])).clone();
      const R = inner.rest;
      const h = inner.f.hand;
      for (const s of [0, 1]) for (const [b, end] of [[3, R[5 + s]], [5, new THREE.Vector3(s ? -h[0] : h[0], h[1], h[2])], [7, R[9 + s]], [9, R[11 + s]]] as [number, THREE.Vector3][]) {
        const now = joint(b + s, R[b + s]).distanceTo(joint(b + s, end));
        line.limb = max(line.limb, abs(now / R[b + s].distanceTo(end) - 1));
      }
      // What is inside what.
      const back = this.hulls.map((q) => new THREE.Matrix4().fromArray(mats[q.bone]).invert());
      const probe = (list: typeof this.arms, bones: (own: number) => number[]) => {
        for (const { v, rest } of list) for (const k of bones(main[v])) {
          const d = this.hulls[k].hull.deep(p.set(out[v * 3], out[v * 3 + 1], out[v * 3 + 2]).applyMatrix4(back[k])) - rest[k];
          if (d * this.size > line.sunk) { line.sunk = d * this.size; line.sunkIn = `${BONE[main[v]]} in ${this.hulls[k].name} @${t.toFixed(2)}`; }
        }
      };
      probe(this.arms, () => [0, 1, 2, 3, 4, 5, 6]);
      probe(this.shins, (b) => (b === 9 ? [1, 5, 6] : [1, 3, 4]));
      // The thing in the hand.
      const w = inner.weapon;
      if (w ? w.visible : person.lampOut) for (const { p: q } of this.tool) {
        if (w) p.copy(q).applyQuaternion(w.quaternion).add(w.position);
        else p.copy(q).applyQuaternion(person.lampTurn).add(person.handAt).sub(person.root.position).applyQuaternion(person.root.quaternion.clone().invert());
        const c = p.clone();
        back.forEach((b, k) => {
          const d = this.hulls[k].hull.deep(p.copy(c).applyMatrix4(b)) * this.size;
          if (d > line.held) { line.held = d; line.heldIn = `${this.hulls[k].name} @${t.toFixed(2)}`; }
        });
      }
    });
    line.stretch = part(own, 0.95);
    line.many = bad.size;
    return line;
  }
}
const BONE = ['hips', 'chest', 'head', 'armL', 'armR', 'foreL', 'foreR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];
function part(hist: Float64Array, share: number): number {
  const all = hist.reduce((a, b) => a + b, 0);
  let n = 0;
  for (let i = 0; i < hist.length; i++) { n += hist[i]; if (n >= all * share) return (i + 1) / 50; }
  return 0;
}
/** The full mesh, without the coarser copies thrift.ts keeps behind it. */
function whole(g: THREE.BufferGeometry): ArrayLike<number> {
  const all = g.index!.array;
  const { start, count } = g.drawRange;
  const first = (g.userData as { cuts?: { from: number; count: number }[] }).cuts?.[0];
  return Array.from(all).slice(first?.from ?? start, first ? first.from + first.count : Number.isFinite(count) ? start + count : undefined);
}

export async function check(key: string, only: string[] = []): Promise<{ key: string; stretch: number; tris: number; lines: Line[] }> {
  Motion.ground = (_x, _z, y) => (y > 1.9 ? 2 : 0);
  const moves = movesOf(key).filter(([n]) => !only.length || only.includes(n));
  for (const k of new Set([key, ...moves.flatMap(([, m]) => m.who)])) makeBody(k);
  while (!bodiesReady()) await new Promise((done) => setTimeout(done, 30));
  const probe = cast({ who: [key], secs: 0, step: still })[0];
  probe.person.update(probe.p, DT, 0);
  const gauge = new Gauge(probe.person);
  const hist = new Float64Array(200);
  const lines = moves.map(([n, m]) => gauge.measure(n, m, key, hist));
  return { key, stretch: part(hist, 0.95), tris: probe.person.triangles, lines };
}

// --- Quick pictures without a graphics card ----------------------------------------------------------------------

/** Draws one moment from one side with nothing but a depth buffer: enough to judge a pose and its skin. */
class Plain {
  readonly rgb: Uint8Array;
  private deep: Float32Array;
  constructor(readonly w: number, readonly h: number) { this.rgb = new Uint8Array(w * h * 3).fill(205); this.deep = new Float32Array(w * h); }
  mesh(x0: number, w: number, h: number, y0: number, eye: THREE.Matrix4, zoom: number, points: Float32Array, color: ArrayLike<number> | undefined, wide: number, index: ArrayLike<number>, plain = [150, 110, 60]): void {
    const n = points.length / 3;
    const s = new Float32Array(n * 3);
    const p = new THREE.Vector3();
    for (let i = 0; i < n; i++) { p.fromArray(points, i * 3).applyMatrix4(eye); s[i * 3] = x0 + w / 2 + p.x * zoom; s[i * 3 + 1] = y0 + h / 2 - p.y * zoom; s[i * 3 + 2] = p.z + 100; }
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3];
      const [ax, ay, bx, by, cx, cy] = [s[a], s[a + 1], s[b], s[b + 1], s[c], s[c + 1]];
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (area >= 0) continue;
      const nz = -area; const [ux, uy, uz, vx, vy, vz] = [bx - ax, by - ay, (s[b + 2] - s[a + 2]) * zoom, cx - ax, cy - ay, (s[c + 2] - s[a + 2]) * zoom];
      const [nx, ny] = [-(uy * vz - uz * vy), uz * vx - ux * vz];
      const l = hypot(nx, ny, nz) || 1;
      const light = 0.42 + 0.75 * max(0, (nx * -0.45 + -ny * -0.6 * -1 + nz * 0.66) / l);
      for (let y = max(y0, Math.ceil(min(ay, by, cy))); y <= min(y0 + h - 1, max(ay, by, cy)); y++) for (let x = max(x0, Math.ceil(min(ax, bx, cx))); x <= min(x0 + w - 1, max(ax, bx, cx)); x++) {
        const u = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area;
        const v = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area;
        if (u < -0.001 || v < -0.001 || u + v > 1.001) continue;
        const z = u * s[a + 2] + v * s[b + 2] + (1 - u - v) * s[c + 2];
        const at = y * this.w + x;
        if (z <= this.deep[at]) continue;
        this.deep[at] = z;
        for (let k = 0; k < 3; k++) {
          const v0 = color ? (u * color[index[i] * wide + k] + v * color[index[i + 1] * wide + k] + (1 - u - v) * color[index[i + 2] * wide + k]) ** 0.4545 * 255 : plain[k];
          this.rgb[at * 3 + k] = min(255, v0 * light);
        }
      }
    }
  }
  dot(x: number, y: number, r: number, c: number[]): void {
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const [i, j] = [Math.round(x) + a, Math.round(y) + b]; if (i >= 0 && j >= 0 && i < this.w && j < this.h) this.rgb.set(c, (j * this.w + i) * 3); }
  }
}
/** `views` are turns round the body, `close` a joint to look at from near: arm, elbow, wrist, knee, hip. */
export async function sketch(key: string, shots: [string, number][], { bones = false, close = '', size = 300 } = {}): Promise<{ w: number; h: number; rgb: Uint8Array }> {
  Motion.ground = (_x, _z, y) => (y > 1.9 ? 2 : 0);
  const mine = new Map(movesOf(key));
  for (const [m] of shots) for (const w of mine.get(m)!.who) makeBody(w);
  makeBody(key);
  while (!bodiesReady()) await new Promise((done) => setTimeout(done, 30));
  const [W, H] = [size, close ? size : Math.round(size * 1.33)];
  const paper = new Plain(W * shots.length, H * 3);
  for (const [i, [name, at]] of shots.entries()) {
    const move = mine.get(name)!;
    const people = cast(move);
    const ps = people.map((a) => a.p);
    for (let n = 0; n * DT < at; n++) { move.step(ps, n * DT, DT); people.forEach(({ p, person }, k) => person.update(p, DT, n * DT, move.mood?.(k, n * DT, ps))); }
    const person = people[max(0, move.who.indexOf(key))].person;
    const inner = person as unknown as Inner;
    const g = inner.mesh.geometry;
    const from = g.getAttribute('position');
    const { bones: B } = inner.mesh.skeleton;
    inner.mesh.skeleton.update();
    const points = new Float32Array(from.count * 3);
    const v = new THREE.Vector3();
    for (let k = 0; k < from.count; k++) inner.mesh.getVertexPosition(k, v).applyMatrix4(inner.mesh.matrixWorld).toArray(points, k * 3);
    const joint = (b: number) => B[b].getWorldPosition(new THREE.Vector3());
    const yaw = Math.atan2(2 * (person.root.quaternion.y * person.root.quaternion.w), 1 - 2 * person.root.quaternion.y ** 2);
    const middle = close ? joint(({ arm: 4, armpit: 4, elbow: 6, wrist: 6, knee: 10, hip: 8 })[close] ?? 6) : joint(0).lerp(joint(2), 0.35);
    if (close === 'wrist') middle.lerp(new THREE.Vector3(-inner.f.hand[0], inner.f.hand[1], inner.f.hand[2]).sub(inner.rest[6]).applyMatrix4(B[6].matrixWorld), 0.6);
    for (const [row, way] of [0.05, 1.35, Math.PI].entries()) {
      const eye = new THREE.Matrix4().lookAt(new THREE.Vector3(Math.sin(yaw + way * (close ? -1 : 1)), 0.16, Math.cos(yaw + way * (close ? -1 : 1))), new THREE.Vector3(), new THREE.Vector3(0, 1, 0)).setPosition(0, 0, 0).transpose().multiply(new THREE.Matrix4().makeTranslation(-middle.x, -middle.y, -middle.z));
      const zoom = (close ? W / 0.55 : W / 1.5) / inner.size;
      const put = (o: THREE.Mesh, color?: ArrayLike<number>) => {
        const q = o.geometry.getAttribute('position');
        const l = new Float32Array(q.count * 3);
        for (let k = 0; k < q.count; k++) v.fromBufferAttribute(q, k).applyMatrix4(o.matrixWorld).toArray(l, k * 3);
        paper.mesh(i * W, W, H, row * H, eye, zoom, l, color, 4, o.geometry.index!.array);
      };
      paper.mesh(i * W, W, H, row * H, eye, zoom, points, g.getAttribute('color').array, 4, whole(g));
      if (inner.weapon?.visible) put(inner.weapon, inner.weapon.geometry.getAttribute('color').array);
      if (person.lampOut) {
        const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.24, 14).translate(0, -0.22, 0));
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.008, 6, 16).translate(0, -0.06, 0));
        for (const o of [lamp, ring]) { o.position.copy(person.handAt); o.quaternion.copy(person.lampTurn); o.updateMatrixWorld(); put(o); }
      }
      if (bones) for (const [a, b] of [[0, 1], [1, 2], [3, 5], [4, 6], [7, 9], [8, 10], [9, 11], [10, 12]]) for (let t = 0; t <= 1; t += 0.02) {
        v.copy(joint(a)).lerp(joint(b), t).applyMatrix4(eye);
        paper.dot(i * W + W / 2 + v.x * zoom, row * H + H / 2 - v.y * zoom, t === 0 || t > 0.99 ? 4 : 1, t === 0 || t > 0.99 ? [0, 200, 60] : [255, 30, 30]);
      }
    }
  }
  return { w: paper.w, h: paper.h, rgb: paper.rgb };
}
export const posesOf = (key: string): [string, number][] => { const mine = new Set(movesOf(key).map(([n]) => n)); return POSES.filter(([, m]) => mine.has(m)).slice(0, 8).map(([, m, t]) => [m, t]); };

// --- Pictures -------------------------------------------------------------------------------------------------

/** The hardest moments: a move, and how far into it. */
const POSES: [string, string, number][] = [
  ['stand', 'lamp-idle', 4], ['run', 'lamp-run', 2.02], ['reach up', 'climb', 1.08], ['fly', 'dive', 1.42], ['hit', 'punch', 1.08], ['carry', 'carry-still', 3], ['kneel', 'menu-warm', 2.2], ['cheer', 'win', 2.1],
  ['crawl', 'down-crawl', 4.6], ['fall', 'fall', 1.1], ['scared', 'room-afraid-lamp', 3], ['idle', 'idle', 5],
  ['stand', 'killer-idle', 4], ['run', 'killer-run', 2.4], ['wind up', 'killer-swing', 1.24], ['hit', 'killer-swing', 1.42], ['reach up', 'killer-climb', 1.08], ['win', 'killer-win', 3], ['lift', 'killer-lift', 2], ['stunned', 'killer-stunned', 2],
];
export async function page(): Promise<void> {
  const { studio } = await import('./studio');
  const { makeItem, makeLantern, thingsReady } = await import('../src/render/models');
  await thingsReady;
  Motion.ground = (_x, _z, y) => (y > 1.9 ? 2 : 0);
  const canvas = document.querySelector('canvas')!;
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  const [W, H] = [300, 400];
  r.setSize(W, H, false);
  const scene = new THREE.Scene();
  const shoot = studio(r, scene);
  const wires = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#ff2020', depthTest: false, transparent: true }));
  const dots = new THREE.Points(wires.geometry, new THREE.PointsMaterial({ color: '#00ff60', size: 7, sizeAttenuation: false, depthTest: false, transparent: true }));
  wires.renderOrder = dots.renderOrder = 99;
  wires.frustumCulled = dots.frustumCulled = false;
  scene.add(wires, dots);
  const lamp = makeLantern();
  const box = makeItem('fuel can');
  scene.add(lamp, box);

  const draw = async (key: string, bones: boolean, only: string[]): Promise<string> => {
    const mine = new Map(movesOf(key));
    let poses = POSES.filter(([label, m]) => mine.has(m) && (!only.length || only.includes(label)));
    if (!only.length) poses = poses.slice(0, 8);
    // Or any moment of any move, such as `swim@2.4`.
    if (only.some((o) => o.includes('@'))) poses = only.map((o): [string, string, number] => [o.split('@')[0], o.split('@')[0], Number(o.split('@')[1])]).filter(([, m]) => mine.has(m));
    makeBody(key);
    for (const [, m] of poses) for (const w of mine.get(m)!.who) makeBody(w);
    while (!bodiesReady()) await new Promise((done) => setTimeout(done, 30));
    const sheet = document.createElement('canvas');
    sheet.width = W * poses.length;
    sheet.height = H * 3;
    const c = sheet.getContext('2d')!;
    const cam = new THREE.PerspectiveCamera(16, W / H, 0.1, 200);
    for (const [i, [label, name, at]] of poses.entries()) {
      const move = mine.get(name)!;
      const people = cast(move);
      const ps = people.map((a) => a.p);
      const me = max(0, move.who.indexOf(key));
      for (let n = 0; n * DT < at; n++) {
        move.step(ps, n * DT, DT);
        people.forEach(({ p, person }, k) => person.update(p, DT, n * DT, move.mood?.(k, n * DT, ps)));
      }
      const { p, person } = people[me];
      scene.add(...people.map((a) => a.person.root));
      lamp.visible = person.lampOut;
      lamp.position.copy(person.handAt);
      lamp.quaternion.copy(person.lampTurn);
      box.visible = p.carry >= 0;
      if (box.visible) person.hold(box, p.yaw, 'fuel can');
      const inner = person as unknown as Inner;
      const B = inner.mesh.skeleton.bones;
      wires.visible = dots.visible = bones;
      if (bones) {
        const pts: THREE.Vector3[] = [];
        const joint = (b: number) => B[b].getWorldPosition(new THREE.Vector3());
        const [, h] = [0, inner.f.hand];
        const end = (s: number) => new THREE.Vector3(s ? -h[0] : h[0], h[1], h[2]).sub(inner.rest[5 + s]).applyMatrix4(B[5 + s].matrixWorld);
        for (const [a, b] of [[0, 1], [1, 2], [1, 3], [1, 4], [3, 5], [4, 6], [0, 7], [0, 8], [7, 9], [8, 10], [9, 11], [10, 12]]) pts.push(joint(a), joint(b));
        pts.push(joint(5), end(0), joint(6), end(1));
        wires.geometry.setFromPoints(pts);
      }
      const big = inner.size;
      const middle = new THREE.Vector3(p.x, person.root.position.y + (p.pose === 1 || p.pose === 2 ? 0.7 : 0.95) * big, p.z);
      for (const [row, way] of [0.0, 1.35, Math.PI].entries()) {
        const away = 8.6 * big;
        cam.position.set(middle.x + Math.sin(p.yaw + way) * away, middle.y + 0.5 * big, middle.z + Math.cos(p.yaw + way) * away);
        cam.lookAt(middle);
        shoot(cam);
        c.drawImage(canvas, i * W, row * H);
      }
      c.fillStyle = '#222';
      c.font = '20px sans-serif';
      c.fillText(label, i * W + 10, 26);
      scene.remove(...people.map((a) => a.person.root));
    }
    return sheet.toDataURL('image/jpeg', 0.92);
  };
  Object.assign(window, { draw });
  document.body.dataset.ready = '1';
}
