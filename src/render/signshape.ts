/**
 * How the speaking hands of signs.ts are sculpted. Only tools/signs.mjs uses this; the game loads src/hands/signs.bin.
 */
import { hand } from './arms';
import type { Mould } from './mould';
import type { SignKind } from './signs';
import { limb, melt, polygonize, type Shape, type V } from './sculpt';

/** Right hands. The palm is at the origin and looks down, the fingers point to +z, the thumb is on the +x side. */
const SHAPES: Record<SignKind, () => Shape> = {
  open: () => {
    const fingers = [0, 1, 2, 3].map((i) => {
      const x = 0.055 - i * 0.0365;
      const out = (x - 0.002) * 0.62;
      const long = [0.118, 0.134, 0.126, 0.1][i];
      const r = [0.0262, 0.0275, 0.0265, 0.0245][i];
      return melt(0.01, limb([x, 0.012, 0.02], [x + out * 0.45, 0.014, 0.03 + long * 0.55], r, r), limb([x + out * 0.45, 0.014, 0.03 + long * 0.55], [x + out, 0.006, 0.03 + long], r, r * 0.92));
    });
    const thumb = melt(0.014, limb([0.04, -0.004, -0.045], [0.092, -0.012, -0.008], 0.034, 0.031), limb([0.092, -0.012, -0.008], [0.124, -0.012, 0.034], 0.03, 0.026));
    return melt(0.02, limb([0.03, 0.006, -0.012], [-0.03, 0.006, -0.012], 0.048, 0.044), limb([0.012, 0.004, -0.05], [-0.012, 0.004, -0.05], 0.046, 0.044), melt(0.006, ...fingers), thumb);
  },
  point: () => melt(0.014, hand(1, 1), limb([0.052, 0.02, 0.02], [0.05, 0.022, 0.1], 0.0285, 0.0275), limb([0.05, 0.022, 0.1], [0.046, 0.018, 0.17], 0.0275, 0.0245)),
  thumb: () => melt(0.014, hand(1, 1), limb([0.045, 0.004, -0.03], [0.108, 0.012, -0.022], 0.036, 0.034), limb([0.108, 0.012, -0.022], [0.166, 0.006, -0.036], 0.034, 0.029)),
};

export function signShapes(): Record<string, Mould> {
  const made: Record<string, Mould> = {};
  for (const kind of Object.keys(SHAPES) as SignKind[]) {
    const all = melt(0.03, SHAPES[kind](), limb([0, 0, -0.05], [0, 0, -0.1], 0.052, 0.047), limb([0, 0, -0.1], [0, 0, -0.135], 0.047, 0.036));
    const [lo, hi]: [V, V] = [[-0.13, -0.12, -0.18], [0.21, 0.11, 0.22]];
    const { position, normal, index } = polygonize(all, lo, hi, 0.0095);
    // Darker between the fingers. The colour itself comes from whoever wears it.
    const color = new Float32Array((position.length / 3) * 4);
    for (let n = 0; n < position.length / 3; n++) {
      const i = n * 3;
      let sum = 0;
      for (const d of [0.01, 0.025]) sum += Math.max(0, Math.min(1, all(position[i] + normal[i] * d, position[i + 1] + normal[i + 1] * d, position[i + 2] + normal[i + 2] * d) / d));
      color[n * 4] = 0.3 + 0.35 * sum;
    }
    // Numbered in the order the triangles use them, which is what pack.ts counts on.
    const order = new Map<number, number>();
    for (const i of index) if (!order.has(i)) order.set(i, order.size);
    const sorted = (from: ArrayLike<number>, wide: number) => {
      const to = new Float32Array(order.size * wide);
      order.forEach((n, i) => { for (let c = 0; c < wide; c++) to[n * wide + c] = from[i * wide + c]; });
      return to;
    };
    made[kind] = { position: sorted(position, 3), normal: sorted(normal, 3), color: sorted(color, 4), index: Uint32Array.from(index, (i) => order.get(i)!) };
  }
  return made;
}
