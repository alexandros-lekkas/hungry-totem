/** The three killers, sculpted in code after the original game's designs: few, fat, smooth shapes and one clear colour each. */
import { facing, hand } from './arms';
import { type Frame, type Part, type Outfit, rand, rect, scatter, leaf } from './dress';
import { GLOW } from './patterns';
import { above, both, brick, cut, drum, egg, grow, join, limb, melt, mirror, orb, put, ragged, ring, torn, type Shape, type V } from './sculpt';

const { abs, atan2, cos, hypot, max, min, sin, sign, PI } = Math;
const clamp = (v: number) => max(0, min(1, v));

const BRUTE: Frame = {
  hip: [0.155, 0.47, 0], knee: [0.19, 0.27, 0.02], ankle: [0.215, 0.1, 0], shoulder: [0.34, 1.17, 0], elbow: [0.475, 0.93, 0],
  hand: [0.555, 0.68, 0.05], waist: 0.62, neck: 1.2,
};
/** Nearly black and lit by nothing: what is inside a hood. */
const VOID = { color: '#030304', worn: GLOW };

// --- Colour ---------------------------------------------------------------------------------------------------

function mix(a: string, b: string, t: number): string {
  const [p, q] = [a, b].map((h) => parseInt(h.slice(1), 16));
  return `#${[16, 8, 0].map((s) => Math.round(((p >> s) & 255) * (1 - clamp(t)) + ((q >> s) & 255) * clamp(t)).toString(16).padStart(2, '0')).join('')}`;
}
/** From one colour to another between two heights. */
const fade = (low: string, high: string, y0: number, y1: number) => (_x: number, y: number) => mix(low, high, (y - y0) / (y1 - y0));

/** Old cloth: big soft patches, paler where the sun and wear got to it, browner where it is dirty. */
const old = (base: string | ((x: number, y: number, z: number) => string), much = 1) => (x: number, y: number, z: number): string => {
  const t = sin(x * 9 + y * 5 + 1) * sin(y * 11 - z * 8) + 0.6 * sin(x * 19 - y * 15 + z * 12);
  const c = typeof base === 'string' ? base : base(x, y, z);
  return t > 0 ? mix(c, '#93836c', t * 0.3 * much) : mix(c, '#2e2118', -t * 0.34 * much);
};

/** Lays the painting round a body and its legs, so stripes and flowers are not smeared at the sides. `leg` is where the legs start. */
const round = (r: number, leg = -1) => (x: number, y: number, z: number, back: boolean): [number, number] => {
  const s = back ? -1 : 1;
  const trunk = r * atan2(x, z * s);
  if (y > leg + 0.08) return [trunk, y];
  const c = sign(x) * 0.155;
  const t = clamp((leg + 0.08 - y) / 0.16);
  return [trunk * (1 - t) + (c + r * 0.52 * atan2(x - c, z * s)) * t, y];
};
/** The same round an arm, beside the body on the painting. */
const roundArm = (f: Frame, r: number) => (x: number, y: number, z: number, back: boolean): [number, number] => {
  const [a, b] = y > f.elbow[1] ? [f.shoulder, f.elbow] : [f.elbow, f.hand];
  const t = (y - a[1]) / (b[1] - a[1]);
  const c = a[0] + (b[0] - a[0]) * t;
  return [sign(x) * (0.6 + r * atan2((abs(x) - c) * 0.88, (z - a[2] - (b[2] - a[2]) * t) * (back ? -1 : 1))), y];
};

// --- Shapes they share ----------------------------------------------------------------------------------------

/** A forearm ending in a huge fist, on both sides. */
const paws = (f: Frame, from: number, r: number, k: number): Shape => {
  const [e, h] = [f.elbow, f.hand];
  const l = hypot(h[0] - e[0], h[1] - e[1], h[2] - e[2]);
  const z: V = [(h[0] - e[0]) / l, (h[1] - e[1]) / l, (h[2] - e[2]) / l];
  const d = 0.9 * z[0] + 0.44 * z[2];
  const y0: V = [0.9 - z[0] * d, -z[1] * d, 0.44 - z[2] * d];
  const n = hypot(...y0);
  const y: V = [y0[0] / n, y0[1] / n, y0[2] / n];
  const x: V = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]];
  const right = hand(1);
  const fist = facing(melt(0.012, (a, b, c) => right(-a, b, c), egg([0, 0.024, 0.002], [0.07, 0.042, 0.054])), h, x, y, z, k);
  const start: V = [e[0] + (h[0] - e[0]) * from, e[1] + (h[1] - e[1]) * from, h[2] * from];
  return mirror(melt(0.06, fist, limb(start, [h[0] - z[0] * 0.08, h[1] - z[1] * 0.08, h[2]], r, r * 0.94)));
};
/** A fat rolled cuff round an arm. */
const cuff = (at: V, to: V, r: number, thick: number): Shape =>
  mirror(put(melt(0.012, drum([0, -thick * 0.5, 0], thick * 1.25, r + thick * 0.75, r + thick * 0.95, 1, thick * 0.7), ring([0, thick * 0.75, 0], r + thick * 0.35, thick * 0.6)), at, [0, 0, atan2(to[0] - at[0], at[1] - to[1])]));
/** A hem torn into clean triangles of different depth. */
const points = (n: number, deep: number, seed: number) => (x: number, z: number): number => {
  const a = (atan2(z, x) / (PI * 2) + 0.5) * n + 0.3 * sin(atan2(z, x) * 3 + seed);
  return deep * (0.12 + 0.88 * rand(Math.floor(a) + seed * 31)) * abs((a - Math.floor(a)) * 2 - 1);
};
/** A rope of hair along some points, thinning towards its end. */
const strand = (points: V[], r: number, tip = 0.2): Shape => {
  const at = (i: number) => r * (1 - (1 - tip) * (i / (points.length - 1)) ** 2);
  return melt(r * 0.3, ...points.slice(1).map((p, i) => limb(points[i], p, at(i), at(i + 1))));
};

/** A log on a stick. The log lies across the swing, so its flat end does the hitting. */
function mallet(handle: number, colors: { side: string; end: string; stick: string; iron?: string }): Part[] {
  const [wide, long, at] = [0.165, 0.25, 0.62];
  /** How deep in a split along the grain this point is. */
  const split = (a: number, r: number, y: number): number => [0.9, 2.2, 3.7, 5.3].reduce((d, k, i) => {
    const off = abs(((a - k - 0.05 * sin(y * 9 + i) + PI * 5) % (PI * 2)) - PI) * r;
    return max(d, (0.0095 - off) * (0.25 + 0.75 * clamp(abs(y) * 7 - 0.9 + sin(i * 5) * 0.4)));
  }, 0) * clamp((r - 0.085) * 22);
  const head: Shape = (x, y, z) => {
    const a = atan2(z - at, x);
    const r = hypot(z - at, x);
    // Sawn flat, with a few hard chips off the rim.
    const chip = max(0, abs(y) - long + (r - wide) + 0.012 + 0.055 * max(0, sin(a * 2 + sign(y) * 1.3)) ** 12) * 0.7;
    const [p, q] = [r - wide + 0.004 * cos(y * 7), abs(y) - long ];
    const h = max(0.012 - abs(p - q), 0);
    return (max(p, q) + h * h * 20) * 0.85 + chip + split(a, r, y);
  };
  const wood = (x: number, y: number, z: number): string => {
    const [a, r] = [atan2(z - at, x), hypot(z - at, x)];
    const grain = 0.3 + 0.3 * sin(a * 5) + 0.22 * sin(a * 17 + sin(y * 9) * 1.5);
    const base = abs(y) > long - 0.02 ? mix(colors.end, colors.stick, 0.2 + 0.2 * sin(r * 110)) : mix(colors.side, colors.stick, grain);
    return mix(base, '#1f1712', split(a, r, y) * 110);
  };
  return [
    { color: colors.stick, worn: 0.05, shape: limb([0, 0, -handle], [0, 0, 0.84], 0.036, 0.04) },
    { color: wood, worn: 0.05, shape: head, fine: 0.7 },
    ...(colors.iron ? [-0.16, 0.16].map((h): Part => ({ color: (x, y, z) => mix(colors.iron!, '#80482a', 1.6 * sin(atan2(z - at, x) * 3 + h * 20) * sin(y * 60 + x * 22) - 0.35), stuff: 'metal', worn: 0.02, fine: 0.7, shape: (x, y, z) => hypot(max(0, abs(hypot(z - at, x) - wide - 0.004) - 0.006), max(0, abs(y - h) - 0.026)) - 0.009 })) : []),
    { color: (x, y) => mix(colors.end, colors.stick, 0.12 + 0.12 * sin(hypot(x, y) * 300)), worn: 0.05, fine: 0.8, shape: put(drum([0, 0, 0], 0.03, 0.05, 0.046, 1, 0.006), [0, 0, 0.81], [PI / 2, 0, 0]) },
  ];
}

// --- The fisherman: mauve-grey sackcloth, a rope, a rusty hook -----------------------------------------------------

function fisherman(): Outfit {
  const f: Frame = { ...BRUTE, shoulder: [0.275, 1.18, 0], elbow: [0.425, 0.92, 0], hand: [0.525, 0.68, 0.05] };
  const [CLOTH, DARK, PALE, HOOD, LEATHER, FLESH] = ['#64584a', '#372f27', '#867560', '#615548', '#57341f', '#4d3830'];
  const chest = melt(0.12, egg([0, 1.03, -0.02], [0.33, 0.25, 0.235]), egg([0, 0.77, 0], [0.285, 0.24, 0.225]));
  const skirt = drum([0, 0.47, 0], 0.33, 0.4, 0.285, 0.8, 0.03);
  const folds: Shape = (x, y, z) => 0.021 * sin(atan2(z, x) * 9 + y * 2) * clamp((0.82 - y) * 3);
  // Deep and round, hanging forward over the face.
  const dome = melt(0.1, egg([0, 1.37, -0.02], [0.174, 0.235, 0.22]), egg([0, 1.42, 0.075], [0.157, 0.21, 0.185]), egg([0, 1.545, -0.01], [0.085, 0.105, 0.13]), egg([0, 1.235, -0.02], [0.215, 0.11, 0.2]));
  const hole = melt(0.03, egg([0, 1.35, 0.3], [0.13, 0.12, 0.32]), egg([0, 1.43, 0.3], [0.114, 0.14, 0.32]), egg([0, 1.25, 0.3], [0.058, 0.15, 0.32]), egg([0.004, 1.57, 0.28], [0.009, 0.026, 0.2]));
  const arms = mirror(melt(0.08, limb([0.13, 1.21, -0.01], [0.31, 1.13, 0], 0.158, 0.15), limb([0.31, 1.13, 0], f.elbow, 0.15, 0.147), limb(f.elbow, [0.475, 0.81, 0.02], 0.147, 0.14)));
  // Two turns of rope, over the shoulder on the hook's side and round the other hip.
  const rope = (side: number, k: number): Shape => put((x, y, z) => {
    const [rx, rz] = [0.435 + 0.004 * k, 0.322 + 0.004 * k];
    const a = atan2(z / rz, x / rx);
    const out = (hypot(x, z) - hypot(cos(a) * rx, sin(a) * rz)) * (0.85 + 0.15 * abs(cos(a)));
    return (hypot(out, y) - 0.0225 - 0.0024 * sin(a * 74 + atan2(y, out) * 3)) * 0.75;
  }, [0.025 + side * 0.014, 1.045 + side * 0.0185, -0.005], [0, 0, -0.72]);
  const ropes = join(rope(-1, 0), rope(1, 1));
  return {
    frame: f, loose: 0.055, rough: 0.92, build: { tall: 1.04, slim: 1, head: 1.06 }, eyes: { x: 0.049, y: 1.44, z: 0.194, w: 0.0205, h: 0.031, glow: true },
    parts: [
      { color: old(PALE), on: 'body', worn: 0.12, shape: both(melt(0.05, torn(grow(chest, 0.022), 0.72, (x) => 0.03 + 0.03 * sin(x * 60)), limb([0, 1.06, 0.03], [0, 1.12, 0.06], 0.165, 0.155)), brick([-0.02, 0.97, 0.2], [0.18, 0.32, 0.22])) },
      // The open coat, thick at its edges.
      { color: old(fade('#443d34', '#51483f', 0.7, 0.95)), on: 'body', worn: 0.12, shape: torn(cut(cut(grow(chest, (x, y, z) => 0.045 + 0.011 * sin(x * 16 + y * 21) * sin(y * 13 - x * 9 + z * 6)), grow(chest, 0.005)), (x, y, z) => max(abs(x + 0.03 - 0.012 * sin(y * 18)) - 0.07 - max(0, 0.86 - y) * 0.35, -z)), 0.7, ragged(13, 0.1, 11)), fine: 0.85 },
      { color: old((x, y, z) => mix(mix(mix(DARK, '#6b5d4c', 0.25 + (y - 0.14) / 0.46), '#776a59', z > 0 ? 0.4 * clamp(0.3 - x) : 0), '#1e1916', -14 * folds(x, y, z))), on: 'legs', worn: 0.12, shape: cut(torn(cut(grow(skirt, folds), both(grow(drum([0, 0.42, 0], 0.33, 0.355, 0.25, 0.8, 0.02), folds), (_x, y) => y - 0.5)), 0.27, (x, z) => points(15, 0.095, 5)(x, z) - 0.17 * clamp((x - 0.05) * 3.4)), (x, y, z) => max((abs(x + 0.13 + 0.012 * sin(y * 70)) - (0.45 - y) * 0.27) * 0.9, -z)), fine: 0.85 },
      // One strip of faded red.
      { color: fade('#38201e', '#582e32', 0.2, 0.6), on: 'legs', worn: 0.1, shape: torn(both(cut(grow(skirt, (x, y, z) => folds(x, y, z) + 0.022), grow(skirt, -0.01)), brick([0.14, 0.47, 0.2], [0.06, 0.4, 0.22], 0.02)), 0.17, (x) => 0.035 + 0.045 * sin(x * 95 + 1) * sin(x * 40)), fine: 0.85 },
      { color: '#29221d', on: 'legs', worn: 0.1, shape: above(mirror(limb(f.hip, f.ankle, 0.15, 0.13)), 0.2) },
      { color: old(fade('#4b423a', CLOTH, 0.85, 1.05)), on: 'arms', worn: 0.12, shape: grow(arms, (x, y, z) => 0.015 * sin(y * 36 + z * 14 + abs(x) * 22) * clamp((1.06 - y) * 6)) },
      { color: old('#65594b'), on: 'arms', worn: 0.1, shape: cuff([0.462, 0.845, 0.018], f.hand, 0.136, 0.042) },
      { color: FLESH, on: 'arms', worn: 0.05, shape: paws(f, 0.3, 0.118, 2.1), fine: 0.72 },
      // Torn caps over the shoulders, and the hood's own torn hem lying on them.
      { color: old(fade('#453e35', '#5f554c', 1.0, 1.2)), on: 'arms', worn: 0.12, shape: both(torn(grow(arms, (x, y) => (0.018 + 0.1 * max(0, 1.14 - y)) * clamp((abs(x) - 0.2) * 7)), 1.0, (x, z) => points(9, 0.17, 3)(abs(x) - 0.33, z)), (x, y) => 0.21 + 0.02 * sin(y * 45) - abs(x)), fine: 0.8 },
      { color: old(fade('#4c443c', '#645a51', 0.98, 1.2)), on: 'chest', worn: 0.12, shape: torn(cut(melt(0.08, egg([0, 1.17, 0.005], [0.27, 0.22, 0.318]), mirror(limb([0.08, 1.28, 0], [0.2, 1.245, -0.005], 0.165, 0.155))), join(grow(hole, 0.012), (x, y, z) => max((abs(x) - 0.035 - (1.28 - y) * 0.36 - 0.006 * sin(y * 60)) * 0.9, 0.05 - z))), 0.93, (x, z) => points(15, 0.15, 8)(x, z) + 0.75 * max(0, abs(x) - 0.12) + 0.03), fine: 0.8 },
      { color: old(HOOD, 0.8), on: 'head', worn: 0.12, shape: cut(grow(dome, (x, y, z) => 0.011 * sin(y * 17 + z * 15 + abs(x) * 6) * clamp(0.75 - z * 3)), hole), fine: 0.8 },
      { color: '#665c51', on: 'head', worn: 0.1, shape: (x, y, z) => max(hypot(hole(x, y, z) + 0.002, dome(x, y, z) + 0.004) - 0.0105 - 0.0025 * sin(y * 40 + x * 30), 0.05 - z), fine: 0.6 },
      { ...VOID, on: 'head', shape: join(egg([0, 1.4, 0.04], [0.148, 0.18, 0.155]), egg([0, 1.335, 0.08], [0.12, 0.135, 0.135])) },
      { color: old(LEATHER), stuff: 'leather', on: 'chest', worn: 0.08, shape: both(grow(melt(0.08, chest, arms), 0.056), (x, y, z) => max(abs(abs(x) - 0.2 - (y - 0.8) * 0.14) - 0.031, 0.77 - y, abs(z) - 0.5)), fine: 0.8 },
      { color: '#4a2d1d', stuff: 'leather', on: 'chest', worn: 0.05, shape: both(grow(melt(0.08, chest, arms), 0.066), (x, y, z) => max(abs(abs(x) - 0.2 - (y - 0.8) * 0.14) - 0.041, abs(y - 1.03) - 0.02, 0.05 - z)), fine: 0.7 },
      // A torn flap of shirt hanging out over the belt.
      { color: old(fade('#695b49', '#84735c', 0.74, 0.95), 0.7), on: 'body', worn: 0.12, shape: torn(both(grow(chest, (x, y) => 0.066 + 0.012 * sin(x * 30 + y * 12)), brick([-0.045, 1.01, 0.25], [0.14, 0.3, 0.22], 0.02)), 0.715, (x) => 0.025 + 0.03 * sin(x * 75 + 1) * sin(x * 41)), fine: 0.8 },
      { color: LEATHER, stuff: 'leather', on: 'body', worn: 0.08, shape: join(both(cut(grow(chest, 0.058), grow(chest, 0.01)), brick([0, 0.77, 0], [0.5, 0.036, 0.5], 0.012)), put((x, y, z) => max(brick([0, 0, 0], [0.028, 0.19, 0.0095], 0.006)(x, y, z), (abs(x) * 1.6 + 0.012 * sin(x * 260) - y - 0.175) * 0.6), [0.245, 0.585, 0.272], [-0.1, 0.5, 0.12])) },
      { color: '#7e6b50', on: 'chest', worn: 0.05, shape: mirror(orb([0.21, 0.845, 0.262], 0.017)), fine: 0.7 },
      { color: '#73614d', on: 'chest', worn: 0.05, shape: ropes, fine: 0.65 },
      // Its two ends go once round the hip.
      { color: '#73614d', on: 'body', worn: 0.05, shape: both(join(...[0, 1].map((k): Shape => put((x, y, z) => {
        const a = atan2(z / 0.322, x / 0.388);
        const out = hypot(x, z) - hypot(cos(a) * 0.388, sin(a) * 0.322);
        return (hypot(out, y) - 0.0225 - 0.0024 * sin(a * 60 + atan2(y, out) * 3)) * 0.75;
      }, [0, 0.845 + k * 0.046, 0], [0.1, 0, 0.1 + k * 0.08]))), (x, _y, z) => min(0.19 - x, z + 0.02)), fine: 0.65 },
      { color: old(LEATHER), stuff: 'leather', on: 'chest', worn: 0.08, shape: both(grow(melt(0.05, rope(-1, 0), rope(1, 1)), 0.008), put(brick([0, 0, 0], [0.026, 0.09, 0.1], 0.01), [-0.17, 1.265, 0.17], [0, 0, 0.73])), fine: 0.7 },
      { color: '#3f2d21', stuff: 'leather', on: 'legs', worn: 0.08, shape: mirror(melt(0.03, limb([0.217, 0.13, 0], [0.205, 0.24, 0.005], 0.142, 0.15), ring([0.205, 0.255, 0.005], 0.135, 0.028))) },
      { color: '#58463a', stuff: 'leather', on: 'legs', worn: 0.08, shape: above(mirror(melt(0.06, egg([0.24, 0.09, 0.1], [0.148, 0.125, 0.18]), egg([0.222, 0.09, -0.03], [0.135, 0.13, 0.13]))), 0.012) },
      { color: '#574c43', on: 'legs', worn: 0.05, shape: above(mirror(both(egg([0.24, 0.09, 0.1], [0.156, 0.133, 0.188]), (_x, y, z) => 0.14 - z + (y - 0.09) * 0.35)), 0.03) },
      { color: '#382e26', on: 'legs', worn: 0.05, shape: mirror(both(melt(0.06, egg([0.24, 0.04, 0.1], [0.162, 0.15, 0.194]), egg([0.222, 0.04, -0.03], [0.147, 0.15, 0.142])), brick([0.23, 0.023, 0], [0.3, 0.023, 0.5], 0.012))) },
    ],
    weapon: [
      { color: '#4b3a30', worn: 0.05, shape: melt(0.02, limb([0, 0, -0.215], [0, 0, 0.13], 0.042), orb([0, 0, -0.222], 0.05)) },
      { color: '#5b3e2f', worn: 0.05, shape: put(drum([0, 0, 0], 0.024, 0.085, 0.078, 1, 0.012), [0, 0, 0.165], [PI / 2, 0, 0]) },
      {
        // A sickle-shaped hook: fat in the middle, pointed at the end, rust creeping up from both.
        color: (x, y, z) => mix('#5c5956', '#644230', 2.4 * (sin(y * 33 + 2) * sin(z * 29 + x * 30) - 0.12) + 0.8 * clamp(1 - hypot(y, z - 0.2) * 8)),
        stuff: 'metal', worn: 0.02, fine: 0.8, shape: (x, y, z) => {
          const [cy, cz] = [y + 0.18, z - 0.37];
          const a = atan2(cy, -cz);
          const t = (a < -1.75 ? a + PI * 2 : a) - 1.0;
          const r = hypot(cy, cz) - 0.22;
          const end = clamp((t + 0.6) / 4.2);
          const wide = 0.07 * sin(min(1, end * 1.6 + 0.35) * PI * 0.5) * (1 - end ** 3) + 0.003;
          // Flat sides, ground to an edge on the inside.
          const [u, v] = [abs(r) - wide, abs(x) + 0.42 * max(0, -r - wide * 0.1) - 0.02 * (1 - end * 0.5)];
          return max(max(u, v) + max(0, 0.008 - abs(u - v)) ** 2 * 25, -(t + 0.6) * 0.2, (t - 3.6) * 0.2) * 0.72;
        },
      },
    ],
  };
}

// --- The clown: red and mustard stripes, a cracked white mask, a log for a hammer ----------------------------------

function clown(): Outfit {
  const f: Frame = { ...BRUTE, shoulder: [0.275, 1.08, 0], elbow: [0.4, 0.83, 0], hand: [0.45, 0.58, 0.06], hip: [0.145, 0.48, 0], knee: [0.158, 0.3, 0.015], ankle: [0.165, 0.1, 0], neck: 1.18 };
  const [RUFF, GLOVE, BOOT] = ['#665f56', '#827b6f', '#5d4a3a'];
  const suit = melt(0.09, egg([0, 0.97, -0.01], [0.28, 0.2, 0.2]), egg([0, 0.76, 0.02], [0.285, 0.25, 0.23]), egg([0, 0.62, 0.01], [0.27, 0.12, 0.2]));
  /** A pleated collar, drooping. */
  const ruff = (y0: number, big: number, seed: number): Shape => (x, y, z) => {
    const r = hypot(x, z / 0.92);
    const a = atan2(z, x);
    const front = 0.062 * clamp(z * 5);
    const wave = (sin(a * 13 + seed) + 0.35 * sin(a * 26 + seed * 3)) * 0.0135 * clamp((r - 0.1) * 8);
    const edge = big + 0.012 * sin(a * 7 + seed * 5) - 0.02 * max(0, sin(a * 5 + seed * 2)) ** 8;
    return (hypot(max(0, abs(y - y0 + front + max(0, r - 0.12) ** 1.3 * 0.85 - wave) - 0.003), max(0, r - edge, 0.1 - r)) - 0.0085) * 0.6;
  };
  const face = melt(0.06, egg([0, 1.49, 0.0], [0.162, 0.195, 0.175]), egg([0, 1.375, 0.025], [0.126, 0.145, 0.148]));
  const sockets = mirror(egg([0.07, 1.48, 0.2], [0.032, 0.022, 0.055]));
  const mask = cut(melt(0.02, both(grow(face, 0.018), (_x, _y, z) => 0.05 - z), egg([0, 1.435, 0.18], [0.017, 0.045, 0.026]), egg([0, 1.41, 0.19], [0.027, 0.022, 0.028]),
    mirror(egg([0.082, 1.405, 0.135], [0.036, 0.034, 0.04])), egg([0, 1.275, 0.142], [0.046, 0.032, 0.034])), sockets);
  /** A short pleated cuff that flares over the boot. */
  const frill: Shape = mirror((x, y, z) => {
    const a = atan2(z, x - 0.165);
    const r = hypot(x - 0.165, z);
    const out = 0.112 + max(0, 0.32 - y) * 0.5 + sin(a * 13) * 0.011 * clamp((0.32 - y) * 14);
    return hypot(max(0, abs(r - out) - 0.004), max(0, abs(y - 0.272 - 0.006 * sin(a * 5)) - 0.045)) * 0.7 - 0.005;
  });
  const boot = melt(0.05, egg([0.305, 0.08, 0.205], [0.144, 0.092, 0.15]), limb([0.17, 0.09, -0.02], [0.165, 0.3, -0.01], 0.114, 0.1), limb([0.18, 0.075, 0.02], [0.245, 0.075, 0.15], 0.095));
  const hat = (s: Shape): Shape => put(s, [0.1, 1.662, 0], [0.08, 0, -0.28], 1.0);
  return {
    frame: f, loose: 0.055, rough: 0.88, build: { tall: 1.13, slim: 0.97, head: 0.8 }, eyes: { x: 0.07, y: 1.48, z: 0.172, w: 0.019, h: 0.015, glow: true },
    parts: [
      { color: '#ffffff', painted: true, worn: 0.08, wrap: round(0.285, 0.52), shape: melt(0.05, suit, mirror(grow(limb([0.143, 0.52, 0.005], [0.165, 0.35, 0.012], 0.134, 0.146), (x, y, z) => 0.008 * sin(y * 52 + sin(atan2(z, x - 0.16) * 3) * 1.6) * clamp((0.52 - y) * 8)))) },
      { color: '#ffffff', painted: true, on: 'arms', worn: 0.08, wrap: roundArm(f, 0.13), shape: mirror(melt(0.05, limb([0.2, 1.08, 0], f.elbow, 0.128, 0.13), limb(f.elbow, [0.428, 0.74, 0.035], 0.13, 0.118))) },
      { color: RUFF, on: 'chest', worn: 0.08, shape: ruff(1.215, 0.365, 0), fine: 0.6 }, { color: '#6f685f', on: 'chest', worn: 0.08, shape: ruff(1.245, 0.3, 1.5), fine: 0.6 },
      { color: '#455055', on: 'chest', worn: 0.05, shape: join(...([[0.95, 0.215], [0.69, 0.262]] as const).map(([h, d]): Shape => (x, y, z) => hypot(x, y - h, z - d) - 0.051 - 0.003 * sin(x * 130 + h * 9) * sin(y * 130) * sin(z * 130))), fine: 0.8 },
      { color: '#ab9787', stuff: 'skin', on: 'head', worn: 0.03, shape: cut(melt(0.02, face, mirror(egg([0.168, 1.445, -0.01], [0.034, 0.056, 0.032])), limb([0, 1.1, 0], [0, 1.3, 0], 0.11)), grow(sockets, 0.006)) },
      { color: '#ffffff', painted: true, on: 'head', worn: 0.02, fine: 0.75, stuff: 'plain', shape: mask },
      { ...VOID, on: 'head', shape: mirror(egg([0.07, 1.48, 0.142], [0.044, 0.032, 0.03])) },
      { color: '#514941', on: 'head', worn: 0.05, shape: hat(join(drum([0, 0.078, 0], 0.078, 0.068, 0.09, 1, 0.016), drum([0, 0.004, 0], 0.014, 0.125, 0.125, 1, 0.012))), fine: 0.7 },
      { color: '#544f4b', on: 'head', worn: 0.05, shape: join(mirror(brick([0.166, 1.525, 0.035], [0.014, 0.03, 0.02], 0.006)), both(grow(face, 0.006), (_x, y, z) => max(abs(y - 1.525 - z * 0.1) - 0.016, z - 0.05))), fine: 0.6 },
      { color: '#593433', on: 'head', worn: 0.05, shape: hat(drum([0, 0.036, 0], 0.02, 0.076, 0.08, 1, 0.006)), fine: 0.6 },
      { color: GLOVE, on: 'arms', worn: 0.05, shape: paws(f, 0.4, 0.088, 1.36), fine: 0.8 },
      { color: '#8c8579', on: 'arms', worn: 0.05, shape: cuff([0.432, 0.72, 0.033], f.hand, 0.098, 0.026) },
      { color: '#4e4034', on: 'legs', worn: 0.08, shape: frill, fine: 0.75 },
      // Long boots with fat round toes, turned out.
      { color: BOOT, stuff: 'leather', on: 'legs', worn: 0.05, shape: above(mirror(boot), 0.012) },
      { color: '#382e24', on: 'legs', worn: 0.05, shape: mirror(join(both(melt(0.05, egg([0.305, 0.03, 0.2], [0.157, 0.14, 0.157]), egg([0.175, 0.03, 0], [0.128, 0.15, 0.135])), brick([0.2, 0.021, 0.1], [0.4, 0.021, 0.5], 0.012)), both(egg([0.17, 0.03, -0.02], [0.133, 0.15, 0.13]), brick([0.17, 0.035, -0.07], [0.2, 0.035, 0.09], 0.01)))) },
      { color: '#776a53', on: 'legs', worn: 0.03, shape: mirror(join(both(grow(boot, 0.011), join(...[0, 1, 2].flatMap((i) => [-1, 1].map((s) => put(brick([0, 0, 0], [0.046, 0.0075, 0.07], 0.004), [0.17 + i * 0.01, 0.215 - i * 0.026, 0.13], [0, 0.15, s * 0.28]))))),
        ...[-1, 1].map((s) => put(ring([0, 0, 0], 0.024, 0.0075, 0.7), [0.17 + s * 0.032, 0.222, 0.132], [1.3, 0.15, s * 0.5])))), fine: 0.55 },
    ],
    paint(c, back) {
      const [w, line] = [0.0575, 0.0055];
      for (let i = -17; i < 18; i++) {
        const x = (i - 0.5) * w;
        const g = c.createLinearGradient(0, 0.25, 0, 0.7);
        const [low, high] = i % 2 ? ['#574429', '#84693c'] : ['#502b2b', '#783c3a'];
        g.addColorStop(0, low);
        g.addColorStop(1, high);
        c.fillStyle = g;
        c.fillRect(x, 0, w, 1.25);
        rect(c, '#515a60', x - line, 0, x + line, 1.25);
      }
      // Long tears, each its own length and lean, with a pale frayed lip.
      for (const [x, y, long, a] of [[0.17, 0.9, 0.075, -0.75], [-0.17, 0.77, 0.085, 0.35], [-0.24, 0.42, 0.06, -0.1], [0.23, 0.53, 0.05, 0.15], [0.66, 0.93, 0.05, 0.3], [-0.62, 0.98, 0.06, -0.8]]) {
        for (const [k, color] of [[1.0, '#705e50'], [0.78, '#251919']] as const) {
          c.fillStyle = color;
          c.beginPath();
          for (let i = 0; i < 12; i++) {
            const t = (i / 12) * PI * 2;
            const w = cos(t) * long * (0.1 + rand(i + long * 400) * 0.34) * k;
            const h = sin(t) * long * (0.4 + 0.6 * k) * (0.7 + rand(i + long * 900) * 0.4);
            c.lineTo(x + w * cos(a) - h * sin(a), y + w * sin(a) + h * cos(a));
          }
          c.closePath();
          c.fill();
        }
      }
      rect(c, '#cbc9c4', -0.3, 1.19, 0.3, 2);
      if (back) return;
      // A few cracks run in from the edge of the mask, and a sharp black mark runs through each eye.
      c.strokeStyle = '#57504c';
      c.lineCap = c.lineJoin = 'round';
      const crack = (x: number, y: number, a: number, left: number, seed: number): void => {
        c.lineWidth = 0.001 + left * 0.00055 + rand(seed + 3) * 0.0008;
        c.beginPath();
        c.moveTo(x, y);
        const turn = a + (rand(seed) - 0.5) * 1.5;
        x += cos(turn) * 0.03;
        y += sin(turn) * 0.03;
        c.lineTo(x, y);
        c.stroke();
        if (left <= 0) return;
        crack(x, y, a, left - 1, seed + 1);
        if (left > 1 && rand(seed + 5) < 0.4) crack(x, y, a + (rand(seed + 7) < 0.5 ? -1.1 : 1.1), 1, seed + 41);
      };
      [[-0.06, 1.68, -1.3, 5], [0.07, 1.68, -1.8, 4], [0.17, 1.46, 3.4, 2], [-0.16, 1.4, -0.4, 4], [0.15, 1.33, 2.6, 4], [-0.09, 1.23, 1, 3], [0.06, 1.21, 1.8, 2], [-0.17, 1.56, 0.1, 2]]
        .forEach(([x, y, a, n], i) => crack(x, y, a, n, i * 13.7 + 2));
      for (const s of [-1, 1]) {
        const g = c.createRadialGradient(s * 0.07, 1.482, 0.02, s * 0.07, 1.482, 0.066);
        g.addColorStop(0, 'rgba(60,54,54,0.75)');
        g.addColorStop(1, 'rgba(60,54,54,0)');
        c.fillStyle = g;
        c.fillRect(s * 0.07 - 0.07, 1.41, 0.14, 0.14);
        c.fillStyle = '#1b1718';
        c.beginPath();
        for (const [x, y] of [[-0.008, 1.48], [0, 1.572], [0.008, 1.48], [0, 1.41]]) c.lineTo(s * 0.07 + x, y);
        c.fill();
        c.beginPath();
        c.ellipse(s * 0.07, 1.48, 0.0345, 0.0245, 0, 0, 7);
        c.fill();
      }
      const nose = c.createRadialGradient(0, 1.392, 0, 0, 1.392, 0.022);
      nose.addColorStop(0, 'rgba(70,64,64,0.7)');
      nose.addColorStop(1, 'rgba(70,64,64,0)');
      c.fillStyle = nose;
      c.fillRect(-0.05, 1.35, 0.1, 0.1);
      // Dirt at the cuffs of the legs and the seat.
      for (let i = 0; i < 40; i++) {
        const [x, y, r] = [(rand(i + 3) - 0.5) * 1.5, 0.22 + rand(i + 31) ** 2 * 0.7, 0.05 + rand(i + 7) * 0.08];
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(58,44,34,0.34)');
        g.addColorStop(1, 'rgba(58,44,34,0)');
        c.fillStyle = g;
        c.fillRect(x - r, y - r, r * 2, r * 2);
      }
    },
    weapon: mallet(0.6, { side: '#735945', end: '#8d7f6e', stick: '#543f30' }),
  };
}

// --- The hermit: bare pink skin, a washed-out holiday shirt, and a head grown over with moss-green hair --------------

function hermit(): Outfit {
  const f: Frame = { ...BRUTE, shoulder: [0.28, 1.17, 0], elbow: [0.42, 0.93, 0], hand: [0.515, 0.68, 0.05] };
  const [FLESH, HAIR, WET] = ['#9b7962', '#665638', '#4f412a'];
  const belly = melt(0.1, egg([0, 1.0, -0.02], [0.32, 0.23, 0.215]), egg([0, 0.73, 0.015], [0.29, 0.245, 0.235]));
  const strands = (y0: number, y1: number) => fade(WET, HAIR, y0, y1);
  /** Grooves between the strands. */
  const combed = (a: Shape, across: Shape, deep: number): Shape => (x, y, z) => { const d = a(x, y, z); return d > 0.04 ? d - deep : d + deep * sin(across(x, y, z)) * clamp(hypot(x, z) * 14 - 0.5); };
  // Parted in the middle: thick wavy locks run over the crown, down past the face and out over the shoulders.
  const tress = (side: number, a: number, r: number, end: number, out: number, k: number): Shape => {
    const go = (turn: number, reach: number, y: number): V => [side * sin(a + turn) * reach, y, cos(a + turn) * reach - 0.02];
    const w = 0.09 * sin(k * 2.4);
    return strand([[side * 0.02, 1.635, 0.06 - k * 0.018], go(-0.12, 0.115, 1.585), go(0.05 + w, 0.192, 1.47), go(-0.04 - w, 0.215, 1.36), go(0.06, 0.235 + out * 0.45, (1.36 + end) / 2 - 0.02), go(0.12 + w, 0.245 + out, end + 0.02), go(0.2 + w, 0.28 + out, end)], r, 0.1);
  };
  const locks = [-1, 1].flatMap((s) => [
    tress(s, 0.98, 0.034, 1.3, 0.01, 0), tress(s, 1.2, 0.058, 1.27, 0.05, 1), tress(s, 1.5, 0.036, 1.2, 0.075, 2), tress(s, 1.74, 0.064, 1.25, 0.085, 3),
    tress(s, 2.14, 0.046, 1.17, 0.09, 4), tress(s, 2.44, 0.066, 1.1, 0.055, 5), tress(s, 2.86, 0.052, 1.07, 0.05, 6),
  ]);
  const parting = [-1, 1].map((s) => strand([[s * 0.014, 1.622, 0.075], [s * 0.052, 1.615, 0.135], [s * 0.13, 1.56, 0.158], [s * 0.172, 1.47, 0.146], [s * 0.2, 1.37, 0.135], [s * 0.255, 1.29, 0.14]], 0.04, 0.3));
  const hairGroove: Shape = (x, y, z) => atan2(x, z + 0.03) * 46 + sin(y * 13) * 1.8;
  const hair = combed(melt(0.014, cut(melt(0.03, egg([0, 1.45, -0.03], [0.19, 0.19, 0.19]), egg([0, 1.28, -0.08], [0.18, 0.2, 0.13])), egg([0, 1.452, 0.27], [0.162, 0.15, 0.24])), ...locks, ...parting), hairGroove, 0.0032);
  /** Where the beard's surface is, `a` round from the front. */
  const [WIDE, TOP] = [[0.03, 0.115, 0.17, 0.213, 0.238, 0.246, 0.236, 0.2], 0.9];
  const face = (a: number, y: number, lift = 0): V => {
    const t = clamp((y - TOP) / 0.49) * 6.999;
    const wide = WIDE[Math.floor(t)] + (WIDE[Math.floor(t) + 1] - WIDE[Math.floor(t)]) * (t % 1) + lift;
    return [sin(a) * wide, y, 0.085 + cos(a) * (wide * 0.62 + 0.035)];
  };
  const wisp = (a: number, y0: number, y1: number, r: number, k: number, lift = 0): Shape => {
    const w = 0.09 * (k % 2 ? 1 : -1);
    return strand([0, 0.25, 0.5, 0.75, 1].map((t) => face(a * (1 - 0.15 * t) + w * sin(t * PI * 2), y0 + (y1 - y0) * t, lift - r * 0.5 + 0.035 * t * t)), r, 0.24);
  };
  const beardGroove: Shape = (x, y, z) => atan2(x, z - 0.06) * 52 + sin(y * 13 + x * 5) * 2;
  const beard = combed(melt(0.006, egg([0, 1.21, 0.075], [0.212, 0.205, 0.14]), egg([0, 1.08, 0.09], [0.14, 0.115, 0.12]),
    ...[-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6].map((i) => wisp(i * 0.24, (abs(i) < 3 ? 1.25 : 1.36) - 0.04 * rand(i + 30), 0.925 + 0.038 * abs(i) + (rand(i + 9) - 0.5) * 0.05, 0.044, i + 6)),
    ...[-4, -3, -2, -1, 0, 1, 2, 3, 4].map((i) => wisp(i * 0.27 + 0.08, 1.3, 1.0 + 0.035 * abs(i) + (rand(i + 19) - 0.5) * 0.09, 0.034, i + 5, 0.026)),
    ...[-1, 1].map((s) => strand([[s * 0.13, 1.43, 0.12], [s * 0.19, 1.36, 0.14], [s * 0.235, 1.26, 0.13], [s * 0.27, 1.17, 0.12]], 0.05, 0.3))),
  beardGroove, 0.0034);
  /** Darker between the strands. */
  const deep = (base: (x: number, y: number, z: number) => string, groove: Shape) => (x: number, y: number, z: number) => mix(base(x, y, z), '#241d14', 0.2 + 0.24 * sin(groove(x, y, z)));
  // Two drooping halves, split under the nose.
  const moustache = combed(melt(0.01, ...[-1, 1].flatMap((s) => [
    strand([[s * 0.012, 1.375, 0.225], [s * 0.06, 1.392, 0.25], [s * 0.115, 1.35, 0.262], [s * 0.15, 1.27, 0.262], [s * 0.185, 1.17, 0.258], [s * 0.225, 1.12, 0.245]], 0.04, 0.12),
    strand([[s * 0.01, 1.35, 0.24], [s * 0.055, 1.352, 0.268], [s * 0.095, 1.305, 0.278], [s * 0.118, 1.22, 0.278]], 0.028, 0.15),
  ])), (x, y, z) => (y * 0.8 + abs(x) * 0.6 - z * 0.3) * 190, 0.0028);
  // Thin leaves split like a monstera's, small oval ones, a few vines and roots, all tucked into the beard.
  const blade = cut(melt(0.02, egg([0, 0.065, 0], [0.07, 0.068, 0.0065]), limb([0, 0.08, 0], [0, 0.152, 0], 0.022, 0.0055)), join(...[-1, 1].flatMap((s) => [0, 1, 2, 3].map((k) => limb([s * 0.088, 0.068 + k * 0.027, 0], [s * 0.032, 0.044 + k * 0.027, 0], 0.0058, 0.0035)))));
  const oval = melt(0.008, egg([0, 0.04, 0], [0.021, 0.04, 0.0065]), limb([0, -0.015, 0], [0, 0.02, 0], 0.006));
  const pin = (shape: Shape, a: number, y: number, spin: number, size: number, lift = 0.02): Shape => put(shape, face(a, y, lift + 0.026), [-0.12, a, spin], size);
  const leaves = [
    pin(blade, 0.95, 1.33, 2.2, 0.72), pin(blade, 0.42, 1.25, 2.85, 1.12, 0.03), pin(blade, 0.1, 1.27, 3.35, 0.66, 0.034), pin(blade, -0.75, 1.35, -2.2, 0.72), pin(blade, -0.6, 1.2, 3.4, 0.72, 0.024), pin(blade, -0.2, 1.09, 2.7, 0.55, 0.026),
    pin(oval, -0.1, 1.25, 2.9, 0.8, 0.03), pin(oval, -0.36, 1.12, -2.1, 1.0, 0.024), pin(oval, 0.35, 1.06, 2.4, 0.9, 0.026), pin(oval, 0.9, 1.4, 1.2, 0.9), pin(oval, -0.42, 1.08, -2.8, 0.8, 0.024),
    put(blade, [0.19, 1.5, 0.12], [-0.2, 0.9, 2.5], 0.68), put(oval, [0.205, 1.44, 0.11], [0, 1, 2], 1.1), put(oval, [-0.2, 1.47, 0.1], [0, -1, -2.6], 1.2),
  ];
  const cord = (points: V[], r: number): Shape => join(...points.slice(1).map((p, i) => limb(points[i], p, r)));
  /** A vine that winds down over the beard. */
  const vine = (a: number, y0: number, y1: number, sway: number, r: number, lift = 0.024): Shape => cord([0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => face(a + sway * sin(i * 0.95 + a * 5), y0 + ((y1 - y0) * i) / 8, lift + 0.018)), r);
  const vines = [vine(-0.3, 1.29, 1.08, 0.12, 0.0085), vine(0.25, 1.15, 1.0, 0.16, 0.0075), vine(0.85, 1.43, 1.3, 0.12, 0.0085), vine(-1.05, 1.36, 1.2, 0.12, 0.009, 0.03)];
  const root = (points: V[], r: number): Shape => {
    const [m, e] = [points[points.length - 2], points[points.length - 1]];
    return join(strand(points, r * 1.15, 0.6), limb(m, [m[0] + (e[0] - m[0]) * 0.75, m[1] + abs(e[0] - m[0]) * 0.6 + 0.02, m[2]], r * 0.8, r * 0.62));
  };
  const twigs = [
    root([[0.13, 1.56, 0.04], [0.19, 1.585, 0.04], [0.225, 1.575, 0.05], [0.265, 1.6, 0.05]], 0.0085), root([[-0.14, 1.55, 0.03], [-0.2, 1.565, 0.04], [-0.225, 1.54, 0.05], [-0.255, 1.545, 0.05]], 0.0085),
    root([[0.24, 1.36, 0.0], [0.33, 1.375, 0.0], [0.39, 1.36, 0.0], [0.45, 1.37, 0.0]], 0.013),
    root([face(0.35, 1.29, 0.03), face(0.5, 1.23, 0.034), face(0.62, 1.25, 0.034), face(0.85, 1.21, 0.03)], 0.0095), root([face(-0.4, 1.3, 0.03), face(-0.62, 1.24, 0.034), face(-0.85, 1.24, 0.034), face(-1.15, 1.2, 0.045)], 0.0095),
    root([face(1.1, 1.22, 0.02), face(1.0, 1.15, 0.03), face(1.12, 1.1, 0.045)], 0.01), root([face(1.0, 1.08, 0.02), face(0.95, 1.03, 0.04), face(0.8, 0.98, 0.06)], 0.009),
  ];
  const open: Shape = (x, y) => abs(x) - (0.14 + sin(y * 20) * 0.008);
  const cloth = melt(0.08, grow(belly, 0.042), drum([0, 0.72, 0.012], 0.2, 0.345, 0.325, 0.84, 0.03));
  return {
    frame: f, loose: 0.055, rough: 0.8, build: { tall: 1.03, slim: 1, head: 1.06 }, eyes: { x: 0.049, y: 1.475, z: 0.161, w: 0.0205, h: 0.031, glow: true },
    parts: [
      { color: FLESH, stuff: 'skin', worn: 0.03, on: 'body', shape: cut(belly, orb([0, 0.7, 0.262], 0.018)) },
      { color: FLESH, stuff: 'skin', worn: 0.03, on: 'arms', shape: melt(0.05, mirror(melt(0.05, limb([0.25, 1.13, 0], f.elbow, 0.135, 0.14), limb(f.elbow, [0.475, 0.8, 0.025], 0.14, 0.122))), paws(f, 0.3, 0.13, 2.1)), fine: 0.75 },
      { color: FLESH, stuff: 'skin', worn: 0.03, on: 'legs', shape: above(mirror(melt(0.022, melt(0.08, limb(f.hip, f.ankle, 0.125, 0.098), egg([0.193, 0.27, 0.03], [0.112, 0.09, 0.112]), egg([0.24, 0.055, 0.115], [0.118, 0.075, 0.185])), ...([[0.172, 0.28, 0.038], [0.224, 0.302, 0.032], [0.27, 0.292, 0.03], [0.31, 0.268, 0.028], [0.342, 0.232, 0.026]] as const).map(([x, z, r]) => egg([x, r * 0.95, z], [r * 0.86, r, r * 1.3])))), 0.004), fine: 0.72 },
      { color: '#ffffff', painted: true, on: 'body', worn: 0.08, wrap: round(0.32), shape: cut(torn(cut(cloth, melt(0.06, grow(belly, 0.012), drum([0, 0.6, 0.012], 0.16, 0.322, 0.305, 0.83, 0.02))), 0.535, (x, z) => points(15, 0.13, 4)(x, z)), both(open, (_x, _y, z) => -z)), fine: 0.9 },
      { color: '#ffffff', painted: true, on: 'arms', worn: 0.08, wrap: roundArm(f, 0.16), shape: torn(mirror(melt(0.1, limb([0.15, 1.18, -0.01], [0.33, 1.115, 0], 0.15, 0.155), limb([0.33, 1.115, 0], [0.4, 0.97, 0], 0.155, 0.17), egg([0.12, 1.15, -0.02], [0.23, 0.14, 0.21]))), 0.93, (x, z) => points(9, 0.13, 2)(abs(x) - 0.36, z) - 0.25 * clamp((0.3 - abs(x)) * 9)) },
      { color: '#44372f', on: 'body', worn: 0.05, shape: join(...[0.97, 0.84, 0.71].map((y) => put(drum([0, 0, 0], 0.009, 0.021, 0.021, 1, 0.006), [0.185, y, y > 0.9 ? 0.236 : y > 0.8 ? 0.262 : 0.258], [PI / 2 - 0.1, 0, -0.5]))), fine: 0.7 },
      { color: fade('#625637', '#7d6e4a', 0.28, 0.55), on: 'legs', worn: 0.1, shape: cut(torn(melt(0.05, egg([0, 0.57, 0.01], [0.305, 0.125, 0.245]), mirror(limb([0.155, 0.5, 0], [0.2, 0.2, 0.01], 0.165, 0.176))), 0.275, (x, z) => points(11, 0.085, 7)(abs(x) - 0.17, z)),
        join(put(brick([0, 0, 0], [0.024, 0.03, 0.09], 0.004), [-0.215, 0.44, 0.2], [0, -0.1, 0.5]), put(brick([0, 0, 0], [0.013, 0.02, 0.09], 0.004), [0.25, 0.42, 0.2], [0, 0.3, 0.3]))), fine: 0.85 },
      { color: '#6a5e44', on: 'body', worn: 0.08, shape: join(...[-0.2, -0.1, 0.1, 0.2].map((x) => brick([x, 0.627, 0.262 - x * x * 1.6], [0.0125, 0.034, 0.024], 0.006))), fine: 0.7 },
      { color: '#846f4c', on: 'body', worn: 0.05, shape: join(put(grow(ring([0, 0, 0], 0.294, 0.0155, 0.85), (x, y, z) => 0.0035 * sin(atan2(z, x) * 64 + atan2(y, hypot(x, z / 0.85) - 0.294) * 2)), [0, 0.628, 0.01]), limb([0, 0.625, 0.265], [-0.045, 0.51, 0.272], 0.013), limb([0, 0.625, 0.265], [0.04, 0.53, 0.272], 0.013), orb([0, 0.626, 0.268], 0.028)) },
      { ...VOID, on: 'head', shape: join(egg([0, 1.46, 0.02], [0.15, 0.15, 0.14]), egg([0, 1.292, 0.2], [0.066, 0.026, 0.03])) },
      { color: deep(strands(1.0, 1.55), hairGroove), stuff: 'hair', on: 'head', worn: 0.05, shape: hair, fine: 0.85 },
      { color: deep(strands(0.88, 1.3), beardGroove), stuff: 'hair', on: 'head', worn: 0.05, shape: cut(beard, egg([0, 1.292, 0.27], [0.062, 0.021, 0.09])), fine: 0.8 },
      { color: (x, y, z) => mix('#665636', '#2b2114', 0.2 + 0.35 * sin((y * 0.8 + abs(x) * 0.6 - z * 0.3) * 190)), stuff: 'hair', on: 'head', worn: 0.05, shape: moustache, fine: 0.8 },
      { color: (x, y) => mix('#45592a', '#617a3a', 0.5 + 0.5 * sin(x * 37 + y * 23)), on: 'head', worn: 0.05, shape: join(...leaves), fine: 0.36 }, { color: '#59692f', on: 'head', worn: 0.03, shape: join(...vines), fine: 0.6 },
      { color: '#63493d', on: 'head', worn: 0.05, shape: join(...twigs), fine: 0.6 },
      { color: '#846f4c', on: 'chest', worn: 0.05, fine: 0.7, shape: mirror(cord([[0.2, 1.05, 0.17], [0.155, 0.93, 0.225], [0.08, 0.85, 0.255], [0, 0.825, 0.265]], 0.0125)) },
      { color: '#9a8a70', on: 'chest', worn: 0.03, shape: join(mirror(join(limb([0.082, 0.83, 0.268], [0.092, 0.757, 0.27], 0.011), ...[[0.074, 0.838], [0.09, 0.84], [0.085, 0.751], [0.102, 0.754]].map(([x, y]) => orb([x, y, 0.268], 0.0155)))), grow(egg([0, 0.782, 0.275], [0.05, 0.046, 0.02]), (x, y) => 0.004 * cos(atan2(x, y - 0.74) * 16))), fine: 0.6 },
      { color: '#6f7172', on: 'chest', worn: 0.03, shape: grow(put(egg([0, 0, 0], [0.018, 0.042, 0.016]), [0.127, 0.862, 0.262], [0, 0.4, 0.2]), (_x, y) => 0.003 * sin(y * 260)), fine: 0.6 },
      { color: '#785246', on: 'chest', worn: 0.03, shape: grow(put(egg([0, 0, 0], [0.023, 0.036, 0.018]), [-0.127, 0.868, 0.262], [0, -0.4, -0.3]), (_x, y) => 0.003 * sin(y * 200)), fine: 0.6 },
    ],
    paint(c, back) {
      rect(c, '#928c78', -1, 0, 1, 2);
      // Washed out: big soft clouds of faded colour, then the print, then dirt creeping up from the hem.
      const cloud = (x: number, y: number, r: number, color: string): void => {
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, color);
        g.addColorStop(1, `${color.slice(0, 7)}00`);
        c.fillStyle = g;
        c.fillRect(x - r, y - r, r * 2, r * 2);
      };
      for (let i = 0; i < 46; i++) cloud((rand(i) - 0.5) * 1.8, 0.45 + rand(i + 60) * 0.9, 0.09 + rand(i + 9) * 0.1, ['#677d7088', '#95937baa', '#826c6788', '#63707a77'][i % 4]);
      // Hibiscus: five broad petals in one faded colour, a darker throat, a pale stamen. No outlines.
      const bloom = (r: number, color: string): void => {
        c.fillStyle = color;
        c.beginPath();
        for (let i = 0; i < 5; i++) {
          const a = i * 1.2566;
          c.moveTo(cos(a) * r * 1.04, sin(a) * r * 1.04);
          c.ellipse(cos(a) * r * 0.58, sin(a) * r * 0.58, r * 0.46, r * 0.36, a, 0, PI * 2);
        }
        c.fill();
        cloud(0, 0, r * 0.55, '#5a2e2ecc');
        c.strokeStyle = '#a58d62';
        c.lineWidth = r * 0.09;
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(r * 0.3, r * 0.42);
        c.stroke();
      };
      c.globalAlpha = 0.72;
      scatter(c, 0.185, -0.85, 0.52, 0.9, 1.35, (i) => (i % 5 < 2 ? back && bloom(0.066, i % 2 ? '#8f534e' : '#87605a') : leaf(c, 0.09, ['#3e4f63', '#3f5a4c', '#4c6450'][i % 3])));
      if (!back) for (const [x, y] of [[0.27, 0.74], [-0.26, 0.78], [0.22, 0.97], [-0.23, 1.0], [0.62, 1.07], [-0.58, 1.09]]) {
        c.save();
        c.translate(x, y);
        c.rotate(x * 9);
        bloom(0.074, '#8b5450');
        c.restore();
      }
      c.globalAlpha = 1;
      for (let i = 0; i < 26; i++) cloud(-0.9 + i * 0.072, 0.52 + rand(i) * 0.07, 0.15, '#655449aa');
      for (let i = 0; i < 12; i++) for (const s of [-1, 1]) cloud(s * (0.36 + i * 0.045), 0.95, 0.1, '#65544988');
    },
    weapon: mallet(0.26, { side: '#6c5139', end: '#80684b', stick: '#4d3a2b', iron: '#64615e' }),
  };
}

export const KILLERS = { fisherman, clown, hermit };
