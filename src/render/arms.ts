/** Hands. */
import { brick, egg, join, limb, melt, type Shape, type V } from './sculpt';

/** Stands a shape on its own three directions, which must be at right angles. */
export const facing = (a: Shape, at: V, x: V, y: V, z: V, size = 1): Shape => (px, py, pz) => {
  const [dx, dy, dz] = [(px - at[0]) / size, (py - at[1]) / size, (pz - at[2]) / size];
  return size * a(dx * x[0] + dy * x[1] + dz * x[2], dx * y[0] + dy * y[1] + dz * y[2], dx * z[0] + dy * z[1] + dz * z[2]);
};

const LONG = [0.97, 1, 0.96, 0.84];
/** The soft hand of the tourists: short full fingers close together. */
const SOFT = (x: number, i: number): V[] => [[x * 0.92, 0.01, 0.03], [x * 0.92, 0.013, 0.03 + 0.05 * LONG[i]], [x * 0.88, 0.002, 0.03 + 0.1 * LONG[i]], [x * 0.82, -0.014, 0.03 + 0.13 * LONG[i]]];
const OPEN = (x: number, i: number): V[] => [[x, 0.02, 0.034], [x * 1.02, 0.024, 0.034 + 0.058 * LONG[i]], [x, 0.01, 0.034 + 0.112 * LONG[i]], [x * 0.96, -0.014, 0.034 + 0.148 * LONG[i]]];
const SHUT = (x: number): V[] => [[x, 0.034, 0.03], [x, 0.018, 0.068], [x * 0.99, -0.026, 0.066], [x * 0.98, -0.046, 0.026]];

/** A finger bent smoothly along its joints. */
const bow = (p: V[], ra: number, rb: number): Shape => {
  const n = p.length - 1;
  const at = (i: number) => p[Math.max(0, Math.min(n, i))];
  const point = (t: number): V => {
    const i = Math.min(n - 1, Math.floor(t));
    const u = t - i;
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    return [0, 1, 2].map((k) => b[k] + 0.5 * u * (c[k] - a[k] + u * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + u * (3 * (b[k] - c[k]) + d[k] - a[k])))) as unknown as V;
  };
  const steps = n * 3;
  return join(...Array.from({ length: steps }, (_, i) => limb(point((i * n) / steps), point(((i + 1) * n) / steps), ra + ((rb - ra) * i) / steps, ra + ((rb - ra) * (i + 1)) / steps)));
};

/**
 * A right hand. The middle of the grip is at the origin and the forearm runs back along -z. Shut (1), it is wrapped
 * round a bar along x with the thumb on the +x side. `soft` (0 to 1) makes the fingers fuller and closer. Open (0), the palm faces down, the fingers curl a little and the thumb hangs loose.
 */
export function hand(shut: number, soft = 0): Shape {
  const mix = (a: V, b: V): V => [a[0] + (b[0] - a[0]) * shut, a[1] + (b[1] - a[1]) * shut, a[2] + (b[2] - a[2]) * shut];
  const fingers = [0, 1, 2, 3].map((i): Shape => {
    const x = 0.054 - i * 0.036;
    const r = (0.0262 + 0.0062 * soft) * [0.98, 1.04, 1, 0.88][i];
    const [a, b, c, d] = SHUT(x).map((s, k) => mix((soft ? SOFT : OPEN)(x, i)[k], s));
    if (!soft) return melt(0.012, limb(a, b, r, r * 0.99), limb(b, c, r * 0.99, r * 0.96), limb(c, d, r * 0.96, r * 0.9));
    return bow([a, b, c, d], r, r * 0.85);
  });
  const [t0, t1, t2] = [mix([0.044, -0.004, -0.044], [0.05, 0.0, -0.034]), mix([0.07, -0.044, 0.0], [0.082, -0.03, 0.006]), mix([0.06, -0.064, 0.05], [0.046, -0.05, 0.05])];
  const thumb = soft ? bow([mix([0.028, -0.01, -0.055], t0), mix([0.05, -0.04, -0.014], t1), mix([0.058, -0.066, 0.034], t2)], 0.034, 0.0255) : melt(0.014, limb(t0, t1, 0.034, 0.031 + 0.002 * soft), limb(t1, t2, 0.03 + 0.002 * soft, 0.026 + 0.003 * soft));
  const palm = melt(0.035, brick([0, 0.014 - 0.012 * soft, -0.012], [0.072, 0.036 + 0.01 * soft, 0.052], 0.034), egg([0, 0.004, -0.058], [0.056, 0.044, 0.05]));
  return melt(0.016, palm, melt(0.0045 + 0.0135 * soft, ...fingers), thumb);
}
