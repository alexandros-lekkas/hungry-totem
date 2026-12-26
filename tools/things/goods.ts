/** What you carry, throw, roll and trip over. */
import { both, brick, cut, drum, egg, grow, join, limb, melt, mirror, orb, put, type Shape, type V } from '../../src/render/sculpt';
import { abs, blend, clamp, col, cos, dice, floor, hypot, max, min, mixn, noise, PI, sin, smooth, swarm, type Paint, type Part, type Spot, type Thing } from './clay';

const wobble = (s: Shape, deep: number, size: number, seed = 0): Shape => grow(s, (x, y, z) => (noise(x * size + seed, y * size, z * size + seed) - 0.5) * deep);
/** One colour that is lighter on worn edges, darker in creases and never quite even. */
export const coat = (hex: string, { worn = '', rough = 0.7, grime = 0.12, glow = 0, wear = 0.6, vary = 0.07, size = 5 } = {}) => {
  const [base, deep, bare] = [col(hex), col(hex).multiplyScalar(0.32).lerp(col('#2a1f22'), 0.35), worn ? col(worn) : col(hex).lerp(col('#ffe9cc'), 0.4)];
  return (p: Spot): Paint => {
    const n = noise(p.x * size + 3, p.y * size, p.z * size);
    let c = base.clone().multiplyScalar(1 - vary + 2 * vary * n);
    c = blend(c, bare, smooth(0.25, 0.9, p.edge) * wear * (0.6 + 0.4 * noise(p.x * 14, p.y * 14, p.z * 14)));
    c = blend(c, deep, max(0, -p.edge) * 0.8 + grime * smooth(0.5, 0.8, noise(p.x * size * 0.8 + 20, p.y * size * 0.8, p.z * size * 0.8)));
    return { color: c, rough, glow };
  };
};
/** A shape drawn on x and y, given thickness. */
export const slab = (f: (x: number, y: number) => number, z: number, half: number, r = 0.008): Shape => (x, y, pz) => {
  const [a, b] = [f(x, y) + r, abs(pz - z) - half + r];
  return hypot(max(a, 0), max(b, 0)) + min(max(a, b), 0) - r;
};
export const torus = (at: V, big: number, small: number, axis: 0 | 1 | 2, half = false): Shape => (x, y, z) => {
  const p = [x - at[0], y - at[1], z - at[2]];
  const [a, b] = axis === 0 ? [p[2], p[1]] : axis === 1 ? [p[0], p[2]] : [p[0], p[1]];
  const d = hypot(hypot(a, b) - big, p[axis]) - small;
  return half && b < 0 ? hypot(abs(a) - big, p[axis], b) - small : d;
};
/** A bent rod through some points, without corners. */
export const bar = (points: V[], r: number, k = r * 0.3): Shape => {
  const at = (i: number) => points[max(0, min(points.length - 1, i))];
  const fine: V[] = [];
  for (let i = 0; i < points.length - 1; i++) for (let j = 0; j < 5; j++) {
    const t = j / 5;
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    fine.push([0, 1, 2].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3)) as unknown as V);
  }
  fine.push(points[points.length - 1]);
  return melt(k, ...fine.slice(1).map((p, i) => limb(fine[i], p, r)));
};

// --- Wood ---------------------------------------------------------------------------------------------------

const WOOD = [col('#986a4a'), col('#8a5d42'), col('#a57654'), col('#7f553d')];
/** Boards with soft grain along `way`. `which` numbers the board a point is on. */
const timber = (way: 0 | 1 | 2, which: (p: Spot) => number, tones = WOOD) => (p: Spot): Paint => {
  const id = which(p);
  const q = [p.x, p.y, p.z];
  const long = q[way];
  const [a, b] = [q[(way + 1) % 3], q[(way + 2) % 3]];
  const bend = noise(long * 2 + id * 5, id * 3.7, 1) * 0.05;
  const grain = noise(long * 1.4 + id * 9, (a + bend) * 26, (b + bend) * 26);
  const broad = noise(long * 2.2 + id * 4, a * 5, b * 5);
  let c = tones[abs(floor(id * 7.3)) % tones.length].clone().multiplyScalar(0.94 + 0.1 * broad);
  c = blend(c, col('#3b2520'), smooth(0.6, 0.85, grain) * 0.2);
  c = blend(c, col('#c89a72'), smooth(0.25, 0.9, p.edge) * 0.35);
  c = blend(c, col('#2c1c1b'), max(0, -p.edge) * 0.85);
  return { color: c, rough: 0.8 };
};
const iron = coat('#4b484d', { worn: '#a49a94', rough: 0.45, wear: 0.75, grime: 0.3 });

/** Staves and hoops. `h` is half the height. */
function cask(r: number, h: number, staves: number, lift: number, cell: number, seed: number): Thing {
  const belly = (y: number) => r * (1 - 0.2 * ((y - lift) / h) ** 2);
  const at = (x: number, z: number) => ((Math.atan2(x, z) / (2 * PI) + 1) * staves + 0.02) % staves;
  const roll = dice(seed);
  const step = Array.from({ length: staves }, () => roll(-0.006, 0.006));
  const wood: Shape = (x, y, z) => {
    const s = at(x, z);
    const [i, f] = [floor(s), s - floor(s)];
    const R = belly(y) + step[i];
    const gap = min(f, 1 - f) * (2 * PI * R) / staves;
    const side = (hypot(x, z) - R) * 0.96 + 0.016 * smooth(0.02, 0.0, gap);
    const end = abs(y - lift) - h - step[(i * 5 + 2) % staves];
    const lip = 0.03;
    const [a, b] = [side + lip, end + lip];
    const out = hypot(max(a, 0), max(b, 0)) + min(max(a, b), 0) - lip;
    // The lids sit a little inside the staves.
    const well = max(hypot(x, z) - (R - 0.055), h - 0.05 - abs(y - lift));
    return max(out, -well);
  };
  const lids: Shape = (x, y, z) => {
    const d = max(hypot(x, z) - belly(lift + h) + 0.04, abs(y - lift) - h + 0.045);
    const gap = abs(((x / (r * 0.44) + 10.5) % 1) - 0.5) * r * 0.44;
    return d + 0.014 * smooth(0.02, 0, gap);
  };
  const hoops = [-0.78, -0.36, 0.36, 0.78].map((k): Shape => {
    const y0 = lift + k * h;
    return (x, y, z) => {
      const [a, b] = [abs(hypot(x, z) - belly(y) - 0.004) - 0.015 + 0.007, abs(y - y0) - 0.038 * (r / 0.4) + 0.007];
      return hypot(max(a, 0), max(b, 0)) + min(max(a, b), 0) - 0.007;
    };
  });
  const rivets = [-0.78, -0.36, 0.36, 0.78].flatMap((k, i) => [0, 1].map((n) => { const a = i * 1.9 + n * PI + 0.4; const R = belly(lift + k * h) + 0.017; return orb([sin(a) * R, lift + k * h, cos(a) * R], 0.017); }));
  return {
    cell, lo: [-r - 0.1, lift - h - 0.08, -r - 0.1], hi: [r + 0.1, lift + h + 0.08, r + 0.1], crowd: 0.16,
    parts: [
      { shape: wood, paint: timber(1, (p) => floor(at(p.x, p.z)) * 1.37 + seed), loose: 0.8, shade: 0.5 },
      { shape: lids, paint: timber(2, (p) => floor(p.x / (r * 0.44) + 10) * 1.7 + 4), loose: 1.6 },
      { shape: join(...hoops), paint: iron, loose: 1.4 }, { shape: join(...rivets), paint: iron },
    ],
  };
}
export const barrel = () => cask(0.5, 0.565, 13, 0.565, 0.0125, 3);
/** Black powder: red staves with a flame painted on two sides, and a fuse that hangs out of the lid. FUSE_TIP in render/powder.ts. */
export function powderkeg(): Thing {
  const [r, h] = [0.36, 0.45];
  const t = cask(r, h, 10, 0, 0.0115, 5);
  const red = ['#ab3725', '#b9472e', '#972b21'].map(col);
  const staves = timber(1, (p) => floor(((Math.atan2(p.x, p.z) / (2 * PI) + 1) * 10 + 0.02) % 10) * 1.37 + 5, red);
  const flame = (p: Spot): number => {
    const a = Math.atan2(p.x, abs(p.z)) * r;
    const [u, v] = [abs(a + 0.03 * sin(p.y * 13)), (p.y + 0.13) / 0.3];
    if (v < -0.2 || v > 1) return 0;
    const wide = 0.183 * Math.sqrt(max(0, v < 0.25 ? 1 - ((0.25 - v) / 0.45) ** 2 : ((1 - v) / 0.75) ** 1.7));
    const hole = 0.069 * Math.sqrt(max(0, v < 0.15 ? 1 - ((0.15 - v) / 0.3) ** 2 : ((0.55 - v) / 0.4)));
    return smooth(0.008, -0.004, u - wide) * (1 - smooth(0.008, -0.004, u - hole));
  };
  t.parts[0].paint = (p) => { const c = staves(p); return { ...c, color: blend(c.color, col('#ffedb9'), max(flame(p), smooth(0.055, 0.032, abs(p.y - 0.25)))) }; };
  const way: [number, number, number][] = Array.from({ length: 9 }, (_, i) => { const k = i / 8; return [0.02 + 0.19 * k * k, h - 0.07 + 0.29 * sin(k * 2.1), 0.05 * sin(k * 4)]; });
  t.parts.push({ shape: join(...way.map((q) => orb(q, 0.03)), ...way.slice(1).map((q, i) => orb([(q[0] + way[i][0]) / 2, (q[1] + way[i][1]) / 2, (q[2] + way[i][2]) / 2], 0.029))), paint: coat('#d8c3a0', { worn: '#efe2c6', rough: 0.9, wear: 0.4, grime: 0.2 }) });
  t.hi = [r + 0.1, h + 0.32, r + 0.1];
  return t;
}
export const keg = () => cask(0.4, 0.5, 11, 0, 0.0115, 8);

export function crate(): Thing {
  const h = 0.45;
  const roll = dice(12);
  const parts: Part[] = [];
  const boards: Shape[] = [];
  // Four boards on every side, each a little different, inside a thick frame.
  for (const axis of [0, 1, 2]) for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    const [u, v] = axis === 1 ? [0, 2] : axis === 0 ? [2, 1] : [0, 1];
    const c = [0, 0, 0], half = [0, 0, 0];
    c[axis] = s * (h - 0.055 + roll(-0.008, 0.004));
    half[axis] = 0.026;
    c[v] = -0.3 + i * 0.2 + roll(-0.004, 0.004);
    half[v] = 0.094 + roll(-0.006, 0.003);
    half[u] = 0.4;
    boards.push(put(brick([0, 0, 0], half as unknown as V, 0.014), c as unknown as V, axis === 2 ? [0, 0, roll(-0.016, 0.016)] : axis === 0 ? [roll(-0.016, 0.016), 0, 0] : [0, roll(-0.012, 0.012), 0]));
  }
  const core = brick([0, 0, 0], [0.37, 0.37, 0.37], 0.01);
  const beams: { shape: Shape; way: 0 | 1 | 2; id: number }[] = [];
  let id = 0;
  for (const way of [0, 1, 2] as const) for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const c = [0, 0, 0], half = [0.062, 0.062, 0.062];
    c[(way + 1) % 3] = a * (h - 0.058);
    c[(way + 2) % 3] = b * (h - 0.058);
    half[way] = way === 1 ? h + 0.006 : h - 0.1;
    if (way !== 1) half[1] = 0.056;
    beams.push({ way, id: id++, shape: put(brick([0, 0, 0], half as unknown as V, 0.022), c as unknown as V, [roll(-0.012, 0.012), roll(-0.012, 0.012), roll(-0.012, 0.012)]) });
  }
  // One brace across two sides, and nail heads.
  const braces = [-1, 1].map((s) => put(brick([0, 0, 0], [0.45, 0.05, 0.024], 0.014), [0, 0, s * (h - 0.026)], [0, 0, s * 0.785]));
  const nails: Shape[] = [];
  for (const s of [-1, 1]) for (const a of [-1, 1]) for (const b of [-1, 1]) nails.push(orb([a * (h - 0.06), b * (h - 0.06), s * (h + 0.002)], 0.02), orb([s * (h + 0.002), a * (h - 0.06), b * (h - 0.06)], 0.02));
  parts.push({ shape: core, paint: coat('#2a1d1a', { wear: 0 }) });
  for (const way of [0, 1, 2] as const) parts.push({ shape: join(...beams.filter((b) => b.way === way).map((b) => b.shape)), paint: timber(way, (p) => way * 3.1 + (p.x > 0 ? 1.3 : 0) + (p.y > 0 ? 2.1 : 0) + (p.z > 0 ? 0.7 : 0), [col('#9a6c4b'), col('#8d6043'), col('#a3764f')]), loose: 1.6 });
  const pine = [col('#c08d62'), col('#b07c54'), col('#cc9a6e'), col('#a8744e')];
  parts.push({ shape: join(...boards.slice(0, 8)), paint: timber(2, (p) => floor((p.y + 0.4) / 0.2) + (p.x > 0 ? 4.2 : 0), pine), shade: 0.5, loose: 1.6 }, { shape: join(...boards.slice(8, 16)), paint: timber(0, (p) => floor((p.z + 0.4) / 0.2) + (p.y > 0 ? 5.3 : 1), pine), shade: 0.5, loose: 1.6 }, { shape: join(...boards.slice(16)), paint: timber(0, (p) => floor((p.y + 0.4) / 0.2) + (p.z > 0 ? 6.4 : 2), pine), shade: 0.5, loose: 1.6 });
  parts.push({ shape: join(...braces), paint: timber(0, () => 2.2, [col('#9f7250')]), loose: 1.6 }, { shape: join(...nails), paint: iron });
  return { parts, cell: 0.0125, lo: [-0.52, -0.52, -0.52], hi: [0.52, 0.52, 0.52], crowd: 0.1 };
}

export function log(): Thing {
  const roll = dice(6);
  const R = (y: number) => 0.262 + 0.02 * sin(y * 3 + 1) + 0.03 * smooth(0.6, 0.95, abs(y));
  const bark: Shape = (x, y, z) => {
    const a = Math.atan2(x, z);
    const twist = a + 0.25 * sin(y * 2.2) + (noise(sin(a) * 2, y * 2, cos(a) * 2) - 0.5) * 0.7;
    const ridge = abs(sin(twist * 5)) ** 0.7;
    const side = hypot(x, z) - R(y) + 0.03 - 0.036 * ridge;
    return max(side * 0.8, abs(y) - 0.945 + 0.014 * sin(a * 3 + (y > 0 ? 1 : 2)));
  };
  const wood: Shape = (x, y, z) => {
    const [a, b] = [hypot(x, z) - R(y) + 0.05, abs(y) - 0.975 + 0.02];
    return hypot(max(a, 0), max(b, 0)) + min(max(a, b), 0) - 0.02;
  };
  const stub = melt(0.05, limb([0.18, 0.28, 0.1], [0.36, 0.42, 0.2], 0.085, 0.066));
  const stubEnd = limb([0.355, 0.417, 0.198], [0.372, 0.43, 0.207], 0.05);
  const whole = melt(0.05, bark, stub);
  const pads: { shape: Shape; at: V; r: number }[] = [];
  for (let i = 0; i < 120; i++) {
    const a = 0.2 + roll(-0.95, 0.95) * (0.5 + 0.5 * roll());
    const y = mixn(-0.75, 0.55, roll());
    if (noise(y * 3.5 + 2, a * 1.5, 3) < 0.42) continue;
    const p: V = [sin(a - 1.57) * (R(y) - 0.02), y, cos(a - 1.57) * (R(y) - 0.02)];
    pads.push({ shape: egg(p, [0.05, roll(0.09, 0.15), 0.055]), at: p, r: 0.14 });
  }
  return {
    cell: 0.0135, lo: [-0.45, -1.02, -0.45], hi: [0.5, 1.02, 0.45], crowd: 0.14,
    parts: [
      { shape: whole, loose: 1.7, paint: (p) => {
        const r = hypot(p.x, p.z) - R(p.y);
        let c = blend(col('#3a2622'), col('#7a5340'), smooth(-0.03, 0.006, r));
        c = blend(c, col('#94705a'), max(0, p.edge) * 0.4);
        c = blend(c, col('#5c6428'), smooth(0.55, 0.75, noise(p.x * 4, p.y * 3, p.z * 4)) * 0.4);
        return { color: c, rough: 0.9 };
      } },
      { shape: join(grow(wood, (x, y, z) => (abs(y) > 0.9 ? 0.006 * sin(hypot(x + 0.02, z - 0.015) * 95) : 0)), stubEnd), loose: 0.45, paint: (p) => {
        const r = hypot(p.x + 0.02, p.z - 0.015) + (noise(p.x * 9, p.y > 0 ? 1 : 5, p.z * 9) - 0.5) * 0.03;
        const rings = smooth(0.2, 0.8, 0.5 + 0.5 * sin(r * 95));
        return { color: blend(blend(col('#c79c72'), col('#96653f'), rings * 0.55), col('#6d4431'), smooth(0.17, 0.225, r) * 0.7), rough: 0.8 };
      } },
      { shape: swarm(pads, 0.09), paint: (p) => ({ color: blend(col('#46561f'), col('#74843a'), smooth(0.4, 0.8, noise(p.x * 9, p.y * 9, p.z * 9)) * 0.6 + max(0, p.edge) * 0.4), rough: 0.95 }), loose: 1.6 },
    ],
  };
}

export function ball(): Thing {
  const sphere: Shape = (x, y, z) => {
    const r = hypot(x, y, z);
    const a = (Math.atan2(x, z) / (2 * PI) + 1) * 6;
    const seam = abs((a % 1) - 0.0 > 0.5 ? 1 - (a % 1) : a % 1) * hypot(x, z) * 1.05;
    return r - 0.492 + 0.012 * smooth(0.018, 0.0, seam) * smooth(0.09, 0.13, hypot(x, z));
  };
  const caps = join(...[-1, 1].map((s) => both(orb([0, 0, 0], 0.503), (x, y, z) => hypot(x, z) - 0.115 + (y * s > 0 ? 0 : 1))));
  const valve = limb([0, 0.49, 0], [0, 0.515, 0], 0.025);
  const tones = ['#b3433b', '#e0cda4', '#3d7387'];
  return {
    cell: 0.014, lo: [-0.55, -0.55, -0.55], hi: [0.55, 0.55, 0.55], crowd: 0.08,
    parts: [
      { shape: sphere, loose: 0.6, paint: (p) => {
        const a = ((Math.atan2(p.x, p.z) / (2 * PI) + 1) * 6) % 6;
        const dirt = smooth(0.5, 0.75, noise(p.x * 3 + 5, p.y * 3, p.z * 3)) * 0.12;
        return { color: blend(blend(col(tones[floor(a) % 3]), col('#5c4a3c'), dirt), col('#3a2a28'), max(0, -p.edge) * 0.8), rough: 0.42 };
      } },
      { shape: caps, paint: coat('#e0cda4', { rough: 0.42 }) }, { shape: valve, paint: coat('#5a5054') },
    ],
  };
}

// --- Fire ---------------------------------------------------------------------------------------------------

export function bonfire(): Thing {
  const roll = dice(4);
  const stones: Shape[] = [];
  const n = 11;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * PI + roll(-0.07, 0.07);
    const s = i % 3 ? roll(0.15, 0.21) : roll(0.24, 0.29);
    const at: V = [sin(a) * roll(0.9, 0.98), s * 0.3, cos(a) * roll(0.9, 0.98)];
    stones.push(put(wobble(melt(0.05, brick([0, 0, 0], [s * 1.15, s * 0.72, s * 0.9], s * 0.66), brick([s * 0.2, s * 0.3, 0], [s * 0.6, s * 0.5, s * 0.6], s * 0.3)), 0.05, 5, i * 3), at, [roll(-0.25, 0.25), a + roll(-0.4, 0.4), roll(-0.25, 0.25)]));
  }
  const sticks: { shape: Shape; end: Shape }[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 2 * PI + roll(-0.15, 0.15);
    const [r0, r1] = [roll(0.6, 0.68), roll(0.13, 0.2)];
    const from: V = [sin(a) * r0, 0.1, cos(a) * r0], to: V = [-sin(a) * r1, roll(0.62, 0.78), -cos(a) * r1];
    const r = roll(0.075, 0.1);
    sticks.push({ shape: wobble(limb(from, to, r, r * 0.82), 0.03, 9, i * 5), end: orb(to, r * 0.4) });
  }
  const flatLogs = [0.5, 2.4].map((a, i) => wobble(limb([sin(a) * 0.55, 0.11, cos(a) * 0.55], [-sin(a) * 0.52, 0.13, -cos(a) * 0.52], 0.1, 0.085), 0.03, 9, i * 9 + 40));
  const wood = join(...sticks.map((s) => s.shape), ...flatLogs);
  const ash = wobble(egg([0, -0.03, 0], [0.82, 0.12, 0.82]), 0.06, 6);
  const coals: Shape[] = [];
  for (let i = 0; i < 26; i++) {
    const a = roll(0, 6.28), r = Math.sqrt(roll()) * 0.42;
    const s = roll(0.045, 0.085);
    coals.push(put(brick([0, 0, 0], [s, s * 0.7, s * 0.85], s * 0.35), [sin(a) * r, 0.09 + (0.42 - r) * 0.12, cos(a) * r], [roll(0, 3), roll(0, 3), 0]));
  }
  return {
    cell: 0.0165, lo: [-1.3, -0.12, -1.3], hi: [1.3, 0.95, 1.3], crowd: 0.28,
    lights: [{ at: [0, 0.5, 0], reach: 0.5, power: 0.75 }],
    parts: [
      { shape: join(...stones), loose: 1.7, paint: (p) => {
        const soot = smooth(0.95, 0.7, hypot(p.x, p.z));
        let c = blend(col('#7d7071'), col('#9c8d88'), smooth(0.4, 0.8, noise(p.x * 2.3, p.y * 3, p.z * 2.3)));
        c = blend(c, col('#ab9a92'), max(0, p.edge) * 0.5);
        c = blend(c, col('#5a6328'), smooth(0.5, 0.72, noise(p.x * 3.4 + 8, p.y * 4, p.z * 3.4)) * smooth(0.95, 1.1, hypot(p.x, p.z)) * 0.8);
        return { color: blend(c, col('#1f1819'), soot * 0.8), rough: 0.85 };
      } },
      { shape: wood, loose: 1.7, paint: (p) => {
        const burnt = smooth(0.52, 0.22, hypot(p.x, p.z));
        const c = blend(blend(col('#6d4736'), col('#8f6549'), noise(p.x * 9, p.y * 3, p.z * 9)), col('#1b1416'), burnt * 0.92);
        const ember = burnt * smooth(0.6, 0.78, noise(p.x * 13, p.y * 13 + 4, p.z * 13));
        return { color: blend(c, col('#b58a68'), max(0, p.edge) * 0.3 * (1 - burnt)), rough: 0.9, glow: ember * 0.8 };
      } },
      { shape: ash, loose: 1.8, paint: (p) => ({ color: blend(col('#3a3335'), col('#77706d'), smooth(0.35, 0.7, noise(p.x * 7, 0, p.z * 7))), rough: 1, glow: smooth(0.5, 0.0, hypot(p.x, p.z)) * smooth(0.45, 0.7, noise(p.x * 11, 3, p.z * 11)) * 0.7 }) },
      { shape: join(...coals), loose: 1.6, paint: (p) => ({ color: col('#2a1a18'), rough: 0.9, glow: 0.45 + 0.5 * smooth(0.35, 0.65, noise(p.x * 12, p.y * 12, p.z * 12)) }) },
    ],
  };
}

// --- The lantern --------------------------------------------------------------------------------------------

/** Hangs from the hand: the middle of the grip is at 0, along x, and the flame sits 0.31 below it. */
export function lantern(): Thing {
  const y0 = -0.5;
  const turned = (outline: [number, number][], r = 0.006): Shape => (x, y, z) => {
    // Straight rows between the listed radii, from below to above.
    const q = hypot(x, z);
    let d = 1e9;
    let inside = false;
    for (let i = 0; i < outline.length; i++) {
      const [a, b] = [outline[i], outline[(i + 1) % outline.length]];
      const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
      const t = clamp(((q - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey || 1));
      d = min(d, hypot(q - a[0] - ex * t, y - a[1] - ey * t));
      if (a[1] > y !== b[1] > y && q < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return (inside ? -d : d) - r;
  };
  const foot = turned([[0, y0], [0.098, y0], [0.108, y0 + 0.012], [0.106, y0 + 0.032], [0.088, y0 + 0.042], [0.084, y0 + 0.075], [0.092, y0 + 0.082], [0.092, y0 + 0.098], [0.05, y0 + 0.102], [0.03, y0 + 0.12], [0, y0 + 0.12]]);
  const top = y0 + 0.3;
  const roof = turned([[0, top + 0.012], [0.08, top - 0.002], [0.104, top - 0.006], [0.108, top + 0.008], [0.082, top + 0.04], [0.054, top + 0.062], [0.05, top + 0.082], [0.062, top + 0.086], [0.062, top + 0.098], [0.036, top + 0.112], [0, top + 0.118]]);
  const vents = (x: number, y: number, z: number) => { const a = Math.atan2(x, z) / (2 * PI) * 8; return max(abs(((a % 1) + 1) % 1 - 0.5) * 0.3 - 0.018, abs(y - top - 0.071) - 0.006, 0.04 - hypot(x, z)); };
  const posts = Array.from({ length: 4 }, (_, i) => {
    const a = i * PI / 2 + PI / 4;
    const [s, c] = [sin(a), cos(a)];
    return bar([[s * 0.088, y0 + 0.09, c * 0.088], [s * 0.099, y0 + 0.13, c * 0.099], [s * 0.099, y0 + 0.26, c * 0.099], [s * 0.086, top + 0.005, c * 0.086]], 0.0085);
  });
  const hoop = torus([0, y0 + 0.2, 0], 0.099, 0.0062, 1);
  // The bail: up from two ears, over to a wooden grip where the hand closes.
  const ears = mirror(melt(0.008, brick([0.106, top + 0.02, 0], [0.01, 0.022, 0.014], 0.006), orb([0.114, top + 0.028, 0], 0.015)));
  const bail = mirror(bar([[0.12, top + 0.028, 0], [0.125, top + 0.09, 0], [0.108, top + 0.155, 0], [0.07, -0.006, 0], [0.045, 0, 0]], 0.0075));
  const grip = both(limb([-0.056, 0, 0], [0.056, 0, 0], 0.0165), (x) => abs(x) - 0.06);
  const burner = join(turned([[0, y0 + 0.1], [0.036, y0 + 0.1], [0.036, y0 + 0.118], [0.022, y0 + 0.126], [0.022, y0 + 0.138], [0, y0 + 0.14]], 0.003), limb([0, y0 + 0.13, 0], [0, y0 + 0.155, 0], 0.007));
  const knob = join(limb([0.09, y0 + 0.06, 0.03], [0.122, y0 + 0.06, 0.04], 0.007), orb([0.126, y0 + 0.06, 0.041], 0.017));
  const metal = coat('#5a4336', { worn: '#c79b62', rough: 0.5, wear: 0.55, grime: 0, vary: 0, size: 9 });
  // Turned on a lathe, so its colour only changes with height and width, never round it.
  const tin = (p: Spot): Paint => {
    const up = p.y < y0 + 0.15 ? p.y - y0 : p.y - top;
    const rim = p.y < y0 + 0.15 ? max(smooth(0.03, 0.02, up), smooth(0.074, 0.084, up)) : max(smooth(0.014, 0.004, up), smooth(0.078, 0.088, up));
    return { color: blend(col('#5d4537'), col('#9a7247'), rim * 0.75), rough: 0.5 };
  };
  const brass = coat('#94682f', { worn: '#e6bd72', rough: 0.32, wear: 0.8, grime: 0, vary: 0.05, size: 9 });
  return {
    cell: 0.0042, lo: [-0.17, -0.53, -0.15], hi: [0.17, 0.04, 0.15], crowd: 0.07,
    lights: [{ at: [0, y0 + 0.19, 0], reach: 0.11, power: 1 }],
    parts: [
      { shape: foot, paint: tin, loose: 0.3, shade: 0.45 }, { shape: cut(roof, vents), paint: tin, loose: 0.3, shade: 0.45 },
      { shape: join(...posts, hoop), paint: brass, loose: 0.7 }, { shape: ears, paint: brass }, { shape: bail, paint: metal, loose: 0.5 },
      { shape: grip, paint: coat('#7b4c34', { rough: 0.6, wear: 0.4 }) }, { shape: burner, paint: brass }, { shape: knob, paint: brass },
    ],
  };
}

// --- Parts for the boat ---------------------------------------------------------------------------------------

export function fuel(): Thing {
  const body = melt(0.03, brick([0, 0.335, 0], [0.285, 0.325, 0.15], 0.075), brick([0.02, 0.6, 0], [0.22, 0.075, 0.12], 0.045));
  const slant: Shape = (x, y) => (x + y * 1.0 - 0.80) * 0.707;
  const shell = both(body, slant);
  const dent = brick([0, 0.33, 0], [0.205, 0.225, 1], 0.05);
  const panel: Shape = (x, y, z) => max(dent(x, y, 0), 0.128 - abs(z));
  // Pressed ridges cross the sides, with a big drop in the middle.
  const ridges: Shape = (x, y, z) => max(min(abs((y - 0.33) - x * 1.1), abs((y - 0.33) + x * 1.1)) * 0.672 - 0.021, dent(x, y, 0) - 0.02, abs(z) - 0.141);
  const drop = (x: number, y: number): number => {
    const t = (y - 0.28) / 0.185;
    return t < 0 ? hypot(x, y - 0.28) - 0.092 : max(abs(x) - 0.092 * (1 - t * t) * (1 - 0.3 * t), (t - 1) * 0.185) * 0.75;
  };
  const badge = melt(0.004, slab(drop, 0, 0.158, 0.012));
  const seam = both(grow(shell, 0.014), (_x, _y, z) => abs(z) - 0.012);
  const handle = join(bar([[-0.19, 0.655, 0], [-0.185, 0.755, 0], [-0.13, 0.785, 0], [0.03, 0.785, 0], [0.075, 0.745, 0], [0.08, 0.66, 0]], 0.03));
  const spout = join(limb([0.175, 0.625, 0], [0.265, 0.735, 0], 0.052, 0.046));
  const cap = put(join(drum([0, 0, 0], 0.036, 0.073, 0.073, 1, 0.014), drum([0, 0.045, 0], 0.02, 0.036, 0.03, 1, 0.01)), [0.285, 0.762, 0], [0, 0, -0.69]);
  const knurl: Shape = (x, y, z) => grow(cap, 0)(x, y, z) + 0.005 * smooth(0.5, 0.9, abs(sin(Math.atan2(z, (x - 0.285) * 0.77 - (y - 0.762) * 0.64) * 7)));
  const red = coat('#b23a2c', { worn: '#e08a63', rough: 0.42, wear: 0.75, grime: 0.3 });
  return {
    cell: 0.0085, lo: [-0.36, -0.04, -0.22], hi: [0.42, 0.9, 0.22], crowd: 0.16,
    parts: [
      { shape: cut(shell, panel), paint: red, loose: 1.2 }, { shape: both(ridges, body), paint: red, loose: 1.2 }, { shape: seam, paint: red, loose: 1.2 },
      { shape: badge, paint: coat('#f0c765', { worn: '#fff0c0', rough: 0.45, grime: 0.12 }) },
      { shape: handle, paint: coat('#86302a', { rough: 0.45, worn: '#d58a68', vary: 0.05, grime: 0 }), loose: 0.6 }, { shape: spout, paint: iron }, { shape: knurl, paint: coat('#dba53a', { worn: '#ffe39a', rough: 0.35 }) },
    ],
  };
}

export function battery(): Thing {
  const bodyAt = brick([0, 0.17, 0], [0.31, 0.165, 0.19], 0.035);
  const ribs: Shape = (x, y, z) => bodyAt(x, y, z) + 0.012 * smooth(0.25, 0.5, abs(((x * 11 + 50) % 1) - 0.5)) * smooth(0.24, 0.2, y) * (abs(x) > 0.18 || abs(z) < 0.15 ? 1 : 0);
  const lid = melt(0.02, brick([0, 0.345, 0], [0.33, 0.045, 0.21], 0.03), brick([0, 0.395, 0], [0.2, 0.025, 0.13], 0.02));
  const bolt = (x: number, y: number) => {
    const p: [number, number][] = [[0.03, 0.31], [-0.085, 0.15], [-0.018, 0.15], [-0.045, 0.03], [0.08, 0.195], [0.012, 0.195], [0.07, 0.31]];
    let d = 1e9, inside = false;
    for (let i = 0; i < p.length; i++) {
      const [a, b] = [p[i], p[(i + 1) % p.length]];
      const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
      const t = clamp(((x - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey));
      d = min(d, hypot(x - a[0] - ex * t, y - a[1] - ey * t));
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return inside ? -d : d;
  };
  const badge = slab((x, y) => bolt(x, y) - 0.008, 0, 0.206, 0.01);
  const plate = brick([0, 0.17, 0], [0.155, 0.135, 0.197], 0.03);
  const post = (x: number) => join(drum([x, 0.405, 0], 0.03, 0.075, 0.07, 1, 0.012), drum([x, 0.47, 0], 0.05, 0.05, 0.043, 1, 0.014));
  const plus = join(brick([0.232, 0.394, 0.125], [0.04, 0.012, 0.012], 0.006), brick([0.232, 0.394, 0.125], [0.012, 0.012, 0.04], 0.006));
  const minus = brick([-0.232, 0.394, 0.125], [0.04, 0.012, 0.012], 0.006);
  const caps = join(...[-0.12, 0, 0.12].map((x) => drum([x, 0.425, 0], 0.014, 0.043, 0.04, 1, 0.01)));
  const dark = coat('#3b3f49', { worn: '#8d909a', rough: 0.55, wear: 0.6 });
  return {
    cell: 0.0082, lo: [-0.38, -0.04, -0.26], hi: [0.38, 0.57, 0.26], crowd: 0.14,
    parts: [
      { shape: ribs, paint: dark, loose: 0.7 }, { shape: lid, paint: coat('#e0a632', { worn: '#ffe09a', rough: 0.45 }), loose: 1.2 }, { shape: caps, paint: dark },
      { shape: plate, paint: coat('#2c2f38', { worn: '#767a84', rough: 0.55 }) }, { shape: badge, paint: coat('#f4bb3a', { worn: '#fff0b0', rough: 0.4, grime: 0.08, vary: 0.06 }) },
      { shape: post(0.232), shade: 0.4, loose: 0.6, paint: coat('#c23a30', { worn: '#f0a080', rough: 0.4 }) }, { shape: post(-0.232), shade: 0.4, loose: 0.6, paint: coat('#3f7ba6', { worn: '#a8d0e4', rough: 0.4 }) },
      { shape: plus, paint: coat('#9c2b26') }, { shape: minus, paint: coat('#2d5a7e') },
    ],
  };
}

export function propeller(): Thing {
  const y = 0.44;
  const blade = (i: number): Shape => {
    const a = i * 2.0944 + PI / 2;
    // Along +x: narrow at the root, wide and round at the tip, twisted like a leaf.
    const leaf = melt(0.05, egg([0.27, 0.012, 0], [0.2, 0.135, 0.036]), limb([0.05, 0, 0], [0.2, 0, 0], 0.048, 0.036));
    const one: Shape = (x, py, z) => {
      const t = clamp((x - 0.05) / 0.4);
      const twist = 0.62 - t * 0.3;
      const [u, v] = [py * cos(twist) - z * sin(twist), py * sin(twist) + z * cos(twist)];
      // Cupped, like a spoon.
      return leaf(x, u, v - u * u * 1.1 + 0.008) * 0.8;
    };
    return put(one, [0, y, 0], [0, 0, a]);
  };
  const hub = put(melt(0.012, drum([0, 0, 0], 0.115, 0.105, 0.095, 1, 0.025), drum([0, 0.09, 0], 0.03, 0.118, 0.112, 1, 0.012)), [0, y, 0], [PI / 2, 0, 0]);
  // A nut on the end of the shaft. Never round or warm of colour: in somebody's arms it was taken for a part of them.
  const nut: Shape = (x, h, z) => max(max(abs(x) * 0.866 + abs(z) * 0.5, abs(z)) - 0.062, abs(h - 0.128) - 0.03);
  const nose = put(melt(0.004, nut, drum([0, 0.15, 0], 0.035, 0.029, 0.026, 1, 0.006)), [0, y, 0], [PI / 2, 0, 0]);
  const bore = put(drum([0, -0.12, 0], 0.05, 0.045, 0.045, 1, 0.005), [0, y, 0], [PI / 2, 0, 0]);
  const steel = coat('#8296a0', { worn: '#ecfbff', rough: 0.31, wear: 1, grime: 0.2, size: 4 });
  return {
    cell: 0.0082, lo: [-0.52, -0.08, -0.25], hi: [0.52, 0.98, 0.28], crowd: 0.16,
    parts: [
      { shape: melt(0.03, blade(0), blade(1), blade(2)), cell: 0.0066, loose: 0.7, paint: (p) => { const m = steel(p); const green = smooth(0.24, 0.13, hypot(p.x, p.y - y)) * smooth(0.4, 0.65, noise(p.x * 9, p.y * 9, p.z * 9)); return { ...m, color: blend(m.color, col('#5f8a78'), green * 0.7) }; } },
      { shape: cut(hub, bore), paint: coat('#556d77', { worn: '#d3e2e8', rough: 0.35, wear: 0.8 }) }, { shape: nose, cell: 0.005, paint: coat('#1b2226', { worn: '#7b8c95', rough: 0.4, wear: 0.9 }) },
    ],
  };
}

// --- Food and bandage ----------------------------------------------------------------------------------------

export function coconut(): Thing {
  const roll = dice(9);
  const c: V = [0, 0.215, 0];
  // Hairy, but combed: soft ridges that run from the tuft to the bottom.
  const hair = (x: number, y: number, z: number) => { const a = Math.atan2(x, z); return (sin(a * 23 + sin(y * 17 + a * 2) * 1.6) * 0.6 + sin(a * 11 + sin(y * 11 + 2) * 1.4) * 0.4) * smooth(0.02, 0.1, hypot(x, z)); };
  const eyes = [[-0.063, 0.025], [0.029, 0.095], [0.028, -0.009]].map(([x, y]) => { const d = [x, 0.105 + y, 0.19]; const l = hypot(...d); return [d[0] / l * 0.2, c[1] + d[1] / l * 0.21, d[2] / l * 0.2] as V; });
  const holes = join(...eyes.map((e, i) => orb(e, [0.027, 0.021, 0.031][i])));
  const nut = cut(grow(egg(c, [0.202, 0.214, 0.202]), (x, y, z) => 0.0016 * hair(x, y, z) * smooth(0, 0.04, holes(x, y, z))), holes);
  const tuftItems = Array.from({ length: 16 }, (_, i) => { const a = i * 0.7; const l = roll(0.012, 0.028); const r = 0.018 + (i % 4) * 0.008; const p: V = [sin(a) * r, 0.41, cos(a) * r]; const q: V = [sin(a) * (r + l * 0.6), 0.415 + l * 0.68, cos(a) * (r + l * 0.6)]; return { shape: limb(p, q, 0.019, 0.013), at: p, r: 0.1 }; });
  return {
    cell: 0.0062, lo: [-0.26, -0.03, -0.26], hi: [0.26, 0.54, 0.26], crowd: 0.09,
    parts: [
      { shape: nut, loose: 0.7, paint: (p) => {
        const hole = smooth(0.006, -0.002, holes(p.x, p.y, p.z) - 0.004);
        // Broad ribs run up into the pale fibres where the husk was pulled away.
        const a = Math.atan2(p.x, p.z);
        const rib = cos(13 * a + p.y * 2 + sin(5 * a));
        const fibre = hair(p.x, p.y, p.z);
        const brown = blend(col('#613822'), col('#b87941'), 0.51 + 0.17 * rib + 0.3 * fibre);
        const torn = smooth(0.323, 0.425, p.y + 0.017 * rib + 0.026 * fibre + 0.022 * sin(4 * a));
        return { color: blend(blend(brown, col('#ebc383'), torn), col('#30190e'), hole * 0.94), rough: 0.82 };
      } },
      { shape: swarm(tuftItems, 0.012, 0.05), loose: 1.4, paint: coat('#e4b46c', { rough: 0.9 }) },
    ],
  };
}

export function fish(): Thing {
  const y0 = 0.175;
  // Fat and round, a big head on +x.
  const body: Shape = (x, y, z) => {
    const t = clamp((x + 0.33) / 0.66);
    const tall = 0.165 * sin(clamp(t * 0.8 + 0.12) * PI) ** 0.8 + 0.012;
    const wide = tall * 0.62;
    const cy = y0 + 0.02 * sin(t * PI);
    return melt(0.03, (px, py, pz) => (hypot((py - cy) / tall, pz / wide, max(0, abs(px) - 0.3) / 0.05) - 1) * wide * 0.8, egg([0.17, y0 + 0.005, 0], [0.165, 0.15, 0.105]))(x, y, z);
  };
  const mouth = egg([0.345, y0 - 0.02, 0], [0.05, 0.035, 0.05]);
  const lips = put(torus([0, 0, 0], 0.037, 0.014, 0), [0.322, y0 - 0.02, 0]);
  const fan = (at: V, long: number, wide: number, turn: V, thick = 0.014): Shape => put((x, y, z) => {
    const r = hypot(x, y);
    const a = Math.atan2(y, x);
    const edge = long * (0.92 + 0.08 * cos(a * 9));
    const ribs = 0.004 * sin(a * 16);
    return max(max(r - edge, abs(a) * r - wide * r) * 0.8, abs(z) - thick * mixn(1, 0.55, clamp(r / long)) - ribs) - 0.004;
  }, at, turn);
  const tail = melt(0.03, fan([-0.25, y0 + 0.01, 0], 0.28, 0.5, [0, PI, 0.42], 0.018), fan([-0.25, y0 + 0.01, 0], 0.27, 0.5, [0, PI, -0.46], 0.018), limb([-0.22, y0 + 0.01, 0], [-0.33, y0 + 0.01, 0], 0.045, 0.03));
  const dorsal = fan([0.02, y0 + 0.07, 0], 0.19, 0.62, [0, 0, 2.0]);
  const under = fan([-0.04, y0 - 0.07, 0], 0.13, 0.5, [0, 0, -2.2]);
  const flipper = join(...[-1, 1].map((s) => fan([0.09, y0 - 0.02, s * 0.1], 0.15, 0.55, [0, s * 0.35, -2.35], 0.016)));
  const eyeAt = (s: number): V => [0.2, y0 + 0.055, s * 0.078];
  const gill: Shape = (x, y, z) => max(abs(hypot(x - 0.24, (y - y0) * 0.9) - 0.165) - 0.007, x - 0.19, abs(y - y0) - 0.09, 0.03 - abs(z));
  const skin = (p: Spot): Paint => {
    const back = smooth(y0 - 0.045, y0 + 0.03, p.y + 0.02 * sin(p.x * 14));
    let c = blend(col('#eadcb4'), col('#4b93a3'), back);
    c = blend(c, col('#255a70'), smooth(y0 + 0.06, y0 + 0.14, p.y) * 0.75);
    c = blend(c, col('#1c3c48'), smooth(0.014, 0, gill(p.x, p.y, p.z)) * 0.55);
    return { color: blend(c, col('#3a1c22'), smooth(0.01, -0.01, mouth(p.x, p.y, p.z)) * 0.9), rough: 0.46 };
  };
  const fins = (p: Spot): Paint => ({ color: blend(col('#d9763f'), col('#f4bb6a'), max(0, p.edge) * 0.6 + smooth(0.2, 0.45, abs(p.x)) * 0.35), rough: 0.4 });
  return {
    cell: 0.0062, lo: [-0.6, -0.08, -0.26], hi: [0.42, 0.5, 0.26], crowd: 0.1,
    parts: [
      { shape: cut(body, mouth), paint: skin, loose: 0.5 }, { shape: lips, paint: coat('#d98a68', { rough: 0.35 }) },
      { shape: join(tail, dorsal, under, flipper), paint: fins, loose: 1.4 },
      { shape: join(...[-1, 1].map((s) => orb(eyeAt(s), 0.047))), paint: () => ({ color: col('#f3ecd2'), rough: 0.2 }) },
      { shape: join(...[-1, 1].map((s) => orb([0.213, y0 + 0.057, s * 0.106], 0.026))), paint: () => ({ color: col('#0d0d12'), rough: 0.12 }) },
    ],
  };
}

export function bandage(): Thing {
  const bag = melt(0.02, wobble(brick([0, 0.2, 0], [0.285, 0.185, 0.14], 0.075), 0.014, 6), brick([0, 0.2, 0], [0.24, 0.15, 0.15], 0.05));
  const zip = both(grow(bag, 0.008), (x, y) => abs(y - 0.29 + x * x * 0.25) - 0.012);
  const cross = (x: number, y: number) => { const [a, b] = [abs(x), abs(y - 0.19)]; return max(min(max(a - 0.036, b - 0.105), max(a - 0.105, b - 0.036)), -1); };
  const badge = slab(cross, 0, 0.172, 0.012);
  const disc = slab((x, y) => hypot(x, y - 0.19) - 0.142, 0, 0.162, 0.012);
  // The same cross on the end, so it is never taken for the fuel can.
  const side = (s: Shape): Shape => (x, y, z) => (x > 0 ? 1 : s(z / 0.76, 0.19 + (y - 0.19) / 0.76, (x + 0.16) / 0.76) * 0.76);
  const strap = join(bar([[-0.13, 0.37, 0], [-0.115, 0.445, 0], [-0.05, 0.47, 0], [0.05, 0.47, 0], [0.115, 0.445, 0], [0.13, 0.37, 0]], 0.021));
  const belts = join(...[-0.205, 0.205].map((x) => both(grow(bag, 0.012), (px) => abs(px - x) - 0.026)));
  const clips = join(...[-0.205, 0.205].flatMap((x) => [-1, 1].map((s) => brick([x, 0.265, s * 0.155], [0.034, 0.026, 0.014], 0.008))));
  // A roll of gauze tied on the end.
  const spiral: Shape = (x, y, z) => { const r = hypot(y - 0.17, z - 0.07); const a = Math.atan2(z - 0.07, y - 0.17) / (2 * PI); return max(r - 0.12, abs(x - 0.33) - 0.06) + 0.014 * smooth(0.25, 0.42, abs(((r / 0.034 - a) % 1 + 1) % 1 - 0.5)); };
  return {
    cell: 0.0074, lo: [-0.36, -0.04, -0.22], hi: [0.42, 0.54, 0.22], crowd: 0.12,
    parts: [
      { shape: bag, paint: coat('#dccfb4', { worn: '#fff4dc', rough: 0.7, wear: 0.45 }), loose: 0.7 }, { shape: zip, paint: coat('#a8463a', { rough: 0.5 }), clear: true },
      { shape: join(disc, side(disc)), paint: coat('#f6eedb', { rough: 0.7, grime: 0.12, vary: 0.05 }) }, { shape: join(badge, side(badge)), paint: coat('#c2332d', { worn: '#ea7a62', rough: 0.55, grime: 0.05, vary: 0.05 }) },
      { shape: strap, paint: coat('#6b3a32', { rough: 0.7, vary: 0.05, grime: 0 }), loose: 0.6 }, { shape: belts, paint: coat('#7b3a33', { rough: 0.7 }), loose: 1.3 }, { shape: clips, paint: coat('#dbb15a', { rough: 0.35, worn: '#fff0b8' }) },
      { shape: grow(spiral, 0.004), paint: coat('#e9dfc8', { rough: 0.95, grime: 0.15, vary: 0.06 }) },
    ],
  };
}

// --- A note on a post ------------------------------------------------------------------------------------------

export function note(): Thing {
  const post = wobble(limb([0, -0.1, 0], [0.05, 1.12, -0.02], 0.052, 0.042), 0.02, 7);
  const curl = (u: number, v: number) => 0.07 * smooth(0.02, 0.26, u * 0.6 - v * 0.8) ** 2 + 0.012 * sin(v * 9);
  const sheet: Shape = (x, y, z) => {
    const [u, v] = [x - 0.04, y - 0.88];
    return max(brick([0, 0, 0], [0.175, 0.225, 1], 0.012)(u, v, 0), abs(z - 0.052 - curl(u, v)) - 0.007) * 0.8;
  };
  // A few bold strokes, just above the paper.
  const ink: Shape = (x, y, z) => {
    const [u, v] = [x - 0.04, y - 0.88];
    const stroke = min(...[[0.12, 0.12], [0.05, 0.09], [-0.02, 0.12], [-0.09, 0.03]].map(([at, end]) => hypot(max(abs(u + (0.12 - end) / 2) - (end + 0.12) / 2, 0), v - at - 0.006 * sin(u * 38 + at * 50)) - 0.014));
    return max(stroke, abs(z - 0.06 - curl(u, v)) - 0.006) * 0.8;
  };
  return {
    cell: 0.013, lo: [-0.25, -0.15, -0.12], hi: [0.32, 1.25, 0.26], crowd: 0.12,
    parts: [
      { shape: post, paint: timber(1, () => 1), loose: 2 },
      { shape: sheet, cell: 0.0065, loose: 0.6, paint: () => ({ color: col('#e8d6ab'), rough: 0.9 }) },
      { shape: ink, cell: 0.006, clear: true, paint: () => ({ color: col('#54392f'), rough: 0.9 }) },
      { shape: orb([0.04, 1.05, 0.068], 0.018), paint: iron },
    ],
  };
}

/** A noose lying open on the ground, held by pegs. */
export function snare(): Thing {
  const loop = (y0: number, big: number, seed: number): V[] => Array.from({ length: 37 }, (_, i) => { const a = (i / 36) * 2 * PI; const R = big * (1 + 0.05 * sin(a * 3 + seed)); return [sin(a) * R, y0 + 0.012 * sin(a * 5 + seed), cos(a) * R] as V; });
  const line = (points: V[], r: number): Shape => {
    const items = points.slice(1).map((p, i) => ({ shape: limb(points[i], p, r), at: points[i], r: r + hypot(p[0] - points[i][0], p[1] - points[i][1], p[2] - points[i][2]) }));
    const all = swarm(items, 0.004, 0.06);
    // The twist of the rope.
    return (x, y, z) => all(x, y, z) + 0.006 * sin(Math.atan2(x, z) * 60 + (hypot(x, z) + y) * 90);
  };
  const tail: V[] = [[0, 0.04, 0.4], [0.05, 0.06, 0.47], [0.02, 0.05, 0.54], [-0.06, 0.05, 0.56], [-0.02, 0.07, 0.48]];
  const ropes = join(line(loop(0.035, 0.4, 0), 0.026), line(loop(0.07, 0.37, 2), 0.022), line(tail, 0.026));
  const knot = melt(0.01, torus([0, 0.075, 0.4], 0.038, 0.025, 0), torus([0.012, 0.075, 0.4], 0.036, 0.024, 2));
  const pegs = [0.6, 2.7, 4.5].map((a) => melt(0.012, limb([sin(a) * 0.44, -0.05, cos(a) * 0.44], [sin(a) * 0.5, 0.16, cos(a) * 0.5], 0.03, 0.036), limb([sin(a) * 0.485, 0.11, cos(a) * 0.485], [sin(a) * 0.41, 0.105, cos(a) * 0.41], 0.022, 0.018)));
  return {
    cell: 0.0105, lo: [-0.6, -0.08, -0.6], hi: [0.6, 0.24, 0.66], crowd: 0.1,
    parts: [
      { shape: ropes, paint: coat('#b08a58', { worn: '#e2c593', rough: 0.9, wear: 0.7, size: 9 }), loose: 1.7 }, { shape: knot, paint: coat('#b08a58', { worn: '#e2c593', rough: 0.9 }) },
      { shape: join(...pegs), paint: timber(1, (p) => floor(p.x * 3 + 9)), loose: 1.5 },
    ],
  };
}

// --- What keeps the parts from you ------------------------------------------------------------------------------

const links = (path: V[], size: number, r: number): Shape => {
  // Even steps along the path, every second link turned on its side.
  const long = path.slice(1).map((p, i) => hypot(p[0] - path[i][0], p[1] - path[i][1], p[2] - path[i][2]));
  const total = long.reduce((a, b) => a + b, 0);
  const n = Math.round(total / (size * 1.28) / 2) * 2;
  const at = (d: number): V => {
    let k = 0;
    while (k < long.length - 1 && d > long[k]) d -= long[k++];
    const [p, q] = [path[k], path[k + 1]];
    const t = clamp(d / long[k]);
    return [mixn(p[0], q[0], t), mixn(p[1], q[1], t), mixn(p[2], q[2], t)];
  };
  return swarm(Array.from({ length: n }, (_, i) => {
    const [a, b] = [at((i / n) * total), at(((i + 1) / n) * total)];
    const c: V = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const l = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1;
    const w: V = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l];
    // Away from the middle of the can, and across.
    const o = hypot(c[0], c[2]) || 1;
    let u: V = [c[0] / o, 0, c[2] / o];
    const dot = u[0] * w[0] + u[1] * w[1] + u[2] * w[2];
    u = [u[0] - w[0] * dot, -w[1] * dot, u[2] - w[2] * dot];
    const m = hypot(...u) || 1;
    u = [u[0] / m, u[1] / m, u[2] / m];
    const v: V = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
    const [side, up] = i % 2 ? [u, v] : [v, u];
    const shape: Shape = (x, y, z) => {
      const [dx, dy, dz] = [x - c[0], y - c[1], z - c[2]];
      const p = dx * w[0] + dy * w[1] + dz * w[2], q = dx * side[0] + dy * side[1] + dz * side[2], h = dx * up[0] + dy * up[1] + dz * up[2];
      return hypot(hypot(max(abs(p) - size * 0.42, 0), q) - size * 0.42, h) - r;
    };
    return { shape, at: c, r: size };
  }), 0.002, 0.06);
};
/** Round the fuel can, at the same origin. */
export function chains(): Thing {
  const loop = (y: number, tilt: number): V[] => [[0.33, y + tilt, 0.12], [0.24, y + tilt, 0.2], [-0.24, y - tilt, 0.2], [-0.33, y - tilt, 0.12], [-0.33, y - tilt, -0.12], [-0.24, y - tilt, -0.2], [0.24, y + tilt, -0.2], [0.33, y + tilt, -0.12], [0.33, y + tilt, 0.12]];
  const steel = coat('#6f7280', { worn: '#c5c6cc', rough: 0.35, wear: 0.85, grime: 0.15 });
  const body = put(melt(0.02, brick([0, 0, 0], [0.095, 0.085, 0.042], 0.028), egg([0, -0.045, 0], [0.095, 0.06, 0.042])), [0, 0.26, 0.255], [-0.06, 0, 0.08]);
  const shackle = put(bar([[-0.056, 0, 0], [-0.056, 0.07, 0], [-0.034, 0.115, 0], [0.034, 0.115, 0], [0.056, 0.07, 0], [0.056, 0, 0]], 0.019), [0, 0.34, 0.25], [-0.06, 0, 0.08]);
  const hole = put(join((x, y) => hypot(x, y - 0.012) - 0.02, (x, y) => max(abs(x) - 0.009, abs(y + 0.02) - 0.03)), [0, 0.25, 0.255], [-0.06, 0, 0.08]);
  return {
    cell: 0.0085, lo: [-0.42, 0, -0.3], hi: [0.42, 0.62, 0.34], crowd: 0.1,
    parts: [
      { shape: links(loop(0.4, 0.09), 0.062, 0.0145), paint: steel, loose: 1.8 }, { shape: links(loop(0.36, -0.1), 0.062, 0.0145), paint: steel, loose: 1.8 },
      { shape: body, paint: (p) => { const c = coat('#cf9836', { worn: '#ffe6a0', rough: 0.35, wear: 0.8, grime: 0.12 })(p); return { ...c, color: blend(c.color, col('#1c1412'), smooth(0.006, -0.004, hole(p.x, p.y, p.z)) * smooth(0.25, 0.28, p.z)) }; }, cell: 0.0065, loose: 0.8 },
      { shape: shackle, paint: steel },
    ],
  };
}
/** A split log and a rock with a propeller stuck between them, at the propeller's origin. */
export function wedge(): Thing {
  const trunk = (x: number, y: number, z: number) => {
    const a = Math.atan2(y, z);
    return hypot(y, z) - 0.135 - 0.012 * sin(a * 7 + noise(x * 4, 1, 1) * 3);
  };
  const jag = (x: number, y: number, z: number) => abs(x) - 0.5 + 0.09 * noise(y * 22, z * 22, x > 0 ? 1 : 5);
  const fallen = put(both(trunk, jag), [0.06, 0.24, 0.2], [0.1, 0.3, 0.42]);
  const across = put(both(grow(trunk, -0.02), jag), [-0.04, 0.2, -0.22], [0, -0.35, -0.36], 0.9);
  const rock = (c: V, s: V, seed: number) => put(wobble(melt(0.06, brick([0, 0, 0], s, min(...s) * 0.8), orb([0, s[1] * 0.25, 0], min(...s) * 0.95)), 0.05, 4, seed), c, [0.2, seed, 0.15]);
  const rocks = join(rock([-0.36, 0.11, 0.2], [0.2, 0.17, 0.17], 2), rock([0.4, 0.09, -0.16], [0.2, 0.15, 0.18], 5), rock([0.33, 0.06, 0.38], [0.11, 0.09, 0.1], 8));
  const bark = (p: Spot): Paint => {
    const end = smooth(0.4, 0.62, hypot(p.x, (p.y - 0.2) * 1.2));
    const c = blend(blend(col('#5b3c30'), col('#7d5641'), noise(p.x * 5, p.y * 12, p.z * 12)), col('#cfa070'), smooth(0.45, 0.8, abs(p.nx) * end) * 0.9);
    return { color: blend(blend(c, col('#c49a74'), max(0, p.edge) * 0.35), col('#5c6b28'), smooth(0.4, 0.8, p.ny) * smooth(0.45, 0.62, noise(p.x * 5, 2, p.z * 5)) * 0.85), rough: 0.88 };
  };
  return {
    cell: 0.0125, lo: [-0.75, -0.12, -0.6], hi: [0.75, 0.75, 0.62], crowd: 0.2,
    parts: [
      { shape: fallen, paint: bark, loose: 1.6 }, { shape: across, paint: bark, loose: 1.6 },
      { shape: rocks, paint: (p) => ({ color: blend(blend(blend(col('#75696b'), col('#998a86'), noise(p.x * 4, p.y * 4, p.z * 4)), col('#b3a39b'), max(0, p.edge) * 0.5), col('#566528'), smooth(0.45, 0.9, p.ny) * 0.75), rough: 0.88 }), loose: 1.6 },
    ],
  };
}

/** A marine flare on its side. A pull ring on the heel, a flared safety cap on the other end. */
export function flare(): Thing {
  const sleeve = (a: number, b: number, r: number, end = r) =>
    put(drum([0, 0, 0], (b - a) / 2, r, end, 1, 0.005), [(a + b) / 2, 0.05, 0], [0, 0, -PI / 2]);
  const shell = join(sleeve(-0.2, 0.15, 0.04), sleeve(0.086, 0.13, 0.04, 0.053));
  const heel = join(sleeve(-0.21, -0.176, 0.049), torus([-0.235, 0.05, 0], 0.03, 0.008, 2));
  const stripes = join(sleeve(-0.06, -0.018, 0.043), sleeve(-0.007, 0.011, 0.043));
  const cap = join(sleeve(0.13, 0.195, 0.054, 0.049), sleeve(0.182, 0.205, 0.036));
  return {
    cell: 0.006, lo: [-0.29, -0.02, -0.07], hi: [0.23, 0.12, 0.07], crowd: 0.05,
    parts: [
      { shape: shell, paint: coat('#f3321b', { worn: '#ff8552', rough: 0.4, grime: 0, glow: 0.07 }) },
      { shape: stripes, paint: coat('#fff1cd', { rough: 0.55 }) },
      { shape: cap, paint: coat('#ffac21', { worn: '#ffdf83', rough: 0.38 }) },
      { shape: heel, paint: coat('#53616a', { worn: '#d9e2dd', rough: 0.4 }) },
    ],
  };
}
