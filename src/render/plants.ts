/** Everything that grows, and the rocks. */
import * as THREE from 'three';
import { bow, bundle, crown, hanging, heart, leaf, mixed, roll, spun, stem, step, type Puff } from './leaf';
import { rand } from './kit';
import { FOLIAGE, SMOOTH, STONE } from './patterns';
import { egg, grow, sculpt, type Shape, type V } from './sculpt';

const { sin, cos, max, PI } = Math;

// --- Trees -------------------------------------------------------------------------------------

const WOOD = '#4a433f';
const WOOD_LIGHT = '#625850';
const MOSS_LIGHT = '#3f6a3c';

/** Bark: lighter on its ridges, darker near the ground and under the leaves. The shader adds its grooves and moss. */
const bark = (ridges: number, seed: number) => (t: number, a: number) => {
  const c = mixed(WOOD, WOOD_LIGHT, 0.5 + 0.5 * cos(a * ridges + sin(t * 5 + seed) * 0.8));
  return c.multiplyScalar((0.62 + 0.38 * step(0, 0.12, t)) * (1 - 0.4 * step(0.72, 1, t)));
};
const DEEP = 0.9;
/** A trunk that spreads into roots at the foot. */
const trunk = (path: V[], low: number, high: number, roots: number, spread: number, seed: number, far: boolean, tall: number) => {
  // The first DEEP metres are in the ground, so roots never end in the air on a slope.
  const up = (t: number) => t * tall - DEEP;
  const ridge = (a: number) => (0.5 + 0.5 * cos(a * roots + seed)) ** 1.6;
  // Thick moss that climbs the backs of the roots, with bark between them.
  const moss = (t: number, a: number) => 1 - step(-0.4, 0.3, up(t) - (0.05 + 0.75 * ridge(a) + 0.42 * sin(a * 2 + seed) + 0.2 * sin(a * 7 + seed * 2)) * Math.min(1, tall / 7));
  const near = [-DEEP, 0, 0.2, 0.42, 0.66, 0.9, 1.15, 1.45, 1.8, 2.3].map((h) => (h + DEEP) / tall);
  return stem(path, (t, a) => {
    const foot = Math.exp(-max(up(t) + 0.3, 0) * 1.25) * (1 + 0.25 * max(-up(t), 0));
    const toe = ridge(a);
    // The simple shape also casts the shadows, so it stays inside the full one.
    const wide = (low + (high - low) * t ** 0.7) * (far ? 0.84 : 1);
    return wide * (1 + 0.055 * cos(a * (roots * 2 + 1) + sin(t * 5 + seed) * 0.8)) + foot * spread * (0.16 + toe) + 0.15 * step(0.35, 0.6, moss(t, a));
  }, bark(roots * 2 + 1, seed), { sides: far ? 9 : roots * 6, rows: 5, stops: far ? undefined : [...near, 0.32, 0.45, 0.6, 0.8, 1].filter((t, i) => i < 10 || t > near[9] + 0.05), more: (t, a) => 0.44 * moss(t, a) });
};
const branch = (path: V[], low: number, high: number, far: boolean) => stem(path, (t) => low + (high - low) * t ** 0.55, (t, a) => mixed(WOOD, WOOD_LIGHT, 0.4 + 0.3 * cos(a * 3)).multiplyScalar(1 - 0.35 * t), { sides: far ? 5 : 8, rows: far ? 2 : 5, cap: !far });

/** Hanging creepers under the edge of a crown. */
const drapes = (puffs: Puff[], n: number, long: number, seed: number) => Array.from({ length: n }, (_, i) => {
  const [c, r] = puffs[i % puffs.length];
  const a = i * 2.4 + seed;
  const d = 0.45 + 0.42 * roll(i + seed);
  const at = (off: number): V => [c[0] + sin(a + off) * r[0] * d, c[1] - r[1] * 0.5 * (1 - d * 0.5), c[2] + cos(a + off) * r[2] * d];
  const l = long * (0.35 + 0.65 * roll(i * 3 + seed));
  // Three together, of different lengths.
  return bundle([hanging(at(0), l, i + seed), hanging(at(0.1), l * 0.62, i + seed + 50), hanging(at(-0.09), l * 0.42, i + seed + 90)]);
});

const TREE_TOP: Puff[] = [
  [[0, 5.35, 0], [1.35, 1.05, 1.3]], [[1.35, 4.65, 0.35], [1.05, 0.78, 1.0]], [[-1.2, 4.75, -0.45], [1.1, 0.82, 1.05]], [[0.1, 4.55, 1.2], [0.95, 0.7, 0.9]], [[0.25, 4.7, -1.25], [0.95, 0.72, 0.9]],
];
export function tree(cell = 0.36, bare = false): THREE.BufferGeometry {
  const far = cell > 0.5;
  return bundle([
    trunk([[0, -DEEP, 0], [0.14, 1.4, 0.03], [0.02, 2.9, -0.04], [-0.05, 5, 0.05]], 0.33, 0.06, 4, 0.42, 1, far, 5.9),
    branch([[0.05, 2.7, 0], [0.7, 3.4, 0.15], [1.3, 4.5, 0.35]], 0.15, 0.07, far), branch([[0, 2.95, 0], [-0.6, 3.6, -0.2], [-1.15, 4.5, -0.45]], 0.14, 0.07, far),
    ...crown(TREE_TOP, { leaves: bare ? 0 : far ? 32 : 72, long: far ? 0.7 : 0.48, wide: far ? 0.45 : 0.34, seed: 3, dark: '#2a4c2d', light: '#4a763d', core: far ? [7, 5] : [11, 8] }),
    ...(far ? [] : drapes(TREE_TOP, 9, 1.5, 3)),
  ]);
}

const JUNGLE_TOP: Puff[] = [
  [[0.2, 11, 0], [2.0, 1.6, 1.9]], [[2.4, 9.4, 0.8], [1.9, 1.3, 1.8]], [[-2.1, 9.7, -0.8], [1.9, 1.35, 1.85]], [[0.3, 8.9, -2.3], [1.8, 1.15, 1.65]], [[-0.4, 8.8, 2.3], [1.75, 1.1, 1.65]],
  [[2.9, 7.2, -0.6], [1.5, 0.95, 1.4]], [[-2.7, 6.9, 1.3], [1.5, 0.95, 1.4]],
];
export function jungle(cell = 0.5, bare = false): THREE.BufferGeometry {
  const far = cell > 0.6;
  return bundle([
    trunk([[0, -DEEP, 0], [0.12, 2.6, 0.05], [-0.06, 5.6, 0], [0, 10, 0.1]], 0.62, 0.07, 5, 0.95, 2, far, 10.9),
    branch([[0, 5.4, 0], [1.2, 6.4, -0.2], [2.8, 7.1, -0.5]], 0.24, 0.05, far), branch([[0, 5.1, 0], [-1.3, 5.9, 0.6], [-2.6, 6.8, 1.15]], 0.22, 0.05, far),
    branch([[0, 6.9, 0], [1.1, 7.9, 0.3], [2.2, 9, 0.7]], 0.25, 0.06, far), branch([[0, 7.1, 0], [-1, 8, -0.4], [-2.1, 9, -0.8]], 0.23, 0.06, far),
    // Forks that carry the rest of the crown.
    ...(far ? [] : ([[[0, 7.7, 0], [-0.1, 8.3, 0.9], [-0.4, 9, 2]], [[0, 7.4, 0], [0.15, 8.1, -0.9], [0.3, 9.1, -2]], [[1.1, 7.9, 0.3], [1.3, 8.6, 1], [1.2, 9.3, 1.7]], [[-1, 8, -0.4], [-1.2, 8.7, -1.1], [-1, 9.3, -1.8]], [[1.3, 6.45, -0.2], [1.9, 6.7, -0.9], [2.4, 7.2, -1.1]], [[-1.4, 5.95, 0.6], [-1.6, 6.5, 1.3], [-2.2, 7, 1.8]]] as V[][]).map((p) => branch(p, 0.12, 0.03, false))),
    ...crown(JUNGLE_TOP, { leaves: bare ? 0 : far ? 34 : 78, long: far ? 1.05 : 0.74, wide: far ? 0.45 : 0.34, seed: 31, dark: '#28482d', light: '#456e3a', core: far ? [7, 5] : [11, 8] }),
    ...(far ? [] : drapes(JUNGLE_TOP, 20, 3.2, 8)),
  ]);
}

const PALM = '#263f1c';
const PALM_TIP = '#6c8a3e';
export function palm(far = false): THREE.BufferGeometry {
  const lean = (y: number) => 0.95 * (y / 6) ** 2;
  const top: V = [lean(6.1), 6.1, 0];
  const rings = 12;
  const parts = [
    // Rings that sit in each other like cups, each with a crisp lip.
    stem(Array.from({ length: 7 }, (_, i) => [lean(i * 1.04 - 0.15), i * 1.04 - 0.15, 0] as V), (t) => {
      const k = (t * rings) % 1;
      return (0.225 - 0.08 * t + 0.26 * Math.exp(-t * 13) + (far ? 0.02 : (0.016 + 0.024 * roll(Math.floor(t * rings))) * k ** 1.4 * (k > 0.955 ? 0.35 : 1))) * (far ? 0.88 : 1);
    }, (t, a) => {
      const k = (t * rings) % 1;
      const c = mixed('#463b33', '#6b5c4e', step(0, 0.55, k)).multiplyScalar(k > 0.955 || k < 0.03 ? 0.5 : k > 0.8 ? 1.22 : 1);
      return c.lerp(new THREE.Color(MOSS_LIGHT), (1 - step(0.02, 0.16, t + 0.05 * sin(a * 3) + 0.03 * sin(a * 7 + 1))) * 0.7);
    }, { sides: far ? 7 : 12, rows: 6, stops: far ? undefined : [...Array.from({ length: rings * 5 }, (_, i) => (Math.floor(i / 5) + [0, 0.12, 0.5, 0.84, 0.95][i % 5]) / rings), 1], kind: SMOOTH }),
  ];
  const n = far ? 9 : 13;
  for (let i = 0; i < n; i++) {
    const high = i % 3;
    const a = i * 2.39996;
    const out = [2.35, 2.75, 2.2][high] + roll(i) * 0.4;
    const path = bow(a, out, [0.5, 1.15, 1.75][high], [2.1, 1.75, 1.25][high] + roll(i + 9) * 0.3, top, 5);
    parts.push(leaf(path, (t) => 0.5 * (0.28 + 0.72 * step(0, 0.3, t)) * (1 - t ** 2.6) ** 0.75 + 0.01, `#${mixed(PALM, '#46672c', high * 0.3 + roll(i + 4) * 0.35).getHexString()}`, {
      splits: far ? 6 : 11, deep: 0.5, fold: 0.62, sweep: 0.75, curved: !far, tip: PALM_TIP, root: 0.5, sway: [0.04, 0.9],
    }));
    if (!far) parts.push(stem(path.slice(0, 5).map(([x, y, z]) => [x, y + 0.012, z] as V), (t) => 0.035 * (1 - t * 0.85), (t) => mixed('#7c7a3c', '#8d9446', t), { sides: 4, rows: 6, kind: FOLIAGE, cap: false, sway: 0.55 }));
  }
  parts.push(spun([[0.12, -0.3, '#5d4a34'], [0.24, -0.1, '#6d5a3a'], [0.2, 0.14, '#4e6130'], [0.02, 0.3, '#5d7034']], SMOOTH, 8, top));
  for (let i = 0; i < (far ? 0 : 4); i++) parts.push(nut([top[0] + sin(i * 1.7) * 0.27, top[1] - 0.24, cos(i * 1.7) * 0.27], 0.16));
  return bundle(parts);
}
const nut = (at: V, r: number) => spun([[0.01, -r, '#4a3324'], [r * 0.72, -r * 0.7, '#593e2b'], [r, 0, '#70503a'], [r * 0.72, r * 0.7, '#80604a'], [0.01, r, '#80604a']], SMOOTH, 9, at);

export const dead = () => {
  const arms: V[][] = [[[0.17, 2.2, 0], [0.8, 3.0, 0.1], [1.45, 3.75, 0.3]], [[0.05, 2.9, 0], [-0.55, 3.35, -0.2], [-1.1, 4.05, -0.5]], [[0.95, 3.15, 0.16], [1.1, 3.6, 0], [1.2, 4.3, -0.2]]];
  return bundle([
    trunk([[0, -DEEP, 0], [0.18, 1.3, 0], [0.16, 2.5, 0], [-0.12, 3.6, 0.1], [-0.25, 4.7, 0.2]], 0.3, 0.05, 4, 0.42, 5, false, 5.6),
    ...arms.map((p, i) => branch(p, [0.14, 0.12, 0.07][i], 0.03, false)),
    ...([[1.0, 3.2, 0.17], [1.38, 3.68, 0.28], [-0.62, 3.42, -0.24], [-1.02, 3.95, -0.45], [0.55, 2.72, 0.05]] as V[]).map((p, i) => hanging(p, 0.7 + roll(i + 2) * 0.9, i * 7 + 2, '#36472a', '#5f7340', 0.09)),
  ]);
};

// --- Under the trees ---------------------------------------------------------------------------

const BUSH: Puff[] = [[[0, 0.55, 0], [0.78, 0.68, 0.78]], [[0.55, 0.38, 0.35], [0.52, 0.45, 0.52]], [[-0.5, 0.42, -0.3], [0.58, 0.5, 0.56]]];
export const bush = (far = false) => bundle([
  ...crown(BUSH, { leaves: far ? 18 : 64, long: far ? 0.4 : 0.33, wide: far ? 0.45 : 0.36, seed: 60, dark: '#1d3c24', light: '#4a773f', core: far ? [8, 6] : [11, 7], sway: 0.16 }),
]);

/** A rosette of long broad leaves that arch over. */
export const fern = (far = false) => bundle(Array.from({ length: far ? 6 : 10 }, (_, i) => {
  const a = i * 2.39996;
  const low = i % 3;
  const [out, up, over] = [[1.05, 0.42, 0.42], [0.85, 0.78, 0.42], [0.5, 1.08, 0.3]][low];
  const k = 0.88 + 0.28 * roll(i + 2);
  const at = (r: number, y: number): V => [sin(a + r * 0.25) * r * k, y * k, cos(a + r * 0.25) * r * k];
  return leaf([at(0, -0.03), at(out * 0.3, up * 0.72), at(out * 0.68, up), at(out * 1.05, up - over * 0.3), at(out * 1.4, up - over * 0.95)], (t) => 0.15 * (0.3 + 0.95 * step(0, 0.5, t)) * (1 - t ** 2.4) ** 0.8 + 0.004, `#${mixed('#1d4021', '#35602e', roll(i + 21)).getHexString()}`, {
    rows: far ? 4 : 11, curved: !far, vein: !far, fold: 0.42, tip: '#4f7a3a', root: 0.4, sway: [0.02, 0.4],
  });
}));

/** Broad split leaves round a red heliconia, as on the original's style sheet. */
export const flower = (far = false) => {
  const parts: THREE.BufferGeometry[] = [];
  const n = far ? 4 : 7;
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + 0.3;
    const tall = 0.55 + (i % 3) * 0.27;
    const at = (r: number, y: number): V => [sin(a) * r, tall * y, cos(a) * r];
    // A thin stalk, then a wide heart-shaped blade cut into fingers.
    parts.push(stem([at(0, 0), at(0.2, 0.72), at(0.42, 1)], () => 0.016, () => mixed('#3b5a2c', '#567840', 0.5), { sides: 4, rows: far ? 2 : 6, kind: FOLIAGE, cap: false, sway: 0.1 }));
    parts.push(leaf([at(0.3, 1.02), at(0.6, 1.02), at(0.95, 0.86), at(1.25, 0.5)], heart(0.52), `#${mixed('#17381e', '#3a6a35', (i * 0.37) % 1).getHexString()}`, { splits: far ? 4 : 6, deep: 0.78, round: !far, fold: 0.3, sweep: 0.3, curved: !far, vein: !far, tip: '#3d6b3a', root: 0.42, sway: [0.1, 0.3] }));
  }
  parts.push(stem([[0, 0, 0], [0.02, 0.8, 0], [0, 1.75, 0]], () => 0.028, () => mixed('#4d6430', '#6f8340', 0.5), { sides: 5, rows: 4, kind: FOLIAGE, sway: 0.25 }));
  for (let i = 0; i < 7; i++) {
    const s = i % 2 ? 1 : -1;
    const y = 1.02 + i * 0.105;
    const l = 0.36 - i * 0.035;
    // Boat-shaped: deep, closed below and joined to the stem.
    const skin = i > 4 ? '#a52d30' : '#94222a';
    parts.push(stem([[-s * 0.02, y - 0.03, 0], [s * l * 0.4, y + 0.02, 0], [s * l * 0.8, y + 0.12, 0], [s * l * 1.05, y + 0.27, 0]], (t) => (0.085 - i * 0.004) * sin(PI * (0.14 + 0.86 * t) ** 0.8) ** 0.75 + 0.003,
      (t, a) => mixed(skin, '#d08a3a', step(0.72, 1, t) * 0.8).multiplyScalar(0.8 + 0.3 * step(-0.6, 0.8, cos(a + (s > 0 ? 0 : PI)))), { sides: far ? 4 : 8, rows: far ? 3 : 7, kind: FOLIAGE, sway: 0.24 }));
  }
  return bundle(parts);
};

export const reeds = (far = false) => bundle([
  ...Array.from({ length: far ? 8 : 15 }, (_, i) => {
    const a = i * 2.4;
    const from: V = [sin(a) * 0.05 * (i % 5), -0.1, cos(a) * 0.05 * (i % 5)];
    return leaf(bow(a, 0.3 + rand(i) * 0.4, 1.35 + rand(i + 2) * 0.55, 0.35 + 0.4 * (i % 2), from, 3), (t) => 0.045 * (1 - t ** 2.2) + 0.004, `#${mixed('#3a4f25', '#5a6b31', roll(i)).getHexString()}`, { rows: 5, fold: 0.5, tip: '#93904a', root: 0.45, sway: [0.02, 0.6] });
  }),
  ...[0, 1, 2, 3].flatMap((i) => {
    const [x, z, y] = [sin(i * 1.9) * 0.24, cos(i * 1.9) * 0.24, 1.35 + i * 0.14];
    return [
      stem([[x * 0.4, -0.1, z * 0.4], [x, y, z]], () => 0.012, () => mixed('#5b6a34', '#7d8443', 0.4), { sides: 4, rows: 3, kind: FOLIAGE, sway: 0.3 }),
      spun([[0.01, 0, '#4a3020'], [0.05, 0.03, '#5c3c28'], [0.056, 0.14, '#6d4931'], [0.05, 0.27, '#6d4931'], [0.012, 0.31, '#8a7a48'], [0.004, 0.42, '#8a7a48']], FOLIAGE + 0.3, 7, [x, y - 0.03, z]),
    ];
  }),
]);

/** A soft clump of grass: short broad blades that arch apart into a round cushion. */
export const tuft = (blades = 14, rows = 5) => bundle(Array.from({ length: blades }, (_, i) => {
  const a = i * 2.39996 + roll(i) * 0.6;
  const out = i / blades;
  const d = 0.24 * Math.sqrt(out);
  const tall = 0.31 - 0.12 * out + 0.08 * roll(i + 5);
  const lean = 0.1 + 0.3 * out;
  const at = (up: number, over: number): V => [sin(a) * (d + lean * over), tall * up - 0.15 * (1 - up) ** 2, cos(a) * (d + lean * over)];
  const g = leaf([at(0, 0), at(0.5, 0.13), at(0.85, 0.42), at(1, 0.88)], (t) => 0.036 * (0.55 + 1.5 * t * (1 - t)) * (1 - t ** 1.7) ** 0.9 + 0.002, '#25381f', { rows, fold: 0.3, tip: `#${mixed('#3a6636', '#587c43', roll(i + 9)).getHexString()}`, root: 0.75, sway: [0, 0.3] });
  // Lit like the ground it stands on, so it reads as one soft carpet.
  const normal = g.attributes.normal;
  for (let k = 0; k < normal.count; k++) {
    const v = new THREE.Vector3(normal.getX(k) * 0.3, 1, normal.getZ(k) * 0.3).normalize();
    normal.setXYZ(k, v.x, v.y, v.z);
  }
  return g;
}));

// --- Rocks -------------------------------------------------------------------------------------

/** The larger of two distances, with a round edge of size k. */
const blunt = (a: number, b: number, k: number) => {
  const h = max(k - Math.abs(a - b), 0) / k;
  return max(a, b) + h * h * k * 0.25;
};
type Carved = Shape & { faces: THREE.Vector3[] };
/** A lump with broad flat faces and rounded edges. */
const carved = ([cx, cy, cz]: V, [rx, ry, rz]: V, seed: number, soft: number): Carved => {
  const lump = egg([cx, cy, cz], [rx, ry, rz]);
  const faces = Array.from({ length: 17 }, (_, i) => {
    // One slanting top, a few shoulders, and steep sides.
    const a = i * 2.39996 + seed + rand(i + seed) * 0.7;
    const n = new THREE.Vector3(sin(a), i === 0 ? 2.6 : i < 4 ? 1 : i % 3 ? 0.02 + 0.3 * rand(i + seed + 9) : 0.55, cos(a)).normalize();
    return [n.x / rx, n.y / ry, n.z / rz, Math.hypot(n.x / rx, n.y / ry, n.z / rz), (i ? 0.6 : 0.64) + 0.16 * rand(i + seed + 30)] as const;
  });
  // One plain list: this runs a million times while the menu comes up.
  const flat = Float64Array.from(faces.flat());
  const shape = (x: number, y: number, z: number) => {
    let d = lump(x, y, z);
    for (let i = 0; i < flat.length; i += 5) d = blunt(d, ((x - cx) * flat[i] + (y - cy) * flat[i + 1] + (z - cz) * flat[i + 2] - flat[i + 4]) / flat[i + 3], soft);
    return d;
  };
  return Object.assign(shape, { faces: faces.map(([a, b, c]) => new THREE.Vector3(a, b, c).normalize()) });
};
/** Stone lumps with a thick soft coat of moss running down from the top. How much moss there is goes into the pattern number, and the shader draws its edge. */
function mossy(lumps: Carved[], color: string, coat: number, from: number, lo: V, hi: V, cell: number, crowd: number): THREE.BufferGeometry {
  const stone: Shape = (x, y, z) => {
    let d = 1e9;
    for (let i = 0; i < lumps.length; i++) d = Math.min(d, lumps[i](x, y, z));
    return d;
  };
  const w = 6.4 / (hi[0] - lo[0]);
  const high = hi[1] - from;
  const moss = (x: number, y: number, z: number) => step(-0.22, 0.22, (y - from) / high - 0.3 * (sin(x * w + z * w * 0.6) * 0.6 + sin(z * w * 1.7 - x * w * 0.8) * 0.5 + sin((x + z) * w * 3.1) * 0.22));
  const coated = grow(stone, (x, y, z) => coat * step(0.2, 0.9, moss(x, y, z)) * (0.9 + 0.5 * sin(x * w * 3 + y * 3) * sin(z * w * 3.3 + y)));
  const g = sculpt([{ color, worn: STONE, shape: coated, shade: (_x, y) => 0.72 + 0.28 * step(0, (hi[1] - lo[1]) * 0.4, y) }], lo, hi, cell, crowd);
  const { position: p, color: c, normal: n } = g.attributes;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    // Light falls on each broad face as if it were flat, and turns only at its edges.
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    // The bare stone's own slope, so the edge of the moss leaves no dents in the light.
    v.set(stone(x + 0.04, y, z) - stone(x - 0.04, y, z), stone(x, y + 0.04, z) - stone(x, y - 0.04, z), stone(x, y, z + 0.04) - stone(x, y, z - 0.04)).normalize();
    const nearest = lumps.map((f) => f(x, y, z));
    const mine = lumps[nearest.indexOf(Math.min(...nearest))];
    nearest.sort((a, b) => a - b);
    const face = mine.faces.reduce((a, b) => (b.dot(v) > a.dot(v) ? b : a));
    // Edges between two faces are rubbed pale, but not the creases between two lumps.
    const edge = step(0.985, 0.93, face.dot(v)) * (nearest.length > 1 ? step(0.12, 0.3, nearest[1] - nearest[0]) : 1);
    v.lerp(face, 0.9 * step(0.72, 0.93, face.dot(v))).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
    // Each broad face has a tone of its own.
    const k = (0.8 + 0.34 * n.getY(i) + 0.24 * sin(Math.atan2(n.getX(i), n.getZ(i)) * 5 + 1) + 0.6 * edge) * (nearest.length > 1 ? 0.45 + 0.55 * step(0, 0.22, nearest[1] - nearest[0]) : 1);
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
    c.setW(i, STONE + 0.04 + 0.4 * moss(p.getX(i), p.getY(i), p.getZ(i)) * step(-0.2, 0.2, n.getY(i)));
  };
  return g;
}
export const rock = () => mossy([carved([0, -0.05, 0], [1.3, 1.45, 1.15], 3, 0.06), carved([0.72, -0.1, 0.5], [0.65, 0.75, 0.6], 8, 0.04)], '#666970', 0.08, 0.2, [-1.15, -0.35, -1.05], [1.3, 1.15, 1.1], 0.11, 0.2);
export const boulder = () => mossy([carved([-0.1, -0.1, 0], [2.75, 3.3, 2.5], 5, 0.04), carved([1.5, -0.2, 1.2], [1.2, 1.6, 1.15], 9, 0.03), carved([-1.6, -0.2, 1.4], [0.85, 1.0, 0.8], 14, 0.03)], '#666970', 0.17, 0.95, [-2.4, -0.55, -2.1], [2.6, 2.7, 2.3], 0.14, 0.3);

export const stump = () => bundle([
  stem([[0, -0.25, 0], [0, 0.2, 0], [0.02, 0.58, 0]], (t, a) => 0.38 + 0.02 * cos(a * 9) + 0.5 * Math.exp(-t * 4) * (0.12 + (0.5 + 0.5 * cos(a * 4 + 1)) ** 1.6), bark(9, 2), { sides: 28, rows: 7, cap: false }),
  spun([[0.4, 0.56, '#54443a'], [0.385, 0.6, '#6d5847'], [0.35, 0.605, '#a98860'], [0.27, 0.605, '#8f6f4c'], [0.24, 0.605, '#b08f66'], [0.15, 0.605, '#94744f'], [0.12, 0.605, '#b5946a'], [0.01, 0.605, '#8f6f4c']], SMOOTH, 20, [0.02, 0, 0]),
]);
export const shroom = () => {
  const parts = [
    stem([[0, -0.1, 0], [0.05, 0.3, 0], [0.06, 0.62, 0]], (t) => 0.27 - 0.1 * step(0, 0.6, t), (t) => mixed('#a39680', '#d2c6a8', t), { sides: 12, rows: 5, kind: SMOOTH, cap: false }),
    spun([[0.16, 0.56, '#8c7a66'], [0.6, 0.55, '#a8947a'], [0.96, 0.52, '#c9b697'], [1.02, 0.57, '#7e332d'], [0.98, 0.68, '#923a32'], [0.8, 0.83, '#a24237'], [0.5, 0.96, '#ad4a3d'], [0.2, 1.01, '#b04d40'], [0.01, 1.02, '#b04d40']], SMOOTH, 20, [0.06, 0, 0]),
  ];
  const spots: [a: number, d: number, r: number][] = [[0.4, 0.55, 0.13], [1.7, 0.72, 0.1], [2.6, 0.38, 0.11], [3.6, 0.7, 0.13], [4.7, 0.5, 0.1], [5.6, 0.8, 0.09], [0, 0.03, 0.14]];
  for (const [a, d, r] of spots) {
    const y = 1.02 - 0.32 * d * d - 0.1 * d ** 6;
    const g = spun([[r, -0.02, '#d9ccaa'], [r * 0.7, 0.025, '#e6dabb'], [0.004, 0.035, '#e6dabb']], SMOOTH, 9);
    g.rotateX(d * 0.75).rotateY(a).translate(0.06 + sin(a) * d, y, cos(a) * d);
    parts.push(g);
  }
  return bundle(parts);
};
/** A cluster of small stones for the edges of paths. */
export const pebbles = () => bundle(Array.from({ length: 5 }, (_, i) => {
  const r = 0.05 + 0.075 * roll(i + 3) ** 2;
  const g = spun([[r * 0.8, -r * 0.4, '#4d4540'], [r, 0, '#6c615b'], [r * 0.82, r * 0.42, '#85786f'], [r * 0.4, r * 0.62, '#8d8077'], [0.003, r * 0.66, '#8d8077']], SMOOTH, 7, [0, 0, 0], 0.09);
  return g.rotateY(i * 2).scale(1.25, 1, 1).translate(sin(i * 2.4) * 0.3 * roll(i + 1), 0, cos(i * 2.4) * 0.3 * roll(i + 1));
}));

/** Round leaves lying on still water, some with a pale flower. */
export const lily = () => bundle([...Array.from({ length: 4 }, (_, i) => {
  const r = 0.2 + 0.15 * roll(i + 2);
  const sides = 10;
  const g = new THREE.CircleGeometry(r, sides, 0.2, PI * 2 - 0.4).rotateX(-PI / 2);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 4);
  for (let k = 0; k < p.count; k++) {
    const c = mixed(k ? '#3f6d40' : '#6b8f52', '#557f45', roll(i + 7) * 0.7);
    if (k) p.setY(k, 0.02 + 0.012 * sin(k * 1.9));
    col.set([c.r, c.g, c.b, SMOOTH], k * 4);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 4));
  return g.rotateY(i * 2.1).translate(sin(i * 1.75) * 0.5, i * 0.006, cos(i * 1.75) * 0.42);
}), ...Array.from({ length: 7 }, (_, i) => {
  const a = i * 2.39996;
  const o = i < 4 ? 0.14 : 0.07;
  return leaf([[sin(a) * 0.02, 0.05, cos(a) * 0.02], [sin(a) * o * 0.7, 0.09, cos(a) * o * 0.7], [sin(a) * o, i < 4 ? 0.15 : 0.2, cos(a) * o]], (t) => 0.045 * sin(PI * (0.12 + 0.86 * t)), '#d9a7a4', { rows: 2, tip: '#efe3d2', root: 0.9, sway: [0, 0] });
})]);

/** What casts the shadow, where the far shape would throw jagged ones. */
export const SHADE: Record<string, () => THREE.BufferGeometry> = { tree: () => tree(0.75, true), jungle: () => jungle(1.1, true) };

/** Simpler shapes for what stands far off. */
export const FAR: Record<string, () => THREE.BufferGeometry> = { palm: () => palm(true), bush: () => bush(true), fern: () => fern(true), flower: () => flower(true), reeds: () => reeds(true) };
