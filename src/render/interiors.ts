/** What stands and hangs in the rooms of the big houses. Walls, and whatever you can bump into, come from sim/landmarks.ts. */
import type { Block } from '../sim/island';
import { PLANK, type Chunk, type Clay, type P3 } from './clay';
import { CANVAS, GLOW, IRON, PLANKS, PLASTER, SMOOTH } from './patterns';

const DARK = '#3f2f22';
const OAK = '#6b4c33';
const METAL = '#4b4a48';
const BRASS = '#a5822f';
const PAPER = '#b9ab8c';

const knob = (c: Clay, p: P3, r = 0.032, color = BRASS) => c.blob(p, [r, r, r], { color, pattern: SMOOTH, lump: 0, fine: 6 });

/** A front of drawers or doors on a face that looks along +z, from the lower left corner. */
function front(c: Clay, w: number, h: number, nx: number, ny: number, look: Chunk, handle: 'knob' | 'pull' | 'door' = 'knob'): void {
  const [dx, dy] = [w / nx, h / ny];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const [x, y] = [(i + 0.5) * dx - w / 2, (j + 0.5) * dy];
    c.box([x, y, 0.02], [dx - 0.05, dy - 0.05, 0.05], { bevel: 0.02, vary: 0.12, ...look });
    c.part(2, () => {
      if (handle === 'door') c.box([x, y, 0.045], [dx - 0.24, dy - 0.24, 0.02], { ...look, bevel: 0.012, vary: 0.05 });
      if (handle === 'pull') c.box([x, y + dy * 0.12, 0.07], [dx * 0.34, 0.035, 0.04], { color: METAL, pattern: SMOOTH, bevel: 0.012 });
      else knob(c, [handle === 'door' ? x + (i % 2 ? -1 : 1) * (dx / 2 - 0.09) : x, y, 0.075]);
    });
  }
}

/** A cupboard: a dark body on a foot, two or more doors, and a drawer over each when it is low. +z is its front. */
export function cupboard(c: Clay, b: Block, color: string): void {
  const [w, h, d] = [b.hx * 2, b.hy * 2, b.hz * 2];
  const look: Chunk = { color, bevel: 0.03, rough: 0.006 };
  c.at([b.x, b.y - b.hy, b.z], b.turn, () => {
    c.box([0, 0.05, -0.03], [w - 0.1, 0.1, d - 0.12], { color: DARK, bevel: 0.01 });
    c.box([0, h / 2 + 0.04, 0], [w, h - 0.08, d - 0.05], { ...look, color: OAK, vary: 0.05 });
    const n = Math.max(1, Math.round(w / 0.62));
    const drawers = h < 1.2 ? 0.24 : 0;
    c.at([0, 0.11, d / 2 - 0.03], 0, () => front(c, w - 0.08, h - 0.16 - drawers, n, 1, look, 'door'));
    if (drawers) c.at([0, h - 0.05 - drawers, d / 2 - 0.03], 0, () => front(c, w - 0.08, drawers, n, 1, look));
  });
}

/** A door that somebody left open, flat against the wall beside its opening. +x runs along the wall away from the opening. */
function leaf(c: Clay, p: P3, turn: number, wide: number, high: number, color: string, number = -1): void {
  c.at(p, turn, () => {
    c.box([wide / 2, high / 2 + 0.02, 0], [wide, high, 0.06], { color, bevel: 0.02, vary: 0.06 });
    for (const s of [-1, 1]) for (const [y, h] of [[0.27, 0.32], [0.72, 0.38]]) c.box([wide / 2, y * high + 0.02, s * 0.034], [wide - 0.3, h * high, 0.025], { color, bevel: 0.012, vary: 0.16 });
    for (const s of [-1, 1]) knob(c, [wide - 0.1, high * 0.46, s * 0.07], 0.045);
    // Its number, in brass nails.
    for (let i = 0; i < number; i++) c.blob([wide / 2 + (i - (number - 1) / 2) * 0.11, high * 0.88, 0.055], [0.03, 0.03, 0.016], { color: BRASS, pattern: SMOOTH, lump: 0, fine: 6 });
  });
}

/** A picture in a frame, on a wall that faces +z. `kind` picks what is on it. */
function picture(c: Clay, p: P3, turn: number, w: number, h: number, crooked: number, kind: number): void {
  c.part(1, () => c.at(p, [0, turn, crooked], () => {
    c.box([0, 0, 0.02], [w, h, 0.05], { color: '#5a4030', bevel: 0.018 });
    c.box([0, 0, 0.035], [w - 0.12, h - 0.12, 0.04], { color: ['#4f5f62', '#6a6248', '#57504a'][kind % 3], pattern: PLASTER, bevel: 0.004, vary: 0 });
    c.part(2, () => {
      if (kind % 3 === 0) {
        // The island, and a sun that goes down behind it.
        c.sheet((u, v) => [(u - 0.5) * (w - 0.14), -h * 0.3 + v * h * (0.16 + 0.34 * Math.exp(-(((u - 0.42) * 6) ** 2))), 0.058], 12, 1, { color: '#2f3a30', pattern: SMOOTH });
        c.blob([w * 0.2, h * 0.12, 0.056], [0.05, 0.05, 0.006], { color: '#b0703a', pattern: SMOOTH, lump: 0, fine: 8 });
      } else {
        // Guests in a row. One is a good deal taller.
        for (let i = 0; i < 4; i++) {
          const [x, tall] = [(i - 1.5) * w * 0.19, i === kind % 4 ? 0.3 : 0.17];
          // Head, neck and shoulders, the rest lost in the dark of the paint.
          const [top, size, dark] = [-h * 0.44 + tall * h * 2.3, w * 0.075, tall > 0.2];
          c.sheet((u, v) => [x + (u - 0.5) * 2 * size * (v < 0.72 ? 0.95 - 0.12 * Math.sin(v * 4) : 0.95 * Math.sqrt(Math.max(0.03, 1 - ((v - 0.72) / 0.28) ** 2))), -h * 0.44 + v * (top + h * 0.44), 0.058], 6, 12, { color: dark ? '#120f0c' : '#352c27', pattern: SMOOTH });
          c.blob([x, top + size * 0.5, 0.06], [size * 0.46, size * 0.62, 0.006], { color: dark ? '#120f0c' : '#85735a', pattern: SMOOTH, lump: 0, fine: 9 });
        }
      }
    });
  }));
}

function bottle(c: Clay, p: P3, color: string, k = 1): void {
  c.lathe(p, [[0, 0], [0.05 * k, 0], [0.055 * k, 0.16 * k], [0.02 * k, 0.23 * k], [0.022 * k, 0.31 * k], [0, 0.31 * k]], 7, { color, pattern: SMOOTH });
}
function plate(c: Clay, p: P3, r = 0.16): void {
  c.lathe(p, [[0, 0], [r * 0.65, 0], [r, 0.022], [r * 0.95, 0.03], [r * 0.6, 0.01], [0, 0.01]], 12, { color: '#b3aa94', pattern: SMOOTH });
}
function candle(c: Clay, p: P3, h: number, lit = true): void {
  c.lathe(p, [[0, 0], [0.075, 0], [0.08, 0.02], [0.03, 0.025], [0.028, h], [0, h]], 7, { color: '#b9ab8c', pattern: SMOOTH });
  if (lit) c.blob([p[0], p[1] + h + 0.05, p[2]], [0.02, 0.05, 0.02], { color: '#ffb35a', pattern: GLOW, lump: 0, fine: 5 });
}

/** Skirting and a rail for pictures along an inner wall, and stripes on the paper between them. */
function papered(c: Clay, x: number, z: number, long: number, turn: number, top: number, color: string, from: number): void {
  c.part(1, () => c.at([x, 0, z], turn, () => {
    c.box([0, top, 0.02], [long, 0.09, 0.05], { color: OAK, bevel: 0.015 });
    const n = Math.max(1, Math.round(long / 0.34));
    for (let i = 0; i < n; i++) c.box([((i + 0.5) / n - 0.5) * long, (from + top) / 2, 0.002], [0.12, top - from, 0.012], { color, pattern: PLASTER, bevel: 0.002, vary: 0.05 });
  }));
}

/** The hotel: a desk nobody minds, a corridor, a table laid for five and a kitchen where the stove still burns. */
export function oldHotel(c: Clay): void {
  // --- The hall. The desk: panels to the front, a bell, the book, and a lamp somebody took along.
  c.at([0, 0.15, -2.6], 0, () => {
    const look: Chunk = { color: '#6a4530', bevel: 0.03 };
    c.box([0, 0.5, -0.02], [3.5, 0.96, 0.78], { color: '#4c3325', bevel: 0.03 });
    c.box([0, 0.06, 0], [3.66, 0.14, 0.94], { color: DARK, bevel: 0.03 });
    c.at([0, 0.16, 0.38], 0, () => front(c, 3.4, 0.74, 5, 1, look, 'door'));
    c.box([0, 1, 0], [3.8, 0.1, 1.02], { color: '#7d5438', bevel: 0.04, rough: 0.006 });
    c.box([0, 0.9, 0.42], [3.7, 0.07, 0.1], { color: OAK, bevel: 0.03 });
    c.part(2, () => {
      c.lathe([0.95, 1.05, 0.2], [[0, 0], [0.11, 0], [0.11, 0.025], [0.085, 0.03], [0.075, 0.075], [0.03, 0.1], [0.012, 0.13], [0, 0.13]], 12, { color: BRASS, pattern: SMOOTH });
      // The book lies open where the last name was written, and the pen has rolled away.
      for (const s of [-1, 1]) c.box([-0.35 + s * 0.17, 1.075, 0.08], [0.33, 0.035, 0.46], { color: PAPER, pattern: PLASTER, bevel: 0.01, turn: [0, 0, s * 0.05] });
      c.box([-0.35, 1.057, 0.08], [0.74, 0.02, 0.52], { color: '#5a2f2a', pattern: PLASTER, bevel: 0.008 });
      for (let i = 0; i < 5; i++) c.box([-0.52, 1.096, -0.08 + i * 0.07], [0.22 - (i % 3) * 0.04, 0.004, 0.014], { color: '#3b322c', pattern: SMOOTH, bevel: 0.001 });
      c.beam([0.2, 1.065, 0.3], [0.42, 1.065, 0.18], 0.018, 0.018, { color: DARK });
      candle(c, [-1.45, 1.05, 0.1], 0.13, false);
    });
  });
  // Behind it a hole for every room. All the keys are home but one.
  c.at([1.1, 0.15, -4.22], 0, () => {
    c.box([0, 1.05, -0.114], [2.6, 2.1, 0.06], { color: '#33261c', bevel: 0.01 });
    for (const x of [-1.27, 1.27]) c.box([x, 1.05, 0], [0.08, 2.1, 0.3], { color: '#5e4030', bevel: 0.02 });
    c.box([0, 2.12, 0.01], [2.8, 0.12, 0.38], { color: '#6a4530', bevel: 0.035 });
    c.box([0, 0.4, 0], [2.5, 0.78, 0.28], { color: '#4c3325', bevel: 0.02 });
    for (let j = 0; j < 4; j++) c.box([0, 0.82 + j * 0.31, 0], [2.5, 0.035, 0.28], { color: '#5e4030', bevel: 0.01 });
    c.part(1, () => { for (let i = 1; i < 7; i++) c.box([-1.25 + i * 0.357, 1.44, 0], [0.03, 1.24, 0.26], { color: '#5e4030', bevel: 0.008 }); });
    c.part(2, () => {
      for (let j = 0; j < 4; j++) for (let i = 0; i < 7; i++) {
        const [x, y] = [-1.25 + (i + 0.5) * 0.357, 0.84 + j * 0.31];
        if ((i * 3 + j * 5) % 7 < 2) c.box([x, y + 0.08, 0.02], [0.2, 0.13, 0.02], { color: PAPER, pattern: PLASTER, bevel: 0.004, turn: [0.1, 0.1 * (i - 3), 0.25] });
        c.blob([x, y + 0.27, 0.14], [0.014, 0.014, 0.03], { color: METAL, pattern: SMOOTH, lump: 0, fine: 5 });
        if (i === 4 && j === 2) continue;
        c.lathe([x, y + 0.08, 0.15], [[0, 0], [0.028, 0.02], [0.022, 0.1], [0.008, 0.13], [0.008, 0.19]], 6, { color: BRASS, pattern: SMOOTH });
      }
    });
  });

  // The clock stopped at the hour the first guest was missed. Beside it everybody who ever stayed, and the owner.
  c.at([-3.87, 0.15, -0.5], Math.PI / 2, () => {
    const look: Chunk = { color: '#59392a', bevel: 0.03, rough: 0.005 };
    c.box([0, 0.2, 0], [0.62, 0.4, 0.36], look);
    c.box([0, 0.95, -0.02], [0.46, 1.12, 0.29], look);
    c.box([0, 0.95, 0.13], [0.3, 0.92, 0.012], { color: '#120e0b', pattern: SMOOTH, bevel: 0.003 });
    c.box([0, 1.78, 0], [0.58, 0.6, 0.35], look);
    c.box([0, 2.11, 0], [0.68, 0.09, 0.42], { ...look, color: '#6a4530' });
    c.at([0, 1.79, 0.18], [Math.PI / 2, 0, 0], () => c.lathe([0, 0, 0], [[0, 0.01], [0.2, 0.01], [0.21, 0.025], [0.235, 0.02], [0.24, 0]], 20, { color: '#a99d80', pattern: SMOOTH }));
    c.part(2, () => {
      c.beam([0, 1.79, 0.2], [0.05, 1.92, 0.2], 0.018, 0.01, { color: '#17120e', pattern: SMOOTH });
      c.beam([0, 1.79, 0.2], [-0.09, 1.72, 0.2], 0.022, 0.01, { color: '#17120e', pattern: SMOOTH });
      c.beam([0.05, 1.36, 0.145], [0.09, 0.75, 0.145], 0.012, 0.012, { color: BRASS, pattern: SMOOTH });
      c.at([0.09, 0.72, 0.15], [Math.PI / 2, 0, 0], () => c.lathe([0, 0, 0], [[0, 0.02], [0.07, 0.015], [0.08, 0]], 12, { color: BRASS, pattern: SMOOTH }));
    });
  });
  picture(c, [-4.05, 1.95, 1.35], Math.PI / 2, 1.5, 1.15, 0.03, 1);
  picture(c, [-4.05, 2.1, -1.75], Math.PI / 2, 0.6, 0.78, -0.05, 2);
  picture(c, [-4.05, 1.65, -2.6], Math.PI / 2, 0.75, 0.55, 0.12, 0);

  // --- The corridor: old paper, a runner, doors that stand open, and pictures nobody straightened.
  const stripe = '#694a42';
  for (const [z, long] of [[-0.95, 5.1], [5.22, 2.9]]) papered(c, -4.34, z, long, -Math.PI / 2, 2.62, stripe, 1.08);
  for (const [z, long] of [[-5.05, 3.4], [0.1, 2.3], [5.2, 3.2]]) papered(c, -6.66, z, long, Math.PI / 2, 2.62, stripe, 1.08);
  c.part(1, () => {
    c.sheet((u, v) => [-5.5 + (u - 0.5) * 1.25 + 0.03 * Math.sin(v * 23), 0.166 + 0.012 * Math.sin(v * 31 + u * 2) ** 2, -6.4 + v * 11.6], 4, 36, { color: '#6e2c28', pattern: CANVAS, light: (u) => (Math.abs(u - 0.5) > 0.45 ? 0.6 : 1) });
    for (const s of [-1, 1]) c.sheet((u, v) => [-5.5 + s * 0.5 + (u - 0.5) * 0.05 + 0.03 * Math.sin(v * 23), 0.182, -6.4 + v * 11.6], 1, 36, { color: '#a08650', pattern: CANVAS });
  });
  leaf(c, [-6.99, 0.15, -3.42], Math.PI / 2, 1.9, 2.5, '#5e4334', 2);
  picture(c, [-4.35, 1.75, -0.4], -Math.PI / 2, 0.62, 0.8, 0.05, 1);
  picture(c, [-4.35, 1.72, -2.3], -Math.PI / 2, 0.8, 0.6, -0.16, 0);
  picture(c, [-6.65, 1.75, 0.15], Math.PI / 2, 0.62, 0.8, -0.03, 2);
  picture(c, [-6.65, 1.7, 4.7], Math.PI / 2, 0.8, 0.6, 0.02, 0);

  // --- The back room: a table laid for five.
  c.at([-10, 0.95, -3.6], 0, () => {
    c.part(1, () => c.sheet((u, v) => { const [x, z] = [(u - 0.5) * 1.36, (v - 0.5) * 2.5]; const off = Math.max(0, Math.abs(x) - 0.62); return [Math.sign(x) * Math.min(Math.abs(x), 0.645), 0.012 - off * 3.2 - (off ? 0.05 * Math.sin(z * 7) : 0), z]; }, 16, 14, { color: '#9a917c', pattern: CANVAS }));
    c.part(2, () => {
      for (const [x, z] of [[0.38, -0.9], [0.38, 0.9], [0, 1.28], [0, -1.28], [0.38, 0.1]]) {
        plate(c, [x, 0.02, z]);
        c.lathe([x - 0.2, 0.02, z + 0.2], [[0, 0], [0.04, 0], [0.012, 0.02], [0.012, 0.08], [0.045, 0.13], [0.04, 0.19], [0.03, 0.12], [0, 0.1]], 8, { color: '#76827e', pattern: SMOOTH });
      }
      bottle(c, [-0.3, 0.02, 0.5], '#3d4f3a', 1.1);
      c.at([-0.25, 0.07, -0.7], [0, 0.6, Math.PI / 2], () => bottle(c, [0, 0, 0], '#5b2f28', 1.1));
      // What was under the cover, and is nearly gone.
      c.lathe([-0.12, 0.02, 0], [[0, 0], [0.22, 0], [0.34, 0.03], [0.3, 0.045], [0, 0.02]], 14, { color: '#7d8178', pattern: SMOOTH });
      for (let i = 0; i < 5; i++) c.box([-0.2 + i * 0.045, 0.08, 0.01], [0.018, 0.02, 0.2 - i * 0.026], { color: '#c9bfa6', pattern: SMOOTH, bevel: 0.005 });
    });
  });
  picture(c, [-6.95, 1.8, -5.2], -Math.PI / 2, 1, 0.75, 0.09, 2);

  // --- The front room: a curtain half off its rail, a cup by the bed, a shirt laid out.
  c.part(1, () => {
    c.beam([-10.82, 2.68, 2.6], [-10.82, 2.68, 4.6], 0.05, 0.05, { color: BRASS, pattern: SMOOTH });
    c.sheet((u, v) => [-10.77 + 0.06 * Math.sin(u * 22) * (0.4 + v * 0.6), 2.66 - v * 2.2 - u * 0.18, 4.05 + u * 0.55], 14, 5, { color: '#5d4a3f', pattern: CANVAS });
    c.sheet((u, v) => [-10.77 + 0.05 * Math.sin(u * 18), 2.66 - v * 2.25, 2.62 + u * (0.42 - 0.1 * v)], 10, 4, { color: '#5d4a3f', pattern: CANVAS });
  });
  c.part(2, () => {
    c.lathe([-8.75, 0.82, 0.95], [[0, 0], [0.05, 0], [0.06, 0.09], [0.05, 0.09], [0.045, 0.02], [0, 0.02]], 8, { color: '#a39c88', pattern: SMOOTH });
    candle(c, [-8.62, 0.82, 1.05], 0.08, false);
  });
  picture(c, [-9.85, 2, 0.55], 0, 0.95, 0.7, -0.05, 0);

  // --- Kitchen: the block, pans over it, and a stove that is still warm.
  c.at([7.3, 0.15, 1], 0, () => {
    c.box([0, 0.46, 0], [1.06, 0.9, 2.26], { color: '#55606b', pattern: PLASTER, bevel: 0.02 });
    for (const s of [-1, 1]) c.at([s * 0.53, 0.06, 0], (s * Math.PI) / 2, () => front(c, 2.2, 0.8, 4, 2, { color: '#5f6a66', pattern: PLASTER }));
    c.box([0, 0.93, 0], [1.3, 0.09, 2.5], { color: '#8a6b48', bevel: 0.03, rough: 0.006 });
    c.part(2, () => {
      c.box([0.15, 1, 0.55], [0.5, 0.04, 0.36], { color: '#6e4d34', bevel: 0.01, turn: [0, 0.3, 0] });
      c.box([0.15, 1.028, 0.6], [0.06, 0.012, 0.3], { color: '#8d9392', pattern: SMOOTH, bevel: 0.004, turn: [0, 0.9, 0] });
      c.lathe([-0.2, 0.98, -0.5], [[0, 0], [0.12, 0], [0.24, 0.1], [0.22, 0.1], [0.11, 0.02], [0, 0.02]], 12, { color: '#7a5a42', pattern: SMOOTH });
    });
    for (const s of [-1, 1]) c.beam([0, 2.55, s * 1], [0, 3.35, s * 1], 0.03, 0.03, { color: METAL, pattern: IRON });
    c.beam([0, 2.55, -1.15], [0, 2.55, 1.15], 0.05, 0.05, { color: METAL, pattern: IRON });
    c.part(1, () => { for (const [z, r] of [[-0.85, 0.15], [-0.4, 0.2], [0.35, 0.12], [0.8, 0.17]]) {
      c.beam([0, 2.54, z], [0, 2.3, z], 0.022, 0.022, { color: METAL, pattern: IRON });
      c.at([0, 2.3 - r, z], [0, 0.3, Math.PI / 2], () => c.lathe([0, 0, 0], [[0, 0], [r * 0.85, 0], [r, 0.07], [r * 0.93, 0.07], [r * 0.8, 0.02], [0, 0.02]], 12, { color: z > 0 ? '#7a4f33' : '#4d5150', pattern: SMOOTH }));
    } });
  });
  c.at([10.35, 0.15, -1.3], -Math.PI / 2, () => {
    c.box([0, 0.55, 0], [1.46, 0.98, 0.9], { color: '#2f2d2c', pattern: SMOOTH, bevel: 0.05 });
    c.box([0, 1.04, 0], [1.56, 0.08, 1], { color: '#3a3836', pattern: SMOOTH, bevel: 0.03 });
    for (const x of [-0.6, 0.6]) for (const z of [-0.35, 0.35]) c.box([x, 0.05, z], [0.09, 0.12, 0.09], { color: '#2f2d2c', pattern: SMOOTH });
    // Coals behind the bars of the door.
    c.box([-0.32, 0.45, 0.455], [0.52, 0.36, 0.02], { color: '#ff5a1e', pattern: GLOW, vary: 0, bevel: 0.004 });
    for (let i = 0; i < 6; i++) c.box([-0.54 + i * 0.088, 0.45, 0.475], [0.035, 0.42, 0.03], { color: '#232120', pattern: SMOOTH, bevel: 0.008 });
    for (const y of [0.24, 0.66]) c.box([-0.32, y, 0.47], [0.64, 0.06, 0.04], { color: '#232120', pattern: SMOOTH, bevel: 0.01 });
    c.box([0.38, 0.45, 0.46], [0.5, 0.5, 0.04], { color: '#383533', pattern: SMOOTH, bevel: 0.015 });
    c.box([0.38, 0.6, 0.5], [0.3, 0.03, 0.03], { color: BRASS, pattern: SMOOTH, bevel: 0.01 });
    c.part(1, () => c.lathe([-0.35, 1.08, 0.02], [[0, 0], [0.23, 0], [0.25, 0.04], [0.25, 0.26], [0.27, 0.28], [0.24, 0.29], [0.08, 0.34], [0, 0.35]], 14, { color: '#5a5f5c', pattern: SMOOTH }));
    c.tube([[0.45, 1.05, -0.2], [0.45, 2.9, -0.2], [0.45, 3.1, -0.42]], 0.12, { color: METAL, pattern: IRON, sides: 8, steps: 5 });
  });

  // --- Scullery: a stone sink, and hooks along the beam.
  c.at([8.9, 0.15, -6.4], 0, () => {
    for (const x of [-1.1, 0, 1.1]) c.box([x, 0.33, 0], [0.3, 0.66, 0.64], { color: '#6f756f', pattern: PLASTER, bevel: 0.04 });
    c.box([0, 0.72, -0.33], [2.6, 0.36, 0.09], { color: '#7f857d', pattern: PLASTER, bevel: 0.03 });
    c.box([0, 0.72, 0.33], [2.6, 0.36, 0.09], { color: '#7f857d', pattern: PLASTER, bevel: 0.03 });
    for (const x of [-1.25, 0, 1.25]) c.box([x, 0.72, 0], [0.1, 0.36, 0.7], { color: '#7f857d', pattern: PLASTER, bevel: 0.03 });
    c.box([0, 0.6, 0], [2.5, 0.08, 0.62], { color: '#4d5450', pattern: PLASTER, bevel: 0.01 });
    c.part(2, () => {
      c.box([0.62, 0.74, 0], [1.13, 0.01, 0.58], { color: '#2b1a18', pattern: SMOOTH, bevel: 0.002 });
      c.tube([[0, 1.2, -0.36], [0, 1.24, -0.15], [0, 1.12, -0.05]], 0.03, { color: '#7d6a45', pattern: SMOOTH, sides: 6 });
    });
  });
  c.part(1, () => {
    c.beam([4.22, 3.05, -4.9], [10.9, 3.05, -4.9], 0.06, 0.06, { color: METAL, pattern: IRON });
    for (let i = 0; i < 6; i++) { const x = 5.8 + i * 0.85; c.tube([[x, 3.05, -4.9], [x, 2.85, -4.9], [x + 0.05, 2.76, -4.9], [x + 0.09, 2.82, -4.9]], 0.014, { color: METAL, pattern: IRON, sides: 5, steps: 6 }); }
  });
}

/** The hospital: files, a curtain that is drawn, a table under one lamp, and drawers for people. */
export function hospitalRooms(c: Clay): void {
  const [pale, mint, steel] = ['#7f928c', '#527a76', '#6f7b78'];
  const clean: Chunk = { color: pale, pattern: PLASTER, bevel: 0.02, vary: 0.05 };
  // --- The counter: panels, a sliding pane somebody broke, a bell and the last list.
  c.at([-7.4, 0.15, 3.1], 0, () => {
    c.box([0, 0.5, 0], [3.1, 0.96, 0.66], { ...clean, color: '#5f7570' });
    c.box([0, 0.06, 0], [3.2, 0.13, 0.75], { color: '#39443f', pattern: PLASTER, bevel: 0.02 });
    c.at([0, 0.16, 0.33], 0, () => front(c, 3, 0.74, 4, 1, { ...clean, color: '#6b827c' }, 'door'));
    c.box([0, 1, 0], [3.34, 0.09, 0.86], { color: '#8d978c', pattern: PLASTER, bevel: 0.035 });
    c.part(2, () => {
      c.box([0.7, 1.07, 0.1], [0.32, 0.03, 0.44], { color: '#5a4030', bevel: 0.01, turn: [0, 0.25, 0] });
      c.box([0.7, 1.09, 0.1], [0.27, 0.012, 0.38], { color: PAPER, pattern: PLASTER, bevel: 0.003, turn: [0, 0.25, 0] });
      c.lathe([-0.9, 1.045, 0.15], [[0, 0], [0.09, 0], [0.09, 0.02], [0.06, 0.06], [0.012, 0.1], [0, 0.1]], 10, { color: BRASS, pattern: SMOOTH });
      // The lamp of whoever had the night shift.
      c.lathe([0, 1.045, -0.05], [[0, 0], [0.12, 0], [0.12, 0.03], [0.025, 0.05], [0.02, 0.34], [0, 0.34]], 10, { color: METAL, pattern: SMOOTH });
    });
  });
  // Files that were pulled out, on top and on the floor.
  c.part(2, () => {
    for (let i = 0; i < 9; i++) c.box([-8.5 + i * 0.13 + c.rand(-0.02, 0.02), 2.02, 0.8], [0.09, 0.3, 0.26], { color: c.pick(['#7a6a4c', '#5f6f68', '#7a4b40']), pattern: PLASTER, bevel: 0.008, turn: [0, 0, i > 6 ? -0.35 : c.rand(-0.04, 0.04)] });
    for (let i = 0; i < 12; i++) c.box([-6 + c.rand(-0.6, 1.9), 0.16 + i * 0.0015, 1.7 + c.rand(-0.6, 1.4)], [0.2, 0.004, 0.28], { color: PAPER, pattern: PLASTER, bevel: 0.001, turn: [0, c.rand(0, 3), 0], vary: 0.2 });
  });

  // --- The ward: rails with curtains. The first two hang open, the third is drawn.
  const rail = (x: number, z0: number, z1: number) => c.beam([x, 2.52, z0], [x, 2.52, z1], 0.035, 0.035, { color: steel, pattern: SMOOTH });
  const cloth = (from: P3, to: P3, low: number, folds: number, deep: number) => c.part(1, () => c.sheet((u, v) => {
    const k = Math.sin(u * folds * Math.PI * 2) * deep * (0.5 + 0.5 * v);
    const [dx, dz] = [to[0] - from[0], to[2] - from[2]];
    const l = Math.hypot(dx, dz) || 1;
    return [from[0] + dx * u - (dz / l) * k, 2.5 - v * (2.5 - low) + 0.02 * Math.sin(u * 9), from[2] + dz * u + (dx / l) * k];
  }, folds * 6, 3, { color: mint, pattern: CANVAS, light: (u) => 0.88 + 0.16 * Math.sin(u * folds * Math.PI * 2 + 0.8) }));
  for (const x of [-6.7, -3.6]) { rail(x, -5.85, -3.2); cloth([x, 0, -5.8], [x, 0, -5.15], 0.5, 4, 0.07); }
  rail(-0.85, -5.85, -3.25);
  cloth([-0.85, 0, -5.8], [-0.85, 0, -3.28], 0.35, 11, 0.045);
  c.beam([-3.6, 2.52, -3.25], [-0.85, 2.52, -3.25], 0.035, 0.035, { color: steel, pattern: SMOOTH });
  cloth([-1.7, 0, -3.25], [-0.83, 0, -3.25], 0.35, 4, 0.045);
  // A stand with a bottle, and a chart at the foot of each bed.
  c.part(1, () => {
    for (const x of [-7.2, -4.2]) {
      c.beam([x, 0.2, -5.4], [x, 2, -5.4], 0.03, 0.03, { color: steel, pattern: SMOOTH });
      for (const a of [0, 2.1, 4.2]) c.beam([x, 0.24, -5.4], [x + Math.cos(a) * 0.24, 0.17, -5.4 + Math.sin(a) * 0.24], 0.03, 0.03, { color: steel, pattern: SMOOTH });
      c.lathe([x + 0.09, 1.66, -5.4], [[0, 0], [0.02, 0], [0.055, 0.06], [0.055, 0.24], [0, 0.27]], 8, { color: '#7d8f86', pattern: SMOOTH });
    }
    for (const x of [-8.2, -5.2]) c.box([x, 0.72, -3.4], [0.26, 0.34, 0.03], { color: PAPER, pattern: PLASTER, bevel: 0.006, turn: [-0.12, 0, 0] });
  });

  // --- The theatre: a table on one leg, straps that are torn, and the big lamp over it.
  c.at([7.5, 0.15, 0.7], 0, () => {
    c.box([0, 0.1, 0], [1.3, 0.2, 0.7], { color: '#4b5452', pattern: SMOOTH, bevel: 0.05 });
    c.box([0, 0.42, 0], [0.5, 0.5, 0.42], { color: steel, pattern: SMOOTH, bevel: 0.05 });
    for (const [x, w] of [[-0.86, 0.6], [0, 1.08], [0.86, 0.6]]) c.box([x, 0.77, 0], [w, 0.16, 1.04], { color: '#7f8b85', pattern: PLASTER, bevel: 0.055, soft: true, vary: 0.03 });
    for (const x of [-0.55, 0.4]) c.part(2, () => {
      c.box([x, 0.86, 0], [0.12, 0.02, 1.06], { color: '#4a342a', bevel: 0.006 });
      c.sheet((u, v) => [x + (u - 0.5) * 0.12, 0.86 - v * 0.5, 0.54 + 0.03 * Math.sin(v * 5)], 1, 5, { color: '#4a342a', pattern: CANVAS });
    });
    c.beam([0, 2.85, 0], [0, 3.35, 0], 0.07, 0.07, { color: steel, pattern: SMOOTH });
    c.lathe([0, 2.4, 0], [[0.5, 0], [0.55, 0.03], [0.5, 0.16], [0.26, 0.36], [0.08, 0.46], [0, 0.46]], 18, { color: '#66736e', pattern: SMOOTH });
    c.lathe([0, 2.43, 0], [[0.44, 0], [0.4, 0.1], [0, 0.12]], 18, { color: '#ffcf8a', pattern: GLOW, light: (_u, v) => 0.45 + 0.6 * v });
  });
  // A tray beside it, everything in its place but one.
  c.part(2, () => c.at([5.9, 0.15, 0.1], 0.2, () => {
    c.beam([0, 0, 0], [0, 0.85, 0], 0.05, 0.05, { color: steel, pattern: SMOOTH });
    for (const a of [0, 1.57, 3.14, 4.71]) c.beam([0, 0.06, 0], [Math.cos(a) * 0.26, 0.02, Math.sin(a) * 0.26], 0.035, 0.035, { color: steel, pattern: SMOOTH });
    c.box([0, 0.87, 0], [0.62, 0.03, 0.42], { color: '#808c86', pattern: SMOOTH, bevel: 0.012 });
    for (let i = 0; i < 6; i++) if (i !== 3) c.box([-0.23 + i * 0.09, 0.895, 0], [0.018, 0.015, 0.24 + (i % 2) * 0.06], { color: '#a3aaa4', pattern: SMOOTH, bevel: 0.004 });
  }));

  // --- The cold store: six drawers. Somebody lay in the open one, and is up again.
  c.at([8.75, 0.15, -4.15], -Math.PI / 2, () => {
    c.box([0, 0.975, 0], [2.88, 1.94, 1.16], { color: '#5f6b67', pattern: SMOOTH, bevel: 0.03 });
    c.box([0, 1.98, 0], [3, 0.1, 1.26], { color: '#525d59', pattern: SMOOTH, bevel: 0.03 });
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
      const [x, y] = [(i - 1) * 0.94, 0.52 + j * 0.86];
      if (i === 1 && j === 0) continue;
      c.box([x, y, 0.6], [0.84, 0.76, 0.05], { color: '#7f8b86', pattern: SMOOTH, bevel: 0.02, vary: 0.05 });
      c.part(1, () => { c.box([x, y + 0.02, 0.65], [0.3, 0.05, 0.05], { color: '#3f4643', pattern: SMOOTH, bevel: 0.015 }); c.box([x, y + 0.25, 0.63], [0.24, 0.13, 0.012], { color: PAPER, pattern: PLASTER, bevel: 0.003 }); });
    }
    c.box([0, 0.52, 0.585], [0.84, 0.76, 0.02], { color: '#0b0d0d', pattern: SMOOTH, bevel: 0.002, vary: 0 });
    c.at([0, 0, 0.6], 0, () => {
      c.box([0, 0.72, 0.46], [0.74, 0.05, 0.92], { color: '#8b9691', pattern: SMOOTH, bevel: 0.015 });
      for (const s of [-1, 1]) c.box([s * 0.37, 0.78, 0.46], [0.03, 0.12, 0.92], { color: '#6f7a75', pattern: SMOOTH, bevel: 0.008 });
      c.box([0, 0.62, 0.95], [0.84, 0.6, 0.05], { color: '#7f8b86', pattern: SMOOTH, bevel: 0.02 });
      // The sheet slid off over the side.
      c.part(1, () => c.sheet((u, v) => { const x = 0.3 - v * 1.05; const over = Math.max(0, -0.38 - x); return [Math.max(x, -0.41) - 0.02 * Math.sin(u * 14) * (over ? 1 : 0), 0.775 + 0.025 * Math.sin(u * 9 + v * 7) + (x > -0.38 && x < -0.3 ? 0.07 : 0) - over * 1.3, 0.1 + u * 0.72]; }, 14, 12, { color: '#9aa39b', pattern: CANVAS }));
    });
  });
}

/** The hospital's upper floor: a ward that was locked, and two places where the floor is gone. */
export function closedWard(c: Clay): void {
  const [mint, steel, broken] = ['#527a76', '#6f7b78', '#80584a'];
  const up = 3.85;
  // The floor: boards as below, round the stairs and the hole. Flat ones, dark at the joints: two triangles for each strip.
  const [x0, x1, z0, z1] = [-9.5, 2, -5.98, 5.98];
  const holes = [[-7.1, -2.1, -1.46, 0.16], [-6.4, -4, -5.5, -3.4]];
  const lines = [z0, -5.5, -3.4, -1.46, 0.16, z1];
  // Its own luck, so that nothing else on the island changes place.
  let n = 0;
  const luck = (lo: number, hi: number) => { const v = Math.sin(++n * 127.1) * 43758.5; return lo + (v - Math.floor(v)) * (hi - lo); };
  c.part(2, () => {
    for (let k = 0; k + 1 < lines.length; k++) {
      const [far, near] = [lines[k], lines[k + 1]];
      const rows = Math.max(1, Math.round((near - far) / 0.42));
      const gap = holes.find((h) => h[2] < (far + near) / 2 && h[3] > (far + near) / 2);
      for (let i = 0; i < rows; i++) for (const [from, to] of gap ? [[x0, gap[0]], [gap[1], x1]] : [[x0, x1]]) {
        const cut = to - from > 6 ? from + (to - from) * luck(0.25, 0.75) : to;
        for (const [l, r] of [[from, cut], [cut, to]]) if (r - l > 0.05) {
          const [a, deep] = [far + ((near - far) * i) / rows, (near - far) / rows];
          const [slide, plank, tone] = [luck(0, 9), Math.floor(luck(0, 5)), luck(0.85, 1.15)];
          const at = (v: number) => (v < 0.2 ? 0 : v < 0.5 ? 0.05 : v < 0.8 ? 0.95 : 1);
          c.sheet((u, v) => [l + u * (r - l), up + 0.006, a + at(v) * deep], 1, 3, { color: '#7b7a6d', pattern: PLANKS, flip: true, light: (_u, v) => (v < 0.2 || v > 0.8 ? 0.35 : tone), rest: (u, v) => [slide + u * (r - l), (plank + 0.5 + (at(v) - 0.5) * 0.9) * PLANK, plank] });
        }
      }
    }
  });
  // Iron round the stairs, worn where hands held on.
  const iron: Chunk = { color: steel, pattern: IRON };
  const rail = (a: P3, b: P3, n: number) => {
    for (const y of [0.9, 0.5]) c.beam([a[0], up + y, a[2]], [b[0], up + y, b[2]], 0.055, 0.055, iron);
    for (let i = 0; i <= n; i++) { const [x, z] = [a[0] + ((b[0] - a[0]) * i) / n, a[2] + ((b[2] - a[2]) * i) / n]; c.beam([x, up - 0.05, z], [x, up + 0.9, z], 0.05, 0.05, iron); }
  };
  rail([-7.1, 0, 0.25], [-2.04, 0, 0.25], 5);
  rail([-2.04, 0, 0.25], [-2.04, 0, -1.46], 2);
  // Where the floor fell in: a torn edge, bent iron, and the pieces on the ward below.
  c.part(1, () => {
    const [x0, x1, z0, z1] = [-6.4, -4, -5.5, -3.4];
    for (let i = 0; i < 26; i++) {
      const k = c.rand();
      const [x, z] = i % 4 === 0 ? [x0, z0 + k * (z1 - z0)] : i % 4 === 1 ? [x1, z0 + k * (z1 - z0)] : i % 4 === 2 ? [x0 + k * (x1 - x0), z0] : [x0 + k * (x1 - x0), z1];
      c.box([x, up - c.rand(0.12, 0.3), z], [c.rand(0.2, 0.42), c.rand(0.14, 0.26), c.rand(0.2, 0.42)], { color: i % 3 ? '#7d8a84' : broken, pattern: PLASTER, bevel: 0.05, turn: [c.rand(-0.4, 0.4), c.rand(0, 3), c.rand(-0.4, 0.4)] });
    }
    for (let i = 0; i < 7; i++) {
      const s = i % 2 ? 1 : -1;
      const [x, z] = [s > 0 ? x1 : x0, z0 + 0.25 + i * 0.27];
      c.tube([[x + s * 0.1, up - 0.18, z], [x - s * 0.25, up - 0.2, z], [x - s * c.rand(0.35, 0.5), up - c.rand(0.45, 0.8), z + c.rand(-0.1, 0.1)]], 0.022, { color: '#5a3a2c', pattern: IRON, sides: 5, steps: 5 });
    }
    for (let i = 0; i < 16; i++) c.box([-5.2 + c.rand(-1, 1), 0.19, -4.5 + c.rand(-0.9, 0.9)], [c.rand(0.15, 0.45), 0.12, c.rand(0.15, 0.4)], { color: i % 3 ? '#7d8a84' : broken, pattern: PLASTER, bevel: 0.04, turn: [c.rand(-0.15, 0.15), c.rand(0, 3), c.rand(-0.15, 0.15)] });
  });
  // One curtain left on its rail, and the straps.
  c.beam([-0.45, up + 2.5, -5.85], [-0.45, up + 2.5, -3.2], 0.035, 0.035, { color: steel, pattern: SMOOTH });
  c.part(1, () => c.sheet((u, v) => [-0.45 + 0.05 * Math.sin(u * 44) * (0.5 + 0.5 * v), up + 2.48 - v * (1.95 - 0.5 * u * u) + 0.02 * Math.sin(u * 9), -5.8 + u * 1.5], 36, 3, { color: mint, pattern: CANVAS, light: (u) => 0.88 + 0.16 * Math.sin(u * 44 + 0.8) }));
  c.part(2, () => {
    // Somebody counted the nights on the wall between the beds.
    for (let k = 0; k < 9; k++) for (let i = 0; i < 5; i++) c.box([-6.1 + (k % 5) * 0.42 + (i < 4 ? i * 0.07 : 0.1), up + 1.75 - Math.floor(k / 5) * 0.36, 2.56], [0.018, i < 4 ? 0.22 : 0.34, 0.006], { color: '#39443f', pattern: PLASTER, bevel: 0.001, turn: [0, 0, i < 4 ? c.rand(-0.08, 0.08) : 1.15] });
    for (let i = 0; i < 12; i++) c.box([-2 + c.rand(-1.8, 3), up + 0.012 + i * 0.0015, 1.6 + c.rand(-0.8, 3.4)], [0.2, 0.004, 0.28], { color: PAPER, pattern: PLASTER, bevel: 0.001, turn: [0, c.rand(0, 3), 0], vary: 0.2 });
  });
}

/** Up in the tall house of the village: a net that dries, a chest, and the hole everybody forgets once. */
export function loftRoom(c: Clay): void {
  const up = 3.54;
  const wood: Chunk = { color: '#7a5b3f', bevel: 0.02, vary: 0.15 };
  // The broken boards round the hole, and what fell.
  c.part(1, () => {
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
      const l = c.rand(0.12, 0.42);
      c.box([3 + s * (1.1 - l / 2 + 0.05), up - 0.07 - (i % 3 === 0 ? 0.07 : 0), -0.33 + i * 0.35], [l, 0.09, 0.26], { ...wood, turn: [0, c.rand(-0.05, 0.05), i % 3 === 0 ? s * 0.4 : 0] });
    }
    for (let i = 0; i < 7; i++) c.box([3 + c.rand(-0.7, 0.7), 0.2 + i * 0.012, 0.5 + c.rand(-0.7, 0.7)], [c.rand(0.5, 1), 0.06, 0.2], { ...wood, turn: [0, c.rand(0, 3), c.rand(-0.06, 0.06)] });
  });
  // The rail of the stairs.
  for (let i = 0; i < 7; i++) c.beam([-2.55 + i * 0.83, up, -1.14], [-2.55 + i * 0.83, up + 0.9, -1.14], 0.07, 0.07, wood);
  c.part(1, () => {
    // A net under the ceiling, with floats, and a coil of rope.
    c.net((u, v) => [-4.2 + u * 3.6, up + 2.8 - 0.3 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI), -0.7 + v * 2.2], 12, 8, 0.025);
    for (const [x, z] of [[-3.2, 0], [-2.4, 0.9], [-1.7, 0.2]]) c.blob([x, up + 2.62, z], [0.1, 0.1, 0.1], { color: '#a5523f', pattern: SMOOTH, lump: 0 });
    for (let i = 0; i < 3; i++) c.tube(Array.from({ length: 9 }, (_, k) => [1 + Math.cos(k * 0.785) * (0.3 - i * 0.03), up + 0.05 + i * 0.075, 3 + Math.sin(k * 0.785) * (0.3 - i * 0.03)] as P3), 0.04, { color: '#b5a684', pattern: PLANKS, sides: 6, steps: 16 });
  });
}

/** The chapel: an altar with six candles, two of them lit, and behind it the room where the robes hang. One is missing. */
export function chapelRooms(c: Clay): void {
  const wood: Chunk = { color: '#6a4a34', bevel: 0.025, rough: 0.006 };
  c.at([0, 0.45, -2.15], 0, () => {
    c.box([0, 0.07, 0], [2.3, 0.15, 0.98], { color: '#6d645b', pattern: PLASTER, bevel: 0.04 });
    c.box([0, 0.42, 0], [2.06, 0.62, 0.76], { ...wood, color: DARK });
    c.at([0, 0.13, 0.36], 0, () => front(c, 2.02, 0.58, 3, 1, wood, 'door'));
    c.box([0, 0.75, 0], [2.36, 0.1, 1.02], { color: '#7d7468', pattern: PLASTER, bevel: 0.04 });
    // A cloth over the middle that ends in a stain.
    c.part(1, () => c.sheet((u, v) => { const z = v * 1.15; const over = Math.max(0, z - 0.52); return [(u - 0.5) * 1.05, 0.808 - over * (0.98 + 0.05 * Math.sin(u * 17)), Math.min(z, 0.52) + 0.012 * Math.sin(u * 15) * (over ? 1 : 0)]; }, 14, 12, { color: '#6b2623', pattern: CANVAS, light: (u, v) => (Math.abs(u - 0.5) > 0.44 ? 1.5 : 1) * (v > 0.94 ? 1.4 : 1) }));
    c.part(2, () => [-1, -0.8, -0.6, 0.6, 0.8, 1].forEach((x, i) => candle(c, [x, 0.8, 0.12 + (i % 2) * 0.13], 0.1 + ((i * 5) % 4) * 0.05, i === 1 || i === 4)));
  });
  // Pews: carved ends, and a book on one seat.
  for (let i = 0; i < 3; i++) for (const k of [-1, 1]) if (i !== 1 || k < 0) c.at([k * 2.4, 0.15, 4.4 - i * 2], 0, () => {
    for (const s of [-1, 1]) {
      c.box([s * 1.37, 0.42, 0.02], [0.09, 0.84, 0.6], { ...wood, color: '#59402f' });
      c.box([s * 1.37, 0.98, 0.2], [0.09, 0.34, 0.24], { ...wood, color: '#59402f' });
      c.blob([s * 1.37, 1.18, 0.2], [0.06, 0.08, 0.08], { color: '#59402f', pattern: SMOOTH, lump: 0, fine: 7 });
    }
    if (i === k + 1) c.part(2, () => c.box([0.4, 0.48, 0], [0.2, 0.05, 0.27], { color: '#4a2a26', pattern: PLASTER, bevel: 0.01, turn: [0, 0.5, 0] }));
  });

  for (const [x, y, z, up] of [[0, 2.6, -1.1, 3.95], [-2.75, 1.75, -6.1, 3]]) { c.rope([x, up, z], [x, y + 0.18, z], 0, 0.02, '#3a3028'); c.lamp([x, y + 0.2, z], 1.25); }

  // --- The sacristy. A row of robes, and one hook with nothing on it.
  c.at([0, 0, -6.8], 0, () => {
    c.box([1.65, 1.98, 0.02], [2.6, 0.13, 0.05], { color: OAK, bevel: 0.015 });
    for (let i = 0; i < 5; i++) {
      const x = 0.6 + i * 0.52;
      c.part(1, () => c.beam([x, 1.98, 0.04], [x, 2.02, 0.14], 0.03, 0.03, { color: METAL, pattern: SMOOTH }));
      if (i === 3) continue;
      const tone = ['#5b2422', '#2c2a2e', '#2c2a2e', '', '#4d4636'][i];
      c.part(1, () => c.sheet((u, v) => {
        const a = u * Math.PI;
        const wide = 0.07 + 0.15 * Math.min(1, v * 5) + 0.05 * v;
        return [x - Math.cos(a) * wide, 2 - v * 1.42, 0.05 + Math.sin(a) * (0.05 + 0.09 * Math.min(1, v * 4)) + 0.02 * Math.sin(u * 19 + i) * v];
      }, 16, 8, { color: tone, pattern: CANVAS, light: (u) => 0.85 + 0.25 * Math.sin(u * 19 + i) }));
    }
  });
  // What was read last, by the light of the last candle.
  c.at([-2.75, 0.95, -6.42], 0, () => c.part(2, () => {
    for (const s of [-1, 1]) c.box([0.05 + s * 0.16, 0.035, 0.08], [0.31, 0.04, 0.42], { color: PAPER, pattern: PLASTER, bevel: 0.01, turn: [0, 0, s * 0.06] });
    c.box([0.05, 0.012, 0.08], [0.7, 0.02, 0.48], { color: '#3a1f1c', pattern: PLASTER, bevel: 0.006 });
    candle(c, [-0.5, 0, -0.1], 0.08);
    candle(c, [0.58, 0, -0.18], 0.16, false);
    c.lathe([-0.42, 0, 0.2], [[0, 0], [0.07, 0], [0.02, 0.03], [0.018, 0.11], [0.075, 0.17], [0.07, 0.26], [0.055, 0.18], [0, 0.15]], 10, { color: BRASS, pattern: SMOOTH });
  }));
  c.part(2, () => { bottle(c, [-0.2, 1.17, -3.5], '#3b2a2c', 1.1); bottle(c, [0.1, 1.17, -3.6], '#3b2a2c', 1); plate(c, [0.6, 1.17, -3.5], 0.14); });
}

/** The room behind the altar in the temple: a long stone where things were put down for something, and jars. */
export function templeRooms(c: Clay): void {
  const clay = ['#7a5137', '#694531', '#5b5245'];
  c.part(1, () => {
    for (const [x, z, k] of [[2.1, -5.65, 1], [2.75, -5.6, 0.75], [-2.35, -5.7, 0.85], [1.55, -5.75, 0.6]]) c.lathe([x, 0.15, z], [[0, 0], [0.16 * k, 0], [0.31 * k, 0.24 * k], [0.29 * k, 0.5 * k], [0.13 * k, 0.68 * k], [0.18 * k, 0.8 * k], [0.13 * k, 0.8 * k], [0.09 * k, 0.6 * k], [0, 0.6 * k]], 12, { color: clay[Math.round(k * 9) % 3], pattern: PLASTER });
    // Skulls in a row; the last place is empty and swept clean.
    for (let i = 0; i < 4; i++) c.at([-1.45 + i * 0.44, 0.92, -5.7], 0, () => {
      c.blob([0, 0.17, -0.02], [0.13, 0.13, 0.15], { color: '#a59a80', pattern: SMOOTH, lump: 0.005, fine: 10 });
      c.box([0, 0.05, 0.05], [0.14, 0.1, 0.13], { color: '#998e75', pattern: SMOOTH, bevel: 0.03 });
      for (const s of [-1, 1]) c.blob([s * 0.052, 0.16, 0.115], [0.036, 0.04, 0.03], { color: '#0f0c0a', pattern: SMOOTH, lump: 0, fine: 7 });
    });
    candle(c, [0.55, 0.92, -5.62], 0.09);
  });
}
