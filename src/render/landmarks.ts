/** Scenery people made, the pier, the boat, and the big lights you can see from far away. */
import * as THREE from 'three';
import { DECOR, LAVA, PIER, PIER_SIZE, landHeight } from '../sim/island';
import { CRAGS } from '../sim/landmarks';
import { Clay, type Chunk, type P3 } from './clay';
import { BRICKS, CANVAS, GLOW, IRON, PLANKS, PLASTER, SMOOTH, STONE } from './patterns';

const DARK = '#3f2f22';
const OAK = '#6b4c33';
const LIGHT = '#8a6846';
const ROCK = '#786d63';
const METAL = '#4b4a48';
const ROPE = '#a08a5e';
const iron: Chunk = { color: METAL, pattern: IRON };
const TAU = Math.PI * 2;

const build = (seed: number, make: (c: Clay) => void) => () => {
  const c = new Clay(seed);
  make(c);
  return c.geometry();
};
/** Darker towards the ground, for things that stand on it. */
const grounded = (c: Clay, high = 1.2) => (c.shade = (_x, y) => 0.62 + 0.38 * Math.min(1, Math.max(0, (y + 0.1) / high)));

const pillar = build(11, (c) => {
  grounded(c);
  c.box([0, 0.1, 0], [1.3, 0.5, 1.3], { color: ROCK, pattern: STONE, bevel: 0.13, rough: 0.04 });
  let [x, z] = [0, 0];
  for (const [y, h, r] of [[0.33, 0.95, 0.55], [1.28, 0.85, 0.52], [2.13, 0.8, 0.5], [2.93, 0.62, 0.48]] as const) {
    x += c.rand(-0.035, 0.035);
    z += c.rand(-0.035, 0.035);
    // Each drum has soft grooves.
    c.sheet((u, v) => {
      const a = -u * TAU;
      const [k, t] = ([[0, 0], [0.9, 0], [1, 0.08], [1, 0.92], [0.9, 1], [0, 1]] as const)[Math.round(v * 5)];
      const q = r * k * (1 - 0.1 * Math.abs(Math.sin(a * 5)) ** 3 * (k === 1 ? 1 : 0));
      const broken = y > 2.9 && v > 0.5 ? 0.42 * Math.max(0, Math.cos(a - 0.6)) * k : 0;
      return [x + Math.cos(a) * q, y + t * (h - 0.02) - broken, z + Math.sin(a) * q];
    }, 20, 5, { color: ROCK, pattern: STONE, round: true });
  }
  c.moss([-0.35, 3.45, 0.1], [0.3, 3.4, 0], 0.17, 0.9);
  c.moss([-0.6, 0.36, 0.55], [0.4, 0.36, 0.6], 0.12);
  for (let i = 0; i < 5; i++) c.vine([Math.cos(i * 1.3) * 0.63, 3.3, Math.sin(i * 1.3) * 0.63], c.rand(0.7, 1.9), 0.085);
});

const locker = build(12, (c) => {
  grounded(c, 0.8);
  c.box([0, 1, -0.02], [0.92, 1.9, 0.62], { color: '#33261c' });
  for (const s of [-1, 1]) {
    c.box([s * 0.46, 1, 0], [0.1, 2, 0.7], { color: OAK, bevel: 0.035 });
    c.at([s * 0.43, 1, 0.33], [0, s * 0.05, s * 0.012], () => {
      c.box([-s * 0.21, 0, 0], [0.4, 1.76, 0.05], { color: DARK });
      for (const x of [0.03, 0.38]) c.box([-s * x, 0, 0.03], [0.09, 1.78, 0.07], { color: '#c19a67', bevel: 0.025 });
      for (const y of [-0.85, 0, 0.85]) c.box([-s * 0.21, y, 0.03], [0.4, 0.1, 0.07], { color: '#b38b58', bevel: 0.025 });
      for (let i = 0; i < 11; i++) if (i !== 5) c.box([-s * 0.21, -0.72 + i * 0.144, 0.03], [0.28, 0.1, 0.03], { color: '#987047', turn: [0.5, 0, 0], bevel: 0.012 });
      c.blob([-s * 0.37, 0.05, 0.09], [0.047, 0.047, 0.047], { color: '#ecbb5e', pattern: SMOOTH, lump: 0, fine: 6 });
    });
  }
  c.box([0, 2.04, 0.02], [1.14, 0.14, 0.84], { color: OAK, bevel: 0.05 });
  c.box([0, 2.12, 0], [0.98, 0.13, 0.69], { color: DARK, bevel: 0.05 });
  c.box([0, 0.09, 0.02], [1.08, 0.18, 0.78], { color: OAK, bevel: 0.05 });
});

const tent = build(13, (c) => {
  grounded(c, 0.7);
  const cloth = '#8b8858';
  const at = (s: number) => (u: number, v: number): P3 => {
    // Cloth hangs in from the ridge to the pegs, and dips between the poles.
    const dip = Math.sin(u * Math.PI);
    return [s * (0.03 + 1.28 * v ** 0.9 - (0.1 + 0.08 * dip) * Math.sin(v * Math.PI)), 1.72 * (1 - v) - 0.24 * dip * (1 - v) - 0.11 * Math.sin(v * Math.PI) + 0.05 * v * Math.abs(Math.sin(u * Math.PI * 3)), (u - 0.5) * (2.9 + 0.25 * v)];
  };
  for (const s of [-1, 1]) {
    c.sheet(at(s), 10, 8, { color: cloth, flip: s > 0, light: (_u, v) => 1.1 - v * 0.25 });
    c.sheet((u, v) => { const p = at(s)(0.25 + u * 0.2, 0.3 + v * 0.3); return [p[0] + s * 0.015, p[1] + 0.012, p[2]]; }, 3, 3, { color: s > 0 ? '#8a5a3c' : '#5c6a54' });
    // Flaps, one tied back.
    c.sheet((u, v) => {
      const p = at(s)(1, v);
      const open = s > 0 ? 0.45 : 0.14;
      return [p[0] * (1 - u * (1 - open * v)), p[1] * (1 - u * 0.02), p[2] + 0.1 * Math.sin(u * 7) * v + 0.16 * u * v];
    }, 6, 6, { color: '#827f58', light: (u) => 1 - u * 0.25 });
    for (const z of [-1.4, 0, 1.4]) {
      c.rope([s * 1.0, 0.45, z], [s * 1.75, 0.02, z * 1.12], 0, 0.015);
      c.beam([s * 1.72, -0.12, z * 1.12], [s * 1.8, 0.16, z * 1.13], 0.06, 0.06, { color: LIGHT });
    }
  }
  c.sheet((u, v) => { const [a, b] = [at(-1)(0, v), at(1)(0, v)]; return [a[0] + (b[0] - a[0]) * u, a[1], a[2] - 0.06 * Math.sin(u * Math.PI) * v]; }, 4, 6, { color: '#5e5c40' });
  for (const z of [-1.45, 1.45]) c.tube([[0, -0.1, z], [0.02, 0.9, z], [0, 1.95, z]], 0.045, { color: LIGHT, pattern: PLANKS });
  c.tube([[0, 1.72, -1.5], [0, 1.6, 0], [0, 1.72, 1.5]], 0.04, { color: LIGHT, pattern: PLANKS });
  // Hems, seams, and a lantern left burning inside.
  for (const s of [-1, 1]) {
    c.tube([0, 0.25, 0.5, 0.75, 1].map((u) => at(s)(u, 0.985)), 0.035, { color: '#6b6842', sides: 5, steps: 8 });
    for (const u of [0, 1]) c.tube([0, 0.33, 0.66, 1].map((v) => at(s)(u, v)), 0.03, { color: '#6b6842', sides: 5, steps: 7 });
  }
  c.lamp([0.42, 0.56, 0.5], 1);
  c.box([0, 0.06, 0], [1.9, 0.1, 2.6], { color: '#5a4c3a', pattern: CANVAS });
  c.tube([[-0.3, 0.17, -1], [-0.32, 0.17, 0.7]], 0.17, { color: '#7a3f33', pattern: CANVAS, sides: 9, steps: 4 });
  c.tube([[-0.55, 0.28, -1], [-0.1, 0.28, -1]], 0.13, { color: '#8f8a6c', sides: 8, steps: 3 });
});

const lamp = build(14, (c) => {
  c.tube([[0, -0.2, 0], [0.04, 0.9, 0], [-0.03, 1.9, 0.02], [0, 3.05, 0]], (t) => 0.13 - t * 0.04, { color: OAK, pattern: PLANKS, sides: 7 });
  c.tube([[0, 2.72, -0.12], [0, 2.86, 0.2], [0, 2.9, 0.68]], (t) => 0.07 - t * 0.02, { color: OAK, pattern: PLANKS });
  c.beam([0, 2.35, 0.02], [0, 2.82, 0.36], 0.08, 0.08, { color: DARK });
  for (let i = 0; i < 4; i++) c.lathe([0, 2.62 + i * 0.055, 0], [[0.08, 0], [0.125, 0.028], [0.08, 0.055]], 8, { color: ROPE });
  c.lamp([0, 2.86, 0.55], 1.5);
  c.stones([0, 0.02, 0], [0.55, 0.3, 0.55], { size: 0.3 });
  c.moss([-0.2, 0.16, 0.2], [0.25, 0.16, 0.2], 0.08);
});

const torch = build(15, (c) => {
  c.tube([[0, -0.15, 0], [0.02, 0.6, 0.01], [0, 1.5, 0]], (t) => 0.11 - t * 0.02, { color: OAK, pattern: PLANKS, sides: 7 });
  for (const y of [0.5, 0.57, 1.18, 1.25]) c.lathe([0, y, 0], [[0.09, 0], [0.13, 0.035], [0.09, 0.07]], 8, { color: ROPE });
  c.lathe([0, 1.42, 0], [[0, 0], [0.1, 0], [0.13, 0.08], [0.2, 0.2], [0.24, 0.3], [0.2, 0.32], [0.15, 0.24], [0, 0.24]], 10, { ...iron, color: '#3e3833' });
  for (let i = 0; i < 6; i++) { const a = i * 1.047; c.beam([Math.cos(a) * 0.2, 1.6, Math.sin(a) * 0.2], [Math.cos(a) * 0.27, 1.86, Math.sin(a) * 0.27], 0.045, 0.045, { ...iron, color: '#3e3833' }); }
  for (let i = 0; i < 4; i++) c.blob([Math.cos(i * 1.6) * 0.08, 1.68, Math.sin(i * 1.6) * 0.08], [0.08, 0.06, 0.08], { color: '#ff7a2a', pattern: GLOW, fine: 6 });
});

const lighthouse = build(16, (c) => {
  const [red, white] = ['#8c3a31', '#b0a68f'];
  grounded(c, 2);
  // A ring of boulders for a foot.
  for (let i = 0; i < 13; i++) { const a = (i / 13) * TAU; c.blob([Math.cos(a) * 2.95, 0.15, Math.sin(a) * 2.95], [0.85, c.rand(0.5, 0.85), 0.6], { color: ROCK, pattern: STONE, turn: [0, -a + Math.PI / 2, 0], lump: 0.07, fine: 9 }); }
  c.lathe([0, 0, 0], [[3.05, -0.5], [3.05, 0.75], [2.95, 0.95], [2.8, 1]], 24, { color: ROCK, pattern: BRICKS });
  // The tower narrows in a gentle curve.
  const r = (y: number) => 1.78 + 1.02 * Math.max(0, 1 - y / 13) ** 1.5;
  const bands = [[0.9, 3.6], [3.6, 6.2], [6.2, 8.8], [8.8, 11.3], [11.3, 13.5]];
  bands.forEach(([a, b], i) => {
    c.lathe([0, 0, 0], Array.from({ length: 5 }, (_, k) => { const y = a + ((b - a) * k) / 4; return [r(y) + (i % 2 ? 0.05 : 0), y] as const; }), 24, { color: i % 2 ? red : white, pattern: PLASTER });
    if (i) c.lathe([0, a - 0.09, 0], [[r(a), 0], [r(a) + 0.13, 0.03], [r(a) + 0.13, 0.15], [r(a), 0.18]], 24, { color: '#6c655a', pattern: STONE });
  });
  // Bricks where the paint has gone.
  for (const [a, y, s] of [[1.1, 2.4, 0.7], [2.8, 5.1, 0.6], [4.4, 7.6, 0.8], [0.3, 9.8, 0.55], [5.5, 3.9, 0.6]]) c.sheet((u, v) => {
    const q = u * TAU;
    const k = s * v * (1 + 0.2 * Math.sin(q * 3 + a) + 0.12 * Math.sin(q * 5));
    const h = y + Math.sin(q) * k;
    const t = a + (Math.cos(q) * k * 1.3) / r(h);
    return [Math.cos(t) * (r(h) + 0.065), h, Math.sin(t) * (r(h) + 0.065)];
  }, 14, 2, { color: '#7c5a49', pattern: BRICKS, round: true, light: (_u, v) => 1 - 0.35 * v * v });
  const lit = { color: '#ffb95a', pattern: GLOW, vary: 0 };
  for (const [a, y] of [[Math.PI / 2 - 0.25, 4.9], [Math.PI / 2 + 0.7, 7.5], [Math.PI / 2 - 0.5, 10.1], [-1.3, 6.2]]) c.at([Math.cos(a) * r(y), y, Math.sin(a) * r(y)], Math.PI / 2 - a, () => {
    c.box([0, 0, 0], [0.62, 0.95, 0.2], lit);
    for (const x of [-1, 1]) c.box([x * 0.4, 0, 0.06], [0.2, 1.15, 0.34], { color: '#6c655a', pattern: STONE, bevel: 0.05 });
    for (const h of [-1, 1]) c.box([0, h * 0.58, 0.08], [1.05, 0.22, 0.42], { color: '#6c655a', pattern: STONE, bevel: 0.06 });
    c.box([0, 0, 0.1], [0.07, 0.95, 0.07], { color: DARK }).box([0, 0, 0.1], [0.62, 0.07, 0.07], { color: DARK });
  });
  // The door.
  c.at([0, 0.35, 2.85], [-0.05, 0, 0], () => {
    for (let i = 0; i < 4; i++) c.box([(i - 1.5) * 0.34, 1.12, 0.05], [0.33, 2.2, 0.14], { color: '#5a4030', bevel: 0.035, vary: 0.14 });
    for (const y of [0.5, 1.75]) c.box([0, y, 0.15], [1.3, 0.14, 0.05], iron);
    for (const x of [-1, 1]) c.stones([x * 0.86, 1.1, 0.06], [0.36, 2.2, 0.55], { size: 0.62, color: '#7d7267' });
    for (let i = 0; i < 7; i++) { const a = (i / 6) * Math.PI; c.box([-Math.cos(a) * 0.82, 2.2 + Math.sin(a) * 0.5, 0.06], [0.4, 0.44, 0.56], { color: '#7d7267', pattern: STONE, bevel: 0.08, turn: [0, 0, Math.PI / 2 - a] }); }
    c.lamp([1.35, 2.2, 0.3], 1.4);
    c.stones([0, -0.12, 0.6], [2, 0.3, 0.8], { size: 0.7 });
  });
  // Gallery on brackets, with a rail.
  for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; c.beam([Math.cos(a) * 1.75, 12.7, Math.sin(a) * 1.75], [Math.cos(a) * 2.45, 13.55, Math.sin(a) * 2.45], 0.2, 0.2, { color: DARK }); }
  c.lathe([0, 13.5, 0], [[1.5, 0], [2.6, 0], [2.7, 0.08], [2.7, 0.24], [2.6, 0.32], [0, 0.32]], 24, { color: '#5b4a3c', pattern: PLANKS });
  for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; c.beam([Math.cos(a) * 2.55, 13.75, Math.sin(a) * 2.55], [Math.cos(a) * 2.55, 14.7, Math.sin(a) * 2.55], 0.07, 0.07, iron); }
  for (const y of [14.3, 14.72]) c.lathe([0, y, 0], [[2.5, 0], [2.55, 0.05], [2.6, 0], [2.55, -0.05]], 24, iron);
  // The lamp room.
  c.lathe([0, 13.8, 0], [[1.35, 0], [1.4, 0.05], [1.4, 0.45], [1.3, 0.5], [0, 0.5]], 16, { color: red, pattern: PLASTER });
  c.lathe([0, 14.3, 0], [[1.12, 0], [1.16, 0.8], [1.12, 1.6]], 16, { color: '#ffd486', pattern: GLOW });
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; c.beam([Math.cos(a) * 1.24, 14.2, Math.sin(a) * 1.24], [Math.cos(a) * 1.24, 16, Math.sin(a) * 1.24], 0.12, 0.12, iron); }
  c.lathe([0, 15.05, 0], [[1.2, 0], [1.28, 0.05], [1.2, 0.1]], 16, iron);
  c.lathe([0, 15.85, 0], [[1.3, 0], [1.75, 0], [1.8, 0.12], [1.5, 0.5], [0.95, 1.05], [0.35, 1.45], [0.16, 1.7], [0.24, 1.85], [0.2, 2.02], [0, 2.08]], 18, { color: red, pattern: PLASTER });
  c.beam([0, 17.8, 0], [0, 19, 0], 0.07, 0.07, iron).beam([-0.6, 18.5, 0], [0.7, 18.5, 0], 0.06, 0.06, iron);
  c.sheet((u, v) => [-0.6 - u * 0.4, 18.5 + (v - 0.5) * 0.5 * u, 0], 2, 2, { color: METAL, pattern: SMOOTH });
  // Ivy up one side.
  c.ivy(() => { const t = c.rand() ** 1.3; const a = 3.6 + c.rand(-1, 1) * (0.75 - t * 0.5) + 0.25 * Math.sin(t * 6); const y = 0.7 + t * 8; return { p: [Math.cos(a) * (r(y) + 0.09), y, Math.sin(a) * (r(y) + 0.09)], n: [Math.cos(a), 0, Math.sin(a)] }; }, 330, 0.36);
  c.moss([-1.6, 13.85, 2.1], [1.2, 13.85, 2.4], 0.14, 0.9);
});

const mast = build(17, (c) => {
  const lean = (p: P3): P3 => [p[0] + p[1] * 0.018, p[1], p[2]];
  const at = (i: number, y: number): P3 => { const r = 1.35 * (1 - y / 21); return lean([Math.sin(i * 1.5708 + 0.785) * r, y, Math.cos(i * 1.5708 + 0.785) * r]); };
  for (let i = 0; i < 4; i++) { const [x, , z] = at(i, 0); c.stones([x, 0.1, z], [0.75, 0.55, 0.75], { size: 0.8, color: '#7a766e' }); }
  for (let k = 0; k < 8; k++) {
    const [y, h] = [k * 2, k * 2 + 2];
    const color = k % 2 ? '#a19a8b' : '#8a382e';
    for (let i = 0; i < 4; i++) {
      c.beam(at(i, y), at(i, h), 0.17, 0.17, { color, pattern: IRON, bevel: 0.05 });
      if (!(k === 3 && i === 1)) c.beam(at(i, y), at(i + 1, h), 0.085, 0.085, { color, pattern: IRON });
      if (k < 6) c.beam(at(i + 1, y), at(i, h), 0.085, 0.085, { color, pattern: IRON });
      c.beam(at(i, h), at(i + 1, h), 0.1, 0.1, { color, pattern: IRON });
    }
  }
  const top = lean([0, 16, 0]);
  c.beam(top, lean([0, 19.4, 0]), 0.13, 0.13, iron);
  for (const [y, w] of [[17, 1], [17.7, 0.75], [18.4, 0.5]]) c.beam(lean([-w, y, 0]), lean([w, y, 0]), 0.07, 0.07, iron);
  c.blob(lean([0, 19.5, 0]), [0.24, 0.26, 0.24], { color: '#ff3524', pattern: GLOW, lump: 0 });
  for (const [y, a, s] of [[13.5, 0.91, 2.38], [10.2, 2.9, 0.8], [13.8, 4.6, 0.7]]) c.at(lean([Math.sin(a) * 0.8, y, Math.cos(a) * 0.8]), a, () => {
    c.beam([0, 0, -0.3], [0, 0, 0.3], 0.14, 0.14, iron);
    c.at([0, 0, 0.3], [Math.PI / 2 - 0.12, 0, 0], () => { c.lathe([0, 0, 0], [[0, 0], [0.78, 0.15], [1.05, 0.42], [1.08, 0.38]], s < 1 ? 7 : 9, { color: '#efe4ce', pattern: SMOOTH }); c.beam([0, 0, 0], [0, 0.7, 0], 0.05, 0.05, iron); c.blob([0, 0.72, 0], [0.12, 0.12, 0.12], { color: '#ff4933', pattern: GLOW, lump: 0 }); });
  }, s);
  // Ladder, cables and creepers.
  for (const s of [-1, 1]) c.beam(lean([s * 0.24, 0.2, 1]), lean([s * 0.2, 11, 0.5]), 0.07, 0.07, iron);
  for (let i = 0; i < 24; i++) { const y = 0.6 + i * 0.43; const z = 1 - (y / 11) * 0.5; c.beam(lean([-0.23, y, z]), lean([0.23, y, z]), 0.05, 0.05, iron); }
  for (let i = 0; i < 9; i++) c.vine(lean([c.rand(-0.8, 0.8), 2 + Math.floor(i / 3) * 2, c.rand(-0.8, 0.8)]), c.rand(0.8, 1.8), 0.1);
  for (let i = 0; i < 4; i++) c.moss([at(i, 0.45)[0] - 0.3, 0.4, at(i, 0)[2]], [at(i, 0)[0] + 0.3, 0.4, at(i, 0)[2]], 0.12, 0.2);
});

const bigtop = build(18, (c) => {
  const [red, pale] = ['#8e332c', '#b3a583'];
  const [R, wall] = [10.35, 4.25];
  const post = (a: number, r: number, y: number): P3 => [Math.cos(a) * r, y, Math.sin(a) * r];
  // The roof hangs from the king pole and lifts over a ring of side poles.
  const outline = (v: number) => {
    const r = 0.25 + (R + 0.55 - 0.25) * v;
    const [y0, y1, y2] = [11.4, 6.7, 4.45];
    return [r, v < 0.55 ? y0 + (y1 - y0) * (1 - (1 - v / 0.55) ** 2.1) : y1 + (y2 - y1) * ((v - 0.55) / 0.45) ** 1.25] as const;
  };
  const stripes = 24;
  for (let i = 0; i < stripes; i++) {
    const color = i % 2 ? red : pale;
    const a = (u: number) => ((i + u) / stripes) * TAU;
    // Cloth sags between the ropes, which run along every second seam.
    const sag = (u: number, v: number) => 0.52 * v * Math.abs(Math.sin(((i % 2) + u) * Math.PI / 2)) ** 1.2;
    c.sheet((u, v) => { const [r, y] = outline(v); return post(a(u), r, y - sag(u, v)); }, 4, 11, { color, light: (_u, v) => 1.12 - v * 0.2 + 0.4 * v ** 10 });
    // A scalloped edge.
    c.sheet((u, v) => { const [r, y] = outline(1); return post(a(u), r + 0.02 + 0.03 * v, y - sag(u, 1) - v * (0.42 + 0.34 * Math.sin(u * Math.PI))); }, 5, 2, { color: i % 2 ? pale : red, light: (_u, v) => 1 - v * 0.2 });
    // Walls, except at the two ways in.
    const panel = Math.floor(((i + 1) % stripes) / 2);
    if (panel === 3 || panel === 9) continue;
    for (const k of [0, 1]) c.sheet((u, v) => {
      const t = a((k + u) / 2);
      const fold = 0.09 * Math.sin((k + u) * Math.PI * 3) * (0.4 + 0.6 * v);
      return post(t, R - 0.12 + fold + 0.1 * v, wall + 0.1 - v * (wall + 0.15));
    }, 4, 3, { color: k ? pale : red, light: (_u, v) => 0.86 - 0.26 * v + 0.55 * Math.exp(-v * 5) });
  }
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) / 12) * TAU;
    // Leaning poles, ropes to pegs, and pennants.
    const [r1, y1] = outline(1);
    c.tube([post(a, R - 0.05, -0.1), post(a, R + 0.1, 2.2), post(a, r1 + 0.1, y1 + 0.75)], 0.11, { color: LIGHT, pattern: PLANKS });
    c.rope(post(a, r1 + 0.1, y1 + 0.35), post(a + 0.05, R + 3.3, 0.05), 0.12, 0.03);
    c.beam(post(a + 0.05, R + 3.25, -0.2), post(a + 0.05, R + 3.4, 0.35), 0.11, 0.11, { color: OAK });
    c.sheet((u, v) => { const p = post(a + u * 0.075, r1 + 0.1 + 0.05 * Math.sin(u * 5), y1 + 0.72 - (v - 0.5) * 0.4 * (1 - u) - 0.2 - u * 0.1); return p; }, 4, 1, { color: i % 2 ? '#a07f3e' : '#4f6b6c' });
    // Bulbs on a wire along the edge.
    const b = a + TAU / 12;
    c.rope(post(a, r1 + 0.16, y1 + 0.1), post(b, r1 + 0.16, y1 + 0.1), 0.42, 0.018, '#2e2620');
    for (let k = 1; k < 6; k++) if ((i * 5 + k) % 7) { const t = k / 6; const p = post(a + (b - a) * t, (r1 + 0.2) * (1 - 0.034 * 4 * t * (1 - t)), y1 + 0.02 - 0.42 * 4 * t * (1 - t)); c.blob(p, [0.095, 0.115, 0.095], { color: (i + k) % 2 ? '#ffb851' : '#ff7a44', pattern: GLOW, lump: 0, fine: 8 }); }
  }
  // The ways in: a gold arch with a star, and curtains tied to the sides.
  for (const a of [Math.PI / 2, -Math.PI / 2]) c.at(post(a, R + 0.35, 0), Math.PI / 2 - a, () => {
    const w = 2.6;
    for (const s of [-1, 1]) {
      c.box([s * w, 1.9, 0], [0.42, 3.9, 0.42], { color: '#7a3a30', bevel: 0.1 });
      for (let i = 0; i < 6; i++) c.box([s * w, 0.45 + i * 0.62, 0.02], [0.46, 0.2, 0.46], { color: '#a98a48', pattern: PLASTER, turn: [0, 0, 0.45], bevel: 0.05 });
      c.blob([s * w, 4.05, 0], [0.32, 0.34, 0.32], { color: '#b08e48', pattern: SMOOTH, lump: 0, fine: 10 });
      c.sheet((u, v) => {
        const tie = Math.exp(-(((v - 0.62) / 0.16) ** 2));
        return [s * (w - 0.15 - u * (1.15 - 0.75 * tie - 0.25 * v)), 3.75 - v * 3.7, -0.12 + 0.12 * Math.sin(u * 13) * (1 - tie * 0.6)];
      }, 12, 9, { color: red, light: (u) => 0.8 + 0.25 * Math.sin(u * 13) });
      c.box([s * (w - 0.42), 1.46, 0], [0.62, 0.15, 0.36], { color: '#b08e48', pattern: CANVAS, bevel: 0.05 });
    }
    const arc = (t: number, r: number): P3 => [-Math.cos(t * Math.PI) * (w + 0.25) * r, 3.85 + Math.sin(t * Math.PI) * 1.5 * r, 0.1];
    c.sheet((u, v) => { const p = arc(u, 0.62 + v * 0.5); return [p[0], p[1] + (1 - v) * 0.15, 0.12 + 0.05 * Math.sin(v * Math.PI)]; }, 18, 3, { color: '#7a2d29', pattern: PLASTER });
    for (const r of [0.6, 1.12]) c.tube(Array.from({ length: 9 }, (_, i) => arc(i / 8, r)), 0.1, { color: '#b08e48', pattern: SMOOTH, steps: 18 });
    for (let i = 0; i <= 12; i++) if (i !== 4 && i !== 9) { const p = arc(i / 12, 0.88); c.blob([p[0], p[1], 0.26], [0.1, 0.1, 0.08], { color: '#ffc05e', pattern: GLOW, lump: 0, fine: 8 }); }
    // A grinning mask, missing a tooth.
    c.at([0, 5.2, 0.42], [0.12, 0, 0.05], () => {
      c.blob([0, 0, 0], [0.92, 0.98, 0.34], { color: '#c0b396', pattern: SMOOTH, lump: 0, fine: 18 });
      for (const s of [-1, 1]) {
        c.blob([s * 0.34, 0.2, 0.28], [0.19, 0.25, 0.1], { color: '#1c1614', pattern: SMOOTH, lump: 0, fine: 10 });
        c.blob([s * 0.34, 0.16, 0.36], [0.055, 0.07, 0.04], { color: '#ffd27a', pattern: GLOW, lump: 0, fine: 8 });
        c.blob([s * 0.98, 0.32, -0.05], [0.42, 0.5, 0.3], { color: '#8c4a2c', pattern: CANVAS, lump: 0.04, fine: 18 });
        c.blob([s * 0.62, -0.1, 0.24], [0.16, 0.13, 0.08], { color: '#a3483c', pattern: SMOOTH, lump: 0 });
      }
      c.blob([0, 0.02, 0.4], [0.2, 0.19, 0.18], { color: '#b2362b', pattern: SMOOTH, lump: 0, fine: 10 });
      c.tube([[-0.58, -0.22, 0.28], [-0.3, -0.5, 0.32], [0, -0.58, 0.34], [0.3, -0.5, 0.32], [0.58, -0.22, 0.28]], (t) => 0.05 + 0.1 * Math.sin(t * Math.PI), { color: '#2a1715', pattern: SMOOTH, steps: 12 });
      for (let i = 0; i < 6; i++) if (i !== 4) { const x = (i - 2.5) * 0.17; c.box([x, -0.44 + x * x * 0.45, 0.44], [0.13, 0.15, 0.06], { color: '#cdbf9c', pattern: SMOOTH, bevel: 0.03 }); }
    });
  });
  // King pole, crown and flag.
  c.tube([[0, -0.1, 0], [0, 6, 0], [0, 13.2, 0]], (t) => 0.24 - t * 0.12, { color: LIGHT, pattern: PLANKS, sides: 9 });
  c.lathe([0, 11.15, 0], [[0.34, 0], [0.5, 0.1], [0.4, 0.35], [0.2, 0.6], [0.12, 0.7]], 12, { color: '#b08e48', pattern: SMOOTH });
  c.sheet((u, v) => [0.1 + u * 2, 13 - v * 0.95 * (1 - u * 0.25) - 0.16 * Math.sin(u * 4.5), 0.22 * Math.sin(u * 6)], 10, 3, { color: '#a03a30', light: (u) => 0.95 + 0.2 * Math.sin(u * 6) });
  // Patches.
  for (const [i, v0] of [[2, 0.5], [9, 0.7], [15, 0.4], [20, 0.75]]) c.sheet((u, v) => { const t = ((i + 0.2 + u * 0.55) / stripes) * TAU; const [r, y] = outline(v0 + v * 0.1); return post(t, r, y - 0.52 * (v0 + v * 0.1) * Math.abs(Math.sin(((i % 2) + 0.2 + u * 0.55) * Math.PI / 2)) ** 1.2 + 0.045); }, 3, 2, { color: '#6d6a48' });
  // Bunting inside.
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; const p = [post(a, 0.2, 6.6), post(a, R - 0.4, 4)]; c.rope(p[0], p[1], 0.5, 0.02, '#3a3028'); for (let k = 1; k < 6; k++) { const t = k / 6; c.blob([p[0][0] + (p[1][0] - p[0][0]) * t, p[0][1] + (p[1][1] - p[0][1]) * t - 2 * t * (1 - t) - 0.08, p[0][2] + (p[1][2] - p[0][2]) * t], [0.08, 0.1, 0.08], { color: '#ffb851', pattern: GLOW, lump: 0, fine: 8 }); } }
});

/** Its cloth is no wall, so it hangs higher than anybody jumps. The camera knows it as a ceiling (camera.ts). */
const umbrella = build(19, (c) => {
  c.tube([[0, -0.2, 0], [0.04, 1.8, 0], [0, 4.05, 0]], 0.065, { color: LIGHT, pattern: PLANKS });
  for (let i = 0; i < 10; i++) c.sheet((u, v) => {
    const a = ((i + u) / 10) * TAU;
    const r = 1.75 * v * (1 - 0.09 * Math.sin(u * Math.PI) * v);
    const torn = i === 3 && v > 0.8 ? 0.22 * Math.abs(Math.sin(u * 9)) : 0;
    return [Math.cos(a) * r, 4.1 - 0.65 * v ** 1.7 - (v > 0.99 ? 0.07 : 0) + 0.05 * Math.sin(u * Math.PI) * v + torn, Math.sin(a) * r];
  }, 3, 6, { color: i % 2 ? '#8a3d34' : '#b0a17e', light: (_u, v) => 1.1 - v * 0.2 });
  c.blob([0, 4.14, 0], [0.08, 0.1, 0.08], { color: LIGHT, pattern: SMOOTH, lump: 0 });
});

const lounger = build(20, (c) => {
  for (let i = 0; i < 6; i++) c.box([0, 0.34, -0.3 + i * 0.22], [0.72, 0.06, 0.19], { color: '#947650', rough: 0.01, bevel: 0.025 });
  c.at([0, 0.36, -0.42], [0.62, 0, 0], () => { for (let i = 0; i < 4; i++) if (i !== 2) c.box([0, 0, -0.1 - i * 0.21], [0.72, 0.06, 0.19], { color: '#947650', bevel: 0.025 }); for (const x of [-0.3, 0.3]) c.box([x, -0.05, -0.42], [0.08, 0.07, 0.9], { color: OAK }); });
  for (const x of [-0.3, 0.3]) { c.box([x, 0.28, 0.25], [0.09, 0.09, 1.35], { color: OAK }); for (const z of [-0.3, 0.8]) c.beam([x * 1.1, -0.05, z], [x, 0.28, z], 0.09, 0.09, { color: OAK }); }
  c.sheet((u, v) => [(u - 0.5) * 0.5, 0.39 + 0.012 * Math.sin(v * 12) - (v > 0.85 ? (v - 0.85) * 1.8 : 0), -0.25 + v * 1.25], 3, 9, { color: '#8a4a3e' });
});

/** A clinker-built boat, lying along z with its rim around y = 0. */
function hull(c: Clay, w: number, h: number, l: number, color: string, { rows = 6, inside = '#5b4532', stern = 0.62 } = {}): (s: number, t: number, v: number) => P3 {
  // t runs from the stern to the bow, v from the keel to the rim.
  const beam = (t: number) => (t < 0.45 ? stern + (1 - stern) * Math.sin((t / 0.45) * Math.PI / 2) : Math.cos(((t - 0.45) / 0.55) ** 1.7 * Math.PI / 2));
  const at = (s: number, t: number, v: number): P3 => {
    const rim = 0.22 * h * ((2 * t - 0.9) ** 2);
    const y = -h + (h + rim) * v + h * 0.55 * Math.max(0, t - 0.72) ** 1.4 * (1 - v) * 3;
    return [s * w * Math.max(0.018, beam(t)) * (0.16 + 0.84 * Math.sin(Math.min(1, v * 1.02) * Math.PI / 2) ** 0.75), y, (t - 0.5) * 2 * l + 0.14 * l * v * Math.max(0, t - 0.7) * 2];
  };
  for (const s of [-1, 1]) {
    for (let r = 0; r < rows; r++) {
      const [v0, v1] = [r / rows, (r + 1.12) / rows];
      const plank = (r % 5 + 0.5) * 0.3636;
      c.sheet((u, v) => { const p = at(s, u, Math.min(1, v0 + (v1 - v0) * v)); const out = 0.035 * (1 - v) + 0.012; return [p[0] + s * out, p[1], p[2]]; }, 16, 2, {
        color, pattern: PLANKS, flip: s < 0, light: (_u, v) => (0.55 + 0.5 * v) * (0.9 + 0.1 * Math.sin(r * 5 + s)), rest: (u, v) => [u * l * 2, plank + (v - 0.5) * 0.3, plank],
      });
    }
    c.sheet((u, v) => { const p = at(s, u, v); return [p[0] - s * 0.05, p[1] + 0.02, p[2]]; }, 14, 5, { color: inside, pattern: PLANKS, light: (_u, v) => 0.45 + 0.45 * v, rest: (u, v) => [u * l * 2, v * h * 1.5, 0.18] });
    c.tube(Array.from({ length: 9 }, (_, i) => { const p = at(s, i / 8, 1); return [p[0], p[1] + 0.02, p[2]] as P3; }), 0.075 + w * 0.02, { color: LIGHT, pattern: PLANKS, steps: 18 });
    for (const t of [0.18, 0.34, 0.5, 0.66]) c.tube([0.1, 0.5, 0.97].map((v) => { const p = at(s, t, v); return [p[0] - s * 0.08, p[1] + 0.02, p[2]] as P3; }), 0.05, { color: OAK, pattern: PLANKS, sides: 5, steps: 5 });
  }
  // Stern board, stem post and keel.
  c.sheet((u, v) => { const p = at(1, 0, v); return [(p[0] + 0.03) * (2 * u - 1), p[1], p[2] - 0.02]; }, 4, 10, { color, pattern: PLANKS, rest: (u, v) => [u * w * 2, v * h, 0.18] });
  // The planks end in steps. A frame round the board closes them, and a bottom board the slit along the keel.
  const frame = 0.045 + w * 0.012;
  for (const s of [-1, 1]) c.tube(Array.from({ length: 9 }, (_, i) => { const p = at(s, 0, i / 8); return [p[0] + s * 0.02, p[1], p[2]] as P3; }), frame, { color, pattern: PLANKS, sides: 6, steps: 12 });
  c.tube([at(-1, 0, 0), at(1, 0, 0)], frame, { color, pattern: PLANKS, sides: 6, steps: 2 });
  c.sheet((u, v) => { const p = at(1, v, 0); return [(p[0] + 0.045) * (2 * u - 1), p[1] - 0.004, p[2]]; }, 2, 16, { color, pattern: PLANKS, light: () => 0.55, rest: (u, v) => [v * l * 2, u * 0.4, 0.18] });
  c.box([0, at(1, 0, 1)[1], at(1, 0, 1)[2]], [w * stern * 2 + 0.16, 0.14, 0.16], { color: LIGHT });
  c.tube([at(0, 0.3, 0), at(0, 0.8, 0), at(0, 0.97, 0.3), at(0, 1, 0.75), (([x, y, z]) => [x, y + 0.24, z + 0.05] as P3)(at(0, 1, 1))], 0.085, { color: LIGHT, pattern: PLANKS, steps: 10 });
  return at;
}

const rowboat = build(21, (c) => {
  c.at([0, 0.62, 0], [0, 0, 0.09], () => {
    const at = hull(c, 0.82, 0.58, 1.75, '#6c6f5e');
    for (const t of [0.3, 0.58]) { const p = at(1, t, 0.7); c.box([0, p[1], p[2]], [p[0] * 2, 0.08, 0.32], { color: LIGHT, bevel: 0.03 }); }
    for (const s of [-1, 1]) { c.tube([[s * 0.35, 0.02, -1.2], [s * 0.42, 0.16, 0.9]], 0.04, { color: LIGHT, pattern: PLANKS }); c.box([s * 0.44, 0.18, 1.15], [0.2, 0.04, 0.55], { color: '#8d3a31', pattern: PLASTER }); }
    c.net((u, v) => [-0.62 - 0.12 * v - 0.1 * Math.sin(u * 3), 0.12 - v * 0.55 - 0.1 * Math.sin(u * 7), -0.7 + u * 1.3], 8, 4, 0.028);
  });
  c.moss([-0.7, 0.06, -0.9], [-0.7, 0.06, 0.7], 0.1);
});

/** A ship that broke its back on the beach. Its sides stand where the collision is: x = ±1.75, z from -5.2 to 5.2. */
const wreck = build(22, (c) => {
  grounded(c, 1.4);
  const colors = ['#6a4a38', '#4f3a2c', '#7d6046', '#5f4433'];
  // Half the width of the hull and the height of its rim, along the ship.
  const wide = (z: number) => (z > 4.6 ? 1.95 * Math.max(0.03, 1 - ((z - 4.6) / 3.6) ** 1.6) : 1.95 - 0.02 * Math.max(0, -z - 3));
  const side = (s: number, z: number, y: number): P3 => {
    const flare = 0.32 * Math.min(1.3, Math.max(0, y) / 2.2);
    // The ends sweep up.
    y += 0.022 * Math.max(0, z - 1) ** 2 * Math.min(1, Math.max(0, y + 0.3) / 1.4) + 0.012 * Math.max(0, -z - 1.5) ** 2;
    // The bottom curves in towards the keel.
    const keel = 0.8 + 0.2 * Math.sin(Math.min(1, Math.max(0, (y + 0.45) / 1.25)) * Math.PI / 2);
    return [s * wide(z) * (0.78 + flare * 0.75) * keel, y, z + (z > 4.6 ? y * 0.16 * (z - 4.6) / 3 : 0)];
  };
  const rows = 8;
  const row = 0.36;
  for (const s of [-1, 1]) for (let r = 0; r < rows; r++) {
    const [y0, y1] = [-0.35 + r * row, -0.35 + (r + 1.17) * row];
    // Higher boards are broken off sooner, and one stretch has a hole.
    const back = -5.1 + Math.max(0, r - 5) * 1.5 + c.rand(0, 0.7);
    const front = r > 6 ? 7.2 : 7.95 - 0.02 * r;
    let from = back;
    while (from < front - 0.3) {
      const to = Math.min(front, from + c.rand(4, 6.5));
      // Where the ship opened up: a way in on one side, only ribs on the other.
      const [h0, h1] = s > 0 ? [0.05, 3.15] : [-3.3, -0.4];
      const hole = (s > 0 || (r > 1 && r < 7)) && from < h1 && to > h0;
      const jag = [0.15, -0.12, 0.3, 0.1, 0.42, 0.2, 0.5, 0.3][r];
      const [z0, z1] = [from + 0.02, hole ? h0 + jag - 0.1 : to - 0.02];
      if (z1 - z0 > 0.4) {
        const [color, tilt, plank] = [c.pick(colors), c.rand(-0.035, 0.035) + (c.chance(0.2) ? 0.09 : 0), (Math.floor(c.rand(0, 5)) + 0.5) * 0.3636];
        const [c1, c2] = [c.rand(-0.85, 0.85), c.rand(-0.85, 0.85)];
        const light = c.rand(0.78, 1.3);
        // Outer face, inner face and the edges between, as one bent board.
        const ring: [number, number][] = [[0.06, 0], [0.1, 0.12], [0.08, 0.88], [0.03, 1], [-0.06, 0.95], [-0.06, 0.05]];
        c.sheet((u, v) => {
          const [out, k0] = ring[Math.round(v * 6) % 6];
          // Ends are split and worn to points.
          const end = u === 0 ? c1 : u === 1 ? c2 : 1;
          const k = u === 0 || u === 1 ? 0.5 + (k0 - 0.5) * (1 - Math.abs(end)) + end * 0.32 : k0;
          const z = z0 + (z1 - z0) * u;
          const p = side(s, z, y0 + (y1 - y0) * k + tilt * (u - 0.5) * 2);
          return [p[0] + s * out, p[1], p[2]];
        }, 5, 6, { color, pattern: PLANKS, flip: s < 0, light: (_u, v) => light * [0.55, 1.05, 1.15, 0.8, 0.5, 0.5, 0.55][Math.round(v * 6)], rest: (u, v) => [u * 4 + r, plank + (v - 0.5) * 0.28, plank] });
      }
      from = Math.max(from + 0.3, hole ? h1 + 0.02 + Math.abs(jag) * 0.8 : to);
    }
  }
  // The stern: corner posts, a counter with two windows over your head, and a lamp that still burns.
  for (const s of [-1, 1]) {
    c.tube([[s * 1.6, -0.4, -5.1], [s * 1.86, 1.4, -5.25], [s * 2.05, 3.1, -5.5], [s * 2.0, 4.5, -5.85]], (t) => 0.2 - t * 0.05, { color: DARK, pattern: PLANKS, sides: 8, steps: 9 });
    // The quarter: boards that run from the corner post to one tall rib.
    const rib = (y: number): P3 => [s * (1.8 + 0.08 * y), y, -3.75 + 0.05 * (y - 2)];
    c.tube([[s * 1.45, -0.3, -3.75], [s * 1.8, 1.2, -3.75], rib(2.6), rib(4.25)], (t) => 0.18 - t * 0.04, { color: DARK, pattern: PLANKS, sides: 7, steps: 8 });
    for (let i = 0; i < 4; i++) { const y = 2.5 + i * 0.37; const p = rib(y); c.beam([s * (1.98 + 0.03 * i), y + 0.1, -5.42 - i * 0.12], [p[0] + s * 0.1, y, p[2] + 0.22], 0.12, 0.36, { color: c.pick(colors), rough: 0.012, bevel: 0.04, grain: 1, turn: undefined }); }
  }
  for (let i = 0; i < 5; i++) {
    const [y, z] = [2.52 + i * 0.36, -5.38 - i * 0.09];
    if (i === 0 || i > 2) c.box([i === 4 ? -0.55 : 0, y, z], [(i === 4 ? 2.7 : 3.9) + i * 0.04, 0.35, 0.13], { color: c.pick(colors), rough: 0.02, bevel: 0.045, turn: [-0.24, 0, c.rand(-0.012, 0.012)] });
    else for (const x of [-1.72, 0, 1.72]) c.box([x, y, z], [x ? 0.5 : 0.62, 0.35, 0.13], { color: c.pick(colors), rough: 0.015, bevel: 0.04, turn: [-0.24, 0, 0] });
  }
  for (const x of [-0.88, 0.88]) c.at([x, 3.06, -5.56], [-0.24, 0, 0], () => {
    c.sheet((u, v) => [(u - 0.5) * 1.1, (v - 0.5) * 0.66, 0], 4, 3, { color: '#c0702e', pattern: GLOW, light: (u, v) => 0.2 + 0.5 * Math.exp(-(((u - (x > 0 ? 0.2 : 0.8)) * 2) ** 2) - ((v - 0.4) * 2) ** 2) });
    for (const s of [-1, 1]) { c.box([s * 0.57, 0, -0.03], [0.13, 0.84, 0.2], { color: LIGHT, bevel: 0.04 }); c.box([0, s * 0.37, -0.03], [1.26, 0.13, 0.22], { color: LIGHT, bevel: 0.04 }); }
    c.box([0, 0, -0.03], [0.06, 0.66, 0.08], { color: DARK }).box([0, 0, -0.03], [1.1, 0.05, 0.08], { color: DARK });
  });
  c.box([0, 2.3, -5.36], [4.0, 0.2, 0.36], { color: LIGHT, rough: 0.015, bevel: 0.06 });
  c.moss([-1.6, 4.1, -5.85], [0.3, 4.1, -5.85], 0.14, 0.8);
  c.beam([1.2, 4.05, -5.75], [1.25, 4.3, -6.35], 0.08, 0.08, { color: DARK });
  c.lamp([1.25, 4.28, -6.3], 1.7);
  // Ribs stand up past the boards, some snapped.
  for (let i = 0; i < 9; i++) {
    const z = -4.7 + i * 1.22;
    for (const s of [-1, 1]) {
      if (s > 0 && z > 0 && z < 3.1) continue;
      const high = [3.7, 3.1, 1.9, 3.9, 2.7, 3.8, 3.3, 3.2, 3.0][(i + (s > 0 ? 4 : 0)) % 9];
      const line = [-0.4, 0.6, 1.5, 2.3, high].map((y, k): P3 => { const p = side(s, z, Math.min(y, 2.4)); return [p[0] - s * (0.12 + (k === 4 ? 0.32 * (high - 2.4) : 0)), y, p[2]]; });
      c.tube(high < 2.5 ? line.slice(0, 4) : line, (t) => 0.17 - t * 0.06, { color: DARK, pattern: PLANKS, sides: 6, steps: 10 });
    }
  }
  // Stem, bowsprit and what is left of the figurehead.
  c.tube([[0, -0.5, 6.9], [0, 0.9, 7.9], [0, 2.4, 8.45], [0, 3.9, 9.1]], (t) => 0.24 - t * 0.05, { color: OAK, pattern: PLANKS, sides: 7, steps: 9 });
  c.tube([[0, 2.7, 6.2], [0.05, 3.7, 8.7], [0.1, 5, 11.3]], (t) => 0.17 - t * 0.07, { color: OAK, pattern: PLANKS, sides: 7, steps: 7 });
  // Rails and a bit of deck at the bow, over your head.
  for (const s of [-1, 1]) c.tube([s > 0 ? 3.2 : 2.4, 4, 5.4, 6.8, 8].map((z) => { const p = side(s, z, 2.55); return [p[0] * (z > 7 ? 0.8 : 1), 2.62 + Math.max(0, z - 4) * 0.12, p[2]] as P3; }), 0.13, { color: LIGHT, pattern: PLANKS, steps: 12 });
  for (let i = 0; i < 7; i++) { const z = 5.2 + i * 0.38; const w = wide(z) * 2; if (w > 0.4) c.box([c.rand(-0.05, 0.05), 2.62 + (z - 4) * 0.1, z + 0.25], [w * 0.98, 0.1, 0.36], { color: c.pick(colors), rough: 0.03 }); }
  // The mast leans over with a torn sail.
  const m = (t: number, dx = 0): P3 => [0.2 + t * 2.3 + dx, -0.2 + t * 8.6, -0.6 - t * 1.4];
  c.tube([m(0), m(0.5), m(1)], (t) => 0.24 - t * 0.11, { color: OAK, pattern: PLANKS, sides: 8, steps: 8 });
  const yard = (u: number, y: number): P3 => { const p = m(y); return [p[0] + (u - 0.5) * 1.4, p[1] + (u - 0.5) * 1.1, p[2] + (u - 0.5) * 4.4]; };
  c.tube([yard(-0.05, 0.86), yard(0.5, 0.86), yard(1.05, 0.86)], 0.1, { color: OAK, pattern: PLANKS });
  c.sheet((u, v) => {
    const p = yard(u, 0.86);
    const long = 3.1 - 1.5 * Math.abs(Math.sin(u * 8.5)) - 0.8 * u;
    const belly = Math.sin(v * Math.PI * 0.8) * 0.55 * Math.sin(u * Math.PI);
    return [p[0] - v * 0.55 + belly, p[1] - v * long, p[2] - v * 0.3 + (u - 0.5) * -0.5 * v];
  }, 18, 8, { color: '#a4977a', light: (_u, v) => 1.05 - v * 0.3 });
  c.lathe(m(0.93), [[0, 0], [0.42, 0], [0.55, 0.1], [0.62, 0.55], [0.55, 0.6], [0.45, 0.12], [0, 0.1]], 10, { color: '#6b533d', pattern: PLANKS });
  c.sheet((u, v) => { const p = m(1.02); return [p[0] - u * 1.1, p[1] - v * 0.6 * (1 - u * 0.5) - 0.14 * Math.sin(u * 5), p[2] + 0.12 * Math.sin(u * 7)]; }, 7, 2, { color: '#2d2a2b' });
  for (const [a, b] of [[m(0.9), side(-1, -3.4, 2.4)], [m(0.9), side(1, 3, 2.4)], [m(0.9), side(-1, 3.6, 2.5)], [m(0.95), [0.08, 4.4, 10] as P3]]) c.rope(a, b, 0.35, 0.035);
  c.net((u, v) => { const [p, q] = [m(0.62), side(-1, -3.6 + u * 2.4, 2.3)]; return [p[0] + (q[0] - p[0]) * v, p[1] + (q[1] - p[1]) * v - 0.2 * Math.sin(v * Math.PI), p[2] + (q[2] - p[2]) * v]; }, 5, 9, 0.035);
  c.net((u, v) => { const p = side(1, 3.5 + u * 2.6, 2.45 - v * (1.7 - Math.abs(u - 0.4))); return [p[0] + 0.16 + 0.1 * Math.sin(v * 4), p[1], p[2]]; }, 10, 7, 0.032);
  // A pale stripe, like the one on our own boat, and boards that have sprung loose.
  for (const s of [-1, 1]) for (const [z0, z1] of s > 0 ? [[-4.4, -0.6], [3.7, 7.6]] : [[-4.6, -3.6], [0.1, 7.4]]) {
    c.sheet((u, v) => { const z = z0 + (z1 - z0) * u; const p = side(s, z, 2.02 + v * 0.27 + 0.02 * Math.sin(z * 5)); return [p[0] + s * 0.118, p[1], p[2]]; }, 12, 1, { color: '#a89a78', pattern: PLASTER, flip: s < 0 });
  }
  for (const [s, z, y, turn] of [[-1, -2.2, 0.7, 0.35], [1, 3.9, 1.1, -0.2]]) {
    const p = side(s, z, y);
    c.box([p[0] + s * 0.16, p[1], p[2]], [0.09, 0.33, 2.1], { color: c.pick(colors), rough: 0.03, bevel: 0.035, turn: [turn, s * 0.06, s * 0.1] });
  }
  // A thick rail along the whole rim, and a wale below it.
  for (const s of [-1, 1]) for (const [z0, z1] of s > 0 ? [[-0.2, -4.9], [3.4, 8]] : [[0, 8], [-3.6, -4.9]]) {
    const line = (y: number) => Array.from({ length: 6 }, (_, i): P3 => { const p = side(s, z0 + ((z1 - z0) * i) / 5, y); return [p[0] + s * 0.11, p[1], p[2]]; });
    c.tube(line(1.02), 0.1, { color: DARK, pattern: PLANKS, sides: 6, steps: 10 });
  }
  // Moss, weed and barnacles.
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    const z = [[-4.6, 0.3, 3.4, 5.4], [-4.4, -2.4, 3.6, 5.3]][s > 0 ? 1 : 0][i];
    const [y, l] = [[1.08, 1.98, 1.08, 2.0][i], c.rand(0.9, 1.6)];
    const [p, q] = [side(s, z, y), side(s, z + l, y)];
    c.moss([p[0] + s * 0.1, p[1], p[2]], [q[0] + s * 0.1, q[1], q[2]], 0.13, 0.8);
  }
  for (let i = 0; i < 7; i++) { const s = i % 2 ? 1 : -1; const p = side(s, -4 + i * 1.6, 0.15); if (Math.abs(p[2] - 1.6) > 1.8 || s < 0) c.blob([p[0] + s * 0.12, 0, p[2]], [0.75, 0.32, 1.35], { color: '#8d7b5e', pattern: 0.05, fine: 11 }); }
  // The rudder has fallen off and leans against the stern.
  c.at([-2.6, 0.75, -5.2], [-0.35, 0.5, 0.42], () => {
    for (let i = 0; i < 3; i++) c.box([0, 0, (i - 1) * 0.36], [0.13, 2.5 - i * 0.35, 0.34], { color: c.pick(colors), grain: 1, bevel: 0.045, rough: 0.02 });
    for (const y of [-0.6, 0.6]) c.box([0, y, -0.05], [0.18, 0.14, 1.15], { color: '#4b4a48', pattern: IRON, bevel: 0.03 });
  });
});

const trampoline = build(24, (c) => {
  c.lathe([0, 0.7, 0], [[1.42, 0], [0.8, -0.03], [0, -0.05]], 24, { color: '#2a2b30', pattern: SMOOTH });
  for (let i = 0; i < 12; i++) c.sheet((u, v) => { const a = ((i + u) / 12) * TAU; const b = (v - 0.5) * 2.6; const r = 1.55 + Math.cos(b * 1.2) * 0.02 + (v - 0.5) * 0.4; return [Math.cos(a) * r, 0.71 + Math.cos(b) * 0.08, Math.sin(a) * r]; }, 4, 5, { color: i % 2 ? '#a08d5e' : '#8c3a32', pattern: PLASTER });
  c.lathe([0, 0.66, 0], [[1.6, 0], [1.72, 0.02], [1.74, -0.05], [1.62, -0.08]], 24, iron);
  for (let i = 0; i < 6; i++) { const a = i * 1.047; c.beam([Math.sin(a) * 1.72, -0.05, Math.cos(a) * 1.72], [Math.sin(a) * 1.6, 0.64, Math.cos(a) * 1.6], 0.1, 0.1, iron); }
});

const sign = build(25, (c) => {
  c.tube([[0, -0.2, 0], [0.03, 0.8, 0], [-0.02, 1.85, 0]], 0.085, { color: OAK, pattern: PLANKS, sides: 7 });
  for (const [y, s, t] of [[1.5, 1, 0.05], [1.12, -1, -0.07]]) c.at([0, y, 0.09], [0, 0, t], () => { c.box([s * 0.12, 0, 0], [0.95, 0.27, 0.07], { color: '#87694a', rough: 0.015 }); c.box([s * 0.6, 0, 0], [0.2, 0.2, 0.068], { color: '#87694a', turn: [0, 0, Math.PI / 4] }); });
  c.moss([-0.15, 0.05, 0.05], [0.2, 0.05, 0.05], 0.08);
});

/** 5 wide and 4.2 high, with a way through 2.6 wide. */
const arch = build(56, (c) => {
  for (const s of [-1, 1]) {
    c.box([s * 1.9, 0.0, 0], [1.42, 0.5, 1.34], { color: ROCK, soft: true, pattern: STONE, bevel: 0.1, rough: 0.05 });
    c.pier([s * 1.9, 1.02, 0], [1.2, 1.76, 1.08], { color: ROCK });
    c.box([s * 1.9, 2.1, 0], [1.4, 0.44, 1.22], { color: '#857a6d', soft: true, pattern: STONE, bevel: 0.08, rough: 0.03 });
    // Between the ring and the top.
    c.box([s * 2.1, 2.72, 0], [0.8, 0.68, 0.92], { color: ROCK, soft: true, pattern: STONE, bevel: 0.12, rough: 0.03 });
    c.box([s * 1.85, 3.38, 0], [1.32, 0.62, 0.94], { color: '#6d6259', soft: true, pattern: STONE, bevel: 0.12, rough: 0.03 });
    c.moss([s * 1.4, 0.02, 0.62], [s * 2.5, 0.02, 0.62], 0.16);
    c.moss([s * 2.52, 0.0, -0.5], [s * 2.52, 0.0, 0.5], 0.14);
  }
  c.arch([0, 2.36, 0], 1.3, 0.92, 0.52, 1.12, 9);
  // The top course is broken off on one side.
  for (const [x, w, h] of [[-1.98, 1.05, 0.5], [-0.93, 1.02, 0.42], [0.1, 0.98, 0.36], [2.02, 0.98, 0.52], [2.08, 0.8, 0.9]]) c.box([x, 3.67 + h / 2, 0], [w, h, 0.98], { color: ROCK, soft: true, pattern: STONE, bevel: 0.13, rough: 0.035, turn: [0, c.rand(-0.06, 0.06), c.rand(-0.03, 0.03)] });
  for (const z of [-0.5, 0.5]) c.moss([-2.5, 4.16, z], [0.55, 4.05, z], 0.2, 0.8);
  c.moss([1.62, 4.56, 0.42], [2.5, 4.56, 0.42], 0.17, 0.9);
  c.moss([-2.52, 3.0, -0.4], [-2.52, 3.0, 0.45], 0.13, 0.5);
  for (let i = 0; i < 6; i++) c.vine([c.rand(-1.1, 1.1), 3.2, i % 2 ? 0.5 : -0.5], c.rand(0.4, 1.1), 0.08);
});

export const MADE = { arch, pillar, locker, tent, lamp, torch, lighthouse, mast, bigtop, umbrella, lounger, rowboat, wreck, trampoline, sign };

// --- Pier and boat ------------------------------------------------------------------------------------------

export function makePier(length: number): THREE.Mesh {
  const c = new Clay(31);
  for (let z = 0, i = 0; z < length - 0.1; i++) {
    const d = Math.min(length - z, c.rand(0.4, 0.56));
    const color = c.pick(['#74563c', '#654a34', '#806146', '#5d4634']);
    const plank = (from: number, to: number, turn: number, roll = c.rand(-0.006, 0.006)) => c.box([(from + to) / 2, -0.08 + c.rand(-0.018, 0.012), z + d / 2], [to - from, 0.16, d - c.rand(0.03, 0.07)], { color, rough: 0.022, bevel: 0.055, turn: [c.rand(-0.02, 0.02), turn, roll] });
    const [l, r] = [-1.8 - c.rand(-0.06, 0.24), 1.8 + c.rand(-0.06, 0.24)];
    if (i % 7 === 4) {
      // Snapped in the middle. The gap is too small to fall through.
      const cut = c.rand(-0.9, 0.9);
      plank(l, cut - 0.1, c.rand(-0.03, 0.03), -0.012);
      plank(cut + 0.16, r, c.rand(-0.03, 0.03), 0.012);
    } else plank(l, r, c.rand(-0.035, 0.035));
    // Nails.
    for (const x of [-1.35, 1.35]) c.part(2, () => c.blob([x, 0.005, z + d / 2], [0.035, 0.02, 0.035], { color: '#2f2a26', pattern: SMOOTH, lump: 0, fine: 5 }));
    z += d;
  }
  for (const x of [-1.35, 1.35]) c.box([x, -0.3, length / 2], [0.26, 0.3, length - 0.2], { color: DARK });
  const post = (x: number, z: number, high: number) => {
    c.at([x, 0, z], [c.rand(-0.045, 0.045), c.rand(-0.12, 0.12), c.rand(-0.05, 0.05)], () => {
      c.box([0, (high - 5) / 2, 0], [0.42, 5 + high, 0.42], { color: '#7a5639', bevel: 0.09, rough: 0.02, vary: 0.08 });
      c.box([0, high + 0.02, 0], [0.45, 0.1, 0.45], { color: '#8d6a48', bevel: 0.04 });
      for (let i = 0; i < 3; i++) c.box([0, 0.34 + i * 0.085, 0], [0.5, 0.085, 0.5], { color: ROPE, pattern: CANVAS, bevel: 0.04, turn: [c.rand(-0.03, 0.03), 0, c.rand(-0.05, 0.05)] });
      c.lathe([0, -1.35, 0], [[0.3, 0], [0.34, 0.15], [0.3, 0.42]], 8, { color: '#3e4a2c' });
    });
  };
  const rows = Array.from({ length: Math.floor((length - 0.6) / 3.6) + 1 }, (_, i) => 0.6 + i * 3.6);
  rows.forEach((z, i) => {
    for (const s of [-1, 1]) post(s * 1.98, z, i % 2 ? 0.95 : c.rand(0.62, 1.05));
    c.beam([-1.9, -0.55, z], [1.9, -0.55, z], 0.24, 0.24, { color: OAK });
    c.beam([-1.85, -0.6, z], [1.85, -1.9, z], 0.13, 0.13, { color: DARK });
    if (i % 2) c.at([1.98, 0, z], 0, () => { c.beam([0, 0.9, 0], [0, 1.75, 0], 0.09, 0.09, { color: OAK }); c.beam([0, 1.7, -0.05], [0, 1.72, 0.42], 0.07, 0.07, { color: OAK }); c.lamp([0, 1.68, 0.34], 1.45); });
  });
  // Nets hang over the water from post to post, with ropes between.
  for (const [i, s] of [[1, 1], [2, -1], [4, -1], [0, -1]]) {
    const [a, b] = [rows[i], rows[i + 1]];
    if (b === undefined) continue;
    c.net((u, v) => {
      const x = s * (2.2 + 0.28 * Math.sin(v * 2.2) * Math.sin(u * Math.PI) + 0.03);
      return [x + s * 0.12 * Math.sin(u * 9) * v, 0.66 - 0.3 * Math.sin(u * Math.PI) - v * (1.9 - 1.1 * Math.abs(u - 0.62) + 0.2 * Math.sin(u * 11)), a + (b - a) * u];
    }, 13, 9, 0.055);
    c.rope([s * 2.2, 0.62, a], [s * 2.2, 0.62, b], 0.5, 0.045);
  }
  for (const s of [-1, 1]) rows.slice(0, -1).forEach((z, i) => { if ((i + (s > 0 ? 1 : 0)) % 2) c.rope([s * 2.12, 0.5, z], [s * 2.12, 0.5, rows[i + 1]], 0.26, 0.04); });
  // A crooked crane at the far end, with a net full of floats hanging from it.
  c.at([-1.98, 0, length - 1.1], [0.03, 0, 0.05], () => {
    c.tube([[0, -3, 0], [0, 1.5, 0], [-0.12, 3.9, 0.05]], (t) => 0.2 - t * 0.06, { color: OAK, pattern: PLANKS, sides: 8, steps: 8 });
    c.beam([-0.1, 3.7, 0.05], [-2, 4.35, 0.5], 0.17, 0.17, { color: LIGHT, rough: 0.02 });
    c.beam([-0.04, 2.5, 0.05], [-1.1, 3.95, 0.28], 0.11, 0.11, { color: OAK });
    for (const y of [3.5, 3.6, 3.7]) c.lathe([-0.1, y, 0.05], [[0.15, 0], [0.2, 0.05], [0.15, 0.1]], 8, { color: ROPE });
    c.rope([-1.9, 4.3, 0.48], [-1.9, 2.9, 0.48], 0, 0.04);
    c.net((u, v) => { const a = u * TAU; const r = 0.07 + 0.5 * Math.sin(Math.min(1, v * 1.12) * Math.PI * 0.86) ** 0.8; return [-1.9 + Math.cos(a) * r, 2.95 - v * 1.35, 0.48 + Math.sin(a) * r]; }, 9, 6, 0.05);
    for (const [x, y, z, r] of [[-1.9, 1.85, 0.48, 0.24], [-2.1, 2.1, 0.3, 0.2], [-1.75, 2.15, 0.62, 0.21], [-1.95, 2.4, 0.55, 0.17]]) c.blob([x, y, z], [r, r, r], { color: r > 0.2 ? '#8d3a31' : '#b5a684', pattern: SMOOTH, lump: 0, fine: 9 });
    c.beam([0, 2.95, 0.05], [0.42, 3.05, 0.05], 0.07, 0.07, { color: OAK });
    c.lamp([0.4, 3.02, 0.05], 1.5);
  });
  // Ladders on both sides where there is no rail, and a coil of rope.
  for (const [x, at] of [[2.12, 13.2], [-2.12, 13.2]]) {
    for (const z of [-0.28, 0.28]) c.beam([x, 0.35, at + z], [x * 1.03, -2.2, at + z], 0.09, 0.09, { color: OAK });
    for (let i = 0; i < 6; i++) c.beam([x * 1.01, 0.1 - i * 0.36, at - 0.3], [x * 1.01, 0.1 - i * 0.36, at + 0.3], 0.07, 0.07, { color: LIGHT });
  }
  for (let i = 0; i < 4; i++) c.lathe([-1.35, 0.02 + i * 0.075, length - 0.8], [[0.17, 0], [0.24 - i * 0.012, 0.04], [0.17, 0.08]], 12, { color: ROPE });
  for (const z of [0.6, 7.8, 15]) c.moss([-1.7, 0, z + 0.4], [-1.7, 0, z + 2], 0.09, 0.3);
  return c.mesh();
}

export function makeBoat(): THREE.Group {
  const boat = new THREE.Group();
  const c = new Clay(32);
  const at = hull(c, 1.35, 1.0, 3.1, '#87382e', { rows: 7 });
  // A pale stripe under the rim.
  for (const s of [-1, 1]) c.sheet((u, v) => { const p = at(s, u, 0.75 + v * 0.18); return [p[0] + s * 0.055, p[1], p[2]]; }, 16, 1, { color: '#ead3a2', pattern: PLASTER });
  c.sheet((u, v) => { const p = at(1, 0.03 + v * 0.8, 0.32); return [p[0] * (2 * u - 1), -0.55, p[2]]; }, 2, 10, { color: '#6b5039', pattern: PLANKS, rest: (u, v) => [v * 5, u * 2, 0.18] });
  // Benches, cut to the narrowest bit of hull they touch, so no corner sticks out through it.
  for (const t of [0.24, 0.5, 0.74]) { const p = at(1, t, 0.78); for (const k of [-0.13, 0.13]) c.box([0, p[1] + 0.02, p[2] + k], [2 * Math.min(...[-0.125, 0.125].map((e) => at(1, t + (k + e) / 6.2, 0.7)[0])) - 0.04, 0.1, 0.25], { color: LIGHT, bevel: 0.035 }); }
  // A plank across the far ends of the benches for the parts, clear of the pier posts (Finale.stow).
  c.box([0.63, -0.062, 0], [0.52, 0.116, 3.46], { color: LIGHT, bevel: 0.022 });
  c.box([0.63, -0.135, 0], [0.48, 0.04, 0.42], { color: OAK });
  // The motor on the stern, waiting for its parts.
  c.at([0, 0.2, -3.2], [0.06, 0, 0], () => {
    c.box([0, 0.02, 0.12], [0.62, 0.5, 0.14], { color: OAK });
    // Enamel cowling with a cream belt and dark cooling slots on both cheeks.
    c.box([0, 0.39, -0.12], [0.56, 0.46, 0.72], { color: '#365964', pattern: SMOOTH, bevel: 0.11, taper: 1.12 });
    c.box([0, 0.59, -0.12], [0.65, 0.13, 0.81], { color: '#eed7a4', pattern: SMOOTH, bevel: 0.045 });
    c.box([0, 0.73, -0.12], [0.65, 0.24, 0.81], { color: '#bf3928', pattern: SMOOTH, bevel: 0.105, taper: 0.91 });
    c.lathe([0, 0.84, -0.19], [[0.085, 0], [0.085, 0.05], [0, 0.05]], 10, iron);
    for (const s of [-1, 1]) for (const z of [-0.29, -0.16, -0.03]) {
      c.box([s * 0.289, 0.397, z], [0.033, 0.16, 0.055], { ...iron, bevel: 0.012, turn: [-0.28, 0, -s * 0.07] });
    }
    c.box([0, 0.395, -0.479], [0.3, 0.12, 0.05], { ...iron, bevel: 0.024 });
    c.box([0, -0.35, -0.2], [0.24, 1.2, 0.34], { ...iron, bevel: 0.08 });
    c.tube([[0, -0.9, -0.5], [0, -0.9, 0.1]], (t) => 0.1 + 0.04 * Math.sin(t * 3), iron);
    c.tube([[0, 0.42, 0.2], [0.05, 0.5, 0.6], [0.08, 0.5, 0.95]], 0.05, { color: '#2c2a29', pattern: SMOOTH });
  });
  // A mast with a lamp, a ring to throw and a coil of rope.
  c.tube([[0, -0.5, 1.75], [0.02, 0.6, 1.75], [0, 1.75, 1.75]], 0.07, { color: LIGHT, pattern: PLANKS, sides: 7 });
  c.beam([0, 1.65, 1.7], [0, 1.7, 2.2], 0.07, 0.07, { color: OAK });
  c.lamp([0, 1.66, 2.1], 1.6);
  c.rope([0, 1.7, 1.75], [0, 0.55, 3.25], 0.06, 0.025);
  c.at([0.05, 0.75, 1.62], [Math.PI / 2, 0, 0.1], () => { for (let i = 0; i < 8; i++) c.sheet((u, v) => { const [a, b] = [((i + u) / 8) * TAU, v * TAU]; const r = 0.29 + Math.cos(b) * 0.085; return [Math.cos(a) * r, Math.sin(b) * 0.085, Math.sin(a) * r]; }, 3, 8, { color: i % 2 ? '#c2b594' : '#a23c30', pattern: SMOOTH }); });
  for (let i = 0; i < 3; i++) c.lathe([-0.45, -0.5 + i * 0.07, 1.2], [[0.15, 0], [0.22, 0.035], [0.15, 0.07]], 12, { color: ROPE });
  c.net((u, v) => { const p = at(-1, 0.3 + u * 0.3, 1 - v * 0.6); return [p[0] - 0.09 - 0.05 * Math.sin(v * 3), p[1] + 0.05, p[2]]; }, 8, 5, 0.03);
  boat.add(c.mesh());
  return boat;
}

// --- Seen from far away ----------------------------------------------------------------------------------------

const clock = { value: 0 };
const NOISE = `float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

/** Turning beams of light from the lighthouse. */
function beams(x: number, y: number, z: number): THREE.Mesh {
  const pos: number[] = [];
  const k: number[] = [];
  const [long, sides] = [85, 30];
  const nor: number[] = [];
  for (const way of [1, -1]) for (let i = 0; i < sides; i++) {
    const at = (j: number, end: number) => {
      const a = (j / sides) * TAU;
      const r = end ? 6.5 : 0.75;
      pos.push(Math.cos(a) * r, Math.sin(a) * r - end * 5, way * (end ? long : 0.9));
      nor.push(Math.cos(a), Math.sin(a), -0.07 * way);
      k.push(end);
    };
    at(i, 0); at(i + 1, 0); at(i + 1, 1);
    at(i, 0); at(i + 1, 1); at(i, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('far', new THREE.Float32BufferAttribute(k, 1));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `attribute float far; varying float vFar; varying vec3 vN; varying vec3 vP;
      void main() { vFar = far; vN = normalMatrix * normal; vec4 p = modelViewMatrix * vec4(position, 1.0); vP = p.xyz; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying float vFar; varying vec3 vN; varying vec3 vP;
      void main() {
        // Bright through the middle and soft at the edges, like light in mist.
        float edge = clamp(abs(dot(vN, vP)) / max(length(vN) * length(vP), 1e-4), 0.0, 1.0);
        float a = pow(edge, 3.6) * pow(clamp(1.0 - vFar, 0.0, 1.0), 2.4) * smoothstep(1.0, 9.0, length(vP));
        gl_FragColor = vec4(vec3(1.0, 0.8, 0.48) * a * 0.09, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.position.set(x, y, z);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.onBeforeRender = () => { mesh.rotation.y = performance.now() * 0.00022; };
  return mesh;
}

/** Red smoke over the volcano, always facing you. */
function smoke(x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { time: clock }, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `varying vec2 at; varying float near;
      void main() {
        at = vec2(position.x * 2.0, position.y);
        vec4 o = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        // Up on the crater you stand inside it: let the ground be seen.
        near = smoothstep(8.0, 34.0, length(cameraPosition.xz - o.xz));
        vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), cameraPosition - o.xyz));
        gl_Position = projectionMatrix * viewMatrix * vec4(o.xyz + side * position.x * 40.0 + vec3(0.0, position.y * 30.0, 0.0), 1.0);
      }`,
    fragmentShader: `varying vec2 at; varying float near; uniform float time; ${NOISE}
      void main() {
        float t = time * 0.09;
        vec2 p = vec2(at.x * 2.6, at.y * 2.4 - t);
        // Round puffs that grow as they rise.
        float n = noise(p * 1.7 + noise(p * 1.1 + 4.0) * 1.3) * 0.6 + noise(p * 3.9 + 9.0) * 0.28 + noise(p * 8.0) * 0.12;
        float lean = at.x - (noise(vec2(at.y * 2.0 - t, 3.0)) - 0.5) * 0.45 * at.y - at.y * at.y * 0.2;
        float wide = 0.13 + 0.62 * pow(clamp(at.y, 0.0, 1.0), 0.65);
        float body = smoothstep(1.0, 0.25, abs(lean) / wide + (0.55 - n) * 1.5);
        body *= smoothstep(1.0, 0.5, at.y) * smoothstep(0.0, 0.05, at.y);
        // Lit from below: each puff is bright underneath and dark on top.
        float over = noise(p * 1.7 + vec2(0.0, 0.32) + noise(p * 1.1 + 4.0) * 1.3) * 0.65 + noise(p * 3.9 + vec2(0.0, 0.6) + 9.0) * 0.35;
        float under = clamp(0.5 + (n - over) * 1.9, 0.0, 1.0);
        float heat = exp(-at.y * 7.5) * (1.0 - smoothstep(0.0, 1.0, abs(lean) / wide) * 0.7);
        vec3 c = mix(vec3(0.012, 0.009, 0.016), mix(vec3(0.15, 0.022, 0.016), vec3(0.03, 0.02, 0.032), smoothstep(0.1, 0.6, at.y)), smoothstep(0.25, 0.95, under));
        c += vec3(0.75, 0.085, 0.02) * heat * (0.05 + 1.1 * under * under);
        c += vec3(1.0, 0.42, 0.1) * heat * heat * heat * 0.6;
        c *= mix(0.22, 1.0, near);
        float a = body * mix(0.4, 0.93, near);
        // A red glow in the mist around it.
        float halo = exp(-dot(vec2(at.x * 1.5, (at.y - 0.12) * 1.7), vec2(at.x * 1.5, (at.y - 0.12) * 1.7)) * 7.0);
        halo *= smoothstep(1.0, 0.6, abs(at.x)) * smoothstep(0.0, 0.1, at.y) * near;
        gl_FragColor = vec4(c * a + vec3(0.2, 0.026, 0.014) * halo * (1.0 - a), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.position.set(x, y, z);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.onBeforeRender = () => { clock.value = performance.now() / 1000; };
  return mesh;
}

/** The torn edge of the crater: leaning blocks of black rock, red on the side of the pool. They stand on CRAGS. */
function crater(): THREE.Mesh {
  const c = new Clay(91);
  const { x: mx, z: mz, y: my } = LAVA!;
  for (const g of CRAGS) {
    const away = Math.atan2(g.x - mx, g.z - mz);
    // Lit by the pool from inside and below.
    c.shade = (x, y, z) => {
      const l = Math.hypot(g.x - mx, g.z - mz);
      const inward = 1 - ((x - mx) * (g.x - mx) + (z - mz) * (g.z - mz)) / (l * l);
      return 0.75 + 0.35 * Math.min(1, Math.max(0, (y - my) / 6)) + Math.max(0, inward) * 1.2;
    };
    c.at([g.x, g.y - 0.6, g.z], away, () => {
      const h = g.high + 0.6;
      const rock = (p: P3, s: P3, turn: P3) => c.box(p, s, { color: c.pick(['#3a3231', '#453b38', '#332c2d']), pattern: STONE, soft: true, bevel: 0.34, rough: 0.16, taper: 0.5, vary: 0.12, turn });
      const lean = c.rand(0.05, 0.2);
      rock([0, h * 0.36, 0], [g.r * 2.5, h * 0.8, g.r * 1.7], [lean, c.rand(-0.3, 0.3), c.rand(-0.09, 0.09)]);
      rock([c.rand(-0.25, 0.25), h * 0.68, h * lean * 0.45], [g.r * 1.5, h * 0.66, g.r * 1.1], [lean * 1.3, c.rand(-0.6, 0.6), c.rand(-0.16, 0.16)]);
      for (const s of [-1, 1]) rock([s * g.r * 1.05, h * 0.2, c.rand(-0.2, 0.3)], [g.r * 1.3, h * c.rand(0.45, 0.66), g.r * 1.3], [lean, c.rand(-0.5, 0.5), -s * 0.14]);
    });
  }
  return c.mesh();
}

/** Glowing cracks down the slopes of the volcano. They follow the ground. */
function cracks(x: number, z: number): THREE.Mesh {
  const c = new Clay(77);
  const [pos, uv, index]: number[][] = [[], [], []];
  const run = (a: number, from: number, to: number, wide: number, depth: number) => {
    let [r, way] = [from, a];
    const n = Math.round((to - from) / 0.55);
    let first = -1;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      r = from + (to - from) * t;
      way += Math.sin(i * 0.8 + a * 7) * 0.02 + c.rand(-0.035, 0.035);
      const [px, pz] = [x + Math.cos(way) * r, z + Math.sin(way) * r];
      const w = wide * (1 - t * 0.7) * (0.8 + 0.3 * Math.sin(i * 1.9 + a * 3)) * Math.min(1, 0.45 + r / 22);
      const [sx, sz] = [-Math.sin(way), Math.cos(way)];
      for (const s of [-1, 0, 1]) {
        const [qx, qz] = [px + sx * w * s, pz + sz * w * s];
        pos.push(qx, landHeight(qx, qz) + (s ? 0.03 : 0.1), qz);
        uv.push(s, t);
      }
      const k = pos.length / 3 - 3;
      if (first >= 0) for (const j of [0, 1]) index.push(first + j, k + j, k + j + 1, first + j, k + j + 1, first + j + 1);
      first = k;
      if (depth && i && i % 11 === 0 && t < 0.7) run(way + c.rand(-0.02, 0.02), r, r + c.rand(4, 9), w * 0.7, depth - 1);
    }
  };
  for (let i = 0; i < 8; i++) run((i / 8) * TAU + c.rand(-0.25, 0.25), 3.6, c.rand(20, 31), c.rand(1.3, 2.1), 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('at', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { time: clock }, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: 'attribute vec2 at; varying vec2 vAt; varying vec3 vP; varying float vFar; void main() { vAt = at; vP = position; vec4 p = modelViewMatrix * vec4(position, 1.0); vFar = length(p.xyz); gl_Position = projectionMatrix * p; }',
    fragmentShader: `varying vec2 vAt; varying vec3 vP; varying float vFar; uniform float time; ${NOISE}
      void main() {
        float n = noise(vP.xz * 1.6 + vec2(0.0, vP.y * 0.8 + time * 0.25));
        float core = smoothstep(0.62, 0.05, abs(vAt.x) + (n - 0.5) * 0.5);
        float glow = pow(clamp(1.0 - abs(vAt.x), 0.0, 1.0), 2.0);
        // Close by it is a crust with bright seams, not a lamp.
        float close = 1.0 - smoothstep(5.0, 32.0, vFar);
        float seams = smoothstep(0.16, 0.02, abs(noise(vP.xz * 2.7 + 3.0) - 0.5));
        float cool = (1.0 - vAt.y * 0.65) * mix(1.0, 0.16 + 0.6 * seams, close);
        vec3 c = vec3(1.0, 0.16, 0.02) * (glow * 0.28 + core * 0.75) + vec3(1.0, 0.55, 0.12) * core * core * (0.35 + 0.5 * n);
        gl_FragColor = vec4(c * cool * (1.0 - vAt.y * vAt.y) * exp(-vFar * 0.007), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.renderOrder = 1;
  return mesh;
}

/** Everything big that glows. */
export function makeWonders(): THREE.Object3D[] {
  const list: THREE.Object3D[] = [];
  for (const o of DECOR) if (o.kind === 'lighthouse') list.push(beams(o.x, o.y + 15.1, o.z));
  if (LAVA && CRAGS.length) list.push(crater());
  if (LAVA) list.push(cracks(LAVA.x, LAVA.z), smoke(LAVA.x, LAVA.y - 1, LAVA.z));
  return list;
}

export function placedPier(): THREE.Mesh {
  const pier = makePier(PIER_SIZE.length);
  pier.position.set(PIER.x, PIER_SIZE.top, PIER.z);
  pier.rotation.y = PIER.yaw;
  return pier;
}
