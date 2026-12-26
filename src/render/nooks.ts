/** The furniture, temples and small unnamed places of sim/landmarks.ts and sim/nooks.ts, and the scenery only they use. */
import { cupboard } from './interiors';
import type { Block, Roof } from '../sim/island';
import { Clay, thinner, type Chunk, type P3 } from './clay';
import { CANVAS, IRON, MOSSY, PLANKS, PLASTER, SMOOTH, STONE } from './patterns';

const ROCK = '#786d63';
const OAK = '#6b4c33';
const DARK = '#3f2f22';
const METAL = '#4b4a48';

/** The colours sim/ builds with, as they look after years in the jungle, and what they are made of. */
const PAINT: Record<string, [string, number]> = {
  '#7d5a3c': [OAK, PLANKS], '#97724e': ['#83603f', PLANKS], '#dfd0b4': ['#a69a80', PLASTER], '#9c4244': ['#76312f', PLASTER], '#6d7a80': ['#59625f', IRON],
  '#f4fbff': ['#a3a99f', PLASTER], '#7fb3b0': ['#527a76', CANVAS], '#bfd6d4': ['#7f928c', PLASTER], '#d9cfb8': ['#9a8d78', PLASTER], '#1d1712': ['#15100d', SMOOTH], '#8a7a58': ['#8a7a58', CANVAS],
};

/** Finds the open stairs that `Site.stairs` makes: thick blocks one after the other, each a step higher. Everybody walks on the blocks; what is drawn is a staircase. */
export function flights(all: Block[]): { steps: Block[][]; blocks: Block[] } {
  const steps: Block[][] = [];
  const blocks: Block[] = [];
  const near = (a: number, b: number) => Math.abs(a - b) < 0.02;
  const next = (a: Block, b?: Block) => !!b && near(a.hy, 0.18) && near(b.hy, 0.18) && near(a.hx, b.hx) && near(a.hz, b.hz) && a.color === b.color && near(Math.hypot(b.x - a.x, b.z - a.z), a.hx * 2 - 0.06) && b.y - a.y > 0.2 && b.y - a.y < 0.45;
  for (let i = 0; i < all.length;) {
    let n = 1;
    while (next(all[i + n - 1], all[i + n])) n++;
    if (n > 3) steps.push(all.slice(i, i + n)); else blocks.push(...all.slice(i, i + n));
    i += n;
  }
  return { steps, blocks };
}

/** Open stairs: treads between two side beams, on posts, with something to hold on to. Tops and edges are where the blocks have them. */
function stairs(c: Clay, f: Block[]): void {
  const [a, b, end] = [f[0], f[1], f[f.length - 1]];
  const [run, rise, w, last] = [Math.hypot(b.x - a.x, b.z - a.z), b.y - a.y, a.hz, f.length - 1];
  const iron = a.color === '#6d7a80';
  const wood: Chunk = { color: OAK, rough: 0.012, bevel: 0.03 };
  const frame: Chunk = iron ? { color: METAL, pattern: IRON, bevel: 0.015 } : wood;
  c.at([a.x, a.y + a.hy, a.z], Math.atan2(a.z - end.z, end.x - a.x), () => {
    // The height of a tread at any point along the stairs, and the ground under them.
    const top = (x: number) => (x / run) * rise;
    const ground = -rise - 0.3;
    const [thick, deep, side] = iron ? [0.105, 0.26, w - 0.0525] : [0.14, 0.32, w - 0.07];
    for (let i = 0; i <= last; i++) {
      if (iron) {
        // The last one reaches over to the landing, a hand's breadth away.
        const on = i === last ? 0.2 : 0;
        c.box([i * run + on / 2, i * rise - 0.03, 0], [run + 0.02 + on, 0.06, side * 2 - 0.04], { color: '#59625f', pattern: IRON, bevel: 0.012 });
        c.box([(i - 0.5) * run, i * rise - 0.06, 0], [0.04, 0.12, side * 2 - 0.04], { ...frame, color: '#bdd7c7' });
      } else c.box([i * run, i * rise - 0.055, 0], [run, 0.11, side * 2 + 0.015], { color: '#a67c50', rough: 0.006, bevel: 0.025, vary: 0.1 });
    }
    const [from, to] = [-1.2 * run, (iron ? last - 0.1 : last + 0.4) * run];
    for (const s of [-1, 1]) {
      c.beam([from, top(from) - 0.08, s * side], [to, top(to) - 0.08, s * side], deep, thick, frame);
      if (iron) {
        // Enamel on the outside of each stringer, level with the tread edges.
        c.sheet((u, v) => {
          const x = from + (to - from) * u;
          return [x, top(x) - 0.08 + (v - 0.5) * 0.11, s * (side + thick / 2 + 0.003)];
        }, 1, 1, { color: '#d8e8d9', pattern: SMOOTH, flip: s < 0 });
      }
      // The top end lies on the landing: wood runs up to it, iron goes level for the last step.
      if (iron) c.beam([to - 0.06, top(last * run) - 0.14, s * side], [last * run + 0.8, top(last * run) - 0.14, s * side], 0.2, thick, frame);
      for (let i = 4; i < last - 2; i += 4) {
        if (iron) c.lathe([i * run, -rise - 0.08, s * side], [[0.19, -0.1], [0.19, 0.14], [0.13, 0.2], [0.12, 0.31]], 8, { color: '#74837a', pattern: IRON });
        c.beam([i * run, ground, s * side], [i * run, i * rise - 0.12, s * side], iron ? 0.18 : 0.22, iron ? 0.18 : 0.2, frame);
      }
    }
    for (let i = 4; i < last - 2; i += 4) if (i * rise > 1.8) c.beam([i * run, -rise + 0.35, -side], [i * run, i * rise - 0.35, side], iron ? 0.05 : 0.12, iron ? 0.05 : 0.07, frame);
    if (iron) for (const s of [-1, 1]) {
      c.beam([0, 0.95, s * side], [last * run, last * rise + 0.95, s * side], 0.095, 0.095, { ...frame, color: '#cfe6d9', pattern: SMOOTH });
      for (let i = 0; i <= last; i += 2) c.beam([i * run, i * rise - 0.05, s * side], [i * run, i * rise + 0.95, s * side], 0.087, 0.087, frame);
      if (last % 2) c.beam([last * run, last * rise - 0.05, s * side], [last * run, last * rise + 0.95, s * side], 0.087, 0.087, frame);
    } else {
      // A rope along one side only: the other is where people jump off.
      const held: P3[] = [];
      for (let i = 0; i <= last; i += 4) {
        const x = i * run;
        c.beam([x, i * rise - 0.2, side], [x + c.rand(-0.03, 0.03), i * rise + 0.95, side + c.rand(-0.02, 0.04)], 0.11, 0.11, { ...wood, color: '#7a583c' });
        c.lathe([x, i * rise + 0.8, side], [[0.075, 0], [0.095, 0.03], [0.075, 0.06]], 8, { color: '#8d7850', pattern: CANVAS });
        held.push([x, i * rise + 0.83, side]);
      }
      for (let i = 1; i < held.length; i++) c.rope(held[i - 1], held[i], 0.09, 0.061);
    }
  });
}

/** Draws blocks as they are: stones as masonry with moss on top, wood as boards, and small things with soft edges. */
export function plain(c: Clay, all: Block[]): void {
  const { steps, blocks } = flights(all);
  for (const f of steps) stairs(c, f);
  lay(c, blocks);
}

/** Keep stair flights together and in front of the masonry, as in plain. */
export function* templeStonework(c: Clay, all: Block[]): Generator<void, void> {
  const { steps, blocks } = flights(all);
  for (const f of steps) stairs(c, f);
  const middle = Math.floor(blocks.length / 2);
  lay(c, blocks.slice(0, middle));
  yield;
  lay(c, blocks.slice(middle));
}

function lay(c: Clay, blocks: Block[]): void {
  for (const b of blocks) {
    const s: P3 = [b.hx * 2, b.hy * 2, b.hz * 2];
    const stone = b.color === '#7f8783' || b.color === '#6f7672' || b.color === '#8d9690';
    if (stone && s[1] > 0.25 && s[0] * s[1] * s[2] > 0.3) {
      const color = b.color === '#6f7672' ? '#685e57' : b.color === '#8d9690' ? '#867a6d' : ROCK;
      if (s[0] * s[2] > 40) c.at([b.x, b.y, b.z], b.turn, () => {
        // Paving: big slabs that have sunk a little, ragged along the edge.
        c.box([0, -0.12, 0], [s[0] - 0.5, s[1] - 0.1, s[2] - 0.5], { color: '#3a3630', pattern: STONE });
        const [nx, nz] = [Math.round(s[0] / 1.7), Math.round(s[2] / 1.5)];
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
          const rim = !i || !j || i === nx - 1 || j === nz - 1;
          c.part(rim ? 1 : 2, () => c.box([((i + 0.5) / nx - 0.5) * s[0], s[1] / 2 - 0.2 + (rim ? c.rand(-0.07, 0) : c.rand(-0.018, 0)), ((j + 0.5) / nz - 0.5) * s[2]], [s[0] / nx - 0.05 + (rim ? c.rand(-0.1, 0.12) : 0), 0.4, s[2] / nz - 0.05 + (rim ? c.rand(-0.1, 0.12) : 0)], { color, pattern: STONE, bevel: 0.08, rough: 0.02, vary: 0.17, turn: [0, c.rand(-0.03, 0.03), 0], soft: rim }));
        }
      });
      else c.stones([b.x, b.y, b.z], s, { turn: b.turn, color, size: s[1] > 3 ? 1.15 : 0.95, rough: 0.035 });
      // Low walls stand on a row of stones that is half in the ground.
      if (s[1] < 1.7 && b.y - b.hy > -0.75 && b.y < 1.2 && s[1] > 0.7) c.stones([b.x, b.y - b.hy - 0.1, b.z], [s[0] + 0.16, 0.6, s[2] + 0.2], { turn: b.turn, color, size: 0.9, rough: 0.04, rows: 1 });
      const long = Math.max(b.hx, b.hz);
      if (long > 0.9 && s[0] * s[2] < 40) c.at([b.x, b.y + b.hy - 0.03, b.z], b.turn + (b.hz > b.hx ? Math.PI / 2 : 0), () => {
        const edge = Math.min(b.hx, b.hz) * 0.7;
        const from = c.rand(-long, long * 0.2);
        for (const k of [-1, 1]) if (c.chance(0.75)) c.moss([from, 0, k * edge], [from + c.rand(0.5, 1.1) * long, 0, k * edge], Math.min(0.17, edge * 0.5), 0.35);
      });
      continue;
    }
    if (chair(c, b)) continue;
    const [color, pattern] = PAINT[b.color] ?? [b.color, PLASTER];
    if (Math.abs(b.hz - 0.31) < 1e-6 && b.hy > 0.29 && b.hx > 0.25) { cupboard(c, b, color); continue; }
    const small = Math.min(...s);
    const look: Chunk = { color, pattern, bevel: Math.min(0.06, small * 0.3), rough: pattern === PLANKS && small > 0.1 ? 0.012 : 0 };
    c.at([b.x, b.y, b.z], b.turn, () => {
      // Big wooden faces are made of boards.
      const wide = Math.max(s[0], s[2]);
      const less = Math.min(thinner(), small * 0.2);
      if (pattern === PLANKS && s[1] < 0.35 && s[0] > 1.2 && s[2] > 0.8) {
        const n = Math.max(3, Math.round(wide / 0.42));
        const alongX = s[0] >= s[2];
        for (let i = 0; i < n; i++) {
          const at = ((i + 0.5) / n - 0.5) * wide;
          if (!i && s[1] < 0.2 && b.y - b.hy > 0.3) for (const k of [-0.3, 0.3]) c.box(alongX ? [0, -s[1] / 2 - 0.06, k * s[2]] : [k * s[0], -s[1] / 2 - 0.06, 0], alongX ? [s[0] - 0.12, 0.12, 0.12] : [0.12, 0.12, s[2] - 0.12], { ...look, color: OAK });
          c.box([alongX ? at : 0, c.rand(-0.012, 0.012), alongX ? 0 : at], alongX ? [wide / n - 0.02, s[1], s[2] + c.rand(-0.06, 0.06)] : [s[0] + c.rand(-0.06, 0.06), s[1], wide / n - 0.02], { ...look, vary: 0.16 });
        }
      } else if (pattern === PLANKS && s[1] > 0.7 && wide > 1 && small < 1.7) {
        const n = Math.max(2, Math.round(wide / 0.4));
        const alongX = s[0] >= s[2];
        for (let i = 0; i < n; i++) {
          const at = ((i + 0.5) / n - 0.5) * wide;
          const h = s[1] - 0.06 + c.rand(-0.03, 0.03);
          c.box([alongX ? at : 0, -0.03, alongX ? 0 : at], alongX ? [wide / n - 0.02, h, s[2] - 0.04] : [s[0] - 0.04, h, wide / n - 0.02], { ...look, grain: 1, vary: 0.16 });
        }
        c.box([0, s[1] / 2 - 0.05, 0], [s[0] + 0.085 - less, 0.11, s[2] + 0.085 - less], { ...look, color: OAK });
      } else c.box([0, 0, 0], [s[0] - less, s[1] - less, s[2] - less], look);
    });
  }
}

/** A seat on four legs, and a back with two posts. Same outline as the two blocks they come from. */
function chair(c: Clay, b: Block): boolean {
  const seat = b.hx === 0.24 && b.hz === 0.24 && b.hy === 0.21;
  const back = b.hx === 0.24 && b.hz === 0.04 && b.hy === 0.275;
  if (!seat && !back) return false;
  const wood: Chunk = { color: '#7a583c', bevel: 0.03, rough: 0.012 };
  c.at([b.x, b.y - b.hy, b.z], b.turn, () => {
    if (seat) {
      c.box([0, 0.38, 0], [0.52, 0.09, 0.52], { ...wood, color: '#83603f' });
      for (const x of [-0.19, 0.19]) for (const z of [-0.19, 0.19]) c.beam([x * 1.12, 0, z * 1.12], [x, 0.36, z], 0.08, 0.08, wood);
      c.box([0, 0.17, 0.19], [0.38, 0.05, 0.05], wood);
    } else {
      for (const x of [-0.2, 0.2]) c.beam([x, -0.08, 0], [x * 1.05, 0.57, -0.05], 0.08, 0.08, wood);
      for (const y of [0.2, 0.42]) c.box([0, y, -0.03], [0.44, 0.14, 0.05], { ...wood, color: '#83603f' });
    }
  });
  return true;
}
export const roofLook = (r: Roof) => ({ color: r.color === '#4b6480' ? '#46525c' : r.color === '#9c4244' ? '#6e332e' : '#6a5a3c', thatch: r.color === '#5f6b45', crossed: r.w < 8 });

// --- Scenery -------------------------------------------------------------------------------------------------

const build = (seed: number, make: (c: Clay) => void) => () => {
  const c = new Clay(seed);
  c.shade = (_x, y) => 0.66 + 0.34 * Math.min(1, Math.max(0, (y + 0.1) / 1.1));
  make(c);
  return c.geometry();
};
const barrelled = (color: string): Chunk => ({ color, pattern: PLASTER, bevel: 0.07, rough: 0.01 });

const suitcase = build(51, (c) => {
  const brass = { color: '#ebba62', pattern: SMOOTH, bevel: 0.014 };
  c.box([0, 0.25, 0], [0.72, 0.48, 0.24], barrelled('#b46037'));
  for (const x of [-0.21, 0.21]) {
    c.box([x, 0.25, 0], [0.076, 0.5, 0.26], { color: '#47271e', pattern: PLASTER, bevel: 0.018 });
    c.box([x, 0.37, 0], [0.096, 0.066, 0.28], brass);
    for (const y of [0.064, 0.436]) c.box([x * 1.52, y, 0], [0.096, 0.105, 0.255], { ...brass, bevel: 0.036 });
  }
  c.tube([[-0.13, 0.48, 0], [-0.115, 0.594, 0], [0.115, 0.594, 0], [0.13, 0.48, 0]], 0.03, { color: '#643720', pattern: PLASTER, sides: 6, steps: 8 });
});

const grave = build(52, (c) => {
  c.at([0, 0, 0], [-0.07, 0, 0.05], () => {
    c.sheet((u, v) => {
      // A slab with a round top.
      const a = u * Math.PI * 2;
      const r = [0, 0.94, 1, 1, 0.94, 0][Math.round(v * 5)];
      const z = [-0.09, -0.09, -0.06, 0.06, 0.09, 0.09][Math.round(v * 5)];
      const x = Math.cos(a) * 0.32 * r;
      const y = Math.sin(a);
      return [x * 1.12, 0.62 + (y > 0 ? y * 0.34 : y * 0.7) * r, z * 1.9];
    }, 18, 5, { color: ROCK, pattern: STONE, round: true });
    c.box([0, 0.78, 0.185], [0.07, 0.3, 0.04], { color: '#50473f', pattern: STONE, bevel: 0.01 }).box([0, 0.82, 0.185], [0.22, 0.07, 0.04], { color: '#50473f', pattern: STONE, bevel: 0.01 });
    c.moss([-0.3, 0.86, 0], [0.12, 0.97, 0], 0.09, 0.2);
  });
  c.blob([0, 0, 0.75], [0.38, 0.13, 0.75], { color: '#4c3b2c', pattern: STONE, lump: 0.05 });
});

const well = build(53, (c) => {
  for (const [y, n, off] of [[0.2, 9, 0], [0.6, 9, 0.5]]) for (let i = 0; i < n; i++) {
    const a = ((i + off) / n) * Math.PI * 2;
    c.box([Math.sin(a) * 0.86, y, Math.cos(a) * 0.86], [0.58, 0.41, 0.34], { turn: [0, a, 0], color: ROCK, pattern: STONE, bevel: 0.1, rough: 0.03 });
  }
  c.lathe([0, 0.55, 0], [[0, 0], [0.72, 0]], 14, { color: '#0b1218', pattern: SMOOTH });
  for (const s of [-1, 1]) c.beam([s * 0.95, 0, 0], [s * 0.9, 2.53, 0], 0.16, 0.16, { color: OAK });
  c.beam([-1.16, 2.51, 0], [1.16, 2.51, 0], 0.15, 0.18, { color: DARK });
  for (const s of [-1, 1]) for (const z of [-1, 1]) c.beam([s * 0.9, 2.48, 0], [s * 0.9, 1.97, z * 0.73], 0.1, 0.12, { color: OAK });
  c.tube([[-0.95, 1.6, 0], [0.95, 1.6, 0]], 0.09, { color: OAK, pattern: PLANKS, sides: 7 });
  c.rope([0.1, 1.55, 0.05], [0.1, 1.14, 0.05], 0, 0.034);
  c.tube([[-0.065, 0.94, 0.05], [0.1, 1.15, 0.05], [0.265, 0.94, 0.05]], 0.031, { color: '#b99b62', pattern: IRON, steps: 6 });
  c.lathe([0.1, 0.72, 0.05], [[0, 0], [0.14, 0], [0.18, 0.28], [0.15, 0.27]], 9, { color: '#7d5a3c', pattern: PLANKS });
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) c.box([(i - 2) * 0.48, 2.3, s * 0.42], [0.487, 0.08, 1.05], { turn: [s * 0.62, 0, 0], color: '#5d4a34', vary: 0.18, rough: 0.012 });
  c.lathe([0.1, 0.72, 0.05], [[0.18, 0.21], [0.19, 0.27], [0.16, 0.29]], 9, { color: '#e5b775', pattern: IRON });
  c.moss([-0.9, 0.82, 0.5], [0.1, 0.82, 0.95], 0.13, 0.4);
});

const hammock = build(54, (c) => {
  for (const s of [-1, 1]) c.tube([[s * 1.72, -0.2, 0], [s * 1.6, 0.8, 0], [s * 1.68, 1.75, 0]], 0.1, { color: OAK, pattern: PLANKS, sides: 7 });
  c.sheet((u, v) => {
    const t = u * 2 - 1;
    const w = 0.12 + 0.42 * (1 - t * t);
    return [t * 1.35, 1.38 - 0.72 * (1 - t * t) + 0.55 * w * (v * 2 - 1) ** 2, (v * 2 - 1) * w];
  }, 14, 8, { color: '#8d7850', pattern: CANVAS });
  for (const s of [-1, 1]) c.rope([s * 1.35, 1.4, 0], [s * 1.64, 1.55, 0], 0.02, 0.03);
});

const cart = build(55, (c) => {
  c.box([0, 0.72, 0], [1.2, 0.1, 1.9], { color: OAK });
  for (const s of [-1, 1]) {
    for (const y of [0.88, 1.06]) c.box([s * 0.6, y, 0], [0.07, 0.15, 1.95], { color: '#83603f', rough: 0.015 });
    for (let i = 0; i < 9; i++) c.box([s * 0.74, 0.5 + Math.sin(i * 0.698) * 0.43, Math.cos(i * 0.698) * 0.43], [0.12, 0.345, 0.125], { turn: [-i * 0.698, 0, 0], color: '#dbaa6a', bevel: 0.03 });
    for (let i = 0; i < 4; i++) c.box([s * 0.74, 0.5, 0], [0.05, 0.84, 0.06], { turn: [i * 0.785, 0, 0], color: OAK, bevel: 0.02 });
    c.beam([s * 0.42, 0.7, 0.9], [s * 0.36, 0.16, 2.1], 0.09, 0.09, { color: OAK });
  }
  c.tube([[-0.86, 0.5, 0], [0.86, 0.5, 0]], 0.135, { color: '#d0994a', pattern: PLANKS, sides: 8 });
  for (const x of [-0.46, 0.46]) c.box([x, 0.62, 0], [0.18, 0.22, 0.42], { color: DARK });
  c.box([0, 0.97, -0.93], [1.2, 0.36, 0.07], { color: '#83603f' });
  c.blob([-0.2, 0.92, -0.35], [0.36, 0.24, 0.42], { color: '#8d7850', pattern: CANVAS }).blob([0.3, 0.9, 0.3], [0.3, 0.22, 0.36], { color: '#7a6a4a', pattern: CANVAS });
});

const arch = build(56, (c) => {
  for (const s of [-1, 1]) {
    let y = -0.2;
    for (const h of [0.7, 0.62, 0.66, 0.6, 0.62]) {
      c.box([s * 1.9 + c.rand(-0.04, 0.04), y + h / 2, c.rand(-0.04, 0.04)], [1.12, h - 0.03, 1], { color: ROCK, pattern: STONE, bevel: 0.12, rough: 0.04, turn: [0, c.rand(-0.04, 0.04), 0], vary: 0.14 });
      y += h;
    }
    c.blob([s * 2.4, 0, 0.4], [0.5, 0.3, 0.4], { color: '#4a5a30', pattern: MOSSY });
  }
  // Wedge stones over the way through.
  for (let i = 0; i < 7; i++) {
    const a = ((i + 0.5) / 7) * Math.PI;
    c.box([-Math.cos(a) * 1.55, 2.72 + Math.sin(a) * 0.92, 0], [0.66, 0.62, 1.04], { turn: [0, 0, Math.PI / 2 - a], color: '#807469', pattern: STONE, bevel: 0.1, rough: 0.03 });
  }
  for (const [x, w, h] of [[-2, 1.1, 0.6], [-0.95, 0.9, 0.42], [1.9, 1.2, 0.95]]) c.box([x, 3.35 + h / 2, 0], [w, h, 0.96], { color: ROCK, pattern: STONE, bevel: 0.13, rough: 0.05, turn: [0, c.rand(-0.1, 0.1), c.rand(-0.04, 0.04)] });
  c.moss([-2.5, 3.95, 0.3], [-0.6, 3.8, 0.35], 0.2, 1.2);
  c.moss([1.4, 4.3, -0.2], [2.4, 4.3, 0.2], 0.2, 1.1);
  for (let i = 0; i < 7; i++) c.vine([c.rand(-1.5, 1.6), 3.3, i % 2 ? 0.55 : -0.55], c.rand(0.5, 1.4), 0.09);
});

const plane = build(57, (c) => {
  const rows = [[0, -4], [0.18, -3.9], [0.42, -2.4], [0.88, -0.8], [1, 0.8], [0.95, 2], [0.73, 2.74], [0.42, 3.16], [0, 3.35]];
  const body = '#8d8a7c';
  c.at([0, 0.85, 0], [0.09, 0, 0.16], () => {
    c.sheet((u, v) => {
      const [r, z] = rows[Math.round(v * 8)];
      const a = u * Math.PI * 2;
      return [Math.cos(a) * r, Math.sin(a) * r * 1.02 + (z < -1 ? (-1 - z) * 0.14 : 0), z];
    }, 16, 8, { color: body, pattern: PLASTER, round: true, light: (_u, v) => (Math.round(v * 8) === 4 ? 0.9 : 1) });
    c.sheet((u, v) => {
      const a = (u - 0.5) * 2.7 + Math.PI / 2;
      return [Math.cos(a) * (0.91 - v * 0.12), 0.4 + Math.sin(a) * (0.89 - v * 0.1), 2.15 - v * 1.48];
    }, 8, 2, { color: '#1b262b', pattern: SMOOTH });
    // A stripe, the tail, and what is left of the propeller.
    for (const s of [-1, 1]) c.box([s * 0.95, 0.12, 0.9], [0.09, 0.22, 2.2], { color: '#76312f', pattern: PLASTER });
    c.box([0, 1.15, -3.5], [0.1, 1.3, 0.85], { color: '#76312f', pattern: PLASTER, turn: [-0.3, 0, 0], taper: 0.7 });
    c.box([0, 0.55, -3.55], [2.4, 0.09, 0.7], { color: body, pattern: PLASTER });
    c.at([0, 0, 3.12], [Math.PI / 2, 0, 0], () => {
      c.lathe([0, 0, 0], [[0.58, -0.03], [0.56, 0.18], [0.2, 0.19], [0.18, 0.4], [0, 0.48]], 16, { color: '#ae4930', pattern: IRON });
    });
    c.at([0, 0, 3.43], [0, 0, 0.7], () => {
      for (const sign of [-1, 1]) {
        const length = sign < 0 ? 0.74 : 0.49;
        c.box([0, sign * length / 2, 0], [0.2, length, 0.1], { color: '#384449', pattern: IRON, taper: sign < 0 ? 0.7 : 1.2 });
        c.box([0, sign * (length - 0.07), 0], [0.204, 0.09, 0.103], { color: '#e3b46c', pattern: IRON, bevel: 0.015 });
      }
      c.tube([[0, 0, 0], [0, 0, 0.19]], 0.135, { color: '#cb9352', pattern: IRON, sides: 8 });
    });
    c.box([-1.3, 0.5, 0.7], [1.2, 0.17, 1.4], { color: body, pattern: PLASTER, turn: [0, 0.1, -0.35] });
    c.box([-1, 0.35, -1.1], [0.1, 1, 0.7], { color: '#171412', pattern: SMOOTH });
  });
  c.box([3.18, 0.24, 0.4], [5.24, 0.22, 1.35], { color: body, pattern: PLASTER, turn: [0.05, 0.05, -0.04], taper: 0.95, bevel: 0.07, soft: true });
  c.box([4.9, 0.3, 0.33], [0.7, 0.06, 1.25], { color: '#76312f', pattern: PLASTER, turn: [0.05, 0.05, -0.04] });
  c.box([3.18, 0.245, 1.04], [5.14, 0.17, 0.12], { color: '#d8bc8b', pattern: IRON, turn: [0.05, 0.05, -0.04] });
  c.blob([0.2, 0, 3], [1.5, 0.34, 0.8], { color: '#4c3b2c', pattern: STONE });
  c.moss([-0.5, 1.88, -0.6], [0.2, 1.75, 1.4], 0.19, 0.5);
  c.vine([0.7, 1.4, -1.4], 0.8);
});

const rack = build(58, (c) => {
  for (const s of [-1, 1]) for (const z of [-1, 1]) c.beam([s * 1.2, -0.1, z * 0.32], [s * 1.16, 1.9, -z * 0.05], 0.1, 0.1, { color: OAK });
  for (const y of [1.05, 1.72]) c.tube([[-1.35, y, 0], [1.35, y + 0.03, 0]], 0.05, { color: '#83603f', pattern: PLANKS, sides: 6 });
  for (let i = 0; i < 8; i++) {
    const [x, y] = [-1 + (i % 4) * 0.62 + (i > 3 ? 0.2 : 0), i > 3 ? 1.02 : 1.68];
    c.rope([x, y, 0], [x, y - 0.12, 0], 0, 0.012);
    if (i === 1 || i === 6) {
      // Somebody's shoes, tied by their laces.
      for (const s of [-1, 1]) c.at([x + s * 0.07, y - 0.3, s * 0.03], [1.1, s * 0.3, 0], () => c.box([0, 0, 0.02], [0.1, 0.09, 0.28], { color: i === 1 ? '#8a3a33' : '#5a4a3a', pattern: CANVAS, bevel: 0.04, soft: true }).box([0, 0.07, -0.07], [0.1, 0.12, 0.12], { color: i === 1 ? '#8a3a33' : '#5a4a3a', pattern: CANVAS, bevel: 0.04 }));
    } else if (i === 3) c.at([x, y - 0.32, 0.03], [1.35, 0, 0.1], () => c.lathe([0, 0, 0], [[0, 0.16], [0.13, 0.14], [0.16, 0.01], [0.31, -0.02], [0.31, -0.04], [0, -0.02]], 14, { color: '#b39a62', pattern: CANVAS }));
    else if (i % 3 === 2) {
      c.beam([x, y - 0.1, 0], [x, y - 0.5, 0], 0.025, 0.025, { color: '#b9ad94', pattern: SMOOTH });
      for (let k = 0; k < 4; k++) c.beam([x - 0.08 + k * 0.012, y - 0.2 - k * 0.07, 0], [x + 0.08 - k * 0.012, y - 0.2 - k * 0.07, 0], 0.018, 0.018, { color: '#b9ad94', pattern: SMOOTH });
    } else c.blob([x, y - 0.3, 0], [0.09, 0.2, 0.045], { color: i % 2 ? '#6d8a90' : '#7d6a63', pattern: SMOOTH, lump: 0.02, fine: 7 }).box([x, y - 0.52, 0], [0.16, 0.1, 0.03], { color: '#59706f', pattern: SMOOTH });
  }
});

const dummy = build(59, (c) => {
  c.shade = () => 1;
  c.blob([0, 0.34, 0], [0.27, 0.36, 0.2], { color: '#6b7f86', pattern: CANVAS, lump: 0.03 });
  for (const [x, y] of [[-0.12, 0.4], [0.1, 0.3], [0, 0.55], [0.14, 0.52]]) c.blob([x, y, 0.17], [0.05, 0.05, 0.03], { color: '#a8643f', pattern: CANVAS, lump: 0, fine: 6 });
  for (const s of [-1, 1]) {
    // Hands up, with straw for fingers: they cheer for ever.
    c.tube([[s * 0.23, 0.58, 0], [s * 0.42, 0.72, 0.06], [s * 0.4, 1.06, 0.1], [s * 0.34, 1.32, 0.12]], 0.065, { color: '#6b7f86', sides: 6 });
    for (let k = 0; k < 4; k++) c.beam([s * 0.34, 1.3, 0.12], [s * (0.24 + k * 0.07), 1.5 + (k % 2) * 0.04, 0.1 + (k % 3) * 0.04], 0.025, 0.025, { color: '#c0a45c', pattern: SMOOTH, bevel: 0.005 });
    c.lathe([s * 0.35, 1.24, 0.115], [[0.07, 0], [0.085, 0.03], [0.07, 0.06]], 7, { color: '#8a3a33', pattern: CANVAS });
    c.tube([[s * 0.13, 0.06, 0.05], [s * 0.16, 0.08, 0.36], [s * 0.17, -0.34, 0.42]], 0.085, { color: '#7a6a4a', sides: 6 });
    c.blob([s * 0.08, 0.95, 0.19], [0.085, 0.06, 0.03], { color: '#14161a', pattern: SMOOTH, lump: 0, fine: 7 });
  }
  c.blob([0, 0.93, 0], [0.21, 0.23, 0.2], { color: '#a08a5e', pattern: CANVAS, lump: 0.02 });
  c.lathe([0, 1.05, 0], [[0, 0.24], [0.17, 0.2], [0.21, 0.02], [0.4, -0.02], [0.4, -0.05], [0, -0.03]], 14, { color: '#8f774c', pattern: CANVAS });
});

const fallen = build(60, (c) => {
  c.tube([[-3.4, 0.62, 0], [-1, 0.66, 0.06], [1.4, 0.62, -0.05], [3.4, 0.56, 0]], (t) => 0.74 - t * 0.12 + 0.03 * Math.sin(t * 17), { color: '#5d4432', pattern: PLANKS, sides: 14, steps: 10, light: (u) => 0.88 + 0.19 * Math.cos(34 * u) });
  for (const [x, r] of [[-3.42, 0.62], [3.42, 0.5]]) c.at([x, 0.6, 0], [0, 0, x < 0 ? Math.PI / 2 : -Math.PI / 2], () => c.lathe([0, 0, 0], [[r, -0.02], [r * 0.7, 0.03], [r * 0.4, 0.01], [0, 0.03]], 14, { color: '#cb975c', pattern: SMOOTH, light: (_u, v) => v > 0.5 ? 0.68 : 1 }));
  for (let i = 0; i < 6; i++) { const a = i * 1.05; c.tube([[-3.1, 0.6 + Math.sin(a) * 0.4, Math.cos(a) * 0.4], [-3.9, 0.6 + Math.sin(a) * 0.95, Math.cos(a) * 0.95], [-4.2, 0.5 + Math.sin(a) * 1.25, Math.cos(a) * 1.4]], (t) => 0.17 * (1 - t * 0.75), { color: '#4a382a', pattern: PLANKS, sides: 6 }); }
  c.tube([[1.8, 1, 0.1], [2.2, 1.6, 0.4], [2.3, 2.1, 0.5]], (t) => 0.17 * (1 - t * 0.6), { color: '#5d4432', pattern: PLANKS, sides: 7 });
  // The cut where a limb snapped away, just under the moss.
  c.at([-1.65, 0.95, 0.48], [1.1, 0.32, 0], () => {
    c.lathe([0, 0, 0], [[0.38, -0.14], [0.28, 0.29], [0.265, 0.36], [0.205, 0.37]], 9, { color: '#503625', pattern: PLANKS });
    c.lathe([0, 0, 0], [[0.21, 0.369], [0.14, 0.38], [0, 0.36]], 9, { color: '#cc965e', pattern: SMOOTH, light: (_u, v) => v > 0.5 ? 0.48 : 1 });
  });
  c.moss([-2.6, 1.27, 0.05], [-0.8, 1.28, 0.17], 0.22, 0.55);
  c.moss([-1, 1.24, 0.25], [0.12, 1.19, 0.3], 0.17, 0.4);
  c.moss([0.23, 1.22, -0.04], [1.15, 1.15, 0.14], 0.2, 0.6);
  c.moss([1.7, 1.2, 0], [3, 1.1, 0], 0.18, 0.4);
  for (const [x, k] of [[-0.9, 1], [-0.4, 0.7], [2.5, 0.8]]) c.lathe([x, 0.6, 0.66], [[0, -0.03], [0.26 * k, 0], [0.24 * k, 0.06], [0, 0.1]], 9, { color: '#a8643f', pattern: SMOOTH });
});

const bones = build(61, (c) => {
  c.shade = () => 1;
  const bone = { color: '#a89d86', pattern: SMOOTH };
  for (const [x, z, a, l] of [[0, 0, 0.3, 0.5], [0.1, 0.12, 1.5, 0.42], [-0.12, 0.08, 2.4, 0.46], [0.05, -0.16, 0.9, 0.36]]) {
    const [dx, dz] = [Math.cos(a) * l / 2, Math.sin(a) * l / 2];
    c.tube([[x - dx, 0.05, z - dz], [x + dx, 0.08, z + dz]], 0.028, { ...bone, sides: 6 });
    for (const k of [-1, 1]) c.blob([x + dx * k, 0.06, z + dz * k], [0.05, 0.045, 0.05], { ...bone, lump: 0.05, fine: 6 });
  }
  c.blob([-0.2, 0.14, -0.1], [0.13, 0.13, 0.15], { ...bone, lump: 0.03 });
  for (const s of [-1, 1]) c.blob([-0.2 + s * 0.055, 0.15, 0.03], [0.035, 0.04, 0.03], { color: '#1a1512', pattern: SMOOTH, lump: 0, fine: 6 });
});

export const NOOK_MODELS = { suitcase, grave, hammock, cart, arch, plane, rack, dummy, fallen, well, bones };

