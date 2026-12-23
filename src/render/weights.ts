/**
 * Which bones move which skin. tools/people.mjs runs it on every finished body and saves the answer with the shape.
 *
 * Whether a point is arm, leg or trunk is decided first, hard. Then that answer is spread along the surface, over a
 * hand's width at shoulders and hips, so no two neighbours follow very different bones. Layers of cloth are joined to
 * what lies under them before that, so a sleeve gets the same answer as the arm in it.
 * Joints have a bone of their own that turns half as far as the limb, which keeps elbows and knees round.
 */
import type { Mould } from './mould';
import { proportion, type Frame, type Outfit } from './outfits';
import type { V } from './sculpt';

const { abs, exp, hypot, max, min, round } = Math;
const [HIPS, CHEST, HEAD, ARM, FORE, THIGH, SHIN, FOOT] = [0, 1, 2, 3, 5, 7, 9, 11];
/** Extra bones: cloth below the waist, hair with hats and beards, packs. */
export const [SKIRT, HAIR, PACK] = [13, 14, 15];
/** Shoulders, elbows, hips and knees, left then right: each turns half as far as the bone below it. */
export const HALF = 16;
export const ALL_BONES = 24;
/** What each of them stands between. */
export const BETWEEN: [number, number][] = [[CHEST, ARM], [CHEST, ARM + 1], [ARM, FORE], [ARM + 1, FORE + 1], [HIPS, THIGH], [HIPS, THIGH + 1], [THIGH, SHIN], [THIGH + 1, SHIN + 1]];

const clamp = (v: number, lo = 0, hi = 1) => max(lo, min(hi, v));
const step = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/** The joints of the finished figure. */
export function finished(o: Outfit): Frame {
  const at = (v: V) => proportion(o, v, false);
  const { frame: f } = o;
  return {
    hip: at(f.hip), knee: at(f.knee), ankle: at(f.ankle), shoulder: at(f.shoulder), elbow: at(f.elbow), hand: at(f.hand),
    waist: at([0, f.waist, 0])[1], neck: at([0, f.neck, 0])[1],
  };
}

/** Points that lie in one place count as one. */
interface Net { of: Int32Array; at: number[][]; normal: number[][]; next: number[][]; far: number[][]; area: Float64Array; part: Int32Array; parts: number }

function net(m: Mould): Net {
  const n = m.position.length / 3;
  const of = new Int32Array(n);
  const known = new Map<string, number>();
  const at: number[][] = [];
  const normal: number[][] = [];
  for (let i = 0; i < n; i++) {
    const p = [m.position[i * 3], m.position[i * 3 + 1], m.position[i * 3 + 2]];
    const key = p.map((v) => round(v * 5000)).join();
    let j = known.get(key);
    if (j === undefined) {
      known.set(key, (j = at.length));
      at.push(p);
      normal.push([m.normal[i * 3], m.normal[i * 3 + 1], m.normal[i * 3 + 2]]);
    }
    of[i] = j;
  }
  const links = at.map(() => new Map<number, number>());
  const area = new Float64Array(at.length).fill(1e-7);
  const gap = (a: number, b: number) => hypot(at[a][0] - at[b][0], at[a][1] - at[b][1], at[a][2] - at[b][2]);
  const link = (a: number, b: number, l: number) => { links[a].set(b, l); links[b].set(a, l); };
  for (let i = 0; i < m.index.length; i += 3) {
    const [a, b, c] = [of[m.index[i]], of[m.index[i + 1]], of[m.index[i + 2]]];
    if (a === b || b === c || a === c) continue;
    const [x, y, z] = [gap(a, b), gap(b, c), gap(c, a)];
    link(a, b, x); link(b, c, y); link(c, a, z);
    const s = (x + y + z) / 2;
    const big = Math.sqrt(max(0, s * (s - x) * (s - y) * (s - z))) / 3;
    for (const v of [a, b, c]) area[v] += big;
  }
  // Which pieces hang together by themselves.
  const part = new Int32Array(at.length).fill(-1);
  let parts = 0;
  for (let i = 0; i < at.length; i++) {
    if (part[i] >= 0) continue;
    const todo = [i];
    part[i] = parts;
    for (let v = todo.pop(); v !== undefined; v = todo.pop()) for (const w of links[v].keys()) if (part[w] < 0) { part[w] = parts; todo.push(w); }
    parts++;
  }
  // Cloth is joined to what it lies on: other pieces close by that face the same way.
  const cell = 0.03;
  const grid = new Map<string, number[]>();
  const box = (p: number[]) => p.map((v) => Math.floor(v / cell));
  at.forEach((p, i) => { const k = box(p).join(); const l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); });
  at.forEach((p, i) => {
    const best = new Map<number, [number, number]>();
    const [x, y, z] = box(p);
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const j of grid.get(`${x + a},${y + b},${z + c}`) ?? []) {
      if (part[j] === part[i]) continue;
      const d = gap(i, j);
      if (d > 0.028 || normal[i][0] * normal[j][0] + normal[i][1] * normal[j][1] + normal[i][2] * normal[j][2] < 0.45) continue;
      const had = best.get(part[j]);
      if (!had || d < had[1]) best.set(part[j], [j, d]);
    }
    for (const [j, d] of best.values()) link(i, j, d);
  });
  return { of, at, normal, next: links.map((l) => [...l.keys()]), far: links.map((l) => [...l.values()]), area, part, parts };
}

interface Coarse extends Net { group: Int32Array }
/** Points closer together than a centimetre, taken as one: spreading over a hand's width needs no more. */
function coarse(g: Net, size: number): Coarse {
  const n = g.at.length;
  const group = new Int32Array(n).fill(-1);
  const seeds: number[] = [];
  for (let i = 0; i < n; i++) {
    if (group[i] >= 0) continue;
    const id = seeds.length;
    seeds.push(i);
    group[i] = id;
    const todo = [i];
    for (let v = todo.pop(); v !== undefined; v = todo.pop()) for (const w of g.next[v]) {
      if (group[w] >= 0 || g.part[w] !== g.part[i] || hypot(...sub(g.at[w], g.at[i])) > size) continue;
      group[w] = id;
      todo.push(w);
    }
  }
  const links = seeds.map(() => new Map<number, number>());
  const area = new Float64Array(seeds.length);
  for (let i = 0; i < n; i++) {
    area[group[i]] += g.area[i];
    for (const j of g.next[i]) {
      const [a, b] = [group[i], group[j]];
      if (a !== b && !links[a].has(b)) { const d = hypot(...sub(g.at[seeds[a]], g.at[seeds[b]])); links[a].set(b, d); links[b].set(a, d); }
    }
  }
  return { ...g, at: seeds.map((i) => g.at[i]), normal: [], next: links.map((l) => [...l.keys()]), far: links.map((l) => [...l.values()]), area, part: g.part, parts: g.parts, group };
}
/** The same for all points, worked out on the few. */
function spreadAll(g: Net, c: Coarse, value: Float64Array, wide: number, frozen: Uint8Array): Float64Array {
  const few = new Float64Array(c.at.length);
  const cold = new Uint8Array(c.at.length);
  value.forEach((v, i) => { few[c.group[i]] += (v * g.area[i]) / c.area[c.group[i]]; cold[c.group[i]] |= frozen[i]; });
  const wideOnes = spread(c, few, wide, (i) => !cold[i]);
  return value.map((v, i) => {
    if (frozen[i]) return v;
    const mine = c.group[i];
    let sum = 0; let all = 0;
    for (const j of [mine, ...c.next[mine]]) {
      const w = exp(-((hypot(...sub(g.at[i], c.at[j])) / 0.011) ** 2)) + 1e-9;
      sum += w * wideOnes[j];
      all += w;
    }
    return sum / all;
  });
}

/** Spreads values along the surface: every point takes the average of what lies within reach. */
function spread(g: Net, value: Float64Array, wide: number, where: (i: number) => boolean): Float64Array {
  const out = Float64Array.from(value);
  const n = g.at.length;
  const dist = new Float64Array(n).fill(Infinity);
  const reach = wide * 2;
  // Far from any border there is nothing to spread.
  const near = new Uint8Array(n);
  const border: number[] = [];
  for (let i = 0; i < n; i++) if (g.next[i].some((j) => abs(value[j] - value[i]) > 1e-6)) border.push(i);
  const seen: number[] = [];
  const walk = (from: number[], most: number) => {
    // Shortest ways first, with a row of buckets.
    const size = most / 48;
    const rows: number[][] = Array.from({ length: 50 }, () => []);
    for (const i of from) { dist[i] = 0; rows[0].push(i); seen.push(i); }
    for (let r = 0; r < 50; r++) for (let k = 0; k < rows[r].length; k++) {
      const v = rows[r][k];
      if (Math.floor(dist[v] / size) !== r) continue;
      const [to, far] = [g.next[v], g.far[v]];
      for (let e = 0; e < to.length; e++) {
        const d = dist[v] + far[e];
        if (d >= most || d >= dist[to[e]] - 1e-9) continue;
        if (dist[to[e]] === Infinity) seen.push(to[e]);
        dist[to[e]] = d;
        rows[Math.floor(d / size)].push(to[e]);
      }
    }
  };
  const clear = () => { for (const v of seen) dist[v] = Infinity; seen.length = 0; };
  walk(border, reach);
  for (const v of seen) near[v] = 1;
  clear();
  for (let i = 0; i < n; i++) {
    if (!near[i] || !where(i)) continue;
    walk([i], reach);
    let sum = 0;
    let all = 0;
    for (const v of seen) {
      const w = g.area[v] * exp(-((dist[v] / wide) ** 2) * 1.4);
      sum += w * value[v];
      all += w;
    }
    out[i] = sum / all;
    clear();
  }
  return out;
}

const sub = (a: readonly number[], b: readonly number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: number[]) => { const l = hypot(...a) || 1; return a.map((v) => v / l); };
/** Which side of a joint a point is on, in metres along the limb. */
const past = (p: number[], joint: readonly number[], before: readonly number[], after: readonly number[]) =>
  dot(sub(p, joint), unit(unit(sub(joint, before)).map((v, i) => v + unit(sub(after, joint))[i])));

/**
 * Long thin triangles cannot bend: round elbows and knees, shoulders and hips, edges are cut until they can. New points
 * lie on the same curve as the old ones.
 */
function refine(m: Mould, f: Frame): void {
  const fields = [m.position, m.normal, m.color, m.uv, m.skinIndex, m.skinWeight].map((a, i) => ({ list: Array.from(a ?? []), wide: [3, 3, 4, 2, 4, 4][i] }));
  const [at, no] = [fields[0].list, fields[1].list];
  const k = f.neck / 1.2;
  const joints: { at: readonly number[]; way: number[]; near: number; most: number }[] = [
    { at: f.elbow, way: unit(sub(f.hand, f.shoulder)), near: 0.12 * k, most: 0.036 * k }, { at: f.knee, way: unit(sub(f.ankle, f.hip)), near: 0.12 * k, most: 0.036 * k },
    { at: f.shoulder, way: unit(sub(f.elbow, f.shoulder)), near: 0.17 * k, most: 0.062 * k }, { at: f.hip, way: [0, -1, 0], near: 0.17 * k, most: 0.062 * k },
  ];
  let tris = Array.from(m.index);
  for (let pass = 0; pass < 5; pass++) {
    const cut = new Map<string, number>();
    const same = new Map<string, boolean>();
    const middle = (a: number, b: number): number => {
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      const have = cut.get(key);
      if (have !== undefined) return have;
      const p = [0, 1, 2].map((c) => at[a * 3 + c]);
      const q = [0, 1, 2].map((c) => at[b * 3 + c]);
      // Two edges in one place, on both sides of a seam, are cut alike.
      const spot = [p, q].map((v) => v.map((c) => round(c * 5000)).join()).sort().join('|');
      let split = same.get(spot);
      if (split === undefined) {
        const mid = p.map((v, c) => (v + q[c]) / 2);
        const x = mid[0] < 0 ? -1 : 1;
        split = joints.some((j) => {
          const d = sub(q, p);
          d[0] *= x;
          const off = sub([mid[0] * x, mid[1], mid[2]], j.at);
          const along = abs(dot(d, j.way));
          return abs(dot(off, j.way)) < j.near + along / 2 && hypot(...off) < j.near * 1.9 + along / 2 && along > j.most;
        });
        same.set(spot, split);
      }
      if (!split) { cut.set(key, -1); return -1; }
      const id = at.length / 3;
      cut.set(key, id);
      const d = sub(q, p);
      const [na, nb] = [a, b].map((v) => [0, 1, 2].map((c) => no[v * 3 + c]));
      const [ka, kb] = [clamp(-dot(d, na) / 8, -0.004, 0.004), clamp(dot(d, nb) / 8, -0.004, 0.004)];
      const flat = dot(na, nb) > 0.5 ? 1 : 0;
      fields.forEach(({ list, wide }, i) => {
        if (!list.length) return;
        for (let c = 0; c < wide; c++) {
          const v = (list[a * wide + c] + list[b * wide + c]) / 2;
          // Weights are worked out afresh. Until then, those of one end. What a surface is made of is no number to average.
          list.push(i === 0 ? v + (ka * na[c] + kb * nb[c]) * flat : i > 3 ? list[a * wide + c] : i === 2 && c === 3 && Math.floor(list[a * wide + c] / 2) !== Math.floor(list[b * wide + c] / 2) ? list[a * wide + c] : v);
        }
      });
      const l = hypot(no[id * 3], no[id * 3 + 1], no[id * 3 + 2]) || 1;
      for (let c = 0; c < 3; c++) no[id * 3 + c] /= l;
      return id;
    };
    const next: number[] = [];
    for (let i = 0; i < tris.length; i += 3) {
      const t = [tris[i], tris[i + 1], tris[i + 2]];
      const c = [middle(t[0], t[1]), middle(t[1], t[2]), middle(t[2], t[0])];
      const cuts = c.filter((v) => v >= 0).length;
      if (!cuts) next.push(...t);
      else if (cuts === 3) next.push(t[0], c[0], c[2], c[0], t[1], c[1], c[2], c[1], t[2], c[0], c[1], c[2]);
      else {
        const r = cuts === 1 ? c.findIndex((v) => v >= 0) : (c.findIndex((v) => v < 0) + 1) % 3;
        const [a, b, d] = [t[r], t[(r + 1) % 3], t[(r + 2) % 3]];
        const [ab, bd] = [c[r], c[(r + 1) % 3]];
        if (cuts === 1) next.push(a, ab, d, ab, b, d);
        else next.push(ab, b, bd, a, ab, bd, a, bd, d);
      }
    }
    if (next.length === tris.length) break;
    tris = next;
  }
  tidy(m, tris, fields.map(({ list }) => list));
}

/** Puts the lists back, with points in the order they are used, which is how the files need them. */
function tidy(m: Mould, tris: number[], lists: number[][]): void {
  const renamed = new Map<number, number>();
  const order: number[] = [];
  m.index = new Uint32Array(tris.map((v) => { let j = renamed.get(v); if (j === undefined) { renamed.set(v, (j = order.length)); order.push(v); } return j; }));
  const put = (i: number, wide: number) => order.flatMap((v) => lists[i].slice(v * wide, v * wide + wide));
  m.position = new Float32Array(put(0, 3));
  m.normal = new Float32Array(put(1, 3));
  m.color = new Float32Array(put(2, 4));
  if (m.uv) m.uv = new Float32Array(put(3, 2));
  m.skinIndex = new Uint16Array(put(4, 4));
  m.skinWeight = new Float32Array(put(5, 4));
}

/**
 * Where one leg lies against the other, the sculptor melts both into one skin, which would
 * tear or fold as soon as they move apart. The skin is cut there, and each side gets a lid of its own.
 */
function unstick(m: Mould, of: Int32Array, apart: (a: number, b: number) => boolean): boolean {
  const kept: number[] = [];
  /** Edges left open, by where they start. */
  const open = new Map<number, [number, number][]>();
  const ends = new Set<number>();
  for (let i = 0; i < m.index.length; i += 3) {
    const t = [m.index[i], m.index[i + 1], m.index[i + 2]];
    const cut = [0, 1, 2].map((k) => apart(of[t[k]], of[t[(k + 1) % 3]]));
    if (!cut.some(Boolean)) { kept.push(...t); continue; }
    for (let k = 0; k < 3; k++) {
      const [a, b] = [t[k], t[(k + 1) % 3]];
      if (cut[k] || of[a] === of[b]) continue;
      const l = open.get(of[a]);
      if (l) l.push([a, b]); else open.set(of[a], [[a, b]]);
      ends.add(of[b]);
    }
  }
  if (kept.length === m.index.length) return false;
  // An edge between two cut triangles is open on neither side.
  for (const [a, l] of open) open.set(a, l.filter(([, b]) => {
    const back = open.get(of[b]);
    const k = back?.findIndex(([, c]) => of[c] === a) ?? -1;
    if (k < 0) return true;
    back!.splice(k, 1);
    return false;
  }));
  const at = (v: number) => [0, 1, 2].map((c) => m.position[v * 3 + c]);
  const starts = [...open.keys()].sort((a, b) => Number(ends.has(a)) - Number(ends.has(b)));
  for (const from of starts) for (let e = open.get(from)!.pop(); e; e = open.get(from)!.pop()) {
    // Along the rim to its end, or once round.
    const rim = [e[0]];
    let next: [number, number] | undefined = e;
    while (next) {
      if (of[next[1]] === from) break;
      rim.push(next[1]);
      next = open.get(of[next[1]])?.pop();
    }
    // The lid is laid from rim to rim over the shortest ways, so it bends as the limb does.
    while (rim.length > 2) {
      let best = 0; let least = Infinity;
      for (let k = 0; k < rim.length; k++) {
        const d = hypot(...sub(at(rim[(k + rim.length - 1) % rim.length]), at(rim[(k + 1) % rim.length])));
        if (d < least) [best, least] = [k, d];
      }
      kept.push(rim[(best + rim.length - 1) % rim.length], rim[best], rim[(best + 1) % rim.length]);
      rim.splice(best, 1);
    }
  }
  tidy(m, kept, [m.position, m.normal, m.color, m.uv, m.skinIndex, m.skinWeight].map((l) => Array.from(l ?? [])));
  return true;
}

export function reweigh(m: Mould, o: Outfit, killer: boolean, key: string, again = false): void {
  // Bodies sculpted in Blender bring their own weights.
  if (key === 'clown' || key === 'hermit' || key === 'fisherman') return;
  if (!m.skinIndex || !m.skinWeight) return;
  const f = finished(o);
  if (!again) refine(m, f);
  const g = net(m);
  const n = g.at.length;
  // What was sculpted for the head stays with the head.
  const headed = new Uint8Array(n);
  g.of.forEach((j, i) => { for (let k = 0; k < 4; k++) if ((m.skinIndex![i * 4 + k] === HEAD || m.skinIndex![i * 4 + k] === HAIR) && m.skinWeight![i * 4 + k] > 0.05) headed[j] = 1; });
  // Neck skin follows both, and must not be taken for a head when this runs on a body that has been through here before.
  const heads = new Int32Array(g.parts).fill(0);
  const sizes = new Int32Array(g.parts);
  for (let i = 0; i < n; i++) { sizes[g.part[i]]++; heads[g.part[i]] += headed[i]; }
  for (let i = 0; i < n; i++) headed[i] = heads[g.part[i]] > sizes[g.part[i]] * 0.6 ? 1 : 0;

  // --- Arms ---
  const mirrored = g.at.map(([x, y, z]) => [abs(x), y, z]);
  const onArm = (p: number[]) => {
    // Along shoulder, elbow and hand, and how far from that line.
    let best = { d: 9, t: 0, off: 0 };
    ([[f.shoulder, f.elbow], [f.elbow, f.hand]] as const).forEach(([a, b], i) => {
      const w = sub(b, a);
      const t = clamp(dot(sub(p, a), w) / dot(w, w), i ? 0 : -1, i ? 1.6 : 1);
      const d = hypot(...sub(p, [a[0] + w[0] * t, a[1] + w[1] * t, a[2] + w[2] * t]));
      if (d < best.d) best = { d, t: t + i, off: p[0] - a[0] - w[0] * t };
    });
    return best;
  };
  const where = mirrored.map(onArm);
  // How thick the arm is with its sleeve, seen from outside where nothing else is in the way.
  const thick: number[][] = Array.from({ length: 14 }, () => []);
  const [ux, uy] = unit(sub(f.elbow, f.shoulder));
  for (let i = 0; i < n; i++) {
    const { d, t, off } = where[i];
    const out = g.normal[i][0] * Math.sign(g.at[i][0]) * -uy + g.normal[i][1] * ux;
    if (!headed[i] && t > 0.1 && t < 2.3 && off > 0.02 && out > 0.6 && d < 0.2) thick[Math.floor(t * 6)].push(d);
  }
  const girth = thick.map((l) => (l.length ? l.sort((a, b) => a - b)[Math.floor(l.length * 0.9)] : 0));
  for (let i = 0; i < 14; i++) if (!girth[i]) girth[i] = girth.slice(0, i).reverse().find((v) => v) ?? girth.find((v) => v) ?? 0.08;
  // Only pieces that reach round the outside of an arm have an arm in them. Trousers and vests do not.
  const holds = new Int32Array(g.parts);
  const own = new Int32Array(g.parts);
  for (let i = 0; i < n; i++) {
    const { d, t, off } = where[i];
    if (headed[i] || t < 0.3 || t > 2.6) continue;
    const r = girth[min(13, Math.floor(t * 6))];
    if (d < r * 1.25 + 0.012 && off > r * 0.45) holds[g.part[i]]++;
    if (d < r * 1.25 + 0.012) own[g.part[i]]++;
  }
  // What was made without arms in mind never follows one.
  const armless = new Uint8Array(g.parts).fill(1);
  g.of.forEach((j, i) => { for (let k = 0; k < 4; k++) if (m.skinIndex![i * 4 + k] >= ARM && m.skinIndex![i * 4 + k] < THIGH && m.skinWeight![i * 4 + k] > 0.02) armless[g.part[j]] = 0; });
  // First what is sure, 1 for arm and 0 for trunk. The rest goes with whatever is nearer along the surface.
  const arm = new Float64Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const { d, t, off } = where[i];
    if (headed[i] || armless[g.part[i]] || t < 0.02 || (t > 0.3 && holds[g.part[i]] < max(2, own[g.part[i]] * 0.08))) { arm[i] = 0; continue; }
    const r = girth[min(13, Math.floor(t * 6))];
    const room = r * 1.22 + 0.012;
    // The side of the trunk faces the arm. The inside of the arm faces the trunk.
    const facing = g.normal[i][0] * Math.sign(g.at[i][0]);
    if (off > r * 0.15 && (d < room || (t > 1 && d < 0.32))) arm[i] = 1;
    else if (t > 1 ? mirrored[i][0] < f.hand[0] * 0.62 || d > 0.34 : d > room * 1.15 || off < -r * 1.02 || (off < -r * 0.6 && facing > -0.3) || (off < -r * 0.25 && facing > 0.5)) arm[i] = 0;
  }
  // Below the armpit nothing joins the two (see armpit.ts), so there every piece is one or the other as a whole.
  const pit = clamp((girth[1] * 0.95) / hypot(...sub(f.elbow, f.shoulder)) + 0.06, 0.2, 0.39);
  const seen = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (seen[i] || headed[i] || armless[g.part[i]] || where[i].t < pit) continue;
    const piece = [i];
    seen[i] = 1;
    let [inmost, outside] = [9, 0];
    for (let k = 0; k < piece.length; k++) {
      const v = piece[k];
      const { d, t, off } = where[v];
      const r = girth[min(13, Math.floor(t * 6))];
      inmost = min(inmost, mirrored[v][0]);
      if (off > r * 0.45 && d < r * 1.25 + 0.012) outside++;
      for (const w of g.next[v]) if (!seen[w] && g.part[w] === g.part[v] && where[w].t >= pit) { seen[w] = 1; piece.push(w); }
    }
    if (inmost < 0.05) for (const v of piece) arm[v] = 0;
    else if (outside > piece.length * 0.08) for (const v of piece) arm[v] = 1;
  }
  const far = new Float64Array(n).fill(Infinity);
  const rows0: number[][] = Array.from({ length: 402 }, () => []);
  for (let i = 0; i < n; i++) if (arm[i] >= 0) { far[i] = 0; rows0[0].push(i); }
  for (let r = 0; r < rows0.length; r++) for (let k = 0; k < rows0[r].length; k++) {
    const v = rows0[r][k];
    if (Math.floor(far[v] * 1000) !== r) continue;
    g.next[v].forEach((w, e) => {
      const d = far[v] + g.far[v][e];
      if (g.part[w] !== g.part[v] || d >= far[w] || d > 0.4) return;
      far[w] = d;
      arm[w] = arm[v];
      rows0[Math.floor(d * 1000)].push(w);
    });
  }
  for (let i = 0; i < n; i++) if (arm[i] < 0) arm[i] = where[i].d < 0.2 && where[i].off > -0.05 ? 1 : 0;
  // Specks of one in the other are mistakes: folds and fingers face every way.
  for (const kind of [0, 1, 0]) {
    const mark = new Int32Array(n);
    const best = new Map<string, number>();
    const size: number[] = [0];
    for (let i = 0; i < n; i++) {
      if (mark[i] || arm[i] !== kind) continue;
      const id = size.length;
      const todo = [i];
      let sum = 0;
      mark[i] = id;
      for (let v = todo.pop(); v !== undefined; v = todo.pop()) {
        sum += g.area[v];
        for (const w of g.next[v]) if (!mark[w] && arm[w] === kind && g.part[w] === g.part[i]) { mark[w] = id; todo.push(w); }
      }
      size.push(sum);
      const key = `${g.part[i]}${kind ? g.at[i][0] > 0 : ''}`;
      best.set(key, max(best.get(key) ?? 0, sum));
    }
    for (let i = 0; i < n; i++) if (mark[i] && size[mark[i]] < (best.get(`${g.part[i]}${kind ? g.at[i][0] > 0 : ''}`) ?? 0) * 0.3 && size[mark[i]] < 0.012) arm[i] = 1 - kind;
  }

  // Gloves, cuffs and watches belong to the arm altogether.
  const [inArm, whole] = [new Float64Array(g.parts), new Float64Array(g.parts)];
  for (let i = 0; i < n; i++) { whole[g.part[i]] += g.area[i]; if (arm[i]) inArm[g.part[i]] += g.area[i]; }
  for (let i = 0; i < n; i++) if (inArm[g.part[i]] > whole[g.part[i]] * 0.75 && where[i].t > 0.4) arm[i] = 1;

  // --- Legs ---
  const leg = new Float64Array(n);
  const crotch = f.hip[1] - f.hip[0] * 0.55;
  // A dress, a coat and rags hang round both legs. Shorts must not: their legs only touch in the middle. Nor does what goes down into the shoes.
  const skirted = key === '5' || key === '7' || key === 'fisherman';
  const foot = new Float64Array(g.parts).fill(Infinity);
  const middle = new Float64Array(g.parts).fill(Infinity);
  for (let i = 0; i < n; i++) {
    foot[g.part[i]] = min(foot[g.part[i]], g.at[i][1]);
    if (abs(g.at[i][0]) < 0.03) middle[g.part[i]] = min(middle[g.part[i]], g.at[i][1]);
  }
  // The tail of a coat ends higher than a dress, but level. Trousers end much lower at the sides than in the middle.
  const skirt = (i: number) => skirted && foot[g.part[i]] > f.ankle[1] + 0.02 && (middle[g.part[i]] < crotch - 0.05 || (middle[g.part[i]] < f.hip[1] - 0.02 && middle[g.part[i]] < foot[g.part[i]] + 0.06));
  for (let i = 0; i < n; i++) {
    if (headed[i] || arm[i]) continue;
    const [x, y] = mirrored[i];
    leg[i] = y < crotch + (x / f.hip[0]) * (f.hip[1] - crotch) * 1.05 ? 1 : 0;
  }
  const divided = (a: number, b: number) => leg[a] > 0 && leg[b] > 0 && !skirt(a) && g.at[a][0] * g.at[b][0] < 0 && max(g.at[a][1], g.at[b][1]) < crotch;
  if (!again && unstick(m, g.of, divided)) return reweigh(m, o, killer, key, true);
  // A sleeve that touches the side of a coat is not sewn to it, nor one leg to the other.
  for (let i = 0; i < n; i++) {
    const keep = g.next[i].map((j) => g.part[j] === g.part[i] || ((arm[i] === arm[j] || min(where[i].t, where[j].t) < 0.45) && (!leg[i] || !leg[j] || g.at[i][0] * g.at[j][0] > 0)));
    if (keep.every(Boolean)) continue;
    g.next[i] = g.next[i].filter((_, k) => keep[k]);
    g.far[i] = g.far[i].filter((_, k) => keep[k]);
  }
  const scale = f.neck / 1.2;
  const few = coarse(g, 0.012);
  const armed = spreadAll(g, few, arm, 0.065 * scale * (killer ? 1.35 : 1), headed);
  const legged = spreadAll(g, few, leg, 0.07 * scale * (killer ? 1.3 : 1), headed);

  // --- Rows of weights ---
  const bend = (row: Map<number, number>, share: number, u: number, a: number, b: number, half: number) => {
    const add = (bone: number, w: number) => { if (w > 0) row.set(bone, (row.get(bone) ?? 0) + w * share); };
    add(a, 1 - 2 * u);
    add(half, 1 - abs(2 * u - 1));
    add(b, 2 * u - 1);
  };
  const face = o.eyes.z * (o.build?.head ?? 1);
  const hairy = key === 'hermit';
  // A bag on the back is one stiff thing with all that hangs on it.
  const behind = new Float64Array(g.parts);
  const weight = new Float64Array(g.parts);
  for (let i = 0; i < n; i++) { behind[g.part[i]] += g.at[i][2] * g.area[i]; weight[g.part[i]] += g.area[i]; }
  const bag = (i: number) => (key === '6' || key === '7') && !headed[i] && behind[g.part[i]] / weight[g.part[i]] < -0.21;
  const cloth = key === '2' ? new Uint8Array(n) : undefined;
  if (cloth) g.of.forEach((j, i) => { if (Math.floor(m.color[i * 4 + 3] / 2) === 2) cloth[j] = 1; });
  const rows = g.at.map((p, i) => {
    const row = new Map<number, number>();
    const [x, y, z] = p;
    if (headed[i]) {
      // Hats and locks hang a little loose. Faces never do.
      let share = 0.5 * step(face * 1.35, face * 1.35 + 0.2, hypot(x, y - f.neck - 0.2, z));
      if (hairy && z > 0.05) share = max(share, 0.7 * step(f.neck + 0.06, f.neck - 0.35, y));
      if (hairy && z < 0) share = max(share, 0.5 * step(f.neck + 0.2, f.neck - 0.15, y));
      row.set(HEAD, 1 - share);
      row.set(HAIR, share);
      return row;
    }
    if (bag(i)) return row.set(CHEST, 0.25).set(PACK, 0.75);
    const s = x > 0 ? 0 : 1;
    const q = mirrored[i];
    const a = armed[i];
    const l = legged[i] * (1 - a);
    const trunk = 1 - a - l;
    if (a > 0) {
      // Up to the middle of the upper arm the shoulder has the say, below it the elbow.
      const e = past(q, f.elbow, f.shoulder, f.hand);
      const r = max(0.045, girth[6] * 0.95);
      const u = smooth(-r, r, e);
      bend(row, a >= 0.5 ? (a - 0.5) * 2 : 0, u, ARM + s, FORE + s, HALF + 2 + s);
      // Half way between chest and arm lies the bone in between.
      row.set(HALF + s, (row.get(HALF + s) ?? 0) + (1 - abs(2 * a - 1)));
      if (cloth?.[i]) cuff(row);
    }
    const body = a > 0 ? max(0, 1 - 2 * a) : 1;
    if (body > 0) {
      const legs = l / (l + trunk || 1);
      const up = smooth(f.waist - 0.1 * scale, f.waist + 0.1 * scale, y);
      const rest = legs > 0 ? max(0, 1 - 2 * legs) : 1;
      const add = (bone: number, w: number) => { if (w > 0) row.set(bone, (row.get(bone) ?? 0) + w * body); };
      if (legs > 0) {
        const cloth = skirt(i);
        if (cloth) {
          // A skirt or the tail of a coat hangs from the hips, swings, and is pushed by both legs. No more bones than four, or it would jump.
          const left = smooth(-f.hip[0] * 2.2, f.hip[0] * 2.2, x);
          add(SKIRT, legs * 0.4);
          add(THIGH, legs * 0.6 * left);
          add(THIGH + 1, legs * 0.6 * (1 - left));
          add(HIPS, (1 - legs) * (1 - up));
          add(CHEST, (1 - legs) * up);
          if (key === '7') flap(row, x, z, f.hip[0]);
          return row;
        }
        const left = smooth(-0.022, 0.022, x);
        const k = max(0.04, f.hip[0] * 0.5);
        const u = smooth(-k, k, past(q, f.knee, f.hip, f.ankle));
        for (const t of [0, 1]) {
          const w = (t ? 1 - left : left) * body;
          if (w <= 0) continue;
          bend(row, w * max(0, legs * 2 - 1), u, THIGH + t, SHIN + t, HALF + 6 + t);
          row.set(HALF + 4 + t, (row.get(HALF + 4 + t) ?? 0) + w * (1 - abs(2 * legs - 1)));
        }
        // A hem that sticks out in front is no shoe.
        const heel = foot[g.part[i]] > f.ankle[1] + 0.02 ? 0 : smooth(f.ankle[1] + 0.035, f.ankle[1] - 0.025, y - max(0, z - 0.05) * 1.1);
        if (heel > 0) {
          for (const [bone, w] of [...row]) row.set(bone, w * (1 - heel));
          row.set(FOOT + s, (row.get(FOOT + s) ?? 0) + heel * body);
        }
      }
      add(HIPS, rest * (1 - up));
      const nape = killer ? 0 : step(f.neck - 0.03, f.neck + 0.08, y) * step(0.16, 0.12, hypot(x, z)) * 0.8;
      add(CHEST, rest * up * (1 - nape));
      add(HEAD, rest * up * nape);
    }
    return row;
  });

  // Buckles, laces and leaves do not bend: small pieces move as one.
  const members: number[][] = Array.from({ length: g.parts }, () => []);
  for (let i = 0; i < n; i++) members[g.part[i]].push(i);
  for (const list of members) {
    const [lo, hi] = [[9, 9, 9], [-9, -9, -9]];
    for (const i of list) for (let k = 0; k < 3; k++) { lo[k] = min(lo[k], g.at[i][k]); hi[k] = max(hi[k], g.at[i][k]); }
    if (hypot(...sub(hi, lo)) > 0.13) continue;
    const sum = new Map<number, number>();
    for (const i of list) for (const [b, w] of rows[i]) sum.set(b, (sum.get(b) ?? 0) + w / list.length);
    for (const i of list) rows[i] = sum;
  }

  g.of.forEach((j, i) => {
    const top = [...rows[j]].filter(([, w]) => w > 0.003).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const all = top.reduce((sum, [, w]) => sum + w, 0);
    // In steps of 1/85 that add up to exactly one, or the skin would shrink towards the ground.
    const parts = top.map(([, w]) => round((w / all) * 85) * 3);
    parts[0] += 255 - parts.reduce((a, b) => a + b, 0);
    // Neighbours with the same bones list them alike, which makes small files.
    const said = top.map(([b], k) => [b, parts[k]]).filter(([, w]) => w).sort((a, b) => a[0] - b[0]);
    while (said.length < 4) said.push([0, 0]);
    said.forEach(([b, w], k) => {
      m.skinIndex![i * 4 + k] = b;
      m.skinWeight![i * 4 + k] = w / 255;
    });
  });
}
/** From 0 to 1 between two places, straight in the middle: a sharper curve would stretch the skin there more. */
function smooth(a: number, b: number, v: number): number {
  const t = clamp((v - a) / (b - a));
  return t < 0.15 ? (t * t) / 0.255 : t > 0.85 ? 1 - (1 - t) ** 2 / 0.255 : (t - 0.075) / 0.85;
}

/** A sleeve that ends above the elbow hardly follows the forearm, or its end is drawn out to a point when the arm bends. */
export function cuff(row: Map<number, number>): boolean {
  let done = false;
  for (const s of [0, 1]) {
    const [half, fore] = [row.get(HALF + 2 + s) ?? 0, row.get(FORE + s) ?? 0];
    if (half + fore <= 0) continue;
    const all = half + fore + (row.get(ARM + s) ?? 0);
    const keep = min(half + fore, all * 0.2);
    row.set(ARM + s, all - keep);
    row.set(HALF + 2 + s, keep);
    row.delete(FORE + s);
    done = true;
  }
  return done;
}

/** An open coat: in front each side lies on its own thigh, so the knee takes it along and does not come through. */
export function flap(row: Map<number, number>, x: number, z: number, hip: number): boolean {
  const all = (row.get(SKIRT) ?? 0) + (row.get(THIGH) ?? 0) + (row.get(THIGH + 1) ?? 0);
  const front = smooth(0, 0.09, z);
  if (!row.has(SKIRT) || front <= 0) return false;
  const wide = hip * (2.2 - 1.9 * front);
  const left = smooth(-wide, wide, x);
  const share = 0.6 + 0.3 * front;
  row.set(SKIRT, all * (1 - share));
  row.set(THIGH, all * share * left);
  row.set(THIGH + 1, all * share * (1 - left));
  return true;
}
