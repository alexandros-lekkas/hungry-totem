/**
 * The arms you see when you hit something or swim: a forearm and a hand in one closed, smooth piece that never bends.
 * Slow, so tools/hands.mjs runs it ahead of time and saves the result in src/hands. ownarms.ts shows it.
 */
import * as THREE from 'three';
import type { Mould } from './mould';
import { brick, cut, egg, limb, melt, polygonize, type Shape, type V } from './sculpt';
import { BLACK, DEEP, HULL, LEATHER, WEED, line, metal } from './junkman';
import { coat, type Stuff } from './stuff';

const { atan2, cos: cosine, hypot, max, min, PI, sin } = Math;
const step = (a: number, b: number, v: number) => { const t = max(0, min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// --- Shapes ----------------------------------------------------------------------------------------------------------
// A right hand with the middle of its palm at 0: fingers along +z, the back up, the thumb at +x, the forearm along -z.

/** A soft sausage along a curve, thinner towards its end. */
function sausage([a, b, c]: [V, V, V], ra: number, rb: number): Shape {
  const n = 7;
  const at = (t: number): V => [0, 1, 2].map((k) => a[k] * (1 - t) ** 2 + 2 * b[k] * t * (1 - t) + c[k] * t * t) as unknown as V;
  const r = (t: number) => ra + (rb - ra) * t;
  return melt(0.004, ...Array.from({ length: n }, (_, i) => limb(at(i / n), at((i + 1) / n), r(i / n), r((i + 1) / n))));
}
/** The hand without fingers and the forearm are one tube, so the wrist has no seam: how wide and how thick it is along its length. */
type Tube = [z: number, wide: number, thick: number][];
const tube = (rings: Tube, front: number, back: number, soft: number): Shape => (x, y, z) => {
  let i = 0;
  while (i < rings.length - 2 && z < rings[i + 1][0]) i++;
  const [a, b] = [rings[i], rings[i + 1]];
  const slope = (k: number, w: 1 | 2) => (k <= 0 || k >= rings.length - 1 ? 0 : (rings[k + 1][w] - rings[k - 1][w]) / (rings[k + 1][0] - rings[k - 1][0]));
  const [h, t] = [b[0] - a[0], max(0, min(1, (z - a[0]) / (b[0] - a[0])))];
  const at = (w: 1 | 2) => a[w] * (1 + 2 * t) * (1 - t) ** 2 + slope(i, w) * h * t * (1 - t) ** 2 + b[w] * t * t * (3 - 2 * t) + slope(i + 1, w) * h * t * t * (t - 1);
  const [rx, ry] = [at(1), at(2)];
  const f = hypot(x / rx, y / ry, 1e-3);
  const side = (f * (f - 1)) / hypot(x / rx / rx, y / ry / ry, 1e-3 / rx);
  // Rounded off at both ends.
  const end = max(z - front, back - z);
  const [p, q] = [max(0, side + soft), max(0, end + soft)];
  return hypot(p, q) - soft + min(0, max(side + soft, end + soft));
};

interface Palm { fingers: Shape; rings: Tube; front: number; soft: number; melt: number }
const OPEN: Palm = {
  rings: [[0.085, 0.024, 0.005], [0.04, 0.0395, 0.0145], [0.0, 0.0455, 0.0215], [-0.05, 0.04, 0.0255]], front: 0.07, soft: 0.005, melt: 0.034,
  fingers: melt(0.026,
    melt(0.011, ...[0, 1, 2, 3].map((i) => {
      const [x, long] = [0.0365 - i * 0.0245, [0.94, 1, 0.97, 0.84][i]];
      return sausage([[x * 0.8, -0.007, 0.0], [x * 1.08, 0.006, 0.026 + 0.055 * long], [x * 1.14, -0.008, 0.026 + 0.1 * long]], 0.0172, 0.0148);
    })),
    sausage([[0.012, -0.003, -0.036], [0.056, -0.008, -0.014], [0.064, -0.014, 0.034]], 0.02, 0.0165)),
};
const FIST: Palm = {
  rings: [[0.03, 0.045, 0.031], [0.0, 0.0455, 0.0325], [-0.055, 0.0395, 0.029]], front: 0.026, soft: 0.022, melt: 0.018,
  fingers: melt(0.012,
    // Filled, so no hollow shows at the little finger.
    egg([-0.004, -0.004, 0.01], [0.046, 0.033, 0.036]),
    melt(0.0065, ...[0, 1, 2, 3].map((i) => {
      const x = 0.0385 - i * 0.0257;
      return sausage([[x, 0.02, 0.022], [x, 0.012, 0.068], [x, -0.027, 0.036]], 0.0195, 0.0185);
    })),
    sausage([[0.024, -0.006, -0.03], [0.07, -0.024, 0.01], [0.026, -0.046, 0.05]], 0.0205, 0.0175)),
};

/** One thing on the arm, with its colour. */
interface Piece { shape: Shape; color: string | ((x: number, y: number, z: number) => string); stuff: Stuff }
interface Look {
  /** How big the hand is, how thick the wrist and the arm near the elbow, and how far back it reaches, in metres. */
  hand: number; wrist: number; arm: number; long: number;
  skin?: string; stuff?: Stuff;
  /** Behind this it is plain, and its points may stand further apart. */
  plain?: number;
  more?: Piece[];
  /** Only on the left arm. */
  left?: Piece[];
  /** The whole right arm, if it is no hand. */
  whole?: Piece[];
  /** The left arm, if it is another one. */
  other?: Look;
}
/** A soft roll of cloth round the arm at `z`. */
const roll = (z: number, r: number, thick: number, wide: number, flat = 1): Shape => (x, y, q) => {
  const [a, b] = [(hypot(x, y / flat) - r) / thick, (q - z) / wide];
  return (hypot(a, b) - 1) * min(thick, wide) * 0.8;
};
const blend = (a: string, b: string, t: number) => `#${C1.set(a).lerp(C2.set(b), t).getHexString()}`;
const [C1, C2] = [new THREE.Color(), new THREE.Color()];

const LOOKS: Record<string, Look> = {
  0: {
    hand: 0.96, wrist: 0.0335, arm: 0.044, long: 0.62,
    // The jogger's watch.
    left: [
      { shape: roll(-0.105, 0.0295, 0.0105, 0.0155, 0.87), color: '#3a3d43', stuff: 'gloss' },
      { shape: brick([0, 0.0365, -0.105], [0.0215, 0.007, 0.0235], 0.0068), color: '#3a3d43', stuff: 'gloss' },
      { shape: brick([0, 0.043, -0.105], [0.0165, 0.0024, 0.0185], 0.0022), color: '#4fc79a', stuff: 'gloss' },
    ],
  },
  1: { hand: 1.12, wrist: 0.043, arm: 0.061, long: 0.62 },
  2: { hand: 0.88, wrist: 0.031, arm: 0.04, long: 0.62 },
  3: { hand: 1.04, wrist: 0.038, arm: 0.051, long: 0.62 },
  4: { hand: 0.94, wrist: 0.033, arm: 0.042, long: 0.62 },
  5: { hand: 0.88, wrist: 0.031, arm: 0.039, long: 0.62 },
  6: { hand: 0.88, wrist: 0.033, arm: 0.042, long: 0.62 },
  7: { hand: 0.98, wrist: 0.037, arm: 0.048, long: 0.62 },
  // Bare fists out of thick rolled sleeves.
  fisherman: {
    hand: 2.2, wrist: 0.084, arm: 0.1, long: 0.95, skin: '#48362f', plain: -0.46,
    more: [
      { shape: melt(0.03, roll(-0.3, 0.102, 0.048, 0.05), roll(-0.365, 0.116, 0.044, 0.045), limb([0, 0, -0.42], [0, 0, -0.95], 0.128, 0.15)), color: '#595149', stuff: 'cloth' },
    ],
  },
  hermit: { hand: 2.2, wrist: 0.086, arm: 0.112, long: 0.95, skin: '#977566' },
  // Thick gloves with a rolled edge, and striped sleeves.
  clown: {
    hand: 1.55, wrist: 0.07, arm: 0.078, long: 0.95, skin: '#827b6f', stuff: 'cloth', plain: -0.34,
    more: [
      { shape: roll(-0.18, 0.084, 0.036, 0.036), color: '#8c8579', stuff: 'cloth' },
      {
        shape: melt(0.05, egg([0, 0, -0.27], [0.112, 0.112, 0.085]), limb([0, 0, -0.32], [0, 0, -0.95], 0.112, 0.125)), stuff: 'cloth',
        color: (x, y) => {
          const s = sin(atan2(y, x) * 6);
          return blend('#5b2f2b', '#7c6433', step(-0.3, 0.3, s));
        },
      },
    ],
  },
};

/** Cables twisted into a rope along the arm. */
const strand = (o: number, r: number): Shape => line(r, r * 1.15, ...Array.from({ length: 15 }, (_, i): V => [sin(i * 0.95 + o) * 0.05, sin(i * 0.95 + o + PI / 2) * 0.05, -0.17 - i * 0.056]));
// The claw of an anchor in the end of a drain, and a lost glove on a rope of cables.
LOOKS.junkman = {
  hand: 2.2, wrist: 0.1, arm: 0.1, long: 0.95, plain: -0.3,
  whole: [
    { color: metal(HULL, 3.4), stuff: 'metal', shape: melt(0.02, limb([0, 0, -0.1], [0, 0, -0.95], 0.112, 0.1), roll(-0.12, 0.112, 0.022, 0.024), roll(-0.4, 0.106, 0.014, 0.018)) },
    // Four iron prongs out of a hub, rubbed bright along the back and at the tips: nobody takes them for fingers.
    { color: (_x, y, z) => blend(DEEP, '#8d959b', min(0.92, step(0.1, 0.3, z) * 0.75 + step(0.0, 0.05, z) * step(0.03, 0.06, y - max(0, z - 0.16) * -0.5) * 0.6)), stuff: 'metal', shape: melt(0.016, limb([0, 0, -0.12], [0, 0, 0.0], 0.062, 0.074), roll(-0.03, 0.07, 0.022, 0.024),
      ...[[-0.092, 0.0, 0.94], [0.0, 0.05, 1.08], [0.092, 0.0, 1]].map(([x, y, l]) => line(0.03, 0.006, [x * 0.45, y * 0.6, -0.01], [x * 1.25, y + 0.032, 0.09 * l], [x * 1.45, y + 0.034, 0.19 * l], [x * 1.3, y - 0.004, 0.275 * l], [x * 1.05, y - 0.07, 0.325 * l])),
      line(0.03, 0.007, [0.02, -0.04, 0.0], [0.05, -0.1, 0.07], [0.055, -0.115, 0.15], [0.045, -0.085, 0.22])) },
    { color: WEED, stuff: 'leather', shape: melt(0.004, line(0.02, 0.013, [-0.1, 0.05, -0.17], [-0.04, 0.114, -0.19], [0.04, 0.114, -0.2], [0.105, 0.045, -0.21]), line(0.019, 0.007, [-0.03, 0.118, -0.19], [-0.05, 0.116, -0.13], [-0.035, 0.09, -0.07], [-0.05, 0.075, -0.03])) },
    { color: '#8b897c', stuff: 'leather', shape: melt(0.012, ...[[0.35, -0.28, 0.034], [0.72, -0.31, 0.028], [0.1, -0.33, 0.026], [0.5, -0.35, 0.024]].map(([a, z, r]) => cut(limb([sin(a) * 0.1, cosine(a) * 0.1, z], [sin(a) * 0.123, cosine(a) * 0.123, z], r, r * 0.5), egg([sin(a) * 0.14, cosine(a) * 0.14, z], [r * 0.32, r * 0.32, r * 0.32])))) },
  ],
  other: {
    hand: 2.1, wrist: 0.085, arm: 0.05, long: 0.95, skin: LEATHER, stuff: 'leather', plain: -0.24,
    more: [
      { shape: roll(-0.2, 0.082, 0.026, 0.03), color: LEATHER, stuff: 'leather' },
      { shape: melt(0.004, strand(0, 0.047), strand(2.1, 0.043)), color: BLACK, stuff: 'gloss' },
      { shape: strand(4.2, 0.045), color: '#7a3226', stuff: 'gloss' },
    ],
  },
};

/** Round and closed: the points are pulled right onto the surface. Along the plain forearm they stand further apart. */
function mesh(shape: Shape, r: number, front: number, back: number, cell: number, thin = 4, plain = -0.1 * front / 0.14): ReturnType<typeof polygonize> {
  const from = thin === 1 ? 9 : plain;
  const real = (z: number) => (z > from ? z : from + (z - from) * thin);
  const near: Shape = (x, y, z) => shape(x, y, real(z)) * (z > from ? 1 : 1 / thin);
  const pad = cell * 3;
  const made = polygonize(near, [-r - pad, -r - pad, (thin === 1 ? back : from + (back - from) / thin) - pad], [r + pad, r + pad, front + pad], cell);
  const { position: p, normal: n } = made;
  const e = cell * 0.2;
  for (let i = 0; i < p.length; i += 3) {
    let [x, y, z] = [p[i], p[i + 1], real(p[i + 2])];
    let [a, b, c] = [0, 0, 1];
    for (let turn = 0; turn < 4; turn++) {
      const d = shape(x, y, z);
      [a, b, c] = [shape(x + e, y, z) - shape(x - e, y, z), shape(x, y + e, z) - shape(x, y - e, z), shape(x, y, z + e) - shape(x, y, z - e)];
      const l = hypot(a, b, c) || 1;
      [a, b, c] = [a / l, b / l, c / l];
      if (turn === 3) break;
      const go = max(-cell, min(cell, (d * 2 * e) / l));
      x -= a * go; y -= b * go; z -= c * go;
    }
    p.set([x, y, z], i);
    n.set([a, b, c], i);
  }
  return made;
}


function model(parts: Piece[], k: number, r: number, front: number, back: number, cell: number, thin?: number, plain?: number): Mould {
  const [position, normal, color, index]: [number[], number[], number[], number[]] = [[], [], [], []];
  const c = new THREE.Color();
  for (const part of parts) {
    const m = mesh(part.shape, r, front, back, cell, thin, plain);
    const base = position.length / 3;
    for (let i = 0; i < m.position.length; i += 3) {
      const [x, y, z] = [m.position[i], m.position[i + 1], m.position[i + 2]];
      const [a, b, d] = [m.normal[i], m.normal[i + 1], m.normal[i + 2]];
      // Softly darker where fingers lie side by side.
      const deep = 0.022 * k;
      const open = max(0, min(1, part.shape(x + a * deep, y + b * deep, z + d * deep) / deep));
      c.set(typeof part.color === 'string' ? part.color : part.color(x, y, z));
      position.push(x, y, z);
      normal.push(a, b, d);
      color.push(...coat(part.stuff, c, 0.55 + 0.45 * open));
    }
    for (const i of m.index) index.push(base + i);
  }
  // Points in the order they are used, as pack.ts wants them.
  const names = new Map<number, number>();
  const order = Uint32Array.from(index, (i) => { if (!names.has(i)) names.set(i, names.size); return names.get(i)!; });
  const sorted = (from: number[], wide: number) => { const to = new Float32Array(names.size * wide); for (const [old, now] of names) for (let w = 0; w < wide; w++) to[now * wide + w] = from[old * wide + w]; return to; };
  return { position: sorted(position, 3), normal: sorted(normal, 3), color: sorted(color, 4), index: order };
}

/** Right arms. The left ones are their mirror image. */
export function armsOf(key: string, fine = 1): Record<string, Mould | undefined> {
  const look = LOOKS[key];
  if (!look.whole || !look.other) return handsOf(look, fine);
  const { open } = handsOf(look.other, fine * 1.12);
  return { open: model(look.whole, 1, 0.19, 0.36, -1.1, 0.0112 * fine, 4, look.plain), other: open };
}
function handsOf(look: Look, fine: number): Record<string, Mould | undefined> {
  const { hand: k, wrist, arm, long } = look;
  const whole = ({ fingers, rings, front, soft, melt: much }: Palm): Mould => model([
    {
      shape: melt(much * k, (x, y, z) => fingers(x / k, y / k, z / k) * k, tube([
        ...rings.map(([z, x, y]) => [z * k, x * k, y * k] as Tube[0]),
        [-0.125 * k, wrist * 1.04, wrist * 0.92], [-0.125 * k - (long - 0.12 * k) * 0.45, arm, arm * 0.95], [-long, arm * 1.04, arm],
      ], front * k, -long, soft * k)),
      color: look.skin ?? '#ffffff', stuff: look.stuff ?? 'skin',
    },
    ...(look.more ?? []),
  ], k, max(0.085 * k, arm + 0.06), 0.14 * k, -long - arm - 0.06, 0.0058 * k * fine, 4, look.plain);
  return { open: whole(OPEN), fist: whole(FIST), left: look.left && model(look.left, k, 0.062, -0.07, -0.14, 0.004 * fine, 1) };
}
export const ARMS = Object.keys(LOOKS);
