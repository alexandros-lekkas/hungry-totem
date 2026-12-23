/** The old musket and its powder horn. The barrel points along +z, the lock is on the right (-x), and it is held at 0, 0, 0. */
import { brick, cut, egg, join, limb, melt, orb, put, type Shape, type V } from '../../src/render/sculpt';
import { bar, coat, slab, torus } from './goods';
import { abs, blend, col, hypot, max, min, noise, smooth, type Spot, type Thing } from './clay';

/** A round rod along z that may widen. */
const tube = (y: number, z0: number, z1: number, r0: number, r1 = r0, round = 0.006): Shape => (x, py, z) => {
  const t = max(0, min(1, (z - z0) / (z1 - z0)));
  const a = hypot(x, py - y) - (r0 + (r1 - r0) * t) + round;
  const b = abs(z - (z0 + z1) / 2) - (z1 - z0) / 2 + round;
  return hypot(max(a, 0), max(b, 0)) + min(max(a, b), 0) - round;
};
/** Squeezed from both sides. */
const slim = (s: Shape, by: number): Shape => (x, y, z) => s(x * by, y, z) / by;

/** Dark oiled wood with long grain, pale where hands and shoulders have rubbed it. */
const walnut = (p: Spot) => {
  const bend = noise(p.z * 3, 1, 7) * 0.04;
  const grain = noise(p.z * 3.2, (p.y + bend) * 42, p.x * 42);
  let c = blend(col('#543224'), col('#68402b'), noise(p.z * 5, p.y * 8, p.x * 8));
  c = blend(c, col('#2e1a17'), smooth(0.55, 0.85, grain) * 0.6);
  c = blend(c, col('#a5744c'), smooth(0.25, 0.9, p.edge) * 0.5);
  c = blend(c, col('#261515'), max(0, -p.edge) * 0.85);
  return { color: c, rough: 0.72 };
};
const steel = coat('#5a5a62', { worn: '#a9a7a4', rough: 0.55, wear: 0.7, grime: 0.32, size: 9 });
const brass = coat('#a97a38', { worn: '#eec27c', rough: 0.5, wear: 0.8, grime: 0.2, size: 9 });

export function musket(): Thing {
  const y = 0.052;
  // Thin at the wrist, broad and dropped at the shoulder, with a cheek you want to lean on.
  const butt = slim(melt(0.07, limb([0, 0.004, 0.02], [0, -0.03, -0.14], 0.046, 0.045), limb([0, -0.03, -0.14], [0, -0.085, -0.43], 0.05, 0.088), limb([0, -0.1, -0.3], [0, -0.125, -0.44], 0.05, 0.07)), 1.28);
  const flat: Shape = (_x, py, z) => -(z + 0.47 + (py + 0.09) * 0.16);
  const fore = slim(melt(0.03, limb([0, 0.008, -0.02], [0, 0.014, 0.5], 0.056, 0.044), brick([0, 0.01, 0.02], [0.052, 0.036, 0.1], 0.02)), 1.04);
  const stock = cut(melt(0.05, butt, fore), (x, py, z) => -flat(x, py, z));
  const plate = cut(cut(slim(melt(0.05, limb([0, -0.05, -0.47], [0, -0.14, -0.455], 0.066, 0.062)), 1.16), (x, py, z) => -(flat(x, py, z) + 0.016)), (x, py, z) => flat(x, py, z) - 0.012);
  const barrel = cut(melt(0.02, tube(y, -0.04, 0.72, 0.044, 0.037), tube(y, 0.68, 0.745, 0.04, 0.062, 0.012), tube(y, -0.045, 0.06, 0.05, 0.047, 0.01)), tube(y, 0.6, 0.9, 0.027, 0.034, 0.002));
  const bands = join(...[0.2, 0.43].map((z) => put(torus([0, 0, 0], 0.056, 0.0135, 2), [0, 0.032, z])));
  const bead = orb([0, y + 0.062, 0.71], 0.0125);
  // The lock: a brass plate, a pan and the steel the flint strikes. The cock moves, so it is a thing of its own.
  const s = -0.057;
  const lock = join(put(slab((px, py) => hypot(px / 1.9, py) * 1.25 - 0.045, 0, 0.009, 0.005), [s, 0.012, 0.0], [0, Math.PI / 2, 0]), orb([s - 0.007, 0.012, -0.056], 0.0105), orb([s - 0.007, 0.012, 0.056], 0.0105));
  const pan = melt(0.012, egg([s - 0.014, 0.044, 0.03], [0.02, 0.014, 0.027]), limb([s, 0.034, 0.03], [s - 0.016, 0.04, 0.03], 0.011));
  const frizzen = melt(0.012, bar([[s - 0.017, 0.05, 0.068], [s - 0.017, 0.085, 0.052], [s - 0.017, 0.132, 0.05]], 0.0115), brick([s - 0.017, 0.104, 0.05], [0.019, 0.032, 0.008], 0.006));
  // A brass shield let into the wrist, where the thumb lies, and the tang of the barrel running down to it.
  const shield = join(egg([0, 0.009, -0.18], [0.018, 0.013, 0.032]), limb([0, 0.05, -0.04], [0, 0.026, -0.12], 0.012, 0.009));
  const guard = slim(bar([[0, -0.036, 0.085], [0, -0.082, 0.06], [0, -0.09, 0.0], [0, -0.074, -0.056], [0, -0.05, -0.09]], 0.0115), 0.75);
  const trigger = bar([[0, -0.03, 0.012], [0, -0.055, 0.006], [0, -0.072, 0.02]], 0.0085);
  return {
    cell: 0.0072, lo: [-0.12, -0.24, -0.53], hi: [0.1, 0.2, 0.78], crowd: 0.07,
    parts: [
      { shape: stock, paint: walnut, loose: 0.9 }, { shape: barrel, paint: steel, loose: 0.8 }, { shape: plate, paint: brass }, { shape: bands, paint: brass }, { shape: shield, paint: brass, cell: 0.005 },
      { shape: bead, paint: brass }, { shape: lock, paint: brass }, { shape: pan, paint: brass, cell: 0.005 },
      { shape: frizzen, paint: steel, cell: 0.005 },
      { shape: guard, paint: brass, cell: 0.0055 }, { shape: trigger, paint: steel, cell: 0.005 },
    ],
  };
}

/** The cock with its flint, back and ready. It turns about 0, 0, 0, which sits at COCK (src/render/musket.ts) on the lock. */
export function cock(): Thing {
  const iron = melt(0.012, orb([0, 0, 0], 0.023), bar([[-0.002, 0, 0], [-0.002, 0.048, -0.036], [-0.002, 0.09, -0.034], [-0.002, 0.1, 0.004]], 0.0145), brick([-0.002, 0.098, 0.012], [0.02, 0.017, 0.02], 0.006), limb([-0.002, 0.108, 0], [-0.002, 0.144, -0.026], 0.0105, 0.015));
  const flint = put(brick([0, 0, 0], [0.014, 0.008, 0.02], 0.004), [-0.002, 0.094, 0.04], [0.25, 0, 0]);
  return {
    cell: 0.005, lo: [-0.05, -0.05, -0.09], hi: [0.05, 0.19, 0.09], crowd: 0.04,
    parts: [{ shape: iron, paint: steel }, { shape: flint, paint: coat('#33323a', { worn: '#8d8a94' }), cell: 0.004 }],
  };
}

export function powder(): Thing {
  // A cow's horn lying on its curve, wide end stopped with wood, a brass nose, and a strap.
  const way: V[] = [[-0.2, 0.115, 0], [-0.1, 0.09, 0.012], [0.01, 0.088, 0.02], [0.12, 0.13, 0.016], [0.2, 0.215, 0]];
  const thick = [0.088, 0.082, 0.068, 0.047, 0.027];
  const horn = melt(0.03, ...way.slice(1).map((p, i) => limb(way[i], p, thick[i], thick[i + 1])));
  const end = put((x, y, z) => { const a = hypot(y, z) - 0.092 + 0.012; const b = abs(x) - 0.026 + 0.012; return hypot(max(a, 0), max(b, 0)) + min(max(a, b), 0) - 0.012; }, [-0.265, 0.13, -0.006], [0, 0, -0.24]);
  const body = cut(horn, put((x) => x, [-0.255, 0.13, 0], [0, 0, -0.24]));
  const knob = melt(0.01, limb([-0.285, 0.135, -0.006], [-0.32, 0.144, -0.008], 0.02), orb([-0.325, 0.145, -0.008], 0.03));
  const nose = melt(0.008, limb([0.185, 0.198, 0.002], [0.215, 0.232, -0.002], 0.036, 0.033), limb([0.21, 0.227, 0], [0.25, 0.27, -0.004], 0.019, 0.016), orb([0.256, 0.277, -0.004], 0.023));
  const strap = bar([[-0.262, 0.226, -0.004], [-0.19, 0.27, 0.05], [-0.06, 0.245, 0.1], [0.06, 0.225, 0.09], [0.16, 0.245, 0.04], [0.2, 0.25, 0.0]], 0.014);
  const loops = join(put(torus([0, 0, 0], 0.096, 0.013, 0), [-0.235, 0.123, -0.004], [0, 0, -0.24]));
  const bone = (p: Spot) => {
    const t = smooth(-0.24, 0.2, p.x);
    let c = blend(col('#d8bd8c'), col('#4b3a33'), smooth(0.35, 0.95, t + (noise(p.x * 9, p.y * 9, p.z * 9) - 0.5) * 0.35));
    c = blend(c, col('#8a6a48'), smooth(0.55, 0.8, noise(p.x * 5, p.y * 26, p.z * 26)) * 0.35);
    c = blend(c, col('#f2dfb4'), smooth(0.25, 0.9, p.edge) * 0.35);
    return { color: blend(c, col('#33231f'), max(0, -p.edge) * 0.7), rough: 0.6 };
  };
  return {
    cell: 0.008, lo: [-0.38, -0.02, -0.14], hi: [0.32, 0.34, 0.16], crowd: 0.1,
    parts: [
      { shape: body, paint: bone, loose: 0.8 }, { shape: end, paint: walnut }, { shape: knob, paint: walnut }, { shape: nose, paint: brass }, { shape: loops, paint: brass },
      { shape: strap, paint: coat('#7c3f2f', { worn: '#c98a64', rough: 0.85 }) },
    ],
  };
}
