/**
 * What the tourists look like, sculpted in code after the original game's designs: looks 0 to 3. The rest are in
 * outfits2.ts, the killers in killers.ts. Numbers are metres read off the pictures, one person at a time.
 */
import { rect, scatter, pineapple, palm, strawPaint, strawRings, stitch, thread, type Brush, type Frame, type Outfit, type Part } from './dress';
import { below, both, brick, cut, egg, grow, join, limb, melt, mirror, put, ring, type Shape, type V } from './sculpt';
import { beside, collar, bareFoot, cord, ear, eyesOn, feet, folds, lace, level, lip, loft, lumps, mop, onto, print, sandals, softArm, swell, tube, turned, upper, round, rim } from './tailor';
import { MORE } from './outfits2';

export { proportion, type Frame, type Outfit, type Part } from './dress';
export { KILLERS } from './killers';

type Rows = readonly (readonly number[])[];
interface Build { color: string; f: Frame; skull: Shape; ears: Shape; trunk: Rows; arm: Rows; leg: Rows; foot?: Shape; face?: string; hand: number; more?: Shape[]; muscles?: boolean }
const flesh = ({ color, f, skull, ears, trunk, arm, leg, foot, face = color, hand, more = [], muscles }: Build): Part[] => [
  { color: face, stuff: 'skin', on: 'head', shape: melt(0.024, skull, ears) },
  { color, stuff: 'skin', shape: melt(0.045, loft(trunk, 2.1, 0.03), ...more, mirror(softArm(f, arm, hand, 0.12, muscles ? swell : tube))), fine: 0.62 },
  { color, stuff: 'skin', on: 'legs', shape: foot ? melt(0.035, mirror(loft(leg, 2.05, 0.02)), foot) : mirror(loft(leg, 2.05, 0.02)), fine: foot ? 0.65 : 0.9 },
];
/** The chest and shoulders of somebody, for cloth to lie on. */
const bust = (b: Pick<Build, 'trunk' | 'arm' | 'more'>, by: number, from: number, wide: number): Shape => {
  const arms = mirror(tube(b.arm.slice(0, 2)));
  // Below the armholes the arms are left out.
  const a = melt(0.045, loft(b.trunk, 2.1, 0.03), ...(b.more ?? []), (x, y, z) => arms(x, y, z) + Math.max(0, from - y) * 0.8);
  return (x, y, z) => Math.max(a(x, y, z) - by, Math.abs(x) - wide);
};
/** Seams and creases every pair of shorts has: the fly, the pockets, and cloth pulled at the crotch. `y` is the waist, `c` the crotch, `w` the hips and `d` how deep they are. */
const sewn = (a: Shape, y: number, c: number, w: number, d: number): Shape => folds(a, [
  { at: [0, y, d], to: [0, c + 0.03, d], wide: 0.005, deep: -0.005 }, { at: [0.032, y, d], to: [0.028, c + 0.065, d], wide: 0.004, deep: -0.003 },
  ...[-1, 1].flatMap((s) => [
    { at: [s * w * 0.62, y - 0.02, d * 0.85] as V, to: [s * w * 0.98, y - 0.085, d * 0.3] as V, wide: 0.005, deep: -0.004 },
    { at: [s * 0.03, c + 0.03, d] as V, to: [s * w * 0.6, c + 0.065, d] as V, wide: 0.02, deep: -0.011 }, { at: [s * 0.03, c + 0.005, d] as V, to: [s * w * 0.55, c - 0.03, d] as V, wide: 0.02, deep: -0.009 },
    { at: [s * 0.03, c + 0.025, -d] as V, to: [s * w * 0.65, c + 0.06, -d] as V, wide: 0.021, deep: -0.012 }, { at: [s * 0.03, c + 0.002, -d] as V, to: [s * w * 0.6, c - 0.035, -d] as V, wide: 0.018, deep: -0.007 },
  ]),
]);
const slimmer = (rows: Rows, by: number): number[][] => rows.map(([y, w, d, ...rest]) => [y, w - by, d - by, ...rest]);
/** A vest: cloth with holes for neck and arms, and all its edges turned over. */
const vestOf = (body: Shape, neck: Shape, holes: Shape, hem: number): Shape => cut(cut(turned(body, [neck, holes, level(hem)]), neck), holes);
/** The thread on a vest or shirt: round its holes and along its hem. */
const threads = (c: Brush, back: boolean, body: Shape, wrap: ReturnType<typeof round>, neck: Shape, holes: Shape | null, y: number, chest: number, color: string): void => {
  const lines = beside(body, wrap, neck, [0, y], 0.015, back);
  if (holes) for (const s of [-1, 1]) lines.push(...beside(body, wrap, holes, [s * chest, y - 0.09], 0.013, back));
  thread(c, lines, color);
};
/** The thread on shorts: the fly, pockets and hems. Numbers as for `sewn`. */
const sewing = (c: Brush, back: boolean, body: Shape, wrap: ReturnType<typeof round>, y: number, low: number, w: number, hem: number, color: string): void => {
  const pocket = (s: number) => [0, 0.25, 0.5, 0.75, 1].map((t) => [s * w * (0.6 + 0.36 * t), y - 0.012 - 0.085 * t ** 1.7]);
  thread(c, [
    ...(back ? [] : onto(body, wrap, [[0.034, y], [0.034, low + 0.11], [0.03, low + 0.085], [0.018, low + 0.066], [0.002, low + 0.058]])),
    ...[-1, 1].flatMap((s) => onto(body, wrap, pocket(s), back)),
  ], color);
  stitch(c, hem, color, -0.75, 0.75);
};
/** Shorts: hips melted into two legs with turned hems. */
const pants = (hips: Rows, leg: Rows, k = 0.03): Shape => turned(melt(k, loft(hips, 2.3, 0.02), mirror(loft(leg, 2.3, 0.012))), [level(leg[0][0])], 0.004, 0.017);

const TOURISTS: (() => Outfit)[] = [
  // Jogger
  () => {
    const f: Frame = { hip: [0.115, 0.62, 0], knee: [0.14, 0.36, 0.005], ankle: [0.145, 0.13, -0.005], shoulder: [0.2, 1.09, 0], elbow: [0.29, 0.88, 0.004], hand: [0.35, 0.65, 0.034], waist: 0.74, neck: 1.21 };
    const skull = melt(0.06, egg([0, 1.43, 0], [0.172, 0.19, 0.17]), egg([0, 1.35, 0.012], [0.15, 0.135, 0.15]));
    const cloth: Rows = [[0.728, 0.213, 0.158, 0, 0.004], [0.78, 0.208, 0.154, 0, 0.004], [0.9, 0.2, 0.147, 0, 0.004], [1.0, 0.193, 0.142, 0, 0.004], [1.1, 0.187, 0.13], [1.222, 0.18, 0.1]];
    const who: Build = {
      color: '#c79a7a', face: '#bf9173', f, skull, ears: ear(0.184, 1.385), hand: 0.86,
      trunk: [...slimmer(cloth.slice(0, 5), 0.014), [1.16, 0.15, 0.1], [1.2, 0.1, 0.084], [1.25, 0.08, 0.078], [1.32, 0.08, 0.078]],
      arm: [[0.14, 1.115, 0, 0.07], [0.198, 1.084, 0, 0.078], [0.253, 0.985, 0, 0.071], [0.292, 0.885, 0.004, 0.067], [0.321, 0.8, 0.012, 0.06], [0.341, 0.735, 0.02, 0.047]],
      leg: [[0.1, 0.062, 0.064, 0.145, -0.012], [0.2, 0.072, 0.074, 0.141, -0.008], [0.3, 0.079, 0.082, 0.138, -0.004], [0.42, 0.085, 0.089, 0.13], [0.56, 0.089, 0.093, 0.12]],
    };
    const neck = join(brick([0, 1.3, 0.14], [0.115, 0.195, 0.2], 0.105), egg([0, 1.262, -0.04], [0.122, 0.1, 0.15]));
    const holes = mirror(egg([0.252, 1.09, 0], [0.078, 0.165, 0.3]));
    const body = folds(melt(0.02, loft([...cloth.slice(0, 5), [1.17, 0.14, 0.09]], 2.3, 0.014), bust(who, 0.013, 1.09, 0.2)), [
      { at: [-0.2, 0.8, 0.09], to: [0.0, 0.768, 0.16], wide: 0.02, deep: 0.013 }, { at: [0.2, 0.86, 0.08], to: [0.04, 0.8, 0.16], wide: 0.02, deep: 0.013 }, { at: [0.2, 0.79, 0.08], to: [0.1, 0.76, 0.15], wide: 0.016, deep: 0.007 }, { at: [-0.19, 0.89, 0.08], to: [-0.09, 0.85, 0.14], wide: 0.02, deep: 0.006 },
      { at: [-0.18, 0.86, -0.1], to: [0.1, 0.8, -0.15], wide: 0.030, deep: 0.007 }]);
    const legs: Rows = [[0.492, 0.109, 0.122, 0.127, 0.004], [0.55, 0.112, 0.128, 0.12, 0.004], [0.64, 0.108, 0.135, 0.106, 0.002], [0.72, 0.09, 0.12, 0.09]];
    const short = pants([[0.585, 0.19, 0.12], [0.66, 0.214, 0.148], [0.76, 0.2, 0.142]], legs);
    const slit = mirror(egg([0.243, 0.488, 0.008], [0.055, 0.062, 0.017]));
    const [on, off] = [round(0.14), folds(cut(short, slit), [
      { at: [0, 0.72, 0.14], to: [0, 0.6, 0.14], wide: 0.004, deep: -0.003 }, { at: [0, 0.72, -0.14], to: [0, 0.6, -0.14], wide: 0.004, deep: -0.003 },
      ...[-1, 1].flatMap((s) => [{ at: [s * 0.03, 0.6, 0.14] as V, to: [s * 0.13, 0.632, 0.13] as V, wide: 0.02, deep: -0.008 }, { at: [s * 0.04, 0.575, 0.14] as V, to: [s * 0.13, 0.555, 0.13] as V, wide: 0.02, deep: -0.006 }, { at: [s * 0.04, 0.6, -0.14] as V, to: [s * 0.14, 0.625, -0.12] as V, wide: 0.022, deep: -0.008 }])])];
    const shoes = (a: Shape) => feet(a, 0.156, 0.002, 0.42, 1.1);
    const up = upper();
    return {
      frame: f, rough: 0.7, eyes: eyesOn(skull, 0.066, 1.42, 0.023, 0.037),
      parts: [
        ...flesh(who),
        { color: '#ffffff', painted: true, wrap: on, shape: vestOf(body, neck, holes, 0.728), fine: 0.62 },
        { color: '#ffffff', painted: true, wrap: on, shape: off, fine: 0.7 },
        { color: '#3a3d43', stuff: 'gloss', on: 'arms', fine: 0.5, shape: join(both(grow(softArm(f, who.arm, who.hand), 0.01), put(brick([0, 0, 0], [0.1, 0.03, 0.1], 0.008), WRIST, [0, 0, 0.3])), put(put(brick([0, 0, 0], [0.012, 0.032, 0.031], 0.009), [0.058, 0.004, 0.012], [0, -0.3, 0]), WRIST, [0, 0, 0.3])) },
        { color: '#4fc79a', stuff: 'gloss', on: 'arms', fine: 0.45, shape: put(put(brick([0.011, 0, 0], [0.004, 0.025, 0.024], 0.004), [0.058, 0.004, 0.012], [0, -0.3, 0]), WRIST, [0, 0, 0.3]) },
        { color: '#b4dc3c', on: 'legs', shape: shoes(up), fine: 0.7 },
        { color: '#ee6d86', on: 'legs', fine: 0.6, shape: shoes(both(grow(up, 0.006), egg([0, 0.01, 0.2], [0.15, 0.1, 0.15]))) },
        { color: '#a052c8', on: 'legs', fine: 0.6, shape: shoes(both(grow(up, 0.006), egg([0, 0.07, -0.1], [0.12, 0.1, 0.1]))) },
        { color: '#4fb6cf', on: 'legs', fine: 0.6, shape: shoes(both(grow(up, 0.008), mirror(put(brick([0, 0, 0], [0.017, 0.05, 0.056], 0.01), [0.046, 0.118, 0.054], [-0.7, 0, 0.35])))) },
        { color: '#e8745f', on: 'legs', fine: 0.6, shape: shoes(collar()) },
        { color: '#ef8450', on: 'legs', fine: 0.6, shape: shoes(lip) }, { color: '#49c9a8', on: 'legs', fine: 0.5, shape: shoes(lace()) },
        { color: '#f1efe9', on: 'legs', fine: 0.7, shape: shoes(print(0.018, 0.058, 0.093, 0.073, 0.099, 0.014)) },
        { color: '#5a4cc4', on: 'legs', fine: 0.7, shape: shoes(join(print(0, 0.024, 0.097, 0.076, 0.099, 0.01), both(print(0.0, 0.066, 0.097, 0.07, 0.101, 0.02), egg([0, 0.0, 0.21], [0.06, 0.08, 0.09])))) },
        { color: '#6a4538', stuff: 'hair', on: 'head', shape: melt(0.012, mop(skull, 0.012, 1.49, 1.385, 1.27, 0.055), lumps([[0, 1.594, 0.045, 0.088], [-0.095, 1.58, 0.035, 0.072], [0.095, 1.58, 0.035, 0.072], [-0.133, 1.55, -0.01, 0.055], [0.133, 1.55, -0.01, 0.055], [-0.09, 1.585, -0.05, 0.075], [0.09, 1.585, -0.05, 0.075], [0, 1.6, -0.03, 0.082], [-0.055, 1.55, -0.11, 0.075], [0.055, 1.55, -0.11, 0.075]], 0.008)) },
        { color: '#a5e02c', on: 'head', fine: 0.7, shape: both(grow(skull, 0.024), put(brick([0, 0, 0], [0.5, 0.044, 0.5], 0.014), [0, 1.488, 0], [-0.24, 0, 0])) },
      ],
      paint: (c, back) => {
        rect(c, '#a5e02c', -1, 0.722, 1, 2);
        rect(c, '#1f2023', -1, 0, 1, 0.722);
        threads(c, back, body, on, neck, holes, 1.2, 0.2, '#92ca25');
        stitch(c, 0.746, '#92ca25', -0.75, 0.75);
        stitch(c, 0.51, '#44474e', -0.75, 0.75);
      },
    };
  },
  // Bodybuilder
  () => {
    const f: Frame = { hip: [0.115, 0.6, 0], knee: [0.134, 0.34, 0.004], ankle: [0.136, 0.12, -0.008], shoulder: [0.305, 1.14, 0], elbow: [0.372, 0.89, 0], hand: [0.44, 0.6, 0.034], waist: 0.74, neck: 1.33 };
    const skull = loft([[1.298, 0.05, 0.05, 0, 0.036], [1.313, 0.078, 0.082, 0, 0.033], [1.342, 0.105, 0.111, 0, 0.028], [1.382, 0.123, 0.132, 0, 0.022], [1.42, 0.125, 0.138, 0, 0.018], [1.5, 0.121, 0.137, 0, 0.01], [1.57, 0.113, 0.128, 0, 0.0], [1.64, 0.086, 0.094]], 2.3, 0.05);
    const cloth: Rows = [[0.718, 0.206, 0.146], [0.79, 0.2, 0.142], [0.9, 0.22, 0.15, 0, 0.004], [1.0, 0.25, 0.168, 0, 0.008], [1.1, 0.264, 0.178, 0, 0.01], [1.2, 0.258, 0.158, 0, 0.006], [1.34, 0.236, 0.105]];
    const who: Build = {
      color: '#b68d73', face: '#b99075', muscles: true, foot: feet(bareFoot, 0.151, 0, 0.29, 1.1), f, skull, ears: ear(0.132, 1.475, 0.82), hand: 1.06,
      trunk: [...slimmer(cloth.slice(0, 5), 0.013), [1.2, 0.25, 0.14], [1.28, 0.185, 0.112], [1.34, 0.14, 0.105], [1.4, 0.132, 0.107], [1.46, 0.122, 0.1]],
      more: [mirror(egg([0.11, 1.09, 0.092], [0.12, 0.08, 0.08])), mirror(limb([0.06, 1.302, -0.01], [0.25, 1.18, 0], 0.076, 0.085))],
      arm: [[0.2, 1.155, 0, 0.115], [0.3, 1.125, 0, 0.128], [0.34, 1.035, 0.002, 0.107], [0.36, 0.96, 0.01, 0.111], [0.384, 0.88, 0.002, 0.088], [0.402, 0.81, 0.008, 0.096], [0.424, 0.73, 0.014, 0.07], [0.437, 0.685, 0.02, 0.053]],
      leg: [[0.07, 0.054, 0.058, 0.137, -0.014], [0.15, 0.062, 0.068, 0.138, -0.013], [0.235, 0.085, 0.094, 0.139, -0.013], [0.31, 0.082, 0.087, 0.134, -0.004], [0.39, 0.087, 0.092, 0.129, 0.003], [0.55, 0.09, 0.095, 0.118]],
    };
    const neck = join(egg([0, 1.35, 0.1], [0.186, 0.18, 0.25]), egg([0, 1.4, -0.05], [0.184, 0.14, 0.18]));
    const holes = mirror(egg([0.328, 1.18, 0], [0.09, 0.22, 0.35]));
    const chest = mirror(egg([0.115, 1.1, 0.098], [0.13, 0.11, 0.088]));
    const body = folds(melt(0.045, loft([...cloth.slice(0, 6), [1.29, 0.19, 0.1]], 2.3, 0.014), chest, below(bust(who, 0.0125, 1.06, 0.246), 1.35)), [
      { at: [-0.2, 0.84, 0.08], to: [0.05, 0.8, 0.15], wide: 0.026, deep: 0.009 }, { at: [0.21, 0.89, 0.08], to: [-0.02, 0.85, 0.15], wide: 0.026, deep: 0.009 }, { at: [0.2, 0.79, 0.08], to: [0.08, 0.76, 0.14], wide: 0.021, deep: 0.006 },
      ...[-1, 1].flatMap((s) => [{ at: [s * 0.215, 1.05, 0.1] as V, to: [s * 0.12, 1.0, 0.18] as V, wide: 0.034, deep: -0.005 }, { at: [s * 0.12, 1.0, 0.18] as V, to: [s * 0.01, 1.02, 0.185] as V, wide: 0.034, deep: -0.005 }]),
      { at: [0.18, 0.88, -0.1], to: [-0.1, 0.83, -0.15], wide: 0.027, deep: 0.010 }]);
    const on = round(0.14);
    const legs: Rows = [[0.437, 0.114, 0.128, 0.13], [0.52, 0.117, 0.134, 0.124], [0.62, 0.112, 0.138, 0.11], [0.7, 0.09, 0.12, 0.09]];
    const off = sewn(pants([[0.53, 0.19, 0.12], [0.62, 0.214, 0.15], [0.745, 0.202, 0.142]], legs), 0.71, 0.55, 0.2, 0.145);
    return {
      frame: f, rough: 0.7, eyes: eyesOn(skull, 0.049, 1.507, 0.0195, 0.0285),
      parts: [
        ...flesh(who),
        { color: '#ffffff', painted: true, wrap: on, shape: vestOf(body, neck, holes, 0.718), fine: 0.62 },
        { color: '#ffffff', painted: true, wrap: on, shape: off, fine: 0.7 },
        ...sandals('#3f4450', '#c9b594', '#55535a', 0.151, 1.1),
        { color: '#5b382a', stuff: 'hair', on: 'head', shape: melt(0.01, mop(skull, 0.013, 1.6, 1.475, 1.4, 0.05), lumps([[0, 1.645, 0.105, 0.046], [-0.052, 1.65, 0.07, 0.046], [0.052, 1.65, 0.07, 0.046], [0, 1.632, 0.07, 0.062], [-0.065, 1.618, 0.07, 0.053], [0.065, 1.618, 0.07, 0.053], [-0.095, 1.59, 0.03, 0.045], [0.095, 1.59, 0.03, 0.045], [-0.055, 1.628, 0, 0.062], [0.055, 1.628, 0, 0.062], [0, 1.625, -0.05, 0.068], [-0.07, 1.59, -0.06, 0.06], [0.07, 1.59, -0.06, 0.06], [0, 1.565, -0.105, 0.046], [-0.06, 1.55, -0.098, 0.044], [0.06, 1.55, -0.098, 0.044], [-0.1, 1.54, -0.045, 0.038], [0.1, 1.54, -0.045, 0.038], [-0.032, 1.5, -0.115, 0.036], [0.032, 1.5, -0.115, 0.036], [-0.09, 1.485, -0.08, 0.036], [0.09, 1.485, -0.08, 0.036]], 0.006)) },
        ...glasses([0, 1.637, 0.142], -0.26, 0.98),
      ],
      paint: (c, back) => {
        const g = c.createLinearGradient(0, 0.44, 0, 0.72);
        g.addColorStop(0, '#83cda4'); g.addColorStop(0.5, '#6fbfc0'); g.addColorStop(1, '#4599bd');
        c.fillStyle = g;
        c.fillRect(-1, 0, 2, 2);
        scatter(c, 0.165, -0.36, 0.42, 0.37, 0.82, (i) => palm(c, 0.098, i % 2 ? '#2f4478' : '#2f6c50'), 0.5);
        sewing(c, back, off, on, 0.71, 0.55, 0.2, 0.452, 'rgba(35,70,90,0.45)');
        rect(c, '#dad8d4', -1, 0.714, 1, 2);
        c.strokeStyle = 'rgba(120,118,116,0.16)';
        c.lineWidth = 0.003;
        c.beginPath();
        for (let x = -0.7; x < 0.7; x += 0.0085) { c.moveTo(x, 0.74); c.lineTo(x, 1.4); }
        c.stroke();
        threads(c, back, body, on, neck, holes, 1.33, 0.26, '#a9a7a2');
        stitch(c, 0.736, '#a9a7a2', -0.75, 0.75);

      },
    };
  },
  // Tiny tourist
  () => {
    const f: Frame = { hip: [0.11, 0.54, 0], knee: [0.125, 0.32, 0.005], ankle: [0.128, 0.12, -0.005], shoulder: [0.18, 1.06, 0], elbow: [0.292, 0.85, 0.004], hand: [0.378, 0.6, 0.034], waist: 0.67, neck: 1.165 };
    const skull = melt(0.05, egg([0, 1.36, 0], [0.151, 0.175, 0.15]), egg([0, 1.3, 0.01], [0.135, 0.12, 0.134]));
    const cloth: Rows = [[0.57, 0.212, 0.162, 0, 0.004], [0.66, 0.225, 0.174, 0, 0.006], [0.74, 0.219, 0.168, 0, 0.006], [0.84, 0.202, 0.153, 0, 0.004], [0.96, 0.192, 0.142], [1.06, 0.19, 0.13], [1.13, 0.155, 0.105], [1.175, 0.118, 0.088]];
    const who: Build = {
      color: '#bb9176', face: '#c69a7e', f, skull, ears: ear(0.163, 1.333, 0.92), hand: 0.76,
      trunk: [...slimmer(cloth.slice(1, 6), 0.016), [1.12, 0.12, 0.09], [1.16, 0.08, 0.078], [1.21, 0.072, 0.07], [1.27, 0.072, 0.07]],
      arm: [[0.14, 1.08, 0, 0.058], [0.2, 1.02, 0, 0.062], [0.255, 0.93, 0, 0.063], [0.3, 0.84, 0.005, 0.059], [0.34, 0.76, 0.013, 0.05], [0.366, 0.685, 0.022, 0.038]],
      leg: [[0.1, 0.05, 0.054, 0.139, -0.012], [0.2, 0.056, 0.061, 0.132, -0.008], [0.28, 0.061, 0.066, 0.126, -0.004], [0.38, 0.066, 0.072, 0.124], [0.48, 0.07, 0.075, 0.12]],
    };
    const neck = join(egg([0, 1.215, 0.05], [0.102, 0.105, 0.135]), egg([0, 1.215, -0.04], [0.105, 0.085, 0.13]));
    const hem = level(0.604, (x, z) => 0.07 * Math.exp(-(((x - 0.11) / 0.1) ** 2)) * Math.max(0, Math.min(1, z * 20)) + 0.006 * Math.sin(x * 22));
    const sleeve = mirror(both(limb([0.15, 1.062, 0], [0.352, 0.77, 0.003], 0.086, 0.092), (x, y) => (x - 0.284) * 0.593 - (y - 0.884) * 0.805));
    const body = folds(melt(0.022, loft([...cloth.slice(0, 6), [1.12, 0.14, 0.09]], 2.25, 0.02), sleeve, bust(who, 0.014, 1.04, 0.2)), [
      { at: [-0.19, 0.76, 0.1], to: [0.0, 0.73, 0.17], wide: 0.027, deep: 0.013 }, { at: [0.2, 0.82, 0.08], to: [0.08, 0.76, 0.16], wide: 0.030, deep: 0.009 }, { at: [0.2, 0.75, 0.09], to: [0.1, 0.71, 0.16], wide: 0.021, deep: 0.010 },
      { at: [-0.2, 0.94, 0.08], to: [-0.1, 0.86, 0.14], wide: 0.030, deep: 0.007 }, { at: [0.2, 0.96, 0.07], to: [0.12, 0.88, 0.13], wide: 0.030, deep: 0.006 }, { at: [0.22, 1.03, 0.07], to: [0.27, 0.92, 0.09], wide: 0.027, deep: 0.005 }, { at: [-0.22, 1.03, 0.07], to: [-0.25, 0.92, 0.09], wide: 0.027, deep: 0.005 },
      { at: [-0.2, 0.78, -0.1], to: [0.12, 0.74, -0.16], wide: 0.030, deep: 0.009 }]);
    const ends = mirror((x, y, z) => ((x - 0.284) * 0.593 + (y - 0.884) * -0.805 + z * 0) );
    const shirt = cut(both(turned(body, [neck, hem, (x, y, z) => (Math.abs(x) > 0.2 ? ends(x, y, z) : 1)]), hem), neck);
    const legs: Rows = [[0.385, 0.108, 0.122, 0.127], [0.46, 0.108, 0.126, 0.122], [0.56, 0.106, 0.134, 0.11], [0.66, 0.09, 0.12, 0.09]];
    const leg = mirror(loft(legs, 2.4, 0.012));
    const [on, off] = [round(0.15), sewn(melt(0.03, loft([[0.5, 0.18, 0.12], [0.58, 0.208, 0.148], [0.71, 0.196, 0.145]], 2.3, 0.02), leg), 0.66, 0.53, 0.2, 0.145)];
    // The shorts have their own place on the painting, below the shirt's.
    const low = (x: number, y: number, z: number): [number, number] => [on(x, y, z)[0], y - 0.16];
    const shoes = (a: Shape) => feet(a, 0.143, 0.002, 0.33, 0.97);
    const brim = (a: number, r: number) => {
      const m = Math.max(0, r - 0.15) / 0.22;
      const [x, z] = [Math.cos(a), Math.sin(a)];
      return m ** 1.1 * (-0.083 + 0.03 * x + 0.12 * z + 0.11 * x * z - 0.045 * z * z + 0.01 * Math.sin(a * 3 + 1));
    };
    const crown = loft([[1.425, 0.17, 0.168], [1.5, 0.166, 0.164], [1.555, 0.147, 0.145], [1.59, 0.118, 0.116], [1.62, 0.07, 0.07]], 2, 0.02);
    const edge: Shape = (x, y, z) => {
      const r = Math.hypot(x, z);
      const a = Math.abs(y - 1.445 - brim(Math.atan2(z, x), r)) - 0.0115 + 0.007;
      const e = Math.max(r - 0.372, 0.14 - r) + 0.007;
      return (Math.min(Math.max(a, e), 0) + Math.hypot(Math.max(a, 0), Math.max(e, 0)) - 0.007) * 0.72;
    };
    const pocket = mirror(put(join(brick([0, 0, 0], [0.028, 0.06, 0.058], 0.016), brick([0.004, 0.05, 0], [0.031, 0.02, 0.063], 0.01)), [0.222, 0.52, 0.002], [0, 0, 0.05]));
    return {
      frame: f, rough: 0.7, eyes: eyesOn(skull, 0.064, 1.366, 0.022, 0.0315),
      parts: [
        ...flesh(who),
        { color: '#ffffff', painted: true, shape: shirt, fine: 0.62, wrap: on },
        { color: '#ffffff', painted: true, wrap: low, shape: off, fine: 0.7 },
        { color: '#6d5c45', on: 'legs', fine: 0.7, shape: both(grow(leg, 0.009), brick([0, 0.407, 0], [0.5, 0.026, 0.5], 0.008)) },
        { color: '#77654c', on: 'legs', fine: 0.7, shape: pocket },
        { color: '#80623f', stuff: 'leather', on: 'body', fine: 0.6, shape: put(melt(0.01, brick([0, -0.004, 0], [0.072, 0.045, 0.036], 0.03), brick([0, 0.028, 0.002], [0.071, 0.02, 0.036], 0.018)), [0.135, 0.678, 0.158], [0, 0.55, 0.05]) },
        { color: '#4d3a28', stuff: 'leather', on: 'body', fine: 0.6, shape: join(both(grow(loft([[0.5, 0.18, 0.12], [0.58, 0.208, 0.148], [0.71, 0.196, 0.145]], 2.3, 0.02), 0.011), put(brick([0, 0, 0], [0.5, 0.015, 0.5], 0.006), [0, 0.655, 0], [0, 0, -0.02])), put(brick([0, 0.014, 0.037], [0.055, 0.0045, 0.005], 0.004), [0.135, 0.678, 0.158], [0, 0.55, 0.05])) },
        { color: '#7b6c5b', on: 'legs', shape: shoes(upper()), fine: 0.7 },
        { color: '#c9bba6', on: 'legs', fine: 0.6, shape: shoes(both(grow(upper(), 0.006), egg([0, 0.01, 0.2], [0.15, 0.115, 0.15]))) },
        { color: '#7b6c5b', on: 'legs', fine: 0.6, shape: shoes(join(collar(0.011), lip)) }, { color: '#d8ccb8', on: 'legs', fine: 0.5, shape: shoes(lace(4, 0.0072)) },
        { color: '#d2c6b3', on: 'legs', fine: 0.7, shape: shoes(print(0, 0.044, 0.087, 0.07, 0.098, 0.012)) },
        { color: '#3a2a24', stuff: 'hair', on: 'head', shape: mop(skull, 0.012, 1.46, 1.34, 1.24, 0.05) },
        // Crown and brim lie in two places of the painting, so they are two parts: a triangle with a corner in each would tear the straw.
        { color: '#ffffff', painted: true, on: 'head', fine: 0.55, shape: crown, wrap: (x, y) => [x * 1.6, 1.22 + (y - 1.43) * 1.6] },
        { color: '#ffffff', painted: true, on: 'head', fine: 0.55, shape: edge, wrap: (x, _y, z) => [0.63 + x * 0.68, 0.28 + z * 0.68] },
      ],
      paint: (c, back) => {
        rect(c, '#c3b9a3', -1, 0.57, 1, 1.18);
        scatter(c, 0.162, -0.55, 0.62, 0.6, 1.22, (i) => { c.rotate((i * 2.4) % 6.283); pineapple(c, 0.086); }, 0.5);
        rect(c, '#7a684f', -1, 0, 1, 0.57);
        sewing(c, back, off, low, 0.64, 0.53, 0.2, 0.285, '#54472f');
        threads(c, back, body, on, neck, null, 1.16, 0, '#9c9079');
        stitch(c, 0.622, '#9c9079', -0.75, 0.75);
        strawRings(c, 0.63, 0.28, 0.26, '#e2c998', '#94713c');
        c.save(); c.beginPath(); c.rect(-1, 1.185, 2, 1); c.clip();
        strawPaint(c, '#d3b686', '#94713c');
        c.restore();
      },
    };
  },
  // Lifeguard
  () => {
    const f: Frame = { hip: [0.13, 0.49, 0], knee: [0.143, 0.29, 0.005], ankle: [0.148, 0.12, -0.008], shoulder: [0.25, 0.985, 0], elbow: [0.338, 0.8, 0.004], hand: [0.408, 0.555, 0.034], waist: 0.62, neck: 1.08 };
    const skull = melt(0.06, egg([0, 1.375, 0], [0.222, 0.24, 0.212]), egg([0, 1.265, 0.012], [0.213, 0.188, 0.205]));
    const cloth: Rows = [[0.61, 0.262, 0.2, 0, 0.006], [0.69, 0.256, 0.196, 0, 0.006], [0.8, 0.246, 0.186, 0, 0.004], [0.92, 0.23, 0.17], [1.02, 0.216, 0.15], [1.125, 0.2, 0.105]];
    const who: Build = {
      color: '#b47a54', face: '#b8825b', foot: feet(bareFoot, 0.163, 0.004, 0.29, 1.2), f, skull: melt(0.02, skull, egg([0, 1.27, 0.208], [0.03, 0.025, 0.028])), ears: ear(0.236, 1.277, 1.4), hand: 0.98,
      trunk: [...slimmer(cloth.slice(0, 4), 0.015), [1.0, 0.19, 0.14], [1.06, 0.14, 0.11], [1.1, 0.1, 0.1], [1.16, 0.09, 0.09]],
      arm: [[0.18, 1.025, 0, 0.08], [0.262, 0.97, 0, 0.09], [0.309, 0.87, 0, 0.088], [0.344, 0.78, 0.005, 0.089], [0.375, 0.7, 0.013, 0.085], [0.397, 0.64, 0.022, 0.066]],
      leg: [[0.07, 0.072, 0.075, 0.149, -0.014], [0.14, 0.08, 0.085, 0.149, -0.01], [0.23, 0.092, 0.097, 0.146, -0.004], [0.34, 0.099, 0.104, 0.141], [0.46, 0.102, 0.107, 0.135]],
    };
    const neck = join(egg([0, 1.15, 0.09], [0.156, 0.178, 0.19]), egg([0, 1.155, -0.04], [0.158, 0.11, 0.18]));
    const holes = mirror(egg([0.3, 0.985, 0], [0.096, 0.2, 0.35]));
    const body = folds(melt(0.02, loft([...cloth.slice(0, 5), [1.09, 0.15, 0.1]], 2.3, 0.014), bust(who, 0.013, 1.01, 0.228)), [
      { at: [-0.24, 0.72, 0.1], to: [-0.02, 0.665, 0.2], wide: 0.022, deep: 0.013 }, { at: [0.24, 0.76, 0.1], to: [0.08, 0.69, 0.18], wide: 0.022, deep: 0.013 }, { at: [-0.24, 0.84, 0.09], to: [-0.1, 0.78, 0.17], wide: 0.022, deep: 0.010 }, { at: [0.22, 0.75, -0.1], to: [-0.12, 0.68, -0.19], wide: 0.033, deep: 0.008 }]);
    const legs: Rows = [[0.332, 0.133, 0.15, 0.149], [0.42, 0.133, 0.156, 0.142], [0.52, 0.128, 0.162, 0.13], [0.6, 0.1, 0.14, 0.11]];
    const [on, off] = [round(0.19), sewn(pants([[0.42, 0.22, 0.14], [0.52, 0.258, 0.178], [0.64, 0.246, 0.176]], legs), 0.6, 0.44, 0.24, 0.175)];
    const peak: Shape = (x, y, z) => {
      const a = Math.abs(y - 1.482 + x * x * (1.8 - 1.5 * Math.max(0, 1 - z / 0.19)) + Math.max(0, z - 0.2) * 0.26) - 0.0125 + 0.008;
      const e = Math.max((Math.hypot(x / 0.246, (z - 0.05) / 0.3) - 1) * 0.246, 0.09 - z) + 0.008;
      return (Math.min(Math.max(a, e), 0) + Math.hypot(Math.max(a, 0), Math.max(e, 0)) - 0.008) * 0.75;
    };
    return {
      frame: f, rough: 0.7, eyes: eyesOn(skull, 0.108, 1.328, 0.0315, 0.048),
      parts: [
        ...flesh(who),
        { color: '#ffffff', painted: true, shape: vestOf(body, neck, holes, 0.61), fine: 0.62, wrap: on },
        { color: '#ffffff', painted: true, wrap: on, shape: off, fine: 0.7 },
        ...sandals('#6b5049', '#735850', '#eeebe5', 0.163, 1.2),
        { color: '#5a4038', stuff: 'hair', on: 'head', shape: mop(skull, 0.01, 1.5, 1.285, 1.18, 0.05) },
        { color: '#e0deda', on: 'head', shape: melt(0.03, both(grow(skull, 0.0155), put(brick([0, 0, 0], [0.5, 0.064, 0.5], 0.006), [0, 1.488, 0], [-0.24, 0, 0])), cut(peak, grow(skull, 0.006))), fine: 0.6 },
        { color: '#dad7e2', on: 'head', fine: 0.5, shape: both(grow(melt(0.02, skull, egg([0, 1.27, 0.208], [0.03, 0.025, 0.028])), 0.007), melt(0.03, ...[-1, 1].map((s) => put(brick([0, 0, 0.2], [0.046, 0.02, 0.1], 0.016), [s * 0.033, 1.277, 0], [0, 0, -s * 0.26])))) },
        { color: '#4a3b34', stuff: 'leather', on: 'chest', fine: 0.5, shape: mirror(cord(NECKLACE, 0.0065)) },
        { color: '#b9bcc0', stuff: 'metal', on: 'chest', fine: 0.5, shape: join(cut(join(brick([0, 0.913, 0.202], [0.025, 0.02, 0.017], 0.006), brick([0.002, 0.878, 0.202], [0.018, 0.024, 0.015], 0.006)), brick([0, 0.916, 0.222], [0.015, 0.0065, 0.014], 0.002)), put(ring([0, 0, 0], 0.011, 0.004), [0, 0.942, 0.196], [Math.PI / 2, 0, 0])) },
      ],
      paint: (c, back) => {
        rect(c, '#dad8d4', -1, 0.606, 1, 2);
        rect(c, '#b9272e', -1, 0, 1, 0.606);
        sewing(c, back, off, on, 0.6, 0.44, 0.24, 0.35, '#96222a');
        threads(c, back, body, on, neck, holes, 1.1, 0.23, '#a9a7a2');
        stitch(c, 0.628, '#a9a7a2', -0.75, 0.75);
        if (back) return;
        c.fillStyle = '#b9272e';
        c.beginPath();
        c.roundRect(-0.031, 0.742, 0.062, 0.18, 0.005);
        c.roundRect(-0.09, 0.801, 0.18, 0.062, 0.005);
        c.fill();
      },
    };
  },
  ...MORE,
];
const WRIST: V = [0.336, 0.75, 0.018];
const NECKLACE: V[] = [[0.118, 1.085, 0.03], [0.115, 1.06, 0.11], [0.075, 1.0, 0.158], [0.03, 0.96, 0.18], [0.0, 0.945, 0.187]];

/** Sunglasses pushed up, seen from the front at `at`. */
function glasses(at: V, tilt: number, size: number): Part[] {
  const lens = (a: Shape): Shape => mirror(put(a, [0.063, 0, 0], [0, 0.16, -0.05]));
  return [
    { color: '#2c2b2d', stuff: 'gloss', on: 'head', fine: 0.34, shape: put(melt(0.006, lens(rim(0.054, 0.0305, 0.026, 0.0055, 0.005)), limb([-0.012, 0.012, 0.004], [0.012, 0.012, 0.004], 0.007), mirror(limb([0.108, 0.016, -0.014], [0.126, -0.014, -0.15], 0.0075))), at, [tilt, 0, 0], size) },
    { color: '#7d8a92', stuff: 'gloss', on: 'head', fine: 0.4, shape: put(lens(both(brick([0, 0, 0], [0.043, 0.021, 0.0055], 0.004), put(brick([0, 0, 0], [0.006, 0.06, 0.02], 0.004), [0.012, 0, 0], [0, 0, -0.5]))), at, [tilt, 0, 0], size) },
    { color: '#262c31', stuff: 'gloss', on: 'head', fine: 0.6, shape: put(lens(brick([0, 0, 0], [0.05, 0.0275, 0.0045], 0.004)), at, [tilt, 0, 0], size) },
  ];
}

export const LOOKS = TOURISTS.length;
export const tourist = (look: number): Outfit => TOURISTS[((look % LOOKS) + LOOKS) % LOOKS]();
