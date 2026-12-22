/** The hungry one: a rounded, mossy stone head on its collar. Small enough to carry, or as old as the island. */
import { both, brick, cut, egg, grow, join, limb, melt, mirror, orb, put, type Shape, type V } from '../../src/render/sculpt';
import { abs, around, blend, clamp, col, cos, dice, facing, hit, hypot, max, min, mixn, noise, sin, smooth, swarm, type Paint, type Part, type Spot, type Thing } from './clay';

const STONE = col('#7c6f70'), PALE = col('#a3938c'), DEEP = col('#453b42'), WARMER = col('#83695c');
const MOSS = col('#4b6126'), MOSS_TIP = col('#7f9648'), MOSS_DEEP = col('#22361a');

/** Bones: 0 stone, 1 jaw, 2 and 3 brows, 4 and 5 lids, 6 and 7 eyes, 8 drool. The left one of each pair is on +x. Pivots are in things.ts. */
const EYE: V = [0.194, 0.868, 0.205];

/** An arch lying in the face: middle height, bend radius, half width, thickness in the middle and at the ends. */
const arch = (y: number, r: number, wide: number, z: number, thick: number, thin: number, deep = 1): Shape => (x, py, pz) => {
  const a = clamp(Math.atan2(abs(x), py - (y - r)), 0, wide / r);
  const t = a / (wide / r);
  const [cx, cy] = [sin(a) * r, y - r + cos(a) * r];
  // The face curves back towards the sides.
  const cz = z - cx * cx * 0.75;
  return (hypot(abs(x) - cx, py - cy, (pz - cz) / deep) - mixn(thick, thin, t * t)) * min(1, deep);
};

const taper = (s: Shape, y0: number, k: number): Shape => (x, y, z) => {
  const w = 1 + k * (y0 - clamp(y, 0, 1.4));
  return s(x / w, y, z / w) * min(1, w);
};

export function totem(old = false): Thing {
  const roll = dice(old ? 5 : 3);
  // --- Stone ---
  const block = taper(melt(0.12, brick([0, 0.72, -0.02], [0.43, 0.52, 0.39], 0.13), egg([0, 1.08, -0.02], [0.42, 0.25, 0.385])), 0.75, 0.2);
  const face = melt(0.07, block,
    // A heavy forehead over the eyes, and cheeks under them.
    arch(1.06, 0.9, 0.36, 0.345, 0.085, 0.06),
    mirror(limb([0.13, 0.665, 0.38], [0.37, 0.7, 0.275], 0.05, 0.05)));
  const nose = melt(0.05, limb([0, 0.99, 0.385], [0, 0.715, 0.485], 0.046, 0.066), mirror(orb([0.062, 0.69, 0.445], 0.046)));
  const ears = mirror(melt(0.03, brick([0.485, 0.83, -0.03], [0.055, 0.2, 0.12], 0.05), orb([0.5, 0.62, -0.03], 0.075)));
  const earHole = mirror(both(brick([0.56, 0.85, -0.03], [0.045, 0.125, 0.06], 0.035), () => -1));
  const sockets = mirror(egg([0.2, 0.872, 0.40], [0.162, 0.152, 0.29]));
  const mouth = melt(0.03, arch(0.575, 0.42, 0.295, 0.42, 0.086, 0.05, 2.4), egg([0, 0.52, 0.17], [0.23, 0.12, 0.2]));
  // Carved into the back: a sun with rays, and steps below.
  const carve: Shape = (x, y, z) => {
    if (z > -0.15) return 1;
    const [cx, cy] = [x, y - 0.8];
    const r = hypot(cx, cy);
    const turn = Math.atan2(cx, cy) / 6.2832 * 8 + 8.5;
    const ray = abs((turn % 1) - 0.5) * 6.2832 / 8 * r;
    const zig = abs(y - 0.44 + abs((((x + 1.0) % 0.24) + 0.24) % 0.24 - 0.12) * 0.62) * 0.85;
    return min(abs(r - 0.125), r - 0.035, hypot(ray, max(0, abs(r - 0.225) - 0.022)), max(zig, abs(x) - 0.3));
  };
  // Joints between the old blocks the head was built from.
  const joints: Shape = (x, y, z) => {
    const wave = (noise(x * 5, y * 5, z * 5) - 0.5) * 0.05;
    const rows = z < -0.2 ? 1 : abs(y - 0.655 - wave);
    const post = y < 0.65 ? abs(z + 0.02 + wave) : y < 1.0 ? abs(z - 0.13 - wave) : 1;
    return z > 0.24 ? 1 : min(rows, abs(x) > 0.3 ? post : 1);
  };
  const crack = (seed: number, y: number): Shape => (x, py, z) => {
    const w = (noise(x * 4 + seed, py * 4, z * 4) - 0.5) * 0.35 + (noise(x * 13, py * 13 + seed, z * 13) - 0.5) * 0.07;
    return abs(x * 0.8 + (py - y) * 0.75 + w);
  };
  const [c1, c2] = [crack(3, 1.15), crack(17, 0.42)];
  const cracks: Shape = (x, y, z) => min(max(c1(x, y, z), 0.75 - y, 0.05 - x), max(c2(-x, y, z), y - 0.72, 0.12 - abs(x), -0.12 - z));
  const chips = old
    ? join(put(brick([0, 0, 0], [0.3, 0.24, 0.34], 0.03), [-0.52, 1.28, 0.12], [0.3, 0.5, 0.7]), put(brick([0, 0, 0], [0.16, 0.2, 0.2], 0.02), [0.62, 0.98, 0.0], [0.3, 0.2, 0.5]), put(brick([0, 0, 0], [0.13, 0.12, 0.14], 0.02), [0.47, 0.52, 0.4], [0.3, 0.8, 0.4]), put(brick([0, 0, 0], [0.12, 0.1, 0.16], 0.02), [-0.5, 0.5, -0.34], [0.5, 0.4, 0.2]))
    : join(put(brick([0, 0, 0], [0.09, 0.06, 0.1], 0.02), [-0.45, 0.6, 0.35], [0.3, 0.8, 0.4]), put(brick([0, 0, 0], [0.1, 0.07, 0.1], 0.02), [0.55, 1.04, 0.02], [0.3, 0.2, 0.7]));
  const swell: Shape = (x, y, z) => (noise(x * 3.2 + 4, y * 3.2, z * 3.2) - 0.5) * 0.045 + (noise(x * 8, y * 8 + 3, z * 8) - 0.5) * 0.012;
  const rough = grow(melt(0.045, cut(melt(0.05, face, nose), sockets), ears), swell);
  const groove = (s: Shape, line: Shape, wide: number, deep: number): Shape => (x, y, z) => {
    const d = s(x, y, z);
    return abs(d) > 0.08 ? d : d + deep * smooth(wide, wide * 0.25, line(x, y, z));
  };
  const lines: Shape = (x, y, z) => min(joints(x, y, z), cracks(x, y, z) * 1.5);
  const carved = groove(groove(cut(cut(cut(rough, mouth), earHole), chips), lines, old ? 0.034 : 0.026, old ? 0.04 : 0.024), carve, 0.034, 0.034);
  // --- The collar ---
  const collarAt = (y: number, w: number, h: number, r: number) => brick([0, y, -0.01], [w, h, w * 0.9], r);
  const ring = old
    ? join(melt(0.03, collarAt(0.14, 0.6, 0.14, 0.06), collarAt(-0.01, 0.7, 0.1, 0.05)))
    : collarAt(0.13, 0.565, 0.13, 0.095);
  const seams: Shape = (x, y, z) => {
    const a = Math.atan2(x, z) / 6.2832 * 9 + 9.2 + (noise(x * 3, y * 6, z * 3) - 0.5) * 0.25;
    return abs(((a % 1) + 1) % 1 - 0.5) * 0.38;
  };
  const base = groove(grow(ring, (x, y, z) => swell(x + 3, y, z) + (noise(Math.round(Math.atan2(x, z) / 6.2832 * 9 + 9.2) * 7.7, 1.5, 0.5) - 0.5) * 0.035), seams, 0.03, 0.035);
  // --- What moves ---
  const lowerLip = arch(0.438, 0.5, 0.285, 0.425, 0.05, 0.04);
  const chin = both(grow(block, 0.034), (x, y, z) => max(y - (0.44 - x * x * 1.05), abs(x) - 0.315 + 0.02 * smooth(0.3, 0.2, y), 0.02 - z));
  const jaw = grow(melt(0.075, cut(chin, egg([0, 0.47, 0.15], [0.24, 0.09, 0.2])), lowerLip), swell);
  const brow = (s: number) => grow(melt(0.03, limb([0.055 * s, 1.025, 0.42], [0.21 * s, 1.045, 0.395], 0.042, 0.05), limb([0.21 * s, 1.045, 0.395], [0.355 * s, 0.965, 0.31], 0.05, 0.036)), swell);
  const lid = (s: number): Shape => {
    const [x0, y0, z0] = [EYE[0] * s, EYE[1], EYE[2]];
    const shell = cut(orb([x0, y0, z0], 0.134), orb([x0, y0, z0], 0.114));
    return both(shell, (_x, y, z) => max(-(z - z0) * 0.9 - (y - y0) * 0.42, 0));
  };
  const ball = (s: number) => orb([EYE[0] * s, EYE[1], EYE[2]], old ? 0.09 : 0.108);
  const pupil = (s: number) => egg([EYE[0] * s, EYE[1], EYE[2] + (old ? 0.072 : 0.088)], old ? [0.034, 0.04, 0.026] : [0.043, 0.05, 0.03]);

  // --- Moss ---
  const body = join(carved, base);
  const hem = (x: number, z: number) => {
    const a = Math.atan2(x, z);
    return (old ? 1.02 : 1.07) + 0.05 * sin(a * 3 + 1) + 0.045 * sin(a * 7 + 2) + (noise(x * 6 + 9, 1, z * 6) - 0.5) * 0.12 + (z > 0.1 ? 0.075 : z < -0.2 ? 0.06 : -0.02);
  };
  const cap = (x: number, y: number, z: number) => smooth(-0.02, 0.06, y - hem(x, z));
  const sill = (x: number, y: number, z: number) => {
    const d = max(abs(x) / 0.545, abs(z + 0.01) / 0.49);
    return smooth(0.17, 0.21, y) * smooth(0.38, 0.32, y) * smooth(0.74, 0.86, d) * smooth(0.38, 0.5, noise(x * 3.1 + (old ? 7 : 2), 3, z * 3.1) + (z < 0 ? 0.1 : 0) + (old ? 0.18 : 0.12));
  };
  const tufts: { shape: Shape; at: V; r: number }[] = [];
  const tuft = (p: V, n: V, size: number, hang: number) => {
    // Combed downhill, like wet hair, with a soft tip.
    const flat = hypot(n[0], n[2]) || 1;
    const way: V = [n[0] / flat * max(0.15, n[1]) + n[0] * 0.3 + roll(-0.4, 0.4), n[1] * 0.3 - (1 - max(0, n[1])) - hang * 0.4, n[2] / flat * max(0.15, n[1]) + n[2] * 0.3 + roll(-0.4, 0.4)];
    const l = hypot(...way) || 1;
    const on = (k: number): V => [p[0] + way[0] / l * size * k, p[1] + way[1] / l * size * k - (k * size) ** 2 * 1.6, p[2] + way[2] / l * size * k];
    tufts.push({ shape: join(limb(p, on(0.8), size * 0.72, size * 0.7), limb(on(0.8), on(1.75), size * 0.66, size * 0.3)), at: on(0.95), r: size * 1.8 });
  };
  /** A strand creeping down over the stone, with little leaves on both sides. */
  const strand = (from: V, long: number, size: number) => {
    let p = from;
    // Never down to the collar, where it would stand like a post.
    const steps = Math.ceil(min(long, max(0.08, from[1] - 0.42)) / (size * 1.05));
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const n = facing(body, ...p, 0.01);
      const down: V = [p[0] + n[0] * size * 0.2 + roll(-0.012, 0.012), p[1] - size * 1.05, p[2] + n[2] * size * 0.2];
      const m = facing(body, ...down, 0.01);
      // Stay on the surface where there is one, and hang free where there is not.
      const d = body(...down);
      const k = d < 0.03 ? d - 0.012 : 0;
      const next: V = [down[0] - m[0] * k, down[1] - m[1] * k, down[2] - m[2] * k];
      // A soft drip: swelling here and there, blunt at the end.
      const w = size * mixn(1.2, 0.42, t) * (1 + 0.2 * sin(i * 1.9 + from[0] * 9));
      tufts.push({ shape: limb(p, next, w * 0.72, w * 0.7), at: p, r: w * 2 });
      p = next;
    }
  };
  for (const way of around(old ? 400 : 270)) {
    const p = hit(body, [way[0] * 1.6, 0.8 + way[1] * 1.6, way[2] * 1.6], [-way[0], -way[1], -way[2]]);
    if (!p) continue;
    const n = facing(body, ...p);
    const top = cap(...p);
    if (top > 0.35 && p[1] > 0.95) tuft(p, n, roll(0.05, 0.095) * (old ? 0.85 : 1), 0.4 + (1 - n[1]) * 0.9);
  }
  for (let i = 0; i < (old ? 170 : 110); i++) {
    const a = roll(-PI2, PI2);
    const k = roll(0.9, 1.04) * (old ? 1.08 : 0.98);
    const [x, z] = [clamp(sin(a) * 0.72, -0.53, 0.53) * k, clamp(cos(a) * 0.68, -0.47, 0.47) * k - 0.01];
    if (sill(x, 0.255, z) < 0.3) continue;
    const p = hit(body, [x, 0.6, z], [0, -1, 0]);
    if (p && p[1] < (old ? 0.36 : 0.31) && p[1] > 0.1) tuft(p, facing(body, ...p), roll(0.055, 0.085) * (old ? 0.9 : 1), 0.5);
  }
  // Where strands start: degrees round the head from the front, height, length.
  const strands: [number, number, number][] = [
    [-0.9, 1.0, 0.3], [0.95, 1.04, 0.3], [1.3, 1.02, 0.42], [1.75, 1.0, 0.3], [2.2, 1.03, 0.34], [2.55, 1.0, 0.2], [3.95, 1.02, 0.45], [4.4, 1.0, 0.28], [4.75, 1.02, 0.48], [5.15, 1.05, 0.3], ...(old ? [] : [[0.3, 1.1, 0.12] as [number, number, number]]),
    ...(old ? [[0.86, 1.0, 0.5], [1.1, 1.0, 0.62], [5.22, 1.0, 0.6], [2.0, 1.0, 0.6], [2.8, 1.0, 0.5], [3.3, 1.0, 0.6], [4.2, 1.0, 0.65]] as [number, number, number][] : []),
  ];
  for (const [a, y, long] of strands) {
    const p = hit(body, [sin(a) * 1.4, y, cos(a) * 1.4], [-sin(a), 0, -cos(a)]);
    // Every one grows out of the edge of the cap.
    const top = p && hit(body, [sin(a) * 1.4, max(y, hem(p[0], p[2]) + 0.02), cos(a) * 1.4], [-sin(a), 0, -cos(a)]);
    if (top) strand(top, long * 1.1, (old ? 0.036 : 0.04) * roll(0.8, 1.3));
  }
  // Over the ears, so what hangs there grows from somewhere.
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const p: V = [s * mixn(0.4, 0.55, i / 5), mixn(1.1, 1.03, i / 5), -0.04 + roll(-0.07, 0.07)]; tuft(p, [s * 0.5, 0.8, 0], 0.07, 0.4); }
  // Moss resting under the eyes and spilling down.
  for (const s of [-1, 1]) for (let i = 0; i < 7; i++) {
    const p = hit(body, [s * mixn(0.1, 0.36, i / 6), 0.9, 0.62 - i * 0.012], [0, -0.75, -0.66]);
    if (p && p[1] > 0.6 && p[1] < 0.78 && (s < 0 ? i > 1 : i > 3)) tuft(p, facing(body, ...p), roll(0.02, 0.032), 0.5);
  }
  for (const [x, long] of (old ? [[-0.3, 0.24], [-0.2, 0.14], [0.33, 0.3]] : [[-0.31, 0.17], [0.34, 0.12]]) as [number, number][]) {
    const p = hit(body, [x, 0.67, 1], [0, 0, -1]);
    if (p) strand(p, long, 0.026);
  }
  const fluff = swarm(tufts, 0.05, 0.1);
  const pad: Shape = (x, y, z) => {
    if (y < 0.94 || y > 1.5) return 0.1;
    return grow(face, 0.05 * cap(x, y, z) - 0.012)(x, y, z) + max(0, hem(x, z) - y) * 0.6;
  };
  const moss = grow(melt(0.05, fluff, pad), (x, y, z) => (noise(x * 22, y * 22, z * 22) - 0.5) * 0.008);
  // --- Paint ---
  const stonePaint = (dark = 1) => (p: Spot): Paint => {
    const broad = noise(p.x * 2.6 + 7, p.y * 2.6, p.z * 2.6);
    let c = blend(blend(STONE, WARMER, smooth(0.35, 0.8, noise(p.x * 3.7, p.y * 3.7 + 9, p.z * 3.7))), PALE, smooth(0.45, 0.85, broad) * 0.55);
    c = blend(c, PALE, max(0, p.edge) * 0.75);
    c = blend(c, DEEP, max(0, -p.edge) * 0.85);
    // Rain has drawn dark streaks down from the moss, and green has crept up from the ground.
    const streak = smooth(0.52, 0.72, noise(p.x * 11, p.y * 1.1, p.z * 11)) * smooth(0.55, 1.05, p.y) * (1 - abs(p.ny));
    c = blend(c, DEEP, streak * 0.35);
    const under = moss(p.x, p.y, p.z);
    const stain = smooth(0.085, 0.0, under) * 0.7 + smooth(0.25, 0.75, p.ny) * smooth(0.42, 0.62, noise(p.x * 6 + 3, p.y * 6, p.z * 6)) * 0.75 + smooth(0.62, 0.74, noise(p.x * 4.4 + 30, p.y * 3, p.z * 4.4)) * 0.4;
    c = blend(c, blend(MOSS, MOSS_DEEP, 0.35), stain);
    const line = min(lines(p.x, p.y, p.z), p.y < 0.3 ? 1 : 1);
    c = blend(c, DEEP, smooth(0.02, 0.006, line) * 0.75);
    const mark = p.z < -0.15 && p.y > 0.28 ? smooth(0.03, 0.008, carve(p.x, p.y, p.z)) * smooth(0.02, 0.1, -p.nz + 0.5) : 0;
    c = blend(c, DEEP, mark * 0.7);
    return { color: c.multiplyScalar(dark), rough: 0.82, glow: mark * 0.2 + smooth(0.012, 0.0, cracks(p.x, p.y, p.z)) * smooth(0.34, 0.4, p.y) * 0.4 };
  };
  const inside = stonePaint();
  const paintHead = (p: Spot): Paint => {
    const made = inside(p);
    // Deep in the eye holes and the mouth it is dark.
    const hole = max(smooth(0.02, -0.05, sockets(p.x, p.y, p.z) - 0.02), smooth(0.02, -0.06, mouth(p.x, p.y, p.z) - 0.02)) * smooth(0.40, 0.26, p.z);
    return { ...made, color: blend(made.color, col('#1d1a1a'), hole * 0.75) };
  };
  const mossPaint = (p: Spot): Paint => {
    const lift = body(p.x, p.y, p.z);
    let c = blend(MOSS_DEEP, MOSS, smooth(-0.005, 0.035, lift));
    c = blend(c, MOSS_TIP, smooth(0.03, 0.085, lift) * 0.55 + max(0, p.edge) * 0.4 + smooth(0.5, 0.85, noise(p.x * 4, p.y * 4, p.z * 4)) * 0.35);
    return { color: c.multiplyScalar(mixn(0.85, 1.1, noise(p.x * 9, p.y * 9, p.z * 9))), rough: 0.95 };
  };
  const plain = (hex: string, rough = 0.8, glow = 0) => (p: Spot): Paint => ({ color: blend(col(hex), col('#ffffff'), max(0, p.edge) * 0.12), rough, glow });
  const cell = old ? 0.0095 : 0.0092;
  const parts: Part[] = [
    { shape: carved, paint: paintHead, loose: old ? 1.1 : 0.85 },
    { shape: base, paint: stonePaint(0.94), loose: 0.9 },
    { shape: moss, paint: mossPaint, loose: old ? 1.8 : 1.5 },
    { shape: jaw, paint: stonePaint(), bone: 1 },
    { shape: egg([0, 0.425, 0.2], [0.18, 0.045, 0.2]), paint: plain('#7a3a41', 0.45), bone: 1 },
    { shape: mirror(brick([0.14, 0.462, 0.372], [0.04, 0.05, 0.032], 0.024)), paint: (p) => ({ color: blend(col('#a99a80'), DEEP, smooth(0.47, 0.43, p.y) * 0.6), rough: 0.6 }), bone: 1 },
    // Drool, shrunk to nothing until it is hungry. The old one ran dry long ago.
    ...(old ? [] : [{ shape: join(...([[-0.1, 0.2, 0.021], [0.08, 0.07, 0.016]] as const).map(([x, long, r]) => melt(0.03, limb([x, 0.475, 0.46 - x * x * 0.8], [x, 0.445 - long, 0.5 - x * x * 0.8], r * 0.9, r * 0.45), egg([x, 0.445 - long, 0.5 - x * x * 0.8], [r, r * 1.35, r])))), paint: () => ({ color: col('#9dba66'), rough: 0.12, glow: 0.1 }), bone: 8, clear: true, cell: 0.0075 }] as Part[]),
    ...[1, -1].flatMap((s, i): Part[] => [
      { shape: brow(s), paint: stonePaint(1.04), bone: 2 + i },
      { shape: lid(s), paint: (p) => ({ ...stonePaint(0.9)(p), glow: 0 }), bone: 4 + i, clear: true },
      { shape: ball(s), paint: (p) => ({ color: blend(col('#1c2413'), col('#3c4a1e'), smooth(0.12, 0.05, hypot(p.x - EYE[0] * s, p.y - EYE[1], p.z - EYE[2] - 0.1))), rough: 0.25, glow: smooth(0.1, 0.035, hypot(p.x - EYE[0] * s, p.y - EYE[1], p.z - EYE[2] - 0.1)) * 0.85 }), bone: 6 + i },
      { shape: pupil(s), paint: () => ({ color: col('#d9ffb0'), rough: 0.3, glow: 1 }), bone: 6 + i, bright: true, clear: true, cell: 0.0036, loose: 0.12 },
    ]),
  ];
  return {
    parts, cell, lo: [-0.78, -0.08, -0.72], hi: [0.78, 1.6, 0.74], crowd: 0.26,
    lights: [...[1, -1].map((s) => ({ at: [EYE[0] * s, EYE[1], EYE[2] + 0.135] as V, reach: 0.12, power: 0.6 })), { at: [0, 0.5, 0.2], reach: 0.13, power: 0.35 }],
  };
}
const PI2 = Math.PI;
