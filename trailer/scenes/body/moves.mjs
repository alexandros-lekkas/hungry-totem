/** What several shots share. */
import { steps } from '../../tools/body.mjs';
const { sin, cos, PI, abs } = Math;
/** What a running body does on top of its steps: hips fall into each step and turn with the leg, the chest turns against them, the arms swing late. */
export const gait = (m, wave, { bounce = 0.05, hipTurn = 0.2, drop = 0.09, counter = 0.42, arm = 1, wide = 0, high = 0, lean = 0.2, late = 0.12, amount = () => 1 } = {}) => (s) => {
  const w = wave(s), a = amount(s), g = wave(s - late * 0.2), t = 2 * PI * w.u;
  // Lowest just after landing, highest in the air.
  const y = -bounce * cos(t - 0.9), sw = w.swing, late_ = g.swing;
  const L = -late_, R = late_; // the arm goes against its leg
  const hand = (q) => ({ x: 0.02 + 0.10 * Math.max(0, q), y: 0.16 * Math.max(0, q) + 0.05 * Math.max(0, -q), z: 0.27 * q });
  const l = hand(L), r = hand(R);
  return { y: y * a, swing: -hipTurn * sw * a, rock: drop * w.side * sin(PI * w.u) * a, twist: (hipTurn + counter) * late_ * a, side: -0.05 * w.side * sin(PI * w.u) * a, bow: 0.05 * cos(t - 0.3) * a, nod: 0.045 * cos(t + 0.6) * a, tilt: 0.03 * late_ * a, x: 0.02 * w.side * a,
    Lx: -l.x * arm * a, Ly: l.y * arm * a, Lz: l.z * arm * a, Rx: r.x * arm * a, Ry: r.y * arm * a, Rz: r.z * arm * a };
};
export const runner = (m, { t0, T, v, z0, n, heavy = 0, x = 0 }) => {
  const list = Array.from({ length: n }, (_, i) => [t0 + i * T, i % 2 ? 'R' : 'L', z0 + v * (i * T + 1 + t0) - 0 + 0.22 * m.size, x + (i % 2 ? -1 : 1) * (heavy ? 0.22 : 0.07)]);
  const { feet, wave } = steps(list, { stay: heavy ? 0.8 : 0.62, up: heavy ? 0.16 : 0.34, kick: heavy ? 0.4 : 1, toe: heavy ? 0.7 : 1.1, heel: heavy ? 0.3 : 0.1 });
  return { root: (s) => ({ x, y: 1.2, z: z0 + v * (s + 1), yaw: 0 }), feet, keys: [[-9, { lean: 0.22, bow: 0.12, y: m.f.waist - 0.1 }]], also: gait(m, wave, heavy ? { bounce: 0.05, hipTurn: 0.16, counter: 0.3, drop: 0.1 } : {}), hands: { L: [[-9, { chest: [0.3, 0.06, 0.12] }]], R: [[-9, { chest: [-0.3, 0.06, 0.12] }]] }, look: [[-9, 'afraid', 0]] };
};
/** Feet for somebody whose way is known: each foot comes down where the body will be in the middle of that step, a little to its side. */
export const treads = (root, times, first, { wide = 0.08, ahead = 0.02, stay = 0.62, size = 1, y, more = {}, ...rest } = {}) => {
  const list = times.map((t, i) => { const side = (i % 2 === 0) === (first === 'L') ? 'L' : 'R', next = times[i + 1] ?? t + 0.2, r = root(t + 0.5 * (more[i]?.stay ?? stay) * (next - t)), k = (side === 'L' ? 1 : -1) * wide * size + (more[i]?.dx ?? 0), a = ahead * size + (more[i]?.dz ?? 0); return [t, side, r.z - sin(r.yaw ?? 0) * k + cos(r.yaw ?? 0) * a, r.x + cos(r.yaw ?? 0) * k + sin(r.yaw ?? 0) * a, { y: y ?? r.y, yaw: (r.yaw ?? 0) + (side === 'L' ? 0.08 : -0.08), ...more[i] }]; });
  return { ...steps(list, { stay, ...rest }), list };
};
/** Planks: boxes across the pier which give under a heavy foot. */
export const planks = (from, to, { top = 1.2, wide = 3.6, deep = 0.4 } = {}) => { const o = []; for (let z = from, i = 0; z < to; z += deep, i++) o.push([0, top - 0.05, z + deep / 2, wide + (i % 3) * 0.05, 0.1, deep - 0.03, ['#9a7b5f', '#a08266', '#90735a'][i % 3]]); return o; };
/** Two feet on the ground: how far each is to the side and ahead of the body's middle, in metres. */
export const stood = (x, z, yaw, { l = [0.13, 0], r = [-0.13, 0], out = 0.2, y = 0 } = {}) => { const at = ([a, b], o) => [{ on: -99, off: 99, x: x + cos(yaw) * a + sin(yaw) * b, z: z - sin(yaw) * a + cos(yaw) * b, y, yaw: yaw + o }]; return { L: at(l, out), R: at(r, -out) }; };
