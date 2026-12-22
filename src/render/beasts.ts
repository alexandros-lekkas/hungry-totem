/**
 * The animals' bodies. Every point of a body may hang on up to two joints, and each animal hands the
 * graphics card eight numbers a frame that say how far its joints are turned. So a whole flock moves in one draw.
 */
import * as THREE from 'three';
import { GLOW, SMOOTH } from './patterns';
import { both, egg, join as union, limb, melt, orb, polygonize, put, type Shape, type V } from './sculpt';
import { PLAIN, rimmed } from './surface';

export const BEASTS = ['crab', 'owl', 'parrot', 'gull', 'frog', 'rat', 'bat', 'monkey', 'dragonfly', 'fish', 'liana', 'pad'] as const;
export type Beast = (typeof BEASTS)[number];

/** Turns by number `i` (1 to 7) of the animal's joints, around a point and an axis. `gain` makes it bend softly, or the other way. */
interface Joint {
  at: V;
  axis: V;
  i: number;
  gain?: number | Shape;
}
type Paint = string | ((x: number, y: number, z: number, out: THREE.Color) => void);
interface Part {
  /** A formula to be sculpted, or a finished mesh. */
  s: Shape | THREE.BufferGeometry;
  c: Paint;
  /** The parent joint, and one further out. */
  a?: Joint;
  b?: Joint;
  worn?: number;
  /** Eyes close towards this height. */
  lid?: number;
  /** A pupil: joint 7 makes it smaller around this x, and the height in `lid`. */
  pupil?: number;
  /** A brow: joint 7 lifts it towards this spot, when fear or light makes the pupils small. */
  brow?: [x: number, y: number];
  cell?: number;
}

/** Bigger pieces for the simple bodies. */
let coarse = 1;
const colors = new Map<string, THREE.Color>();
const hue = (c: string) => {
  let v = colors.get(c);
  if (!v) colors.set(c, (v = new THREE.Color(c)));
  return v;
};
const step = (v: number, a: number, b: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** One colour above, another below. */
const two = (top: string, low: string, from: number, to: number, axis: 0 | 1 | 2 = 1): Paint => (x, y, z, out) => void out.copy(hue(low)).lerp(hue(top), step([x, y, z][axis], from, to));

/** A smooth tube along some points, with round ends. */
function rope(points: V[], thick: (t: number) => number, sides = 6, steps = points.length * 2, flat = 1): THREE.BufferGeometry {
  if (coarse > 1.4) [sides, steps] = [Math.max(4, sides - 3), Math.max(2, Math.ceil(steps * 0.55))];
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const frames = curve.computeFrenetFrames(steps, false);
  const [pos, nor, idx]: number[][] = [[], [], []];
  const rows: [number, number, number][] = [];
  for (let i = 0; i <= steps; i++) rows.push([i / steps, i, thick(i / steps)]);
  const caps = 2;
  const all: { c: THREE.Vector3; i: number; r: number; lean: number }[] = [];
  const end = (i: number, dir: number) => Array.from({ length: caps }, (_, k) => {
    const a = ((k + 1) / caps) * (Math.PI / 2);
    const r = rows[i][2];
    return { c: curve.getPoint(i / steps).addScaledVector(frames.tangents[i], dir * r * Math.sin(a)), i, r: Math.max(1e-4, r * Math.cos(a)), lean: dir * Math.sin(a) };
  });
  all.push(...end(0, -1).reverse(), ...rows.map(([t, i, r]) => ({ c: curve.getPoint(t), i, r, lean: 0 })), ...end(steps, 1));
  const v = new THREE.Vector3();
  all.forEach((row, k) => {
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      v.set(0, 0, 0).addScaledVector(frames.normals[row.i], Math.cos(a)).addScaledVector(frames.binormals[row.i], Math.sin(a) * flat);
      pos.push(row.c.x + v.x * row.r, row.c.y + v.y * row.r, row.c.z + v.z * row.r);
      v.multiplyScalar(Math.sqrt(1 - row.lean * row.lean)).addScaledVector(frames.tangents[row.i], row.lean).normalize();
      nor.push(v.x, v.y, v.z);
      if (k && s) {
        const b = k * (sides + 1) + s;
        idx.push(b - 1, b - sides - 2, b, b, b - sides - 2, b - sides - 1);
      }
    }
  });
  return mesh(pos, nor, idx);
}
function mesh(pos: number[], nor: number[] | undefined, idx: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  else g.computeVertexNormals();
  return g;
}
const taper = (a: number, b: number) => (t: number) => a + (b - a) * t;
/** A round or oval bead. */
const bead = (at: V, r: V | number, detail = 8, turn: V = [0, 0, 0]): THREE.BufferGeometry => {
  const [x, y, z] = typeof r === 'number' ? [r, r, r] : r;
  if (coarse > 1.4) detail = Math.max(5, Math.round(detail * 0.6));
  return new THREE.SphereGeometry(1, detail, Math.max(4, Math.round(detail * 0.7)))
    .applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(x, y, z)));
};
/** A heavy eyelid over the top of an eye, tipped towards the front. */
const hood = (at: V, r: V, tip: number, tilt = 0, much = 0.42): THREE.BufferGeometry =>
  new THREE.SphereGeometry(coarse > 1.4 ? 1.22 : 1.1, coarse > 1.4 ? 7 : 12, coarse > 1.4 ? 2 : 4, 0, Math.PI * 2, 0, Math.PI * much)
    .applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(tip, 0, tilt)), new THREE.Vector3(...r)));
/** The small light in an eye. */
const glint = (x: number, y: number, z: number, r: number, more: Partial<Part>): Part => ({ s: bead([x, y, z], [r, r, r * 0.5], 6), c: '#e8dcc6', worn: GLOW, ...more });
/** A thin sheet between two edges, a touch arched. */
function sheet(front: V[], back: V[], rows = 3): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const n = front.length;
  for (let j = 0; j <= rows; j++) for (let i = 0; i < n; i++) {
    const t = j / rows;
    const [a, b] = [front[i], back[i]];
    pos.push(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + Math.sin(t * Math.PI) * 0.12 * Math.hypot(a[0] - b[0], a[2] - b[2]), a[2] + (b[2] - a[2]) * t);
    if (i && j) {
      const k = j * n + i;
      idx.push(k - 1, k, k - n, k - 1, k - n, k - n - 1);
    }
  }
  return mesh(pos, undefined, idx);
}
const both2 = (make: (s: number) => Part[]): Part[] => [...make(-1), ...make(1)];
const X: V = [1, 0, 0];
const Y: V = [0, 1, 0];
const Z: V = [0, 0, 1];

/** Puts the parts of an animal together, darker where they crowd each other. */
function assemble(parts: Part[], lo: V, hi: V, cell: number): THREE.BufferGeometry {
  const all = union(...parts.filter((p) => typeof p.s === 'function').map((p) => p.s as Shape), () => 1);
  const crowd = cell * 2.2;
  const out = { position: [] as number[], normal: [] as number[], color: [] as number[], pivotA: [] as number[], axisA: [] as number[], pivotB: [] as number[], axisB: [] as number[], lid: [] as number[] };
  const index: number[] = [];
  const c = new THREE.Color();
  for (const p of parts) {
    let position: ArrayLike<number>;
    let normal: ArrayLike<number>;
    let faces: ArrayLike<number>;
    if (typeof p.s === 'function') ({ position, normal, index: faces } = polygonize(p.s, lo, hi, (p.cell ?? cell) * coarse));
    else [position, normal, faces] = [p.s.attributes.position.array, p.s.attributes.normal.array, p.s.index!.array];
    const base = out.position.length / 3;
    const worn = p.worn ?? SMOOTH;
    for (let i = 0; i < position.length; i += 3) {
      const [x, y, z] = [position[i], position[i + 1], position[i + 2]];
      const [a, b, d] = [normal[i], normal[i + 1], normal[i + 2]];
      if (typeof p.c === 'string') c.copy(hue(p.c));
      else p.c(x, y, z, c);
      if (worn === GLOW) c.multiplyScalar(0.42);
      else {
        const open = Math.max(0, Math.min(1, all(x + a * crowd, y + b * crowd, z + d * crowd) / crowd));
        c.multiplyScalar(0.55 + 0.45 * open);
      }
      out.position.push(x, y, z);
      out.normal.push(a, b, d);
      out.color.push(c.r, c.g, c.b, worn);
      for (const [j, pivot, axis] of [[p.a, out.pivotA, out.axisA], [p.b, out.pivotB, out.axisB]] as const) {
        const g = !j ? 0 : typeof j.gain === 'function' ? j.gain(x, y, z) : (j.gain ?? 1);
        pivot.push(...(j?.at ?? [0, 0, 0]), j?.i ?? 0);
        axis.push(...((j?.axis.map((v) => v * g) ?? [0, 0, 0]) as number[]));
      }
      out.lid.push(p.lid ?? p.brow?.[1] ?? 0, p.lid === undefined ? 0 : 1, p.pupil ?? p.brow?.[0] ?? 0, p.pupil !== undefined ? 1 : p.brow ? 0.35 : 0);
    }
    for (let i = 0; i < faces.length; i++) index.push(base + faces[i]);
  }
  const g = new THREE.BufferGeometry();
  for (const [name, list] of Object.entries(out)) g.setAttribute(name, new THREE.Float32BufferAttribute(list, name === 'color' || name === 'lid' || name.startsWith('pivot') ? 4 : 3));
  g.setIndex(index);
  return g;
}

const BLACK = '#0d0b0c';

// --- Crab: 1 legs swing, 2 and 3 lift by turns, 4 left and 5 right claw, 6 pincers, 7 eye stalks ---------------------------
function crab(): THREE.BufferGeometry {
  // One fat dome, two big eyes, one claw that is far too large for it.
  const shell = melt(0.08, egg([0, 0.21, -0.01], [0.27, 0.165, 0.215]), ...[-1, 1].map((s) => egg([s * 0.17, 0.18, 0.05], [0.12, 0.095, 0.13])));
  const parts: Part[] = [
    { s: shell, c: (_x, y, _z, o) => void o.copy(hue('#a98163')).lerp(hue('#8c3529'), step(y, 0.12, 0.18)) },
    ...([[-0.13, -0.03, 0.05], [0.11, -0.09, 0.062], [-0.02, -0.14, 0.036]] as V[]).map(([x, z, r]): Part => ({ s: bead([x, 0.372 - x * x * 1.5 - z * z * 1.5, z], [r, r * 0.36, r], 9, [z * 1.7, 0, -x * 1.8]), c: '#b0614a' })),
    { s: rope([[-0.055, 0.148, 0.214], [0, 0.162, 0.226], [0.055, 0.148, 0.214]], () => 0.011, 5, 4), c: '#3f1816' },
  ];
  parts.push(...both2((s) => {
    const right = s > 0;
    const big = right ? 1.55 : 0.92;
    const shoulder: V = [s * 0.21, 0.18, 0.13];
    const elbow: V = [s * 0.35, 0.19, 0.2];
    const claw: V = [s * 0.34, 0.24, 0.35];
    const raise: Joint = { at: shoulder, axis: X, i: right ? 5 : 4, gain: -1 };
    const palm = egg(claw, [0.096 * big, 0.08 * big, 0.092 * big]);
    // One fat finger is fixed, on the outside. The inner one opens.
    const tip = claw[2] + 0.185 * big;
    const root: V = [claw[0] - s * 0.045 * big, claw[1], claw[2] + 0.05 * big];
    const paint: Paint = (_x, _y, z, o) => void o.copy(hue('#93392b')).lerp(hue('#c79b78'), step(z, tip - 0.085 * big, tip - 0.03 * big));
    const stalk: Joint = { at: [s * 0.085, 0.32, 0.1], axis: X, i: 7 };
    return [
      { s: rope([shoulder, elbow, claw], taper(0.052, 0.056), 7, 4), c: '#7d3126', a: raise },
      { s: melt(0.045, palm, limb([claw[0] + s * 0.055 * big, claw[1], claw[2] + 0.04 * big], [claw[0] + s * 0.062 * big, claw[1], claw[2] + 0.12 * big], 0.054 * big, 0.044 * big), limb([claw[0] + s * 0.062 * big, claw[1], claw[2] + 0.12 * big], [claw[0] + s * 0.018 * big, claw[1], tip - 0.01], 0.042 * big, 0.018 * big)), c: paint, a: raise },
      { s: rope([[root[0] + s * 0.02, root[1], root[2] - 0.04], [root[0] - s * 0.034 * big, root[1], root[2] + 0.045 * big], [claw[0] - s * 0.03 * big, root[1], tip - 0.03]], taper(0.044 * big, 0.017 * big), 7, 6), c: paint, a: raise, b: { at: root, axis: Y, i: 6, gain: -s } },
      ...[-1, 0, 1].flatMap((k): Part[] => {
        const hip: V = [s * 0.18, 0.14, k * 0.1 - 0.05];
        const group = (k + (right ? 1 : 0)) & 1;
        const turn = Math.PI / 2 - k * 0.42;
        const out = (d: number, y: number): V => [hip[0] + s * Math.sin(turn) * d, y, hip[2] + Math.cos(turn) * d * (k ? 1 : 0)];
        return [{
          s: rope([hip, out(0.15, 0.22), out(0.225, 0.13), out(0.255, 0.02)], (t) => 0.05 - 0.028 * t, 7, 7), c: two('#8c382b', '#4c201f', 0.0, 0.13),
          a: { at: hip, axis: Y, i: 1, gain: group ? 1 : -1 }, b: { at: hip, axis: Z, i: group ? 2 : 3, gain: s },
        }];
      }),
      { s: rope([[s * 0.085, 0.3, 0.1], [s * 0.095, 0.36, 0.125], [s * 0.1, 0.42, 0.13]], taper(0.036, 0.032), 7, 4), c: '#8c382b', a: stalk },
      { s: bead([s * 0.1, 0.475, 0.135], [0.083, 0.086, 0.076], 14), c: (_x, _y, z, o) => void o.copy(hue(z < 0.128 ? '#8a3429' : '#a39b86')), worn: GLOW, lid: 0.462, a: stalk },
      { s: hood([s * 0.1, 0.477, 0.135], [0.083, 0.087, 0.077], -0.42, s * 0.12, 0.48), c: '#8a3429', a: stalk },
      { s: bead([s * 0.092, 0.47, 0.196], [0.036, 0.044, 0.024], 10), c: BLACK, lid: 0.47, a: stalk },
      glint(s * 0.092 + 0.013, 0.49, 0.217, 0.009, { lid: 0.47, a: stalk }),
    ];
  }));
  return assemble(parts, [-0.56, -0.02, -0.4], [0.56, 0.6, 0.66], 0.037);
}

// --- Birds: 1 head turn, 2 head nod, 3 wings beat, 4 wings fold, 5 legs, 6 tail, 7 pupils -------------------------------------------
const onHead = (neck: V) => ({ a: { at: neck, axis: Y, i: 1 }, b: { at: neck, axis: X, i: 2 } });

function owl(): THREE.BufferGeometry {
  // An egg with a face. The head is as wide as the body and mostly eyes.
  const neck: V = [0, 0.4, 0];
  const body = egg([0, 0.25, -0.005], [0.215, 0.25, 0.185]);
  const head = melt(0.06, egg([0, 0.55, 0.0], [0.232, 0.178, 0.185]), ...[-1, 1].map((s) => limb([s * 0.125, 0.65, 0.01], [s * 0.2, 0.775, -0.015], 0.062, 0.024)));
  const hd = onHead(neck);
  return assemble([
    { s: body, c: (x, y, z, o) => void o.copy(hue('#4b403d')).lerp(hue('#75675a'), step(z, 0.05, 0.1) * (1 - step(Math.hypot(x / 0.17, (y - 0.2) / 0.22), 0.85, 1.05))), cell: 0.034 },
    // Little feather marks, like a row of birds in a child's drawing.
    ...([[-0.055, 0.305], [0.055, 0.305], [0, 0.245], [-0.09, 0.225], [0.09, 0.225], [-0.045, 0.17], [0.045, 0.17]] as [number, number][]).map(([x, y]): Part => {
      const on = (dx: number, dy: number): V => [x + dx, y + dy, 0.004 + 0.185 * Math.sqrt(Math.max(0, 1 - ((x + dx) / 0.215) ** 2 - ((y + dy - 0.25) / 0.25) ** 2))];
      return { s: rope([on(-0.027, 0.012), on(0, -0.011), on(0.027, 0.012)], (t) => 0.006 + 0.007 * Math.sin(t * Math.PI), 5, 4), c: '#4b3f3a' };
    }),
    { s: head, c: (x, y, z, o) => {
      o.copy(hue('#51443f'));
      const disc = Math.min(Math.hypot((Math.abs(x) - 0.093) / 0.118, (y - 0.555) / 0.125), 9);
      if (z > 0.05) o.lerp(hue('#8b7a68'), 1 - step(disc, 0.9, 1.06));
    }, ...hd, cell: 0.034 },
    { s: put(limb([0, 0, 0], [0, -0.06, 0.026], 0.034, 0.012), [0, 0.515, 0.192]), c: '#a3793f', ...hd, cell: 0.022 },
    { s: rope([[0, 0.06, -0.12], [0, 0.02, -0.18], [0, -0.05, -0.21]], taper(0.085, 0.055), 7, 4, 0.55), c: '#3b3231', a: { at: [0, 0.08, -0.1], axis: X, i: 6 } },
    ...both2((s) => [
      { s: put(egg([0, -0.14, 0], [0.055, 0.2, 0.135]), [s * 0.2, 0.38, -0.015], [0.16, 0, s * 0.1]), c: two('#4a3f3c', '#332b2c', 0.05, 0.2), a: { at: [s * 0.18, 0.38, 0], axis: Z, i: 3, gain: s } },
      { s: bead([s * 0.093, 0.56, 0.15], [0.089, 0.092, 0.05], 18, [0, s * 0.3, 0]), c: '#b8853a', worn: GLOW, lid: 0.545, ...hd },
      { s: hood([s * 0.093, 0.562, 0.15], [0.09, 0.093, 0.054], 0.2, s * 0.26, 0.3), c: '#453936', brow: [s * 0.05, 0.73], ...hd },
      { s: bead([s * 0.09, 0.557, 0.1915], [0.06, 0.066, 0.02], 16, [0, s * 0.3, 0]), c: BLACK, lid: 0.557, pupil: s * 0.088, ...hd },
      glint(s * 0.09 + 0.02, 0.585, 0.211, 0.013, { lid: 0.557, pupil: s * 0.088, ...hd }),
      ...[-1, 0, 1].map((k): Part => ({ s: bead([s * 0.085 + k * 0.038, 0.014, 0.145 - Math.abs(k) * 0.012], [0.02, 0.026, 0.045], 7), c: '#8f7245' })),
    ]),
  ], [-0.32, -0.03, -0.25], [0.32, 0.83, 0.26], 0.04);
}

/** A wing held out to the side, one thick paddle with a dark end. It folds back along the body and hangs there. */
const wing = (s: number, at: V, long: number, deep: number, top: string, tip: string): Part[] => {
  const beat: Pick<Part, 'a' | 'b'> = { a: { at, axis: Z, i: 3, gain: s }, b: { at, axis: Y, i: 4, gain: s } };
  return [
    { s: bead([at[0] + s * long * 0.42, at[1], at[2] + deep * 0.3], [long * 0.46, 0.034, deep], 14), c: (x, _y, _z, o) => void o.copy(hue(top)).lerp(hue(tip), step(Math.abs(x - at[0]), long * 0.6, long * 0.68)), ...beat },
    { s: bead([at[0] + s * long * 0.86, at[1], at[2] - deep * 0.02], [long * 0.3, 0.022, deep * 0.52], 10, [0, s * 0.3, 0]), c: tip, ...beat },
  ];
};

function parrot(): THREE.BufferGeometry {
  // Mostly head and beak.
  const neck: V = [0, 0.32, 0.01];
  const hd = onHead(neck);
  const body = egg([0, 0.2, 0], [0.145, 0.19, 0.14]);
  const head = melt(0.05, egg([0, 0.46, 0.02], [0.165, 0.15, 0.15]), limb([0, 0.58, -0.02], [0, 0.675, -0.09], 0.05, 0.022));
  return assemble([
    { s: body, c: '#7e322d', cell: 0.032 },
    { s: head, c: (x, y, z, o) => void o.copy(hue('#8f3a30')).lerp(hue('#b5a583'), (1 - step(Math.hypot((Math.abs(x) - 0.1) / 0.085, (y - 0.455) / 0.09), 0.85, 1.05)) * step(z, 0.01, 0.05)), ...hd, cell: 0.031 },
    { s: melt(0.03, limb([0, 0.45, 0.14], [0, 0.44, 0.225], 0.075, 0.056), limb([0, 0.44, 0.225], [0, 0.345, 0.245], 0.05, 0.014)), c: two('#4a4346', '#262124', 0.36, 0.46), ...hd, cell: 0.029 },
    ...[-1, 1].map((k): Part => ({ s: rope([[k * 0.03, 0.12, -0.08], [k * 0.04, 0, -0.17], [k * 0.035, -0.2, -0.23]], (t) => 0.05 - 0.014 * t, 6, 5, 0.6), c: k > 0 ? '#2a5560' : '#7e322d', a: { at: [0, 0.1, -0.1], axis: X, i: 6 } })),
    ...both2((s) => [
      { s: put(egg([0, -0.11, 0], [0.045, 0.17, 0.1]), [s * 0.135, 0.31, -0.03], [0.36, 0, s * 0.12]), c: (_x, y, _z, o) => void o.copy(hue('#2a5560')).lerp(hue('#94753a'), step(y, 0.2, 0.22)).lerp(hue('#7e322d'), step(y, 0.265, 0.285)), a: { at: [s * 0.12, 0.31, 0], axis: Z, i: 3, gain: s }, cell: 0.031 },
      { s: bead([s * 0.104, 0.485, 0.105], [0.05, 0.056, 0.036], 13, [0, s * 0.75, 0]), c: '#a39b86', worn: GLOW, lid: 0.475, ...hd },
      { s: hood([s * 0.104, 0.487, 0.105], [0.051, 0.057, 0.038], 0.1, s * -0.1, 0.28), c: '#7e322d', ...hd },
      { s: bead([s * 0.12, 0.484, 0.128], [0.026, 0.031, 0.018], 9, [0, s * 0.75, 0]), c: BLACK, lid: 0.484, ...hd },
      glint(s * 0.128 + 0.004, 0.497, 0.142, 0.008, { lid: 0.484, ...hd }),
      ...[-1, 1].map((k): Part => ({ s: bead([s * 0.06 + k * 0.02, 0.014, 0.085], [0.019, 0.022, 0.04], 6), c: '#4a4342' })),
    ]),
  ], [-0.25, -0.05, -0.25], [0.25, 0.75, 0.32], 0.035);
}

function gull(): THREE.BufferGeometry {
  // A fat pillow with a cross face.
  const neck: V = [0, 0.28, 0.1];
  const hd = onHead(neck);
  const body = melt(0.09, egg([0, 0.2, -0.01], [0.155, 0.135, 0.215]), limb([0, 0.2, -0.14], [0, 0.245, -0.39], 0.07, 0.03), egg([0, 0.28, 0.1], [0.074, 0.1, 0.074]));
  return assemble([
    { s: body, c: (_x, y, z, o) => void o.copy(hue('#9ca1a5')).lerp(hue('#4d5563'), step(y, 0.24, 0.29) * (1 - step(z, 0.02, 0.08))).lerp(hue('#20232a'), step(-z, 0.26, 0.29)), cell: 0.034 },
    { s: egg([0, 0.41, 0.12], [0.122, 0.112, 0.13]), c: '#a9adb0', ...hd, cell: 0.032 },
    { s: melt(0.015, limb([0, 0.385, 0.23], [0, 0.38, 0.345], 0.046, 0.034), limb([0, 0.38, 0.345], [0, 0.345, 0.37], 0.034, 0.014)), c: (_x, y, z, o) => void o.copy(hue('#a8803a')).lerp(hue('#8a3526'), z > 0.31 && y < 0.366 ? 0.9 : 0), ...hd, cell: 0.024 },
    ...both2((s) => [
      ...wing(s, [s * 0.11, 0.275, 0.09], 0.5, 0.11, '#4d5563', '#191b21'),
      { s: bead([s * 0.082, 0.44, 0.2], [0.042, 0.046, 0.034], 12, [0, s * 0.5, 0]), c: '#a39b86', worn: GLOW, lid: 0.425, ...hd },
      { s: hood([s * 0.082, 0.441, 0.2], [0.043, 0.047, 0.036], 0.2, s * 0.3, 0.36), c: '#92969a', ...hd },
      { s: bead([s * 0.09, 0.434, 0.226], [0.019, 0.023, 0.014], 8, [0, s * 0.5, 0]), c: BLACK, lid: 0.434, ...hd },
      { s: rope([[s * 0.06, 0.11, 0.0], [s * 0.06, 0.05, 0.0], [s * 0.06, 0.014, 0.02]], () => 0.018, 6, 3), c: '#8f6a3c', a: { at: [0, 0.12, 0], axis: X, i: 5 } },
      { s: bead([s * 0.065, 0.011, 0.045], [0.042, 0.012, 0.05], 7), c: '#8f6a3c', a: { at: [0, 0.12, 0], axis: X, i: 5 } },
    ]),
  ], [-0.25, -0.02, -0.47], [0.25, 0.56, 0.42], 0.034);
}

// --- Frog: 1 thighs, 2 shins, 3 throat, 4 arms, 7 pupils ------------------------------------------------------------------
function frog(): THREE.BufferGeometry {
  // A flat bag with a very wide mouth and two eyes on top.
  const body = melt(0.05, egg([0, 0.125, -0.02], [0.165, 0.112, 0.17]), egg([0, 0.15, 0.08], [0.16, 0.085, 0.115]), ...[-1, 1].map((s) => orb([s * 0.092, 0.245, 0.07], 0.064)));
  const back = '#4d6238';
  const skin: Paint = (_x, y, _z, o) => void o.copy(hue('#96916c')).lerp(hue(back), step(y, 0.108, 0.135));
  return assemble([
    { s: body, c: skin, cell: 0.029 },
    ...([[0.075, -0.075, 0.042], [-0.05, -0.04, 0.034], [-0.03, -0.135, 0.026]] as V[]).map(([x, z, r]): Part => ({ s: bead([x, 0.237 - x * x * 3 - Math.max(0, -z) ** 2 * 3, z], [r, r * 0.4, r], 8, [z * 3 - 0.1, 0, -x * 3.4]), c: '#34462b' })),
    { s: rope([[-0.145, 0.168, 0.115], [-0.08, 0.145, 0.178], [0, 0.14, 0.196], [0.08, 0.145, 0.178], [0.145, 0.168, 0.115]], () => 0.009, 5, 8), c: '#232d1b' },
    { s: bead([0, 0.095, 0.11], [0.105, 0.052, 0.07], 12), c: '#a39c75', a: { at: [0, 0.12, 0.0], axis: X, i: 3 } },
    ...both2((s) => {
      const hip: V = [s * 0.11, 0.09, -0.1];
      const knee: V = [s * 0.215, 0.11, 0.03];
      const heel: V = [s * 0.2, 0.025, -0.11];
      const thigh: Joint = { at: hip, axis: X, i: 1 };
      const shin: Joint = { at: knee, axis: X, i: 2 };
      return [
        { s: rope([hip, [s * 0.195, 0.135, -0.05], knee], (t) => 0.072 - 0.024 * t * t, 10, 7), c: two(back, '#7c8356', 0.04, 0.1), a: thigh },
        { s: rope([knee, [s * 0.23, 0.06, -0.03], heel], taper(0.049, 0.032), 9, 6), c: '#46592f', a: thigh, b: shin },
        ...[-1, 0, 1].map((k): Part => ({ s: rope([heel, [s * (0.21 + k * 0.026), 0.016, -0.03], [s * (0.215 + k * 0.052), 0.018, 0.05 - Math.abs(k) * 0.015]], (t) => 0.018 + (t > 0.85 ? 0.008 : 0), 5, 4), c: '#5b6b3c', a: thigh, b: shin })),
        { s: rope([[s * 0.11, 0.11, 0.08], [s * 0.165, 0.07, 0.1], [s * 0.145, 0.025, 0.14]], taper(0.042, 0.03), 6, 4), c: back, a: { at: [s * 0.1, 0.11, 0.08], axis: X, i: 4 } },
        ...[-1, 0, 1].map((k): Part => ({ s: bead([s * 0.145 + k * 0.034, 0.016, 0.172 - Math.abs(k) * 0.014], [0.018, 0.015, 0.027], 6), c: '#68784a', a: { at: [s * 0.1, 0.11, 0.08], axis: X, i: 4 } })),
        { s: bead([s * 0.1, 0.263, 0.1], [0.059, 0.061, 0.052], 16, [0, s * 0.3, 0]), c: '#8f7a35', worn: GLOW, lid: 0.245 },
        { s: hood([s * 0.1, 0.264, 0.094], [0.06, 0.062, 0.053], 0.1, s * -0.1, 0.33), c: '#46592f' },
        { s: bead([s * 0.106, 0.262, 0.144], [0.04, 0.02, 0.014], 10, [0, s * 0.3, 0]), c: BLACK, lid: 0.25, pupil: s * 0.106 },
        glint(s * 0.106 + 0.014, 0.274, 0.155, 0.008, { lid: 0.25 }),
      ];
    }),
  ], [-0.3, -0.02, -0.25], [0.3, 0.36, 0.27], 0.029);
}

// --- Rat: 1 legs, 2 head nod, 3 and 4 tail, 5 head turn, 7 pupils -------------------------------------------------------
function rat(): THREE.BufferGeometry {
  // A pear with a pointed nose and ears like dishes.
  const neck: V = [0, 0.13, 0.08];
  const hd = { a: { at: neck, axis: Y, i: 5 }, b: { at: neck, axis: X, i: 2 } } satisfies Partial<Part>;
  const body = melt(0.06, egg([0, 0.125, -0.05], [0.115, 0.115, 0.15]), egg([0, 0.12, 0.05], [0.08, 0.08, 0.09]));
  const head = melt(0.06, egg([0, 0.165, 0.15], [0.09, 0.082, 0.09]), limb([0, 0.145, 0.2], [0, 0.125, 0.295], 0.055, 0.024));
  const fur = two('#4a4349', '#6d6467', 0.05, 0.1);
  return assemble([
    { s: body, c: fur, cell: 0.029 },
    { s: head, c: fur, ...hd, cell: 0.027 },
    { s: bead([0, 0.132, 0.318], [0.022, 0.019, 0.018], 8), c: '#9c6568', ...hd },
    { s: rope([[-0.007, 0.105, 0.283], [0, 0.085, 0.286], [0.007, 0.105, 0.283]], () => 0.009, 5, 3), c: '#a89f84', ...hd },
    { s: rope([[0, 0.1, -0.18], [0.02, 0.05, -0.27], [0.05, 0.03, -0.36], [0.02, 0.035, -0.45], [-0.03, 0.05, -0.52]], (t) => 0.026 - 0.016 * t, 6, 12), c: '#865f66',
      a: { at: [0, 0.1, -0.18], axis: Y, i: 3, gain: (_x, _y, z) => step(-z, 0.18, 0.34) }, b: { at: [0.05, 0.03, -0.36], axis: Y, i: 4, gain: (_x, _y, z) => step(-z, 0.34, 0.5) } },
    ...both2((s) => [
      { s: bead([s * 0.085, 0.262, 0.11], [0.068, 0.072, 0.02], 13, [-0.2, s * 0.35, 0]), c: '#4c444b', ...hd },
      { s: bead([s * 0.086, 0.26, 0.124], [0.05, 0.054, 0.014], 11, [-0.2, s * 0.35, 0]), c: '#8f646a', ...hd },
      { s: bead([s * 0.055, 0.187, 0.215], [0.031, 0.035, 0.024], 11, [0, s * 0.5, 0]), c: '#a58a55', worn: GLOW, lid: 0.18, ...hd },
      { s: bead([s * 0.059, 0.187, 0.234], [0.02, 0.024, 0.012], 10, [0, s * 0.5, 0]), c: BLACK, lid: 0.187, pupil: s * 0.059, ...hd },
      ...[0.09, -0.12].map((z, k): Part => ({ s: rope([[s * 0.065, 0.08, z], [s * 0.085, 0.035, z + 0.005], [s * 0.085, 0.014, z + 0.035]], taper(k ? 0.044 : 0.03, 0.019), 6, 4), c: '#865f66', a: { at: [s * 0.065, 0.09, z], axis: X, i: 1, gain: s * (k ? 1 : -1) } })),
    ]),
  ], [-0.17, -0.02, -0.25], [0.17, 0.35, 0.36], 0.027);
}

// --- Bat: 1 wings, 2 wing tips, 3 ears --------------------------------------------------------------------------
function bat(): THREE.BufferGeometry {
  const body = melt(0.05, egg([0, 0, 0], [0.09, 0.085, 0.11]), orb([0, 0.04, 0.12], 0.105));
  return assemble([
    { s: body, c: two('#352b36', '#53444a', -0.05, 0.02), cell: 0.029 },
    { s: bead([0, 0.022, 0.226], [0.026, 0.02, 0.016], 6), c: '#8a6660' },
    ...both2((s) => {
      const root: V = [s * 0.05, 0.02, 0.04];
      const wrist: V = [s * 0.27, 0.06, 0.13];
      const a: Joint = { at: root, axis: Z, i: 1, gain: s };
      const b: Joint = { at: wrist, axis: [0.2 * s, 0, 1], i: 2, gain: s };
      const skin: Paint = (_x, _y, z, o) => void o.copy(hue('#44323f')).lerp(hue('#7a5254'), step(-z, -0.02, 0.2));
      const inner: [V[], V[]] = [
        [root, [s * 0.12, 0.05, 0.09], [s * 0.2, 0.06, 0.12], wrist],
        [[s * 0.04, 0, -0.12], [s * 0.11, 0, -0.08], [s * 0.18, 0.0, -0.1], [s * 0.26, 0.0, -0.19]],
      ];
      const outer: [V[], V[]] = [
        [wrist, [s * 0.36, 0.06, 0.12], [s * 0.45, 0.05, 0.07], [s * 0.52, 0.04, -0.03]],
        [[s * 0.26, 0.0, -0.19], [s * 0.34, 0.01, -0.09], [s * 0.42, 0.01, -0.17], [s * 0.525, 0.03, -0.05]],
      ];
      const skinOf = ([f, k]: [V[], V[]]) => (s > 0 ? sheet(f, k, 2) : sheet(k, f, 2));
      return [
        { s: skinOf(inner), c: skin, a },
        { s: skinOf(outer), c: skin, a, b },
        { s: rope([root, [s * 0.14, 0.06, 0.1], wrist], taper(0.018, 0.014), 5, 4), c: '#45343e', a },
        { s: rope([wrist, [s * 0.42, 0.055, 0.09], [s * 0.52, 0.04, -0.03]], taper(0.014, 0.005), 4, 4), c: '#45343e', a, b },
        { s: rope([[s * 0.055, 0.11, 0.11], [s * 0.088, 0.19, 0.1], [s * 0.105, 0.26, 0.09]], (t) => 0.056 * (1 - t) + 0.012, 6, 4, 0.5), c: '#5f484e', a: { at: [s * 0.05, 0.1, 0.11], axis: X, i: 3 } },
        { s: bead([s * 0.056, 0.068, 0.2], [0.047, 0.052, 0.026], 9, [0, s * 0.3, 0]), c: '#a8893f', worn: GLOW, lid: 0.06 },
        { s: bead([s * 0.056, 0.066, 0.219], [0.02, 0.025, 0.014], 6), c: BLACK, lid: 0.06 },
      ];
    }),
  ], [-0.15, -0.14, -0.16], [0.15, 0.19, 0.27], 0.028);
}

// --- Monkey: 1 head turn, 2 left and 3 right arm, 4 elbows, 5 legs, 6 tail, 7 head nod -------------------------------------
function monkey(): THREE.BufferGeometry {
  const neck: V = [0, 0.48, 0.02];
  const hd = { a: { at: neck, axis: Y, i: 1 }, b: { at: neck, axis: X, i: 7 } } satisfies Partial<Part>;
  const fur = '#443a3a';
  const pale = '#86705f';
  const body = egg([0, 0.31, 0], [0.155, 0.205, 0.13]);
  const head = melt(0.05, egg([0, 0.65, 0.02], [0.205, 0.175, 0.165]), egg([0, 0.585, 0.12], [0.11, 0.07, 0.075]), limb([0, 0.8, 0.02], [0, 0.88, -0.02], 0.055, 0.026));
  return assemble([
    { s: body, c: (x, y, z, o) => void o.copy(hue(fur)).lerp(hue('#6f5f54'), step(z, 0.05, 0.09) * (1 - step(Math.hypot(x / 0.12, (y - 0.28) / 0.15), 0.85, 1.05))), cell: 0.036 },
    { s: head, c: (x, y, z, o) => {
      const face = Math.min(Math.hypot((Math.abs(x) - 0.07) / 0.095, (y - 0.665) / 0.095), Math.hypot(x / 0.13, (y - 0.585) / 0.085));
      o.copy(hue(fur)).lerp(hue(pale), (1 - step(face, 0.88, 1.05)) * step(z, 0.05, 0.08));
    }, ...hd, cell: 0.034 },
    { s: rope([[-0.055, 0.563, 0.186], [0, 0.552, 0.199], [0.055, 0.563, 0.186]], () => 0.009, 5, 4), c: '#33211f', ...hd },
    { s: rope([[0, 0.17, -0.09], [0, 0.08, -0.22], [0, 0.1, -0.38], [0, 0.26, -0.44], [0, 0.35, -0.35], [0, 0.28, -0.28]], (t) => 0.038 - 0.008 * t, 7, 14), c: fur, a: { at: [0, 0.17, -0.09], axis: X, i: 6, gain: (_x, _y, z) => step(-z, 0.09, 0.4) } },
    ...both2((s) => {
      const shoulder: V = [s * 0.12, 0.43, 0];
      const elbow: V = [s * 0.225, 0.23, 0.0];
      const hand: V = [s * 0.235, 0.0, 0.04];
      const arm: Joint = { at: shoulder, axis: X, i: s < 0 ? 2 : 3, gain: -1 };
      const fore: Joint = { at: elbow, axis: X, i: 4, gain: -1 };
      const hip: V = [s * 0.09, 0.17, 0.02];
      return [
        { s: rope([shoulder, [s * 0.2, 0.34, 0], elbow], taper(0.062, 0.052), 8, 4), c: fur, a: arm },
        { s: rope([elbow, [s * 0.24, 0.11, 0.02], hand], taper(0.052, 0.05), 8, 4), c: fur, a: arm, b: fore },
        { s: bead(hand, [0.062, 0.07, 0.054], 9), c: pale, a: arm, b: fore },
        { s: rope([hip, [s * 0.15, 0.14, 0.13], [s * 0.13, 0.03, 0.1]], taper(0.07, 0.05), 8, 5), c: fur, a: { at: hip, axis: X, i: 5 } },
        { s: bead([s * 0.135, 0.016, 0.14], [0.052, 0.034, 0.08], 9), c: pale, a: { at: hip, axis: X, i: 5 } },
        { s: bead([s * 0.215, 0.66, 0.0], [0.05, 0.08, 0.062], 11), c: pale, ...hd },
        { s: bead([s * 0.074, 0.675, 0.155], [0.06, 0.066, 0.035], 14, [0, s * 0.25, 0]), c: '#a39b86', worn: GLOW, lid: 0.66, ...hd },
        { s: hood([s * 0.074, 0.677, 0.155], [0.061, 0.067, 0.038], 0.1, s * 0.12, 0.28), c: '#544745', ...hd },
        { s: bead([s * 0.07, 0.672, 0.18], [0.024, 0.029, 0.015], 9, [0, s * 0.25, 0]), c: BLACK, lid: 0.672, ...hd },
        glint(s * 0.07 + 0.009, 0.685, 0.194, 0.008, { lid: 0.672, ...hd }),
      ];
    }),
  ], [-0.3, -0.02, -0.2], [0.3, 0.93, 0.26], 0.037);
}

// --- Dragonfly: 1 front wings, 2 back wings, 3 tail ----------------------------------------------------------------
function dragonfly(): THREE.BufferGeometry {
  return assemble([
    { s: bead([0, 0, 0.02], [0.044, 0.046, 0.06], 9), c: '#2c6b68' },
    { s: rope([[0, 0.004, -0.02], [0, 0.012, -0.13], [0, 0.0, -0.29]], (t) => (0.024 + (t > 0.8 ? 0.006 : 0)) * (1 - 0.25 * t), 6, 9), c: (_x, _y, z, o) => void o.copy(hue('#2a6c78')).lerp(hue('#163238'), Math.sin(z * 110) > 0.2 ? 0.8 : 0), a: { at: [0, 0, -0.02], axis: X, i: 3, gain: (_x, _y, z) => step(-z, 0.02, 0.29) } },
    ...both2((s) => [
      { s: bead([s * 0.036, 0.014, 0.09], [0.043, 0.046, 0.038], 12), c: '#5c6a35' },
      { s: bead([s * 0.047, 0.018, 0.118], [0.018, 0.022, 0.014], 7), c: BLACK },
      glint(s * 0.047 + 0.006, 0.026, 0.131, 0.005, {}),
      ...[0, 1].map((k): Part => {
        const at: V = [s * 0.015, 0.03, k ? -0.005 : 0.035];
        const long = k ? 0.23 : 0.25;
        const row = (e: number) => Array.from({ length: 6 }, (_, i): V => {
          const t = i / 5;
          return [at[0] + s * long * t, at[1], at[2] + (k ? -0.09 : 0.05) * t + e * (0.01 + 0.038 * Math.sin(Math.min(1, t * 0.92 + 0.08) * Math.PI) ** 0.6)];
        });
        return { s: s > 0 ? sheet(row(1), row(-1), 1) : sheet(row(-1), row(1), 1), c: (x, _y, _z, o) => void o.copy(hue('#6f8f92')).lerp(hue('#2b4a4c'), step(Math.abs(x), long * 0.84, long * 0.88)), a: { at, axis: Z, i: k + 1, gain: s } };
      }),
    ]),
  ], [-0.1, -0.1, -0.1], [0.1, 0.1, 0.1], 0.05);
}

// --- Fish: 1 body bends, 2 tail -----------------------------------------------------------------------------------
function fish(): THREE.BufferGeometry {
  const sway: Joint = { at: [0, 0, 0.05], axis: Y, i: 1, gain: (_x, _y, z) => step(-z, -0.1, 0.35) };
  const tail: Joint = { at: [0, 0, -0.24], axis: Y, i: 2 };
  const body = melt(0.05, egg([0, 0, 0.02], [0.092, 0.135, 0.22]), limb([0, 0, -0.12], [0, 0, -0.27], 0.06, 0.03));
  const fin = (points: V[], r: number, more: Partial<Part>): Part => ({ s: both(union(...points.slice(1).map((p, i) => limb(points[i], p, r, r * 0.6))), egg([0, 0, 0], [0.024, 9, 9])), c: '#455c67', cell: 0.026, ...more });
  return assemble([
    { s: body, c: (_x, y, z, o) => void o.copy(hue('#87928f')).lerp(hue('#34505c'), step(y, -0.02, 0.04)).lerp(hue('#c08a4a'), step(z, 0.05, 0.1) * 0.35 * (1 - step(y, 0, 0.05))), a: sway },
    fin([[0, 0, -0.25], [0, 0.13, -0.38]], 0.04, { a: sway, b: tail }),
    fin([[0, 0, -0.25], [0, -0.11, -0.37]], 0.04, { a: sway, b: tail }),
    fin([[0, 0.09, 0.03], [0, 0.15, -0.07]], 0.045, { a: sway }),
    { s: rope([[-0.03, -0.035, 0.222], [0, -0.03, 0.238], [0.03, -0.035, 0.222]], () => 0.007, 4, 4), c: '#28363a' },
    ...both2((s) => [
      { s: bead([s * 0.066, 0.04, 0.14], [0.032, 0.052, 0.052], 12), c: '#a39b86', worn: GLOW },
      { s: bead([s * 0.09, 0.04, 0.147], [0.016, 0.026, 0.026], 8), c: BLACK },
      { s: bead([s * 0.1, -0.035, 0.03], [0.045, 0.01, 0.03], 7, [0, s * 0.5, -s * 0.5]), c: '#455c67' },
    ]),
  ], [-0.12, -0.2, -0.45], [0.12, 0.22, 0.28], 0.034);
}

/** What monkeys swing on. One metre long, with a knot to hold and a loose end. */
function liana(): THREE.BufferGeometry {
  return assemble([
    { s: rope([[0, 0.02, 0], [0.012, -0.3, 0.01], [-0.012, -0.65, -0.01], [0, -1, 0], [0.02, -1.22, 0.02]], (t) => 0.03 + 0.006 * Math.sin(t * 40), 6, 14), c: two('#39432b', '#54603a', -1.1, 0) },
    { s: bead([0, -1.02, 0], [0.06, 0.045, 0.06], 8), c: '#54603a' },
    ...([[0.05, -0.36, 1], [-0.05, -0.72, -1], [0.05, -1.2, 1]] as V[]).map(([x, y, k]): Part => ({ s: bead([x * 1.6, y, 0], [0.085, 0.012, 0.045], 7, [0.3, 0, k * -0.5]), c: '#46552f' })),
  ], [-0.1, -0.1, -0.1], [0.1, 0.1, 0.1], 0.05);
}

/** A lily pad with a slit, its edge turned up. */
function pad(): THREE.BufferGeometry {
  const [pos, idx]: number[][] = [[0, -0.012, 0.03], []];
  const n = coarse > 1.4 ? 9 : 18;
  for (const [r, y] of [[0.2, 0], [0.4, 0.004], [0.44, 0.03]]) for (let i = 0; i <= n; i++) {
    const a = 0.16 + (i / n) * (Math.PI * 2 - 0.32);
    const w = r * (1 + 0.04 * Math.sin(a * 3));
    pos.push(Math.sin(a) * w, y + 0.008 * Math.sin(a * 5), Math.cos(a) * w);
  }
  for (let i = 1; i <= n; i++) {
    idx.push(0, i, i + 1);
    for (let k = 0; k < 2; k++) {
      const [a, b] = [k * (n + 1) + i, (k + 1) * (n + 1) + i];
      idx.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
  return assemble([{ s: mesh(pos, undefined, idx), c: (x, _y, z, o) => void o.copy(hue('#3f5a34')).lerp(hue('#6b5a45'), step(Math.hypot(x, z), 0.38, 0.45)).lerp(hue('#5d7845'), 1 - step(Math.hypot(x, z), 0.02, 0.3)) }], [-0.1, -0.1, -0.1], [0.1, 0.1, 0.1], 0.05);
}

const MAKE: Record<Beast, () => THREE.BufferGeometry> = { crab, owl, parrot, gull, frog, rat, bat, monkey, dragonfly, fish, liana, pad };
/** The full body, or a simple one with about a third of the triangles. */
export function makeBeast(kind: Beast, rough = false): THREE.BufferGeometry {
  coarse = rough ? 1.75 : PLAIN ? 1.35 : 1;
  return MAKE[kind]();
}

/** The shared look, and the bending. */
export const hide = rimmed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }), 0.46);
const paint = hide.onBeforeCompile;
hide.onBeforeCompile = (s, renderer) => {
  paint.call(hide, s, renderer);
  // A little of the night sky in every shadow, so a back never turns into a hole.
  s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += (diffuseColor.rgb * vec3(0.8, 0.95, 1.25) + 0.006) * 0.085;`);
  s.vertexShader = s.vertexShader
    .replace('#include <common>', `#include <common>
      attribute vec4 pivotA, pivotB, turnA, turnB;
      attribute vec3 axisA, axisB;
      attribute vec4 lid;
      float turnOf(float i) {
        vec4 t = i < 4.5 ? turnA : turnB;
        float k = i < 4.5 ? i : i - 4.0;
        return k < 0.5 ? 0.0 : k < 1.5 ? t.x : k < 2.5 ? t.y : k < 3.5 ? t.z : t.w;
      }
      vec3 spin(vec3 v, vec3 axis, float a) {
        float l = length(axis);
        if (l < 1e-4) return v;
        a *= l;
        axis /= l;
        float c = cos(a);
        return v * c + cross(axis, v) * sin(a) + axis * dot(axis, v) * (1.0 - c);
      }`)
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      float byA = turnOf(pivotA.w), byB = turnOf(pivotB.w);
      objectNormal = spin(spin(objectNormal, axisB, byB), axisA, byA);`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.xy = mix(transformed.xy, lid.zx, lid.w * turnB.z);
      transformed.y = mix(transformed.y, lid.x, lid.y * turnB.w);
      transformed.z -= 0.024 * lid.y * smoothstep(0.6, 1.0, turnB.w);
      transformed = spin(transformed - pivotB.xyz, axisB, byB) + pivotB.xyz;
      transformed = spin(transformed - pivotA.xyz, axisA, byA) + pivotA.xyz;`);
};
hide.customProgramCacheKey = () => 'beasts-3';
