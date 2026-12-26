/** Everything that grows, and the rocks. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bow, bundle, crown, heart, leaf, mixed, plumes, roll, spun, stem, step, type Puff } from './leaf';
import { FOLIAGE, SMOOTH, STONE } from './patterns';
import { egg, grow, rand, sculpt, type Shape, type V } from './sculpt';

const { sin, cos, max, min, PI } = Math;

// --- Trees -------------------------------------------------------------------------------------

const WOOD = '#55463f';
const WOOD_LIGHT = '#846955';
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

/** Moss that hangs in thick uneven ropes, thinning to a drip. */
const strand = (at: V, long: number, seed: number, fat = 0.075, far = false) => {
  const a = roll(seed) * 6.28;
  const drift = 0.08 * long * (0.4 + roll(seed + 1));
  return stem([at, [at[0] + sin(a) * drift, at[1] - long * 0.5, at[2] + cos(a) * drift], [at[0] + sin(a + 1) * drift, at[1] - long, at[2] + cos(a + 1) * drift]],
    (t, b) => fat * (1 - t) ** 0.7 * (0.62 + 0.38 * roll(Math.round(t * long * 9) + seed) + 0.25 * sin(b * 2 + t * 19 + seed)) + 0.005, (t, b) => mixed('#222e18', '#445229', t * 0.6 + 0.3 * roll(Math.round(t * long * 9) + seed + 30)).multiplyScalar(0.85 + 0.2 * cos(b)),
    { sides: far ? 3 : 4, rows: far ? 3 : max(4, Math.round(long * 8)), kind: FOLIAGE, cap: false, sway: 0.35 });
};
/** A thick crooked bough low over the ground, its back deep in moss that hangs down in a torn curtain. */
const bough = (from: V, long: number, seed: number, far: boolean) => {
  const [x, y, z] = from;
  const path: V[] = [from, [x + 0.35, y + 0.75, z + long * 0.26], [x - 0.35, y + 0.5, z + long * 0.55], [x + 0.1, y + 0.15, z + long * 0.8], [x + 0.55, y + 0.3, z + long]];
  const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.5);
  const twig = (t: number, dx: number, dy: number, dz: number) => { const p = curve.getPoint(t); return stem([[p.x, p.y, p.z], [p.x + dx * 0.5, p.y + dy * 0.2, p.z + dz * 0.6], [p.x + dx, p.y + dy, p.z + dz]], (u) => 0.075 * (1 - u) + 0.008, () => mixed(WOOD, WOOD_LIGHT, 0.3), { sides: far ? 3 : 5, rows: far ? 2 : 4, cap: false }); };
  const n = far ? 7 : 19;
  return bundle([
    stem(path, (t, a) => (0.27 - 0.22 * t ** 1.2) * (1 + 0.14 * sin(t * 15 + a) + 0.1 * sin(a * 2 + t * 9)), (t, a) => mixed(WOOD, WOOD_LIGHT, 0.4 + 0.3 * cos(a * 3)).multiplyScalar((far ? 0.45 : 0.9) - 0.3 * t), { sides: far ? 5 : 9, rows: far ? 4 : 11, cap: false, more: (t, a) => (far ? 0.1 : 0.42) * step(0.25, 0.75, 0.5 + 0.5 * sin(a - 1.6) + 0.2 * sin(t * 13)) }),
    twig(0.5, 0.9, -0.35, 0.7), twig(0.74, -0.8, 0.25, 0.8), twig(0.9, -0.3, -0.45, 0.5),
    ...Array.from({ length: n }, (_, i) => {
      const t = 0.1 + 0.86 * ((i + roll(i + seed) * 0.8) / n);
      const p = curve.getPoint(t);
      // Long and short ones stand together, so it hangs in tatters.
      const reach = 0.25 + 1.35 * (0.5 + 0.5 * sin(i * 1.1 + seed)) * roll(i * 5 + seed) ** 0.8;
      const side = (roll(i * 7 + seed) - 0.5) * 0.3 * (1 - t);
      const rope = strand([p.x + side, p.y - 0.02, p.z], reach, i * 3 + seed, far ? 0.15 : 0.135, far);
      if (far) return rope;
      return bundle([rope, ...Array.from({ length: Math.round(reach * 6) }, (_, k) => {
        const h = p.y - 0.05 - (reach * 0.85 * k) / (reach * 6);
        const b = k * 2.4 + i;
        const l = 0.21 - 0.09 * roll(k + i);
        return leaf([[p.x + side, h, p.z], [p.x + side + sin(b) * l * 0.6, h - l * 0.3, p.z + cos(b) * l * 0.6], [p.x + side + sin(b) * l * 0.8, h - l * 1.3, p.z + cos(b) * l * 0.8]], (t) => 0.06 * sin(PI * (0.12 + 0.86 * t)), '#263619', { rows: 2, tip: '#48592c', root: 0.8, sway: [0.1, 0.2] });
      })]);
    }),
  ]);
};

const TREE_TOP: Puff[] = [
  [[0.1, 5.7, 0], [1.25, 1.15, 1.2]], [[1.2, 4.7, 0.35], [1.2, 0.95, 1.1]], [[-1.1, 5.0, -0.45], [1.2, 1.0, 1.1]], [[0.1, 4.3, 1.1], [1.1, 0.85, 1.0]], [[0.25, 4.6, -1.2], [1.1, 0.9, 1.0]],
];
export function tree(cell = 0.36, bare = false, lean = false): THREE.BufferGeometry {
  const far = cell > 0.5;
  return bundle([
    trunk([[0, -DEEP, 0], [0.14, 1.4, 0.03], [0.02, 2.9, -0.04], [-0.05, 5, 0.05]], 0.33, 0.06, 4, 0.42, 1, far, 5.9),
    branch([[0.05, 2.7, 0], [0.7, 3.4, 0.15], [1.3, 4.5, 0.35]], 0.15, 0.07, far), branch([[0, 2.95, 0], [-0.6, 3.6, -0.2], [-1.15, 4.5, -0.45]], 0.14, 0.07, far),
    ...plumes(TREE_TOP, { canopy: true, leaves: bare ? 0 : lean ? 11 : far ? 20 : 36, rows: lean ? 2 : 3, wide: lean ? 0.3 : far ? 0.22 : 0.185, seed: 3, dark: '#112018', light: '#547546' }),
    ...(far || lean ? [] : Array.from({ length: 9 }, (_, i) => { const [c, q] = TREE_TOP[i % 5]; const a = i * 2.4 + 1; return strand([c[0] + sin(a) * q[0] * 0.6, c[1] - q[1] * 0.45, c[2] + cos(a) * q[2] * 0.6], 0.6 + 1.1 * roll(i + 4), i + 60, 0.06); })),
  ]);
}

/**
 * What makes a tree one to climb: boards nailed up the trunk, a rope with knots, a bough to sit on and a skirt of leaves round it, open below.
 * Made round the foot of the boards (sim/trees.ts): the trunk stands 0.74 behind, at -z.
 */
export function perch(): THREE.BufferGeometry {
  const back = -0.74;
  const board = (i: number) => {
    const y = 0.42 + i * 0.47;
    const [tilt, wide] = [(roll(i + 3) - 0.5) * 0.24, 0.34 + 0.07 * roll(i + 8)];
    const z = back + 0.4 - 0.022 * i;
    const pale = mixed('#8d7350', '#a98c62', roll(i + 21));
    return bundle([
      stem([[-wide, y - tilt * wide, z], [0, y, z + 0.02], [wide, y + tilt * wide, z]], (_t, a) => 0.055 + 0.028 * Math.abs(cos(a)), (t, a) => pale.clone().multiplyScalar(0.72 + 0.2 * cos(a * 2) + 0.16 * roll(Math.round(t * 5) + i)), { sides: 6, rows: 4 }),
      ...[-1, 1].map((s) => spun([[0.01, -0.015, '#2f2b28'], [0.022, 0, '#565049'], [0.01, 0.02, '#6b655c']], SMOOTH, 5, [s * wide * 0.55, y + s * tilt * wide * 0.55, z + 0.085])),
    ]);
  };
  // The rope hangs free of the boards, a knot at every arm's length.
  const [rx, rz] = [0.47, back + 0.5];
  const rope = stem([[0.3, SEAT_AT + 0.02, back + 0.62], [rx, SEAT_AT - 0.3, rz], [rx + 0.03, 1.5, rz], [rx - 0.02, 0.5, rz + 0.03]],
    (t) => 0.026 + 0.04 * Math.exp(-(((t * 6) % 1 - 0.5) ** 2) * 90) + (t > 0.97 ? 0.03 : 0), (t, a) => mixed('#8a744f', '#c0a678', 0.5 + 0.5 * sin(a * 2 + t * 90)), { sides: 6, rows: 36, sway: 0 });
  const wood = (points: V[], low: number, high: number) => branch(points, low, high, false);
  return bundle([
    ...Array.from({ length: 5 }, (_, i) => board(i)), rope,
    wood([[0, SEAT_AT - 0.2, back], [0.02, SEAT_AT - 0.1, -0.2], [-0.04, SEAT_AT - 0.08, 0.5], [0.1, SEAT_AT + 0.12, 1.15]], 0.15, 0.05),
    wood([[-0.02, SEAT_AT - 0.1, 0.2], [-0.45, SEAT_AT + 0.05, 0.4], [-0.95, SEAT_AT + 0.25, 0.45]], 0.07, 0.025),
    ...plumes([[[0.78, SEAT_AT + 0.62, 0.15], [0.62, 0.6, 0.75]], [[-0.78, SEAT_AT + 0.6, 0.1], [0.62, 0.58, 0.75]], [[0.05, SEAT_AT + 0.66, 0.92], [0.75, 0.6, 0.5]], [[0, SEAT_AT + 1.25, 0.05], [0.95, 0.55, 0.9]]],
      { leaves: 30, rows: 3, wide: 0.185, seed: 12, dark: '#112018', light: '#547546' }),
    // Round the seat they hang down to the knees, with or without somebody in them: only the shoes tell.
    ...plumes([[[0.4, SEAT_AT + 0.5, 0.42], [0.36, 0.5, 0.3]], [[-0.4, SEAT_AT + 0.5, 0.42], [0.36, 0.5, 0.3]], [[0, SEAT_AT + 0.4, 0.56], [0.44, 0.54, 0.24]], [[0.56, SEAT_AT + 0.45, -0.1], [0.26, 0.5, 0.42]], [[-0.56, SEAT_AT + 0.45, -0.1], [0.26, 0.5, 0.42]]],
      { leaves: 18, rows: 3, wide: 0.17, seed: 31, dark: '#112018', light: '#4c6b40' }),
  ]);
}
/** As in sim/trees.ts. */
const SEAT_AT = 2.95;

/** Crowns are lopsided, with masses hanging at every height, never one umbrella. */
const JUNGLE_TOP: Puff[] = [
  [[0.4, 11.1, 0.2], [2.5, 1.7, 2.4]], [[2.3, 9.9, 0.9], [2.4, 1.6, 2.2]], [[-1.9, 10.0, -0.8], [2.4, 1.7, 2.3]], [[0.5, 9.1, -2.1], [2.3, 1.45, 1.9]], [[-0.9, 8.9, 2.0], [2.3, 1.5, 1.9]],
  [[3.1, 7.9, -0.6], [1.9, 1.35, 1.7]], [[-2.9, 7.5, 1.1], [1.9, 1.5, 1.7]],
];
/** A tall one, with its leaves in tiers down the trunk. */
const GIANT_TOP: Puff[] = [
  [[0.1, 13.0, 0], [1.7, 2.0, 1.7]], [[1.2, 11.5, 0.5], [2.0, 1.6, 1.9]], [[-1.2, 11.0, -0.5], [2.0, 1.7, 1.9]], [[0.4, 9.7, -1.4], [2.1, 1.5, 1.7]], [[-0.6, 9.2, 1.4], [2.1, 1.6, 1.7]],
  [[1.7, 8.2, 0.1], [1.7, 1.5, 1.6]], [[-1.6, 7.3, -0.3], [1.6, 1.6, 1.5]],
];
const veils = (puffs: Puff[], n: number, seed: number) => Array.from({ length: n }, (_, i) => {
  const [c, q] = puffs[i % puffs.length];
  const a = i * 2.4 + seed;
  return strand([c[0] + sin(a) * q[0] * 0.62, c[1] - q[1] * 0.5, c[2] + cos(a) * q[2] * 0.62], 0.9 + 2.4 * roll(i * 3 + seed) ** 1.4, i + seed * 9, 0.07);
});
/** `lean`: fewer, broader leaves, for weak machines. */
const CROWN = (far: boolean, bare: boolean, seed: number, lean = false) => ({ canopy: true, leaves: bare ? 0 : lean ? 11 : far ? 22 : 42, rows: lean ? 2 : 3, wide: lean ? 0.3 : far ? 0.21 : 0.18, seed, dark: '#0f1d15', light: '#527546' });
export function jungle(cell = 0.5, bare = false, lean = false): THREE.BufferGeometry {
  const far = cell > 0.6;
  return bundle([
    trunk([[0, -DEEP, 0], [0.12, 2.6, 0.05], [-0.06, 5.6, 0], [0, 10, 0.1]], 0.62, 0.07, 5, 0.95, 2, far, 10.9),
    branch([[0, 5.4, 0], [1.2, 6.2, -0.2], [3.0, 7.1, -0.6]], 0.24, 0.05, far), branch([[0, 5.1, 0], [-1.3, 5.9, 0.6], [-2.8, 6.8, 1.1]], 0.22, 0.05, far),
    branch([[0, 6.9, 0], [1.1, 8.1, 0.4], [2.3, 9.3, 0.9]], 0.25, 0.06, far), branch([[0, 7.1, 0], [-1, 8.4, -0.4], [-1.9, 9.8, -0.8]], 0.23, 0.06, far),
    ...(far ? [] : ([[[0, 7.7, 0], [-0.4, 8.2, 0.9], [-0.8, 8.6, 2]], [[0, 7.4, 0], [0.15, 8.1, -0.9], [0.4, 9.1, -2.1]]] as V[][]).map((p) => branch(p, 0.13, 0.04, false))),
    bough([0.1, 3.9, 0.1], 5.0, 5, far || lean),
    ...plumes(JUNGLE_TOP, CROWN(far, bare, 31, lean)),
    ...(far || lean ? [] : veils(JUNGLE_TOP, 11, 8)),
  ]);
}
export function giant(cell = 0.5, bare = false): THREE.BufferGeometry {
  const far = cell > 0.6;
  return bundle([
    trunk([[0, -DEEP, 0], [-0.1, 3, 0.1], [0.12, 7, 0], [0, 12.6, 0]], 0.58, 0.07, 4, 1.05, 4, far, 13.5),
    ...([[[0, 5.9, 0], [-0.9, 6.4, -0.2], [-1.8, 6.9, -0.4]], [[0, 7, 0], [1, 7.5, 0.1], [1.9, 8, 0.2]], [[0, 8, 0], [-0.4, 8.5, 0.8], [-0.7, 8.9, 1.6]], [[0, 8.6, 0], [0.2, 9, -0.9], [0.4, 9.5, -1.7]]] as V[][]).map((p) => branch(p, 0.17, 0.05, far)),
    bough([-0.1, 4.3, 0.05], 4.3, 9, far),
    ...plumes(GIANT_TOP, CROWN(far, bare, 77)),
    ...(far ? [] : veils(GIANT_TOP, 10, 3)),
  ]);
}

const PALM = '#263f1c';
const PALM_TIP = '#6c8a3e';
/** A rib with long separate leaflets that hang from both sides. */
function frond(points: V[], pairs: number, color: THREE.Color, far: boolean): THREE.BufferGeometry {
  const path = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.5);
  const [pos, col, nor, idx] = [[], [], [], []] as number[][];
  const tip = new THREE.Color(PALM_TIP);
  const add = (p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color, k: number, t: number) => {
    col.push(c.r * k, c.g * k, c.b * k, FOLIAGE + 0.04 + 0.86 * t * t);
    nor.push(n.x, n.y, n.z);
    return pos.push(p.x, p.y, p.z) / 3 - 1;
  };
  for (let i = 0; i < pairs; i++) for (const s of [-1, 1]) {
    const t = 0.1 + 0.9 * ((i + (s > 0 ? 0.3 : 0)) / pairs);
    const here = path.getPoint(min(1, t));
    const way = path.getTangent(min(0.99, t));
    const out = new THREE.Vector3(way.z, 0, -way.x).normalize().multiplyScalar(s);
    const l = (far ? 0.92 : 0.86) * (0.35 + 0.65 * step(0, 0.3, t)) * (1 - 0.62 * t ** 3) * (0.9 + 0.2 * roll(i * 2 + s));
    const w = (far ? 0.157 : 0.096) * (1 - 0.3 * t);
    const variation = roll(i + 40);
    const lean = 0.45 + 0.75 * t + 0.14 * (variation - 0.5);
    const mid = here.clone().addScaledVector(out, l * 0.52).addScaledVector(way, l * lean * 0.35).add(new THREE.Vector3(0, -l * 0.1, 0));
    const end = here.clone().addScaledVector(out, l * 0.86).addScaledVector(way, l * lean).add(new THREE.Vector3(0, -l * 0.52, 0));
    const n = new THREE.Vector3(out.x * 0.35, 1, out.z * 0.35).normalize();
    const c = color.clone().lerp(tip, t * t * 0.6 + 0.12 * variation);
    const a = add(here.clone().addScaledVector(way, -w * 0.5), n, c, 0.5, t);
    const b = add(here.clone().addScaledVector(way, w * 0.5), n, c, 0.5, t);
    const e = add(mid.clone().addScaledVector(way, w), n, c, 1.05, t);
    const d = add(mid.clone().addScaledVector(way, -w), n, c, 0.85, t);
    const f = add(end, n, c, 1.25, min(1, t + 0.1));
    idx.push(a, b, e, a, e, d, d, e, f);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  return bundle([g, stem(points, (t) => 0.034 * (1 - t * 0.8), (t) => mixed('#5d6431', '#7f8840', t), { sides: 3, rows: far ? 3 : 6, kind: FOLIAGE, cap: false, sway: 0.88 })]);
}
export function palm(far = false): THREE.BufferGeometry {
  const lean = (y: number) => 0.95 * (y / 6) ** 2;
  const top: V = [lean(6.1), 6.1, 0];
  const rings = 12;
  // Let the scars bunch up and spread along the bend. The end rings stay at the foot and crown.
  const scar = (t: number) => t + 0.012 * sin(t * PI * 4);
  const parts = [
    // The lip catches a sliver of light above each scar.
    stem(Array.from({ length: 7 }, (_, i) => [lean(i * 1.04 - 0.15), i * 1.04 - 0.15, 0] as V), (t) => {
      const k = (t * rings) % 1;
      return (0.225 - 0.08 * t + 0.26 * Math.exp(-t * 13) + (far ? 0.02 : (0.006 + 0.009 * roll(Math.floor(t * rings))) * k ** 1.4 * (k > 0.955 ? 0.35 : 1))) * (far ? 0.88 : 1);
    }, (t, a) => {
      const k = (t * rings) % 1;
      const c = mixed('#533f34', '#6a5344', far ? 0.55 : step(0, 0.65, k)).multiplyScalar(far ? 1 : k < 0.03 ? 0.97 : k > 0.8 ? 1.03 : 1);
      return c.lerp(new THREE.Color(MOSS_LIGHT), (1 - step(0.02, 0.16, t + 0.05 * sin(a * 3) + 0.03 * sin(a * 7 + 1))) * 0.7);
    }, { sides: far ? 7 : 12, rows: 6, along: far ? undefined : scar, stops: far ? undefined : [...Array.from({ length: rings * 5 }, (_, i) => (Math.floor(i / 5) + [0, 0.12, 0.5, 0.84, 0.95][i % 5]) / rings), 1], kind: SMOOTH }),
  ];
  const n = far ? 9 : 13;
  for (let i = 0; i < n; i++) {
    const high = i % 3;
    const a = i * 2.39996;
    const out = [2.35, 2.75, 2.2][high] + roll(i) * 0.4;
    const path = bow(a, out, [0.5, 1.15, 1.75][high], [2.1, 1.75, 1.25][high] + roll(i + 9) * 0.3, top, 5);
    parts.push(frond(path, far ? 8 : 15, mixed(PALM, '#46672c', high * 0.3 + roll(i + 4) * 0.35), far));
  }
  parts.push(spun([[0.12, -0.3, '#5d4a34'], [0.24, -0.1, '#6d5a3a'], [0.2, 0.14, '#4e6130'], [0.02, 0.3, '#5d7034']], SMOOTH, 8, top));
  for (let i = 0; i < (far ? 0 : 4); i++) parts.push(nut([top[0] + sin(i * 1.7) * 0.27, top[1] - 0.24, cos(i * 1.7) * 0.27], 0.16));
  return bundle(parts);
}
const nut = (at: V, r: number) => spun([[0.01, -r, '#4a3324'], [r * 0.72, -r * 0.7, '#593e2b'], [r, 0, '#70503a'], [r * 0.72, r * 0.7, '#80604a'], [0.01, r, '#80604a']], SMOOTH, 9, at);

/** A dead tree, hunched like somebody who waits: bent back, a knot for a head and two long arms that end in claws. */
export const dead = () => {
  const claw = (at: V, way: number) => [-0.5, 0, 0.55].map((o, i) => branch([at, [at[0] + sin(way + o) * 0.28, at[1] - 0.12 - 0.08 * i, at[2] + cos(way + o) * 0.28], [at[0] + sin(way + o) * 0.42, at[1] - 0.55 - 0.1 * i, at[2] + cos(way + o) * 0.42]], 0.05, 0.008, false));
  return bundle([
    trunk([[0, -DEEP, 0], [0.1, 1, -0.15], [0.05, 2.2, -0.25], [0, 3.0, 0.1], [0, 3.3, 0.5]], 0.3, 0.2, 4, 0.34, 5, false, 4.5),
    stem([[0, 3.1, 0.3], [0, 3.36, 0.62], [0, 3.12, 1.0], [0, 2.7, 1.12]], (t) => 0.25 * sin(PI * (0.25 + 0.7 * t)) ** 0.6, (_t, a) => mixed(WOOD, WOOD_LIGHT, 0.4 + 0.3 * cos(a * 3)).multiplyScalar(0.8), { sides: 9, rows: 7 }),
    branch([[0.05, 2.75, -0.05], [0.95, 2.95, 0.2], [1.5, 2.2, 0.75], [1.45, 1.5, 1.15]], 0.19, 0.06, false), ...claw([1.45, 1.5, 1.15], 0.3),
    branch([[-0.05, 2.6, -0.1], [-0.9, 2.95, -0.1], [-1.55, 2.5, 0.3], [-1.75, 1.75, 0.7]], 0.18, 0.055, false), ...claw([-1.75, 1.75, 0.7], -0.3),
    ...([[0.7, 2.86, 0.12], [1.2, 2.55, 0.45], [-0.6, 2.8, -0.1], [-1.15, 2.7, 0.1], [0.12, 3.05, 0.95], [-0.14, 3.05, 0.9]] as V[]).map((p, i) => strand(p, 0.5 + roll(i + 2) * 0.8, i * 7 + 2, 0.09)),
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
  // The first five blades span the whole clump at every distance. Fill between them as we get closer.
  const out = (i % 5) * 0.2 + Math.floor(i / 5) * 0.07;
  // A sparse clump needs broader blades to keep its weight against the ground.
  const width = blades === 5 ? 0.065 : blades === 9 ? 0.045 : 0.036;
  const d = 0.24 * Math.sqrt(out);
  const tall = 0.31 - 0.12 * out + 0.08 * roll(i + 5);
  const lean = 0.1 + 0.3 * out;
  const at = (up: number, over: number): V => [sin(a) * (d + lean * over), tall * up - 0.15 * (1 - up) ** 2, cos(a) * (d + lean * over)];
  const g = leaf([at(0, 0), at(0.5, 0.13), at(0.85, 0.42), at(1, 0.88)], (t) => width * (0.55 + 1.5 * t * (1 - t)) * (1 - t ** 1.7) ** 0.9 + 0.002, '#25381f', { rows, fold: 0.3, tip: `#${mixed('#3a6636', '#587c43', roll(i + 9)).getHexString()}`, root: 0.75, sway: [0, 0.3] });
  // Lit like the ground it stands on, so it reads as one soft carpet.
  const normal = g.attributes.normal;
  for (let k = 0; k < normal.count; k++) {
    const v = new THREE.Vector3(normal.getX(k) * 0.3, 1, normal.getZ(k) * 0.3).normalize();
    normal.setXYZ(k, v.x, v.y, v.z);
  }
  return g;
}));

/** Big dark leaves cut into broad fingers, drooping from thin stalks: what stands right before you in a jungle. */
export const blades = (far = false) => bundle(Array.from({ length: far ? 5 : 6 }, (_, i) => {
  const a = i * 2.39996 + 0.4;
  const k = i % 3;
  const tall = [0.5, 0.86, 1.18][k] * (0.92 + 0.2 * roll(i + 12));
  const out = [0.62, 0.42, 0.2][k];
  const at = (r: number, y: number): V => [sin(a) * r, y, cos(a) * r];
  const long = 1.02 - 0.1 * k;
  return bundle([
    stem([at(0.02, -0.05), at(out * 0.45, tall * 0.7), at(out, tall)], () => 0.02, () => mixed('#2a3a1f', '#4a5c2f', 0.4), { sides: 3, rows: far ? 1 : 3, kind: FOLIAGE, cap: false, sway: 0.12 }),
    leaf([at(out - 0.12, tall - 0.04), at(out + long * 0.3, tall + 0.1), at(out + long * 0.72, tall - 0.08), at(out + long, tall - 0.44)], (t) => heart(0.47)(t) * (1 - 0.12 * k), `#${mixed('#162b1b', '#28472a', roll(i + 31)).getHexString()}`, { splits: 4, deep: 0.7, round: !far, light: true, vein: !far, fold: 0.42, sweep: 0.5, tip: '#3f5a2c', root: 0.45, sway: [0.12, 0.34] }),
  ]);
}));
/** Taller than a man: long blades that rise and hang over, close enough to end the view. */
export const thick = () => bundle(Array.from({ length: 9 }, (_, i) => {
  const a = i * 2.39996 + 1;
  const k = i % 3;
  const [out, up, drop] = [[1.15, 1.3, 0.9], [0.95, 2.05, 1.1], [0.62, 2.6, 1.0]][k];
  const s = 0.9 + 0.25 * roll(i + 3);
  const at = (r: number, y: number): V => [sin(a + r * 0.2) * r * s, y * s, cos(a + r * 0.2) * r * s];
  return leaf([at(0.06, -0.05), at(out * 0.3, up * 0.55), at(out * 0.62, up * 0.92), at(out * 1.02, up), at(out * 1.45, up - drop * 0.35), at(out * 1.75, up - drop)], (t) => 0.3 * step(0.06, 0.4, t) * (1 - t) ** 0.75 * (1 - 0.25 * t) + 0.012, `#${mixed('#14281a', '#264529', roll(i + 50)).getHexString()}`,
    { rows: 10, fold: 0.45, tip: '#3a5630', root: 0.45, sway: [0.02, 0.5] });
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
export const SHADE: Record<string, () => THREE.BufferGeometry> = { tree: () => tree(0.75, true), jungle: () => jungle(1.1, true), giant: () => giant(1.1, true) };

/** Simpler shapes for what stands far off. */
export const FAR: Record<string, () => THREE.BufferGeometry> = { palm: () => palm(true), bush: () => bush(true), fern: () => fern(true), flower: () => flower(true), reeds: () => reeds(true), blades: () => blades(true), giant: () => giant(1.1) };
/** On weak machines: near and far off. */
export const LEAN: Record<string, (far: boolean) => THREE.BufferGeometry> = { jungle: (far) => jungle(far ? 1.1 : 0.5, false, true), tree: (far) => tree(far ? 0.75 : 0.36, false, true) };

const NEAR = { palm: () => palm(), tree: () => tree(), jungle: () => jungle(), giant: () => giant(), dead, bush: () => bush(), fern: () => fern(), flower: () => flower(), reeds: () => reeds(), rock, boulder, stump, shroom, blades: () => blades(), thick: () => thick() };
export type Plant = keyof typeof NEAR;
export const isPlant = (kind: string): kind is Plant => kind in NEAR;
const OFF: Record<string, () => THREE.BufferGeometry> = { ...FAR, tree: () => tree(0.75), jungle: () => jungle(1.1) };
export const hasFar = (kind: Plant) => kind in OFF;

/** A plant or a rock as it stands on the island, with a simpler shape for its shadow. `plain`: for a weak machine. */
export function plantOf(kind: Plant, far: boolean, plain: boolean): THREE.BufferGeometry {
  const lean = plain ? LEAN[kind] : undefined;
  const g = lean ? lean(far) : far ? OFF[kind]() : NEAR[kind]();
  return far || !hasFar(kind) ? g : withShade(g, SHADE[kind]?.() ?? plantOf(kind, true, plain));
}
/** Holds the simple shape after the full one, for casting shadows, where nobody sees the difference. */
export function withShade(full: THREE.BufferGeometry, simple: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!full.index || !simple.index || full.attributes.uv) return full;
  const n = full.index.count;
  const both = mergeGeometries([full, simple]);
  if (!both) return full;
  both.setDrawRange(0, n);
  both.userData.shade = [n, simple.index.count];
  return both;
}
