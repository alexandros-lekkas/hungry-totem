/** Dresses the solid blocks of every building: boards, frames, shutters, roofs, signs, moss. Walls stay where the blocks are. */
import * as THREE from 'three';
import { plain, roofLook, templeStonework } from './nooks';
import { DECOR, LAMPS, ROOFS, SPOTS, type Block, type Roof, type Spot } from '../sim/island';
import { Clay, clayed, shadowy, thinner, type Chunk, type P3 } from './clay';
import { Houses } from './houses';
import { bridge } from './bridges';
import { CANVAS, GLOW, IRON, PLANKS, PLASTER, SMOOTH, STONE } from './patterns';
import { fern, tree } from './plants';
import { chapelRooms, closedWard, hospitalRooms, loftRoom, oldHotel, templeRooms } from './interiors';

const DARK = '#3f2f22';
const OAK = '#6b4c33';
const FRAME = '#83603f';
const ROCK = '#786d63';
const METAL = '#4b4a48';
const WARM = '#ffb350';

const fades = new Map<string, string>();
/** Night and salt have washed out all paint. */
function faded(color: string, s = 0.62, l = 0.72): string {
  const key = color + s + l;
  let c = fades.get(key);
  if (!c) {
    const hsl = { h: 0, s: 0, l: 0 };
    new THREE.Color(color).getHSL(hsl, THREE.SRGBColorSpace);
    fades.set(key, (c = `#${new THREE.Color().setHSL(hsl.h, hsl.s * s, hsl.l * l, THREE.SRGBColorSpace).getHexString()}`));
  }
  return c;
}

type Gap = Spot['gaps'][number];
const isWall = (b: Block) => Math.abs(Math.min(b.hx, b.hz) - 0.14) < 0.005 && b.hy > 0.05 && Math.max(b.hx, b.hz) > 0.15;
const slabOf = (s: Spot) => s.blocks.find((b) => Math.abs(b.hy - 0.675) < 0.01);

/** Puts +z outwards and +x along the wall, with the middle of the gap at 0. */
function facing(c: Clay, g: Gap, slab: Block, make: (outside: boolean, room: number) => void): void {
  const [here, edge] = g.side ? [g.x, slab.hx] : [g.z, slab.hz];
  const s = here < 0 ? -1 : 1;
  const outside = Math.abs(here) > edge - 1;
  const room = (g.side ? slab.hz - Math.abs(g.z) : slab.hx - Math.abs(g.x)) - g.width / 2 - 0.5;
  c.at([g.x, 0, g.z], g.side ? (s * Math.PI) / 2 : s > 0 ? 0 : Math.PI, () => make(outside, room));
}

/** Runs `make` in the block's own space: +x along it, 0 at its middle. */
function along(c: Clay, b: Block, make: (long: number, deep: number) => void): void {
  const side = b.hz > b.hx;
  c.at([b.x, b.y, b.z], b.turn + (side ? Math.PI / 2 : 0), () => make(Math.max(b.hx, b.hz) * 2, Math.min(b.hx, b.hz) * 2));
}

/** A wall of separate boards. Rows line up from one piece of wall to the next. */
function boards(c: Clay, b: Block, colors: string[], { row = 0.38, gone = 0.03 } = {}): void {
  const [lo, hi] = [b.y - b.hy, b.y + b.hy];
  const cuts = [lo];
  for (let y = Math.ceil(lo / row) * row; y < hi - 0.12; y += row) if (y > lo + 0.12) cuts.push(y);
  cuts.push(hi);
  along(c, b, (long, deep) => {
    c.box([0, 0, 0], [long, b.hy * 2, deep * 0.45], { color: '#2c2119', bevel: 0.01 });
    for (let i = 0; i < cuts.length - 1; i++) {
      const h = cuts[i + 1] - cuts[i];
      const y = (cuts[i] + cuts[i + 1]) / 2 - b.y;
      const joint = long > 3 && c.chance(0.45) ? c.rand(0.3, 0.7) * long : 0;
      for (const [from, to] of joint ? [[0, joint], [joint, long]] : [[0, long]]) {
        if (long > 1 && to - from < 3 && c.chance(gone)) continue;
        const w = to - from;
        c.part(1, () => c.box([(from + to) / 2 - long / 2, y, c.rand(-0.012, 0.012)], [w - 0.02, h - 0.018, deep * c.rand(0.88, 1.02)], {
          color: c.pick(colors), bevel: 0.05, rough: 0.012, vary: 0.13, turn: [0, 0, c.rand(-0.018, 0.018) / Math.max(1, w * 0.7)],
        }));
      }
    }
  });
}

/** Painted plaster, with places where it has come off. */
/** What stands against the walls of the building being drawn, other walls too: no hole is cut off by it. */
let walls: Block[] = [];

function plaster(c: Clay, b: Block, color: string, under = '#7d5f4c', margin = 0.25): void {
  const less = thinner();
  along(c, b, (full, deep) => {
    // Only its ends: a step in the face would show as a line.
    const long = full - less;
    // A little too long, so no light shows between two pieces.
    c.box([0, 0, 0], [long + 0.02, b.hy * 2 + 0.02 - less, deep], { color, pattern: PLASTER, bevel: 0.003, vary: 0 });
    for (const s of [-1, 1]) if (long > 2.2 && b.hy > 1 && c.chance(0.55)) {
      const free = long / 2 - margin;
      const r = Math.min(free * 0.7, c.rand(0.4, 0.85));
      if (r < 0.4) continue;
      const tall = b.hy - 0.5;
      const side = b.hz > b.hx;
      // Often at the top or low down, where the wet gets in.
      const [x, y] = [c.rand(-1, 1) * Math.max(0, free - r), c.pick([tall - 0.35, tall - 0.2, c.rand(Math.max(1.35 - b.y, 0.75 - b.hy), tall - 0.6)])];
      const cut = walls.some((o) => {
        const [out, run] = side ? [o.x - b.x, b.z - o.z] : [o.z - b.z, o.x - b.x];
        const [far, half] = side ? [o.hx, o.hz] : [o.hz, o.hx];
        return out * s > 0.2 && Math.abs(out) - far < deep && Math.abs(o.y - b.y) < o.hy + b.hy && Math.abs(run - x) < half + r * 1.3 + 0.6;
      });
      if (cut) continue;
      c.at([0, 0, (s * deep) / 2], s > 0 ? 0 : Math.PI, () => hole(c, x * s, y, r, color, under, long / 2 - 0.1, b.hy - 0.06));
      if (b.y - b.hy < 0.3) c.part(2, () => { for (let i = 0; i < 4; i++) c.box([x + c.rand(-0.5, 0.5), 0.07 - b.hy, s * (deep / 2 + c.rand(0.12, 0.34))], [0.27, 0.12, 0.13], { color: under, pattern: PLASTER, bevel: 0.03, turn: [c.rand(-0.2, 0.2), c.rand(0, 3), 0], vary: 0.2 }); });
    }
  });
}

/** A place where the plaster has come off: a thick broken edge, dark mortar inside, and bricks lying in it. +z is out of the wall. */
function hole(c: Clay, x: number, y: number, r: number, color: string, under: string, half: number, high: number): void {
  const [ax, ay] = [c.rand(0.85, 1.25), c.rand(0.6, 0.95)];
  const n = 22;
  // Broken in straight flakes, not in a curve.
  const jag = Array.from({ length: n }, (_, i) => r * (0.82 + 0.2 * Math.sin(i * 0.9 + r * 9) + c.rand(-0.13, 0.13)));
  const inside = (px: number, py: number): boolean => {
    const t = ((Math.atan2(py / ay, px / ax) / (Math.PI * 2) + 1) % 1) * n;
    const k = Math.floor(t);
    return Math.hypot(px / ax, py / ay) < jag[k % n] * (1 - t + k) + jag[(k + 1) % n] * (t - k);
  };
  const at = (i: number, out: number, z: number): P3 => {
    const a = (i / n) * Math.PI * 2;
    const l = jag[i % n] + out;
    return [Math.max(-half, Math.min(half, x + Math.cos(a) * l * ax)), Math.max(-high, Math.min(high, y + Math.sin(a) * l * ay)), z];
  };
  c.part(1, () => {
    c.sheet((u, v) => at(Math.round(u * n), v > 0.5 ? 0.02 : -9, 0.006).map((q, k) => (v > 0.5 || k > 1 ? q : k ? y : x)) as unknown as P3, n, 1, { color: '#2e2622', pattern: PLASTER, round: true });
    // The edge stands proud of the wall and falls off sharply inwards.
    c.sheet((u, v) => { const k = Math.round(v * 3); return at(Math.round(u * n), [0, 0.015, 0.05, 0.13][k], [0, 0.05, 0.05, -0.004][k]); }, n, 3, { color, pattern: PLASTER, round: true, light: (_u, v) => [0.42, 1.12, 1.08, 1][Math.round(v * 3)] });
    const [bw, bh] = [0.36, 0.165];
    for (let j = -8; j <= 8; j++) for (let i = -5; i <= 5; i++) {
      const [qx, qy] = [(i + (j & 1 ? 0.5 : 0)) * bw, j * bh];
      if (Math.abs(y + qy) > high - 0.08 || Math.abs(x + qx) > half - 0.15) continue;
      // Bricks run on under the plaster.
      const ends = [-1, 0, 1].map((k) => inside(qx + k * bw * 0.42, qy));
      if (!ends.some(Boolean) || c.chance(0.05)) continue;
      const [lo, hi] = [ends[0] ? -0.5 : ends[1] ? -0.3 : 0.1, ends[2] ? 0.5 : ends[1] ? 0.3 : -0.1];
      c.box([x + qx + ((lo + hi) / 2) * bw, y + qy, -0.045 + c.rand(0, 0.02)], [(hi - lo) * bw - 0.022, bh - 0.022, 0.14], { color: under, pattern: PLASTER, bevel: 0.03, rough: 0.006, vary: 0.24, turn: [0, 0, c.rand(-0.02, 0.02)] });
    }
    // Cracks run on from it.
    for (let i = 0; i < 3; i++) {
      const k = Math.floor(c.rand(0, n));
      const a = (k / n) * Math.PI * 2;
      let [px, py] = at(k, 0.08, 0);
      for (let j = 0; j < 4; j++) {
        const [qx, qy] = [px + Math.cos(a) * 0.2 + c.rand(-0.1, 0.1), py + Math.sin(a) * 0.2 + c.rand(-0.1, 0.1)];
        if (Math.abs(qx) < half - 0.05 && Math.abs(qy) < high - 0.05) {
          // Flat on the wall, and thinner towards the end.
          const l = Math.hypot(qx - px, qy - py) || 1;
          const [sx, sy, x0, y0] = [(py - qy) / l, (qx - px) / l, px, py];
          c.sheet((u, v) => { const w = (u - 0.5) * (0.05 - (j + v) * 0.01); return [x0 + (qx - x0) * v + sx * w, y0 + (qy - y0) * v + sy * w, 0.009]; }, 1, 1, { color: '#3b322c', pattern: SMOOTH, flip: true });
        }
        [px, py] = [qx, qy];
      }
    }
  });
}

/** A frame round a door or window, chunky and a little crooked. */
function frame(c: Clay, g: Gap, color: string, { deep = 0.44, thick = 0.18, sill = true } = {}): void {
  const [w, h, y] = [g.width, g.y1 - g.y0, (g.y0 + g.y1) / 2];
  const look = (): Chunk => ({ color, bevel: 0.055, rough: 0.014, vary: 0.08 });
  for (const s of [-1, 1]) c.box([s * (w / 2 + thick * 0.36), y, 0], [thick, h + 0.06, deep], look());
  c.box([0, g.y1 + thick * 0.45, 0], [w + thick * 2.4, thick * 1.2, deep + 0.08], { ...look(), turn: [0, 0, c.rand(-0.015, 0.015)] });
  if (sill && g.y0 > 0.5) c.box([0, g.y0 - 0.03, 0.04], [w + thick * 2.4, 0.13, deep + 0.2], look());
}

function shutters(c: Clay, g: Gap, color: string, room: number): void {
  const [w, h, y] = [g.width / 2 - 0.02, g.y1 - g.y0 + 0.1, (g.y0 + g.y1) / 2];
  for (const s of [-1, 1]) {
    if (room < w + 0.2 || c.chance(0.12)) continue;
    const loose = c.chance(0.3) ? s * c.rand(0.1, 0.24) : c.rand(-0.02, 0.02);
    c.at([s * (g.width / 2 + 0.14), g.y1, 0.2], [0, -s * c.rand(0.04, 0.3), loose], () => {
      for (let i = 0; i < 3; i++) c.box([s * (i + 0.5) * (w / 3), y - g.y1 + c.rand(-0.02, 0.02), 0], [w / 3 - 0.015, h, 0.06], { color, bevel: 0.022, vary: 0.1 });
      for (const t of [-0.32, 0.32]) c.box([(s * w) / 2, y - g.y1 + t * h, 0.05], [w * 0.94, 0.11, 0.05], { color: faded(color, 1, 0.8), bevel: 0.02 });
    });
  }
}

/** A cloth over the top of a window, with a light burning behind it. The way through stays open. `lit` false: nobody left one burning. */
function blind(c: Clay, g: Gap, color = '#b8602e', lit = true): void {
  const long = (g.y1 - g.y0) * c.rand(0.36, 0.52);
  const skew = c.rand(-0.09, 0.09);
  c.part(1, () => c.sheet((u, v) => [(u - 0.5) * (g.width - 0.04), g.y1 - v * (long + skew * (u - 0.5) * 2 + 0.008 * Math.sin(u * 15)), -0.1 + 0.025 * Math.sin(u * 13 + v * 2)], 15, 4, lit ? { color, pattern: GLOW, light: (u, v) => (Math.round(u * 15) % 4 < 2 ? 0.16 : 0.34) + 0.36 * Math.exp(-(((u - 0.45) * 2.4) ** 2) - ((v - 0.75) * 1.5) ** 2) } : { color, pattern: CANVAS, light: (u, v) => 1.1 + 0.22 * Math.sin(u * 13 + v * 2) - 0.2 * v }));
  c.box([0, g.y1 - long - 0.02, -0.09], [g.width - 0.06, 0.05, 0.05], { color: DARK, turn: [0, 0, skew], vary: 0 });
}

/** Boards nailed across the top of a window. The way through stays open. */
const nailed = (c: Clay, g: Gap) => c.box([c.rand(-0.1, 0.1), g.y1 - 0.2, 0.24], [g.width + 0.5, 0.2, 0.06], { color: '#7d6348', bevel: 0.025, rough: 0.02, turn: [0, 0, c.rand(-0.16, 0.16)] });

interface RoofLook { color: string; thatch?: boolean; mossy?: number; crossed?: boolean; gable?: string[] }

/** A sagging roof of separate tiles or bundles of straw. The ridge runs along x. */
function roof(c: Clay, w: number, d: number, h: number, y: number, { color, thatch, mossy = 1, crossed, gable }: RoofLook): (s: number, u: number, v: number, lift?: number) => P3 {
  const slope = Math.hypot(h, d / 2);
  const [ny, nz] = [d / 2 / slope, h / slope];
  const dip = Math.min(0.42, w * 0.034);
  const on = (s: number, u: number, v: number, lift = 0): P3 => [
    (u - 0.5) * w, y + h * v + 0.12 * (1 - v) ** 2 - dip * (1 - (2 * u - 1) ** 2) * (0.25 + 0.75 * v) + 0.03 * Math.sin(u * 7 + s) + lift * ny,
    s * ((d / 2) * (1 - v) + lift * nz),
  ];
  const [rows, wide, thick] = thatch ? [Math.ceil(slope / 0.62), 0.36, 0.13] : [Math.ceil(slope / 0.5), 0.56, 0.085];
  for (const s of [-1, 1]) {
    // Seen from under the open fishing shack, the lining must clear the bottoms of the shingles.
    const lining = w === 8.6 && d === 8 && h === 1.7 ? 0.085 : 0;
    c.sheet((u, v) => {
      const [x, height, z] = on(s, u, v);
      return [x, height - lining, z];
    }, 6, 3, { color: '#33261c', pattern: PLANKS, flip: s < 0, rest: (u, v) => [v * slope, u * w, 0.18] });
    c.tube([0, 0.25, 0.5, 0.75, 1].map((u) => on(s, u, 0.015, -0.05)), 0.095, { color: DARK, pattern: PLANKS, sides: 5, steps: 6 });
    for (let r = 0; r < rows; r++) {
      const n = Math.round(w / wide) + (r % 2);
      for (let i = 0; i < n; i++) {
        if (!thatch && r && c.chance(0.035)) continue;
        const shift = r % 2 ? -0.5 / (n - 1) : 0;
        const [u0, u1] = [Math.max(0.004, i / (n - (r % 2)) + shift), Math.min(0.996, (i + 1) / (n - (r % 2)) + shift)];
        if (u1 - u0 < 0.02) continue;
        const v0 = (r - 0.12 - c.rand(0, thatch ? 0.42 : 0.14)) / rows;
        const v1 = Math.min(1, (r + 1.12) / rows);
        const gap = thatch ? -0.01 : 0.006;
        const skew = c.rand(-0.03, 0.03) / rows * 4;
        const nip = thatch ? (u1 - u0) * 0.2 : 0;
        const up = thick * c.rand(1, 1.45);
        const list: [P3, P3, P3, P3] = [on(s, u0 + gap + nip, v0, up), on(s, u1 - gap - nip, v0 + skew, up), on(s, u1 - gap, v1, 0.03), on(s, u0 + gap, v1, 0.03)];
        const [p, q, t, k] = s > 0 ? list : [list[1], list[0], list[3], list[2]];
        c.part(1, () => c.tile(p, q, t, k, up, { color, vary: thatch ? 0.2 : 0.17 }));
      }
    }
  }
  // Along the top, and down both ends.
  const ridge = (u: number, up = 0): P3 => { const p = on(1, u, 1); return [p[0], p[1] + up, 0]; };
  c.tube([-0.035, 0.25, 0.5, 0.75, 1.035].map((u) => ridge(u, 0.1)), thatch ? 0.2 : 0.14, { color: thatch ? faded(color, 1, 0.85) : DARK, pattern: PLANKS, sides: 7, steps: 8 });
  for (const u of [0, 1]) for (const s of [-1, 1]) {
    const [p, q] = [on(s, u, -0.05, 0.02), on(s, u, 1, 0.04)];
    const more = crossed ? 0.13 : 0.02;
    c.beam([p[0] + (u - 0.5) * 0.08, p[1] + 0.03, p[2]], [q[0] + (u - 0.5) * (0.08 + 0.05 * s), q[1] + 0.03 + (q[1] - p[1]) * more, q[2] + (q[2] - p[2]) * more], 0.17, 0.36, { color: FRAME, bevel: 0.045, rough: 0.012 });
  }
  if (gable) for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.62);
    const half = d / 2 - 0.62;
    const n = Math.round((half * 2) / 0.4);
    for (let i = 0; i < n; i++) {
      const z = ((i + 0.5) / n - 0.5) * half * 2;
      const top = h * (1 - Math.abs(z) / (d / 2)) - 0.08;
      if (top > 0.12) c.box([x + c.rand(-0.02, 0.02), y + top / 2 - 0.1, z], [0.12, top + 0.12, (half * 2) / n - 0.02], { color: c.pick(gable), bevel: 0.035, rough: 0.012 });
    }
  }
  for (let i = 0; i < 6 * mossy; i++) {
    const [s, u, low, r] = [c.chance(0.5) ? 1 : -1, c.rand(0.1, 0.9), c.chance(0.6), c.rand(0.35, 0.8)];
    const v = low ? c.rand(0.02, 0.2) : c.rand(0.82, 0.96);
    // Along the rows, and lower in every gap between two rows.
    c.patch((x, y, lift) => { const q = Math.max(0, Math.min(1, v + (y * r * 0.8) / slope)); return on(s, u + (x * r * 2.1) / w + 0.03 * Math.sin(y * 5), q, thick * (0.55 + 0.6 * (1 - ((q * rows + 0.1) % 1))) + 0.02 + lift * 0.09); }, { color: c.pick(['#4c5f2c', '#55682f', '#465829']) });
  }
  for (const s of [-1, 1]) if (mossy && c.chance(0.8)) {
    const u = c.rand(0, 0.6);
    c.moss(on(s, u, 0, 0.08), on(s, Math.min(1, u + c.rand(0.2, 0.4)), 0, 0.08), 0.13, 0.5);
  }
  return on;
}

/** Floor boards over a slab, and stones round its foot. */
function footing(c: Clay, b: Block, floor: string, stone = ROCK, edge = '#5f4733'): void {
  const top = b.y + b.hy;
  c.box([b.x, b.y - 0.03, b.z], [b.hx * 2 - 0.3, b.hy * 2, b.hz * 2 - 0.3], { color: '#2f251c' });
  for (const s of [-1, 1]) {
    c.part(1, () => {
      c.stones([b.x, top - 0.56, b.z + s * (b.hz - 0.16)], [b.hx * 2, 0.8, 0.32], { color: stone, size: 0.95, rows: 1 });
      c.stones([b.x + s * (b.hx - 0.16), top - 0.56, b.z], [b.hz * 2 - 0.6, 0.8, 0.32], { turn: Math.PI / 2, color: stone, size: 0.95, rows: 1 });
    });
    c.box([b.x, top - 0.075, b.z + s * (b.hz - 0.13)], [b.hx * 2 + 0.06, 0.17, 0.3], { color: edge, rough: 0.01 });
    c.box([b.x + s * (b.hx - 0.13), top - 0.075, b.z], [0.3, 0.17, b.hz * 2 - 0.5], { color: edge, rough: 0.01 });
  }
  const n = Math.round((b.hz * 2 - 0.5) / 0.42);
  c.part(2, () => { for (let i = 0; i < n; i++) {
    const z = ((i + 0.5) / n - 0.5) * (b.hz * 2 - 0.5);
    const cut = c.rand(-0.3, 0.3) * b.hx * 2;
    for (const [from, to] of [[-b.hx + 0.25, cut], [cut, b.hx - 0.25]]) c.box([(from + to) / 2, top - 0.045 + c.rand(-0.008, 0.008), z], [to - from - 0.015, 0.1, (b.hz * 2 - 0.5) / n - 0.015], { color: floor, bevel: 0.025, vary: 0.15 });
  } });
}

/** A platform of boards laid across it, on short logs. */
function deck(c: Clay, b: Block, color = '#7a5b3f', walkway = false): void {
  c.at([b.x, b.y, b.z], b.turn, () => {
    const n = Math.max(3, Math.round((b.hx * 2) / 0.4));
    c.part(walkway ? 2 : 0, () => {
      for (const z of [-0.6, 0.6]) c.box([0, -b.hy - 0.05, z * b.hz], [b.hx * 2 - 0.2, 0.14, 0.16], { color: DARK });
    });
    for (let i = 0; i < n; i++) c.box([((i + 0.5) / n - 0.5) * b.hx * 2, c.rand(-0.012, 0.012), c.rand(-0.06, 0.06)], [(b.hx * 2) / n - 0.025, b.hy * 2, b.hz * 2 + c.rand(-0.12, 0.12)], { color, grain: 2, rough: 0.012, turn: [0, c.rand(-0.025, 0.025), 0] });
  });
}

function bed(c: Clay, b: Block, blanket: string, iron = false): void {
  c.at([b.x, b.y - b.hy, b.z], b.turn, () => {
    const [w, h, d] = [b.hx * 2, b.hy * 2, b.hz * 2];
    if (iron) for (const [z, up] of [[-1, 0.62], [1, 0.34]]) {
      for (const x of [-1, 1]) c.beam([x * (w / 2 - 0.04), 0, z * (d / 2 - 0.03)], [x * (w / 2 - 0.04), h + up, z * (d / 2 - 0.03)], 0.07, 0.07, { color: '#8d9896', pattern: SMOOTH });
      for (const y of [h + up - 0.05, h + 0.12]) c.beam([-w / 2, y, z * (d / 2 - 0.03)], [w / 2, y, z * (d / 2 - 0.03)], 0.06, 0.06, { color: '#8d9896', pattern: SMOOTH });
    } else {
      c.box([0, h * 0.95, -d / 2 + 0.06], [w, h * 1.9, 0.14], { color: OAK, bevel: 0.05 });
      c.box([0, h * 0.55, d / 2 - 0.05], [w, h * 1.1, 0.12], { color: OAK, bevel: 0.04 });
    }
    c.box([0, h * 0.34, 0], [w - 0.075, h * 0.36, d - 0.115], { color: iron ? '#5c6664' : OAK, pattern: iron ? SMOOTH : PLANKS });
    c.box([0, h * 0.74, 0], [w - 0.1, h * 0.5, d - 0.2], { color: '#b0a48c', pattern: PLASTER, bevel: 0.1, vary: 0.05 });
    c.box([0, h * 0.8, d * 0.14], [w + 0.03, h * 0.52, d * 0.62], { color: blanket, pattern: PLASTER, bevel: 0.1, rough: 0.03 });
    c.box([c.rand(-0.1, 0.1), h + 0.07, -d / 2 + 0.42], [w * 0.62, 0.17, 0.42], { color: '#c2b8a2', pattern: PLASTER, bevel: 0.08, turn: [0.08, c.rand(-0.2, 0.2), 0] });
  });
}

/** Lines of light in the shape of letters. */
const LETTERS: Record<string, [number, number, number, number][]> = {
  H: [[0, 0, 0, 1], [1, 0, 1, 1], [0, 0.5, 1, 0.5]], O: [[0, 0, 0, 1], [1, 0, 1, 1], [0, 0, 1, 0], [0, 1, 1, 1]], T: [[0.5, 0, 0.5, 1], [0, 1, 1, 1]],
  E: [[0, 0, 0, 1], [0, 0, 1, 0], [0, 0.5, 0.8, 0.5], [0, 1, 1, 1]], L: [[0, 0, 0, 1], [0, 0, 1, 0]],
};
function neon(c: Clay, text: string, high: number, wide: number, step: number, dead: number, fallen: number): void {
  [...text].forEach((l, i) => {
    const x = (i - (text.length - 1) / 2) * step;
    c.at([x, i === fallen ? -0.16 : 0, 0.12], [0, 0, i === fallen ? -0.32 : 0], () => {
      for (const [x0, y0, x1, y1] of LETTERS[l]) {
        const [a, b]: P3[] = [[(x0 - 0.5) * wide, (y0 - 0.5) * high, 0], [(x1 - 0.5) * wide, (y1 - 0.5) * high, 0]];
        c.beam(a, b, 0.22, 0.16, { color: '#40302a', pattern: SMOOTH, bevel: 0.05 });
        c.beam([a[0], a[1], 0.09], [b[0], b[1], 0.09], 0.11, 0.1, i === dead ? { color: '#5b3a34', pattern: SMOOTH } : { color: '#ff6a3c', pattern: GLOW, vary: 0 });
      }
    });
  });
}

/** Striped cloth over a window. */
function awning(c: Clay, w: number, y: number, a: string, b: string, torn = false): void {
  const n = Math.round(w / 0.38);
  for (let i = 0; i < n; i++) {
    const f = (u: number, v: number): P3 => {
      const x = ((i + u) / n - 0.5) * w;
      const k = Math.min(1, v / 0.75);
      const drop = v > 0.75 ? (v - 0.75) / 0.25 : 0;
      const sag = 0.07 * Math.sin((x / w + 0.5) * Math.PI) * k + (torn && i > n - 3 ? 0.35 * k : 0);
      return [x, y - k * 0.42 - sag - drop * (0.12 + 0.11 * Math.sin(u * Math.PI)), 0.15 + k * 0.95 + drop * 0.02];
    };
    c.sheet(f, 3, 4, { color: i % 2 ? a : b, pattern: CANVAS, light: (_u, v) => 1.1 - v * 0.3 });
  }
  c.sheet((u, v) => [(u - 0.5) * (w - 0.06), y - v * 0.42 - 0.07 * Math.sin(u * Math.PI) * v - 0.05 - (torn && u > 0.8 ? 0.3 * v : 0), 0.15 + v * 0.93], 8, 3, { color: '#4a3a30', pattern: CANVAS, flip: true });
  c.box([0, y + 0.01, 0.2], [w + 0.14, 0.13, 0.16], { color: OAK, bevel: 0.04, rough: 0.012 });
  for (const s of [-1, 1]) c.sheet((u, v) => [s * (w / 2 - 0.01), y - u * 0.42 - v * (0.1 + 0.36 * (1 - u) + 0.07 * Math.sin(u * 9)), 0.15 + u * 0.95], 5, 2, { color: s > 0 ? a : b, pattern: CANVAS, light: (_u, v) => 1 - v * 0.25 });
  c.tube([[-w / 2, y - 0.41, 1.09], [0, y - 0.48, 1.1], [w / 2, y - (torn ? 0.72 : 0.41), 1.09]], 0.045, { color: OAK, pattern: PLANKS, steps: 6 });
  for (const s of [-1, 1]) c.beam([s * (w / 2 - 0.04), y - 0.62, 0.15], [s * (w / 2 - 0.04), y - 0.46, 1.06], 0.05, 0.05, { color: METAL, pattern: IRON });
}

/** A door and not a window, on whichever floor. */
const tallGap = (g: Gap) => g.y1 - g.y0 > 2.3;

/** The boards between two storeys. They have shrunk: whoever is below sees light and feet between them. */
function loftFloor(c: Clay, b: Block, balcony: boolean): void {
  const row = 0.34;
  for (let x = Math.ceil((b.x - b.hx + 0.2) / 1.3) * 1.3; x < b.x + b.hx - 0.1; x += 1.3) c.box([x, b.y - 0.19, b.z], [0.14, 0.2, b.hz * 2], { color: DARK, rough: 0.01 });
  for (let z = Math.floor((b.z - b.hz) / row) * row; z < b.z + b.hz - 0.03; z += row) {
    const [from, to] = [Math.max(z, b.z - b.hz) + 0.022, Math.min(z + row, b.z + b.hz) - 0.022];
    if (to - from < 0.05) continue;
    const cut = b.hx > 1.4 ? c.rand(-0.4, 0.4) * b.hx : b.hx;
    for (const [l, r] of [[-b.hx, cut], [cut, b.hx]]) if (r - l > 0.05) c.box([b.x + (l + r) / 2, b.y + 0.06 + c.rand(-0.006, 0.006), (from + to) / 2], [r - l - 0.012, 0.11, to - from], { color: balcony ? '#7a5b3f' : '#87664a', bevel: 0.02, rough: 0.008, vary: 0.16 });
  }
}

/** The transmitter’s distress call, in Morse over the door. */
function distress(c: Clay, w: number, d: number, door: number): void {
  const red = { color: '#ff5333', pattern: GLOW };
  const amber = { color: '#ffbc65', pattern: GLOW };
  c.at([door, 3.06, d + 0.3], 0, () => {
    for (let i = -4; i <= 4; i++) {
      const dash = Math.abs(i) < 2;
      const x = dash ? i * 0.32 : Math.sign(i) * (0.61 + (Math.abs(i) - 2) * 0.18);
      c.box([x, 0, 0.016], [dash ? 0.24 : 0.095, 0.09, 0.045], red);
    }
  });
  // A pair of reels and tape trailing out of the open deck.
  const side = Math.sign(door);
  c.at([side * (w - 1.33), 1.94, -d + 0.215], 0, () => {
    c.box([0, 0, 0], [1.9, 1.16, 0.12], { color: '#273538', pattern: IRON, bevel: 0.06 });
    for (const x of [-0.46, 0.46]) c.at([x, 0.1, 0.065], [Math.PI / 2, 0, 0], () => {
      c.lathe([0, 0, 0], [[0.38, 0], [0.38, 0.055], [0, 0.055]], 14, { color: '#c4b799', pattern: IRON });
      for (let i = 0; i < 3; i++) {
        const a = i * 2.094 + x;
        c.lathe([0.21 * Math.sin(a), 0.058, 0.21 * Math.cos(a)], [[0.102, 0], [0, 0]], 8, { color: '#272124', pattern: SMOOTH });
      }
      c.lathe([0, 0.06, 0], [[0.057, 0], [0, 0]], 8, red);
    });
    c.box([0, -0.41, 0.07], [0.65, 0.085, 0.03], amber);
    c.tube([[-0.82, 0.04, 0.105], [-0.68, -0.61, 0.14], [-0.33, -0.93, 0.1], [0.16, -0.28, 0.11]], 0.026, { color: '#22181c', steps: 10, sides: 4 });
  });
}

/** Carved in sections, each with a rolled edge. The two halves of the fork share a root. */
function catchSign(c: Clay): void {
  const bone = { color: '#ffe1a6', pattern: PLASTER };
  const green = { color: '#79efba', pattern: GLOW };
  const iron = { color: '#233034', pattern: IRON };
  // Two straps fold over the verge and down behind the spine.
  for (const x of [-1.53, 1.24]) {
    const y = 1.38 - Math.abs(x) * 0.39;
    c.beam([x, 0, 0], [x, y, 0], 0.105, 0.11, { color: '#b57b39' });
    c.box([x, y - 0.08, -0.12], [0.2, 0.13, 0.41], iron);
  }
  c.box([-0.07, 0, 0.09], [3.25, 0.19, 0.16], { color: DARK });
  // Each station gives the distance along the carving and its two edges.
  const carve = (stations: number[][], z: number, depth: number, side = 0, mirror = 1) => {
    const edge = [[1, 0.65], [0.86, 1], [-0.86, 1], [-1, 0.65], [-1, -0.65], [-0.86, -1], [0.86, -1], [1, -0.65]];
    const last = stations.length - 1;
    c.sheet((u, v) => {
      const i = Math.round(v * (last + 2)) - 1;
      const [x, lo, hi] = stations[Math.max(0, Math.min(last, i))];
      const [r, h] = edge[Math.round(u * 8) % 8];
      const k = i < 0 || i > last ? 0 : 1;
      const y = (hi + lo + k * r * (hi - lo)) / 2;
      const d = z + h * depth * k;
      return side ? [y, side * x, d] : [x, mirror * y, d];
    }, 8, last + 2, { ...bone, round: true, flip: side > 0 || mirror < 0, light: (u, v) => 1.1 + 0.14 * Math.sin(v * 12 + u * 5) });
  };
  for (const s of [-1, 1]) {
    carve([[-2.21, 0.54, 0.61], [-2.13, 0.36, 0.65], [-1.97, 0.085, 0.59], [-1.83, 0, 0.49],
      [-1.5, 0, 0.19], [-1.33, 0, 0.07]], 0.22, 0.073, 0, s);
    c.tube([[-1.52, 0, 0.288], [-1.86, 0.22 * s, 0.289], [-2.1, 0.52 * s, 0.288]], (t) => 0.034 * (1 - t),
      { ...green, sides: 5, steps: 4, light: () => 0.56 });
    for (let i = 0; i < 5; i++) {
      const x = 0.78 - i * 0.47, h = 0.69 - i * 0.105;
      carve([[0, x - 0.115, x + 0.095], [0.18 * h, x - 0.09, x + 0.08], [0.55 * h, x - 0.12, x + 0.03],
        [0.94 * h, x - 0.25, x - 0.14], [h, x - 0.25, x - 0.2]], 0.21, 0.06, s);
      c.sheet((u, v) => [x - 0.16 * v * v + (u - 0.5) * 0.055 * (1 - v), s * h * v * 0.86, 0.275],
        1, 4, { ...green, light: (_, v) => 0.72 - 0.63 * v });
    }
  }
  carve([[0.91, -0.36, 0.29], [0.97, -0.55, 0.57], [1.12, -0.59, 0.65], [1.51, -0.26, 0.56],
    [1.79, -0.12, 0.43], [2.23, -0.02, 0.13], [2.27, 0.01, 0.08]], 0.22, 0.115);
  carve([[1.09, -0.54, -0.4], [1.28, -0.56, -0.29], [1.56, -0.47, -0.3], [2.09, -0.24, -0.14], [2.17, -0.18, -0.12]], 0.2, 0.078);
  c.tube([[-1.59, 0, 0.243], [-1.44, 0, 0.272], [0.87, 0, 0.272], [1.05, 0, 0.243]],
    0.052, { ...green, sides: 8, steps: 6, light: (u) => 0.95 + 0.32 * Math.cos(u * Math.PI * 2) });
  c.part(2, () => {
    // The shallow cut behind the cheek and the nostril are painted into the bone.
    c.sheet((u, v) => [1.21 - 0.12 * Math.sin(v * Math.PI) + 0.049 * u * Math.sin(v * Math.PI),
      0.43 - 0.82 * v, 0.339], 1, 8, { color: '#88582e', pattern: PLASTER, flip: true });
    c.at([1.974, 0.145, 0.334], [Math.PI / 2, 0, 0], () => c.lathe([0, 0, 0], [[0.047, -0.014], [0.038, 0.012], [0, 0.012]], 7, iron));
  });
  c.at([1.51, 0.19, 0.332], [Math.PI / 2, 0, 0], () => {
    c.lathe([0, 0, 0], [[0.24, -0.04], [0.212, 0.07], [0.17, 0.08], [0.12, 0.031], [0, 0.03]], 12, { ...iron, wobble: 0.085 });
    c.lathe([0, 0, 0], [[0.124, 0.02], [0.105, 0.074], [0.07, 0.104], [0, 0.11]], 10, green);
  });
}

function fishHouse(c: Clay): void {
  c.at([4.55, 3.79, 0], Math.PI / 2, () => catchSign(c));
  for (const side of [-1, 1]) {
    const z = side * 3;
    for (const x of [-3.4, 3.4]) c.beam([x, 3.56, 3.6 * side], [x, 4.93, 0], 0.21, 0.22, { color: OAK });
    c.box([0, 3.54, z], [7.6, 0.29, 0.32], { color: FRAME });
    for (const s of [-1, 1]) {
      c.beam([3.4 * s, 2.71, z], [2.65 * s, 3.53, z], 0.19, 0.2, { color: FRAME });
      c.beam([3.4 * s, 2.81, z], [3.4 * s, 4.08, side * 2.27], 0.21, 0.2, { color: FRAME });
      c.box([3.4 * s, 3.23, z], [0.43, 0.2, 0.43], { color: '#a77946' });
      c.box([3.4 * s, 3.14, side * 3.47], [0.11, 0.1, 0.76], { color: OAK });
    }
    // Short, uneven cedar ends lap over the old verge.
    c.part(2, () => {
      for (let i = 0; i < 5; i++) {
        const a = i * 0.82, b = a + 0.808;
        const at = (t: number): P3 => [4.422, 5.19 - 0.39 * t + 0.012 * Math.sin(i * 5), side * t];
        c.beam(at(a), at(b), 0.118, 0.255 + 0.036 * Math.cos(i * 4), { color: i % 3 ? '#916340' : '#936947', bevel: 0.024 });
      }
    });
    for (const x of [-3.4, 3.4]) c.lathe([x, 3.14, side * 3.79], [[0.04, -0.042], [0.092, 0], [0.04, 0.042]], 6, { color: '#c69556' });
    const cord = (t: number): P3 => [6.8 * (t - 0.5), 3.14 - 1.06 * t * (1 - t), side * 3.81];
    c.tube(Array.from({ length: 7 }, (_, i) => cord(i / 6)), 0.034, { color: '#dfb572', sides: 4, steps: 12 });
    for (let i = 1; i < 6; i++) {
      const p = cord(i / 6);
      c.lathe(p, [[0.07, -0.124], [0.054, 0.02], [0, 0.032]], 4, { color: '#bf8039' });
      c.lathe(p, [[0.139, -0.258], [0.159, -0.22]], 7, { color: '#695332' });
      c.lathe(p, [[0, -0.37], [0.115, -0.325], [0.155, -0.221], [0.104, -0.112], [0.04, -0.092]], 7,
        { color: '#79e8bd', pattern: GLOW, light: (u, v) => 0.16 + 0.68 * v + 0.11 * Math.sin(6.28 * u) });
    }
  }
  c.part(2, () => {
    // The boards stop at the sill and lintel, leaving the full window open.
    for (const s of [-1, 1]) {
      const z = 3 + s * 0.155;
      for (const [a, b, low, high, n] of [[-3.23, -1.85, 0.42, 2.98, 8], [-0.15, 3.23, 0.42, 2.98, 8],
        [-1.85, -0.15, 0.42, 1.3, 3], [-1.85, -0.15, 2.6, 2.98, 1]]) {
        for (let i = 0; i < n; i++) c.sheet((u, v) => [a + u * (b - a), low + (i + v * 0.95) * (high - low) / n, z + s * 0.022 * (1 - v)],
          1, 1, { color: i % 3 ? '#506e62' : '#58776a', pattern: PLANKS, flip: s < 0 });
      }
      for (const x of [-1.93, -0.07]) c.box([x, 1.94, z], [0.16, 1.62, 0.14], { color: FRAME });
    }
    for (const y of [1.23, 2.67]) c.box([-1, y, 3], [1.86, 0.14, 0.51], { color: FRAME });
    for (let i = 0; i < 7; i++) c.sheet((u, v) => [-3.553 - 0.024 * (1 - v), 0.42 + (i + v * 0.95) * 0.368, -2.77 + u * 3.54],
      1, 1, { color: '#477979', pattern: PLANKS });
    for (const z of [-2.72, 0.72]) c.box([-3.55, 1.7, z], [0.13, 2.58, 0.15], { color: FRAME });
    for (const y of [0.49, 2.93]) c.box([0, y, 3], [6.57, 0.145, 0.39], { color: OAK });
    c.tube([[0, 4.83, 0], [0, 2.99, 0]], 0.022, { color: DARK, sides: 4 });
    c.lathe([0, 2.8, 0], [[0, -0.17], [0.1, -0.13], [0.126, -0.01], [0.09, 0.11]], 8, { color: '#ffb452', pattern: GLOW });
    c.lathe([0, 2.8, 0], [[0, 0.085], [0.23, 0.09], [0.08, 0.19], [0, 0.22]], 8, { color: '#75412b', pattern: IRON });
  });
  c.part(2, () => c.at([-3.25, 0, -1], Math.PI / 2, () => {
    for (let i = 0; i < 7; i++) {
      const y = 0.42 + i * 0.368;
      c.tile([-1.69, y, 0.036], [1.69, y, 0.036], [1.69, y + 0.362, 0.016], [-1.69, y + 0.362, 0.016], 0.032, { color: '#477979' });
    }
    for (const x of [-1.69, 1.69]) c.box([x, 1.7, 0.055], [0.14, 2.56, 0.12], { color: FRAME });
    c.box([0, 2.94, 0.05], [3.64, 0.13, 0.2], { color: OAK });
    c.box([1.01, 2.46, 0.09], [1.21, 0.16, 0.13], { color: FRAME });
    for (let i = 0; i < 4; i++) {
      const x = 0.58 + i * 0.28;
      const h = 2.19 - (i % 3) * 0.095;
      c.tube([[x, 2.48, 0.16], [x, h, 0.18]], 0.017, { color: '#e9c994', sides: 4 });
      c.lathe([x, h, 0.18], [[0, -0.22], [0.068, -0.13], [0.062, -0.055], [0, 0.025]], 6, { color: i % 2 ? '#f5c055' : '#f16e34' });
      c.lathe([x, h, 0.18], [[0.062, -0.15], [0.072, -0.095]], 6, { color: '#fff2ca' });
    }
    c.at([-0.62, 2, 0.176], 0, () => {
      for (let i = 0; i < 8; i++) c.sheet((u, v) => {
        const a = (i + u) * Math.PI / 4, b = v * Math.PI * 2;
        const r = 0.63 + 0.145 * Math.cos(b);
        return [r * Math.sin(a), r * Math.cos(a), 0.13 * Math.sin(b)];
      }, 3, 6, { color: i % 2 ? '#be4323' : '#ffecc1', pattern: CANVAS });
      c.rope([-0.25, 0.7, 0.08], [0, 0.92, -0.075], 0, 0.025);
      c.rope([0, 0.92, -0.075], [0.25, 0.7, 0.08], 0, 0.025);
    });
  }));
}

/** Paper lanterns for dinner for two. One setting has been swept off the table. */
function supperGrove(c: Clay, spot: Spot): void {
  // Tie the line to the actual trunks, allowing for their lean and the height of the ground.
  const palms = DECOR.filter((p) => p.kind === 'palm' && Math.hypot(p.x - spot.x, p.z - spot.z) < 15);
  const tie = (side: number): P3 | undefined => {
    const [sin, cos] = [Math.sin(spot.turn), Math.cos(spot.turn)];
    let best = Infinity;
    let end: P3 | undefined;
    for (const p of palms) {
      const dx = p.x - spot.x + 0.67 * p.scale * Math.cos(p.turn);
      const dz = p.z - spot.z - 0.67 * p.scale * Math.sin(p.turn);
      const x = dx * cos - dz * sin, z = dx * sin + dz * cos;
      const y = p.y - spot.y + 5.04 * p.scale;
      const score = Math.hypot(x - side * 7, z + 1);
      if (x * side > 3 && y > 4.45 && score < best) { best = score; end = [x, y, z]; }
    }
    return end;
  };
  const a = tie(-1), b = tie(1);
  if (a && b) c.part(1, () => {
    const point = (t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 2.4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    c.sheet((u, v) => { const [x, y, z] = point(u); return [x, y + 0.048 * v, z]; }, 10, 1, { color: OAK });
    for (let i = 1; i < 8; i++) c.at(point(i / 8), 0, () => {
      const color = i === 6 ? '#6d3930' : i % 2 ? '#ff673b' : '#ffc163';
      c.lathe([0, 0, 0], [[0.15, -0.78], [0.42, -0.4], [0.13, 0]], 5, { color, pattern: i === 6 ? CANVAS : GLOW, light: (_u, v) => 0.28 + 0.54 * Math.sin(v * Math.PI) });
      c.part(2, () => {
        for (const y of [-0.8, -0.07]) c.lathe([0, y, 0], [[0, 0], [0.17, 0.08]], 5, { color: DARK });
        c.lathe([0, -0.8, 0], [[0.06, -0.22], [0.024, 0]], 4, { color: '#b44129' });
      });
    }, i === 4 ? 1.28 : 0.82);
  });
  c.part(2, () => c.at([1.2, 0.82, -1.6], 0.4, () => {
    c.sheet((u, v) => [(u - 0.5) * 1.45, 0.01 * Math.cos(u * 18) - Math.max(0, Math.abs(v - 0.5) - 0.33) * 1.7, (Math.min(0.84, Math.max(0.16, v)) - 0.5) * 1.7], 10, 6, { color: '#af4937', flip: true });
    for (const [x, y, z] of [[-0.44, 0.02, 0.05], [0.66, -0.8, 0.84]]) c.lathe([x, y, z], [[0, 0], [0.16, 0], [0.24, 0.05], [0.21, 0.06], [0, 0.02]], 10, { color: '#efe0b0', pattern: SMOOTH });
    c.lathe([0, 0, 0], [[0.1, 0], [0.085, 0.2], [0, 0.2]], 8, { color: '#ffb960', pattern: GLOW });
    c.blob([0, 0.24, 0], [0.035, 0.085, 0.035], { color: '#fff0bd', pattern: GLOW, fine: 5 });
  }));
}

/** A strip painted on a wall or the face of a sign. */
function stripe(c: Clay, x: number, y: number, z: number, w: number, h: number, color: string, light = 1): void {
  c.sheet((u, v) => [x + w * (u - 0.5), y + h * (v - 0.5), z], 1, 1, { color, pattern: GLOW, light: () => light });
}

/** A cold rim around the cross and a flatline on the last chart in reception. */
function nightShift(c: Clay): void {
  const pulse = (x: number, y: number, z: number, size: number) => {
    const points = [[-1.6, 0], [-1, 0], [-0.82, 0.13], [-0.64, -0.07], [-0.49, 0.51], [-0.32, -0.26], [-0.17, 0], [1.6, 0]];
    for (let i = 1; i < points.length; i++) {
      const [a, b] = points[i - 1], [d, e] = points[i];
      const width = 0.031 / Math.hypot(d - a, e - b);
      c.sheet((u, v) => [x + (a + u * (d - a) + (v - 0.5) * (e - b) * width) * size,
        y + (b + u * (e - b) - (v - 0.5) * (d - a) * width) * size, z], 1, 1, { color: '#88dfef', pattern: GLOW, flip: true });
    }
  };
  c.part(1, () => {
    for (const s of [-1, 1]) c.sheet((u, v) => [-4 + s * u * 1.77, 3.75 - u * 0.51 + v * 0.09, 7.51], 1, 1, { color: '#b8ecff', pattern: GLOW });
    // Rim of the enamel cross, clear of the canopy below it.
    c.sheet((u, v) => {
      const a = u * Math.PI * 2, r = 1.62 + 0.083 * v;
      return [-4 + Math.sin(a) * r, 5.95 + Math.cos(a) * r, 6.733];
    }, 36, 1, { color: '#b8ecff', pattern: GLOW, light: () => 0.65 });
  });
  c.part(2, () => {
    const dark = { color: '#23404d', pattern: IRON };
    c.box([-4, 2.03, 0.482], [3.27, 1.58, 0.09], { ...dark, bevel: 0.04 });
    stripe(c, -4, 2.03, 0.533, 3.05, 1.36, '#366173', 0.48);
    for (let i = 0; i < 13; i++) stripe(c, -5.44 + i * 0.24, 2.03, 0.54, 0.008, 1.34, '#83adbc', 0.45);
    for (let i = 0; i < 6; i++) stripe(c, -4, 1.43 + i * 0.24, 0.541, 3, 0.008, '#83adbc', 0.45);
    pulse(-4, 2.04, 0.552, 0.9);
    // The paper has run out of the printer and curled against the tiles.
    c.sheet((u, v) => [-3.14 + 0.51 * u + 0.12 * v, 1.42 - 1.24 * v, 0.56 + 0.07 * Math.sin(v * 12) + 0.22 * v], 2, 14, { color: '#e6dabb', pattern: PLASTER, flip: true });
    for (let i = 0; i < 7; i++) {
      const t = 0.12 * (i + 1);
      stripe(c, -2.89 + 0.12 * t, 1.42 - 1.24 * t, 0.58 + 0.07 * Math.sin(t * 12) + 0.22 * t, 0.37, 0.018, '#203539');
    }
  });
}

/** The club's striped sunset, repeated behind the abandoned bar. */
function lastOrders(c: Clay): void {
  // The bulbs behind the second slat have failed and its right nail has pulled free.
  c.part(1, () => {
    for (const x of [-0.75, 0.75]) c.tube([[x, 3.13, 4.16], [x, 3.39, 4.54], [x, 4.59, 4.54]], 0.05, { color: DARK, sides: 4, steps: 3 });
    for (let i = 0; i < 5; i++) {
      const dead = i === 1;
      c.sheet((u, v) => {
        const h = (i + 0.81 * v) / 4.81;
        const x = (u * 2 - 1) * Math.sqrt(Math.max(0, 1 - h * h));
        return [1.36 * x, 3.73 + h * 1.36 - (dead ? 0.095 * (x + 0.55) : 0), 4.64 + (dead ? 0.09 * u : 0)];
      }, 8, i === 4 ? 4 : 2, {
        color: ['#de7545', '#aa6542', '#df9050', '#e4a957', '#edbd72'][i], pattern: dead ? PLANKS : GLOW,
        light: (u, v) => dead ? 1 : (0.16 + 0.34 * Math.sin(u * 10 + i) ** 2) * (v === 0 || v === 1 ? 0.7 : 1),
      });
    }
    for (let i = 0; i < 3; i++) c.sheet((u, v) => [
      (u - 0.5) * (3.49 - 0.62 * i), 3.58 - 0.13 * i + v * 0.087 + 0.017 * Math.sin(14 * u + i), 4.64,
    ], 8, 1, { color: '#70a4ad', pattern: PLANKS });
  });
  c.part(2, () => {
    // Worn paint across the boards behind the shelves.
    const wear = (u: number, v: number) => 0.86 + 0.19 * Math.sin(34 * u + 2 * v) + 0.16 * Math.cos(47 * v + u);
    for (let i = 0; i < 3; i++) {
      const y = 0.61 + i * 0.62;
      c.sheet((u, v) => [3.84 * (u - 0.5), y + 0.53 * (v - 0.5), -1.42], 8, 3, { color: '#588486', pattern: PLANKS, light: wear });
      c.sheet((u, v) => [3.88 * (u - 0.5), y - 0.27 + 0.035 * v, -1.065], 8, 1, { color: '#d8a364', pattern: PLANKS, light: wear });
    }
    for (let i = 0; i < 2; i++) c.sheet((u, v) => {
      const h = (i * 0.62 + v * 0.53) / 1.15;
      return [0.98 * (u * 2 - 1) * Math.sqrt(Math.max(0, 1 - h * h)), 0.965 + h * 1.15, -1.405];
    }, 8, 6, { color: i ? '#e2a261' : '#c16e42', pattern: PLANKS, light: wear });
    // A drink knocked over, still running down the lip of the bar.
    c.at([0.71, 1.375, 1.42], [0, -0.35, -1.55], () => {
      c.lathe([0, 0, 0], [[0, 0], [0.075, 0], [0.108, 0.29], [0.09, 0.29], [0.07, 0.03]], 10, { color: '#dc975e', pattern: SMOOTH });
      c.lathe([0, 0.22, 0], [[0.106, 0], [0.11, 0.04]], 10, { color: '#ffe9b0', pattern: SMOOTH });
    });
    c.sheet((u, v) => [1.18 + (u - 0.5) * (0.29 + 0.11 * Math.sin(9 * v) - 0.16 * v) + v * 0.14, 1.298 - Math.max(0, v - 0.5) * 0.36, 1.41 + Math.min(v, 0.5) * 0.7], 2, 8, { color: '#bc5529', pattern: SMOOTH, flip: true });
  });
}

/** One carp flying above each house. The torn end trails in the wind. */
function carp(c: Clay, x: number, y: number, color: string): void {
  c.part(1, () => {
    c.tube([[x, y, 0], [x, y + 2.64, 0]], 0.045, { color: OAK, sides: 4 });
    c.at([x, y + 2.48, 0], 0.2, () => {
      const sock = (u: number, v: number): P3 => {
        const a = u * Math.PI * 2;
        const r = 0.41 * (1 - 0.63 * v + 0.32 * Math.sin(v * Math.PI * 1.4));
        return [v * 2.48, Math.cos(a) * r - 0.49 * v * v, Math.sin(a) * r + 0.26 * Math.sin(v * 5)];
      };
      c.sheet(sock, 8, 6, { color, pattern: GLOW, round: true, light: (u, v) => (0.32 + 0.21 * Math.cos(u * Math.PI * 2)) * (v < 0.2 ? 1.3 : 1) });
      for (const s of [-1, 1]) c.sheet((u, v) => [2.4 + u * (0.44 + v * 0.52), -0.46 + s * (0.08 + u * 0.15 + v * (0.14 + 0.22 * u)), -0.25 + 0.16 * u], 3, 1, { color, pattern: GLOW, light: () => 0.48 });
      c.part(2, () => {
        for (const v of [0.03, 0.37, 0.52]) c.sheet((u, t) => {
          const [a, b, d] = sock(u, v + t * 0.045);
          return [a, b + 0.025 * Math.cos(u * Math.PI * 2), d + 0.025 * Math.sin(u * Math.PI * 2)];
        }, 8, 1, { color: '#ffe5ae', round: true });
      });
    });
  });
}

/** The rack was full. Two fish and five loops of twine are all that remain. */
function catchLeft(c: Clay, spot: Spot, slab: Block, color: string): void {
  const opening = spot.gaps.find((g) => !g.side && g.z < 0 && g.y0 < 1.2);
  if (!opening) return;
  const x = (opening.x > 0 ? -1 : 1) * (slab.hx - 1.64);
  c.part(2, () => c.at([x, 2.88, opening.z + 0.265], 0, () => {
    c.box([0, 0, 0], [2.03, 0.13, 0.09], { color, bevel: 0.025 });
    for (let i = -3; i <= 3; i++) {
      const hung = i === -1 || i === 2;
      const h = hung ? 0.12 : 0.24 + 0.09 * Math.sin(i * 5);
      const at = i * 0.28;
      c.tube([[at - 0.05, 0, 0.04], [at, -h, 0.064], [at + 0.05, 0, 0.04]], 0.014, { color: '#d8bc84', sides: 4, steps: 4 });
      if (hung) c.at([at, -0.34, 0.06], [0, 0, i * 0.09], () => fish(c, '#bdc8b3'), [1.16, 0.91, 0.88]);
    }
  }));
}

/** Firelight through the canvas. A patch of each tent is visible from both sides of the ring. */
function flysheets(c: Clay, spot: Spot): void {
  for (const t of DECOR) {
    if (t.kind !== 'tent' || Math.abs(Math.hypot(t.x - spot.x, t.z - spot.z) - 9.4) > 0.05) continue;
    c.part(1, () => c.at([t.x, t.y, t.z], t.turn, () => {
      for (const s of [-1, 1]) c.sheet((u, v) => {
        const a = 0.07 + 0.86 * u, b = 0.05 + 0.7 * v, dip = Math.sin(a * Math.PI);
        return [s * (0.055 + 1.28 * b ** 0.9 - (0.1 + 0.08 * dip) * Math.sin(b * Math.PI)),
          1.72 * (1 - b) - 0.24 * dip * (1 - b) - 0.11 * Math.sin(b * Math.PI) + 0.05 * b * Math.abs(Math.sin(a * Math.PI * 3)) + 0.026,
          (a - 0.5) * (2.9 + 0.25 * b)];
      }, 5, 3, { color: '#ffa34b', pattern: GLOW, light: (u, v) => 0.055 + 0.42 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI) });
      // Lantern glow through the intact back, never across the entrance flaps.
      c.sheet((u, v) => {
        const b = 0.09 + v * 0.8;
        return [(u - 0.5) * 2.17 * b, 1.7 * (1 - b) - 0.11 * Math.sin(b * Math.PI), -1.47 - 0.125 * b - 0.064 * Math.sin(u * Math.PI) * b];
      }, 4, 3, { color: '#ff9947', pattern: GLOW, light: (u, v) => 0.08 + 0.35 * Math.sin(u * Math.PI) * v });
    }));
  }
}

const villagePaint = ['#e67842', '#509eb9', '#ecb447', '#48af9c', '#b76476'];
const houseColor = (spot: Spot) => villagePaint[SPOTS.filter((s) => s.kind === 'Fishing Village' && slabOf(s)).findIndex((s) => s.x === spot.x && s.z === spot.z) % villagePaint.length];

function hut(c: Clay, spot: Spot, slab: Block, top: Roof | undefined): void {
  const village = spot.kind === 'Fishing Village';
  const wall = village ? houseColor(spot) : spot.blocks.find(isWall)!.color;
  const paint = village ? [faded(wall, 0.95, 0.78), faded(wall, 0.85, 0.68), faded(wall, 0.8, 0.86), '#75583e'] : [faded(wall, 0.6, 0.72), faded(wall, 0.55, 0.64), faded(wall, 0.5, 0.78), '#75583e'];
  footing(c, slab, '#7b5c40');
  let porch: Block | undefined;
  const upper = spot.gaps.some((g) => g.y0 > 3);
  for (const b of spot.blocks) {
    if (b === slab) continue;
    if (isWall(b)) spot.kind === 'Mill' ? plaster(c, b, '#b8a888') : boards(c, b, paint);
    else if (upper && Math.abs(b.hy - 0.12) < 0.001 && b.y > 3) loftFloor(c, b, b.z > slab.hz);
    else if (upper && b.hx < 0.3 && Math.abs(b.hz - 1.02) < 0.01) {
      // A step: boards down to the ground under a worn tread.
      c.box([b.x, b.y - 0.04, b.z], [b.hx * 2 - 0.05, b.hy * 2 - 0.08, b.hz * 2 - 0.02], { color: '#5d4330', vary: 0.12, bevel: 0.012 });
      c.box([b.x + 0.03, b.y + b.hy - 0.035, b.z], [b.hx * 2 + 0.04, 0.07, b.hz * 2 + 0.05], { color: '#8a6848', vary: 0.15, bevel: 0.02, rough: 0.008 });
    }
    else if (Math.abs(b.hx - 0.21) < 0.01 && Math.abs(b.hz - 0.21) < 0.01) {
      c.box([b.x, b.y + 0.05, b.z], [0.47, b.hy * 2 + 0.2, 0.47], { color: FRAME, bevel: 0.12, rough: 0.02, taper: 0.94, turn: [c.rand(-0.012, 0.012), 0, c.rand(-0.012, 0.012)] });
      for (const y of [0.55, 2.7]) c.box([b.x, y + c.rand(-0.1, 0.1), b.z], [0.52, 0.13, 0.52], { color: '#8d7850', pattern: CANVAS, bevel: 0.05 });
    } else if (b.hy < 0.09 && b.hx > 2) {
      c.box([b.x, b.y, b.z], [b.hx * 2, b.hy * 2, b.hz * 2], { color: DARK });
      for (const t of [-0.32, 0, 0.32]) c.box([b.x, b.y - 0.17, b.z + t * b.hz * 2], [b.hx * 2 - 0.5, 0.2, 0.2], { color: OAK, rough: 0.015 });
    } else if (b.hz > 0.45 && b.hy < 0.24 && b.z > slab.hz - 0.3) {
      porch = b;
      deck(c, { ...b, y: b.y + b.hy - 0.09, hy: 0.09 });
      for (const s of [-1, 1]) c.stones([b.x + s * 0.75, b.y - 0.12, b.z], [0.5, b.hy * 2, 0.75], { color: ROCK, size: 0.6 });
    } else if (b.hy > 0.7 && b.hx < 0.25 && spot.gaps.some((g) => g.y0 < 0.1 && Math.abs(g.side ? b.x - g.x : b.z - g.z) < 0.25 && Math.abs(Math.abs(g.side ? b.z - g.z : b.x - g.x) - g.width / 2 - 0.12) < 0.25)) { c.rand(); c.rand(); } // The door's own frame stands there. The post's two numbers are drawn all the same, or the rest of the hut would change.
    else furniture(c, b);
  }
  const gaps = spot.gaps;
  for (const g of gaps) facing(c, g, slab, (outside, room) => {
    const door = g.y0 < 0.1;
    frame(c, g, door && village ? '#ecd6ac' : door && spot.kind === 'Radio Tower' ? '#b64732' : FRAME, door || tallGap(g) ? { thick: 0.26, deep: 0.5 } : {});
    // The way out to the balcony has lost its door.
    if (!door && tallGap(g)) return;
    if (door) {
      // The door hangs open against the wall.
      const s = c.chance(0.5) ? -1 : 1;
      if (room > 1.3) c.at([s * (g.width / 2 + 0.28), 0.1, 0.24], [0, -s * 0.16, s * 0.035], () => {
        for (let i = 0; i < 4; i++) c.box([s * (0.13 + i * 0.26), 1.28 + c.rand(-0.03, 0.03), 0], [0.25, 2.5, 0.07], { color: '#73513a', bevel: 0.025, vary: 0.15 });
        for (const y of [0.45, 2.05]) c.box([s * 0.52, y, 0.06], [1, 0.17, 0.06], { color: '#59402d' });
        c.beam([s * 0.12, 0.55, 0.06], [s * 0.92, 1.95, 0.06], 0.15, 0.05, { color: '#59402d' });
        c.blob([s * 0.92, 1.2, 0.08], [0.05, 0.05, 0.05], { color: METAL, pattern: SMOOTH, lump: 0 });
      });
      c.beam([-s * (g.width / 2 + 0.3), 2.72, 0.1], [-s * (g.width / 2 + 0.3), 2.8, 0.55], 0.07, 0.07, { color: DARK });
      c.lamp([-s * (g.width / 2 + 0.3), 2.74, 0.5], 1.15);
      if (village) sign(c, 0, 3.32, 0.3);
    } else if (outside) {
      shutters(c, g, faded('#4f7568', 0.7, 0.75), room);
      if (c.chance(0.55)) blind(c, g, undefined, g.y0 < 3);
      else if (c.chance(0.4)) nailed(c, g);
    }
  });
  if (!top) return;
  const thatch = village ? c.chance(0.35) : c.chance(0.5);
  const on = roof(c, top.w, top.d, top.h, top.y - spot.y, { color: village ? faded(wall, 0.83, 0.84) : thatch ? '#86704a' : faded(top.color, 0.55, 0.72), thatch, crossed: true, gable: [paint[1], paint[3], '#654a34'] });
  // A crooked stove pipe.
  if (c.chance(0.6)) {
    const p = on(-1, 0.76, 0.55);
    c.tube([[p[0], p[1] - 0.2, p[2]], [p[0], p[1] + 0.75, p[2]], [p[0] + 0.12, p[1] + 1.15, p[2] - 0.05]], 0.13, { color: METAL, pattern: IRON, sides: 8, steps: 3 });
    c.lathe([p[0] + 0.13, p[1] + 1.2, p[2] - 0.05], [[0.26, 0], [0.24, 0.05], [0.05, 0.2], [0, 0.2]], 8, { color: METAL, pattern: IRON });
  }
  if (spot.kind === 'Radio Tower') {
    const p = on(1, 0.25, 0.7);
    c.beam([p[0], p[1] - 0.1, p[2]], [p[0], p[1] + 0.9, p[2]], 0.1, 0.1, { color: METAL, pattern: IRON });
    c.at([p[0], p[1] + 1, p[2]], [0.7, 0.5, 0], () => c.lathe([0, 0, 0], [[0, 0], [0.4, 0.05], [0.7, 0.2], [0.85, 0.4]], 14, { color: '#8d8a82', pattern: SMOOTH }));
  }
  const [w, d] = [slab.hx - 0.25, slab.hz - 0.25];
  if (village) {
    // Each hut has its own thing on the roof, so you can tell them apart.
    const kind = SPOTS.filter((s) => s.kind === spot.kind && slabOf(s)).findIndex((s) => s.x === spot.x) % 3;
    const p = on(1, kind ? 0.3 : 0.5, 1);
    if (kind === 0) c.at([p[0], p[1] + 0.75, 0], [0, Math.PI / 2, 0.06], () => {
      // A big wooden fish.
      c.sheet((u, v) => { const a = u * Math.PI * 2; const r = Math.sin(Math.min(1, v * 1.12) * Math.PI) ** 0.75 * (1 - v * 0.35); return [Math.cos(a) * 0.17 * r, Math.sin(a) * 0.62 * r, (v - 0.5) * 2.7]; }, 12, 12, { color: '#8aa09b', pattern: PLANKS, round: true, light: (u) => 0.85 + 0.3 * Math.max(0, Math.sin(u * 6.28)) });
      // A forked tail, a ragged back fin, a side fin and an open mouth, all cut from board.
      const fin = (f: (u: number, v: number) => [number, number], x = 0) => { for (const s of [-1, 1]) c.sheet((u, v) => { const [y, z] = f(u, v); return [x + s * 0.045 * Math.sin(Math.PI * Math.min(1, Math.max(0, v * 0.9 + 0.05))), y, z]; }, 8, 4, { color: '#a5523f', pattern: PLANKS, flip: s < 0 }); };
      for (const s of [-1, 1]) fin((u, v) => [s * (0.04 + u * 0.78) + (v - 0.5) * 0.12 * (1 - u), 1.12 + u * (0.55 + 0.3 * u) + v * (0.42 * (1 - u) + 0.14)]);
      fin((u, v) => [0.5 + v * (0.42 * Math.sin(Math.min(1, u * 1.25) * Math.PI * 0.8) + 0.07 * Math.abs(Math.sin(u * 12))), -0.75 + u * 1.25 + v * 0.25]);
      for (const s of [-1, 1]) fin((u, v) => [-0.12 - u * 0.4 + v * 0.05, -0.45 + u * 0.4 + v * 0.42 * (1 - u * 0.5)], s * 0.2);
      c.tube([[-0.13, -0.22, -1.12], [0, -0.13, -1.33], [0.13, -0.22, -1.12]], 0.05, { color: '#2a1a15', pattern: SMOOTH, steps: 6 });
      c.sheet((u, v) => { const a = u * Math.PI * 2; const z = -0.72 + v * 0.1; const r = 0.13; return [Math.cos(a) * (r + 0.045), Math.sin(a) * 0.56, z]; }, 16, 1, { color: '#cdbf9c', pattern: PLANKS, round: true });
      for (const s of [-1, 1]) c.blob([s * 0.13, 0.12, -0.95], [0.07, 0.12, 0.12], { color: '#e8dcb4', pattern: SMOOTH, lump: 0 });
      for (const z of [-0.6, 0.6]) c.beam([0, -0.95, z], [0, -0.3, z], 0.1, 0.1, { color: DARK });
    }); else if (kind === 1) c.at([p[0], p[1] - 0.1, 0], [0, 0, 0.09], () => {
      // A look-out pole with a barrel and a rag.
      c.tube([[0, 0, 0], [0.04, 1.6, 0], [0, 3.4, 0]], (t) => 0.13 - t * 0.05, { color: OAK, pattern: PLANKS, sides: 7, steps: 6 });
      c.lathe([0.02, 1.55, 0], [[0, 0], [0.38, 0], [0.46, 0.28], [0.43, 0.62], [0.36, 0.62], [0.36, 0.1]], 12, { color: '#7d5a3c', pattern: PLANKS });
      c.sheet((u, v) => [u * 1.25, 3.3 - v * 0.62 * (1 - u * 0.4) - 0.1 * Math.sin(u * 6), 0.1 * Math.sin(u * 8)], 8, 2, { color: '#8a3a33' });
    }); else c.at([on(-1, 0.42, 0.62, 0.2)[0], on(-1, 0.42, 0.62, 0.55)[1], on(-1, 0.42, 0.62, 0.5)[2]], [0.62, 0, 0], () => {
      // An old boat, upside down, mends the hole.
      c.sheet((u, v) => { const k = Math.max(0, 1 - Math.abs(u * 2 - 1) ** 2.2); const a = v * Math.PI; return [(u - 0.5) * 3.3, Math.sin(a) * 0.62 * k ** 0.5 + 0.12 * (u * 2 - 1) ** 2, Math.cos(a) * 0.78 * k ** 0.6]; }, 14, 8, { color: '#7a3a32', pattern: PLANKS, rest: (u, v) => [u * 3.3, v * 1.8, 0.2] });
      c.tube([[-1.6, 0.14, 0], [-0.8, 0.6, 0], [0, 0.66, 0], [0.8, 0.6, 0], [1.6, 0.14, 0]], 0.06, { color: '#b5a684', pattern: PLANKS });
      for (const x of [-0.8, 0.7]) c.rope([x, 0.1, -0.85], [x, 0.1, 0.85], -0.42, 0.035);
    });
  }
  if (village) c.part(2, () => seaside(c, w, d, porch ? porch.x : 0, upper));
  if (upper) loftRoom(c);
  // Weeds and moss round the foot.
  for (let i = 0; i < 4; i++) {
    const s = c.chance(0.5) ? 1 : -1;
    const x = c.rand(-w, w * 0.4);
    c.moss([x, -0.02, -d * s - s * 0.35], [x + c.rand(0.6, 1.6), -0.02, -d * s - s * 0.35], 0.12);
  }
}

/** The hall where the moon is caught (render/moonheads.ts): fitted stone, a floor of slabs, a roof in steps. Older than anything else here. */
function stoneHall(c: Clay, spot: Spot, slab: Block): void {
  const top = slab.y + slab.hy;
  c.stones([slab.x, slab.y - 0.08, slab.z], [slab.hx * 2, slab.hy * 2 - 0.1, slab.hz * 2], { color: '#5f574f', size: 1.1, rows: 2 });
  const [nx, nz] = [6, 5];
  c.part(1, () => { for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) c.box([((i + 0.5) / nx - 0.5) * slab.hx * 2, top - 0.055 + c.rand(-0.006, 0.004), ((k + 0.5) / nz - 0.5) * slab.hz * 2], [slab.hx * 2 / nx - 0.03, 0.1, slab.hz * 2 / nz - 0.03], { color: c.pick(['#6d655b', '#746b60', '#665e57']), pattern: STONE, bevel: 0.03, rough: 0.006 }); });
  for (const b of spot.blocks) {
    if (b === slab) continue;
    const s: P3 = [b.hx * 2, b.hy * 2, b.hz * 2];
    if (isWall(b)) c.stones([b.x, b.y, b.z], s, { color: ROCK, size: 0.85, rough: 0.02, gap: 0.012 });
    else if (b.hx > 1.4 && b.hz > 1) {
      // The ceiling is one plain slab from below, and the steps above are cut stones.
      const first = b.y - b.hy < 3.35;
      c.box([b.x, b.y, b.z], [s[0] - 0.5, s[1] - 0.01, s[2] - 0.5], { color: '#59514a', pattern: STONE, bevel: 0.04 });
      for (const k of [-1, 1]) {
        c.stones([b.x, b.y, b.z + k * (b.hz - 0.2)], [s[0], s[1], 0.42], { color: ROCK, size: 1.05, rows: 1 });
        c.stones([b.x + k * (b.hx - 0.2), b.y, b.z], [s[2] - 0.8, s[1], 0.42], { turn: Math.PI / 2, color: ROCK, size: 1.05, rows: 1 });
        c.moss([b.x - b.hx * c.rand(0.2, 0.9), b.y + b.hy, b.z + k * b.hz], [b.x + b.hx * c.rand(0, 0.8), b.y + b.hy, b.z + k * b.hz], 0.14, first ? 0.8 : 0.35);
      }
    } else c.pier([b.x, b.y, b.z], s, { turn: b.turn, color: '#80766a' });
  }
  for (const g of spot.gaps) facing(c, g, slab, () => {
    if (g.y0 >= 0.1) return;
    // Two posts and a stone across them.
    for (const s of [-1, 1]) c.box([s * (g.width / 2 + 0.09), g.y1 / 2, 0], [0.24, g.y1, 0.44], { color: '#8a7f70', pattern: STONE, bevel: 0.05, rough: 0.012 });
    c.box([0, g.y1 + 0.13, 0.02], [g.width + 0.75, 0.32, 0.5], { color: '#8a7f70', pattern: STONE, bevel: 0.07, rough: 0.015 });
  });
}

/** Nets, floats and oars on the walls of a fishing hut. */
function seaside(c: Clay, w: number, d: number, door: number, upper: boolean): void {
  // The two-storey house has a window on this wall. Hang the net on the front half, clear of the shutters.
  const span = upper ? d / 2 : d;
  c.at([w + 0.2, 0, upper ? d / 2 : 0], Math.PI / 2, () => {
    c.net((u, v) => [(u - 0.5) * span * 1.5, 2.95 - v * (1.9 - 0.7 * Math.abs(u - 0.4)) - 0.3 * Math.sin(u * Math.PI) * (1 - v), 0.06 + 0.16 * Math.sin(v * Math.PI) + 0.02 * Math.sin(u * 20)], 11, 8, 0.03);
    for (let i = 0; i < 4; i++) {
      const x = (i / 3 - 0.5) * span * 1.3;
      const y = 2.75 - c.rand(0, 1.1);
      c.beam([x, 3, 0.1], [x, y + 0.15, 0.2], 0.03, 0.03, { color: '#8d7850', pattern: CANVAS });
      c.lathe([x, y - 0.24, 0.24], [[0, 0], [0.12, 0.04], [0.16, 0.16], [0.13, 0.3], [0, 0.38]], 9, { color: i % 2 ? '#8d3a31' : '#b5a684', pattern: SMOOTH });
    }
  });
  const x = door > 0 ? -w + 0.75 : w - 0.75;
  for (const s of [-1, 1]) {
    c.beam([x - s * 0.42, 0.25, d + 0.26 + s * 0.03], [x + s * 0.42, 2.5, d + 0.26 + s * 0.03], 0.075, 0.075, { color: '#8a6a48' });
    c.box([x + s * 0.47, 2.66, d + 0.26 + s * 0.03], [0.24, 0.62, 0.066], { color: '#8d3a31', pattern: PLASTER, turn: [0, 0, -s * 0.36] });
  }
  // Fish drying under the back eaves.
  c.rope([-w + 0.3, 3.1, -d - 0.42], [w - 0.3, 3.1, -d - 0.42], 0.14);
  for (let i = 0; i < 5; i++) c.at([(i / 4 - 0.5) * (w * 1.6), 2.72 + 0.06 * Math.abs(i - 2), -d - 0.42], [0, c.rand(-0.5, 0.5), 0], () => fish(c, '#76888a'));
}
function fish(c: Clay, color: string): void {
  c.lathe([0, -0.28, 0], [[0, 0], [0.06, 0.05], [0.1, 0.2], [0.08, 0.36], [0.02, 0.46], [0.09, 0.56], [0, 0.55]], 7, { color, pattern: SMOOTH });
}
function sign(c: Clay, x: number, y: number, z: number): void {
  c.box([x, y, z], [1.5, 0.5, 0.1], { color: '#7d6040', bevel: 0.05, rough: 0.03, turn: [0.08, 0, c.rand(-0.06, 0.06)] });
  c.at([x, y, z + 0.08], [0, 0, Math.PI / 2 + 0.06], () => c.at([0, 0, 0], 0, () => fish(c, '#c0b493'), [1.35, 1.6, 0.5]));
}

/** Whatever is left: tables, counters, steps, statues. */
const furniture = (c: Clay, b: Block) => c.part(b.hy > 0.7 ? 1 : 2, () => indoors(c, b));
function indoors(c: Clay, b: Block): void {
  const key = b.color;
  const [w, h, d] = [b.hx * 2, b.hy * 2, b.hz * 2];
  if (key === '#dfd0b4') bed(c, b, c.pick(['#7a4a44', '#4d6468', '#6d6a44']));
  else if (key === '#ffffff') bed(c, b, '#6fa09c', true);
  else if (key === '#9c5a5f' || (key === '#7fd3d8' && h < 0.2 && w < 2)) return; // Pillows come with the beds.
  else if (key === '#97724e' && h < 0.25) deck(c, b);
  else c.at([b.x, b.y, b.z], b.turn, () => {
    if (h > 1.4 && w < 0.5) {
      c.tube([[0, -h / 2 - 0.1, 0], [c.rand(-0.03, 0.03), 0, 0], [0, h / 2, 0]], 0.235, { color: '#8a6a46', pattern: PLANKS, sides: 8, steps: 4 });
      for (const y of [-0.3, 0.1, 0.5]) c.lathe([0, y * h, 0], [[0.235, 0], [0.275, 0.05], [0.235, 0.1]], 8, { color: '#6b4f34', pattern: PLANKS });
      return;
    }
    // A chest of boards with a thick top.
    const n = Math.max(2, Math.round(w / 0.42));
    c.box([0, -0.06, 0], [w - 0.12, h - 0.12, d - 0.12], { color: '#33261c' });
    for (const s of [-1, 1]) for (let i = 0; i < n; i++) c.box([((i + 0.5) / n - 0.5) * w, -0.05, s * (d / 2 - 0.05)], [w / n - 0.02, h - 0.1, 0.1], { color: faded(key, 0.8, 0.8), grain: 1, bevel: 0.03, rough: 0.008 });
    c.box([0, h / 2 - 0.06, 0], [w + 0.1, 0.14, d + 0.1], { color: faded(key, 0.75, 0.95), bevel: 0.05 });
    for (const x of [-1, 1]) for (const z of [-1, 1]) c.box([x * (w / 2 - 0.04), -0.04, z * (d / 2 - 0.04)], [0.16, h - 0.06, 0.16], { color: OAK, bevel: 0.05 });
  });
}

function* hotel(c: Clay, spot: Spot, slab: Block): Generator<void, void> {
  const wall = faded(spot.blocks.find(isWall)!.color, 0.55, 0.72);
  const [clap, trim, dark] = [[faded(wall, 0.9, 0.92), faded(wall, 0.8, 1), faded(wall, 0.9, 0.84)], '#9c8e76', '#5b4335'];
  const [w, d] = [slab.hx - 0.5, slab.hz - 0.5];
  const up = 3.84;
  footing(c, slab, '#6f4f38', '#82786c');
  yield;
  for (const b of spot.blocks) {
    yield;
    if (b === slab) continue;
    const [bw, bh, bd] = [b.hx * 2, b.hy * 2, b.hz * 2];
    if (isWall(b)) {
      const inner = Math.abs(b.x) < w - 0.5 && Math.abs(b.z) < d - 0.5;
      // Each room has walls of its own: the corridor's old rose, the kitchen's bare white.
      if (inner) plaster(c, b, b.y > up || b.x > 0 ? '#8c8069' : b.x < -8 ? '#6c705f' : '#77564c', undefined, b.y > up || b.x > 0 ? 0.4 : 9);
      else if (b.y > up) boards(c, b, clap, { row: 0.3, gone: 0.015 });
      else plaster(c, b, wall, '#7d5f4c', 0.9);
      if (b.y - b.hy < 0.1 && b.hy > 0.4) along(c, b, (long, deep) => {
        const n = Math.max(1, Math.round(long / 0.5));
        for (let i = 0; i < n; i++) c.box([((i + 0.5) / n - 0.5) * long, 0.58 - b.y, 0], [long / n - 0.02, 0.86, deep + 0.08], { color: dark, grain: 1, bevel: 0.03, vary: 0.1 });
        c.box([0, 1.02 - b.y, 0], [long, 0.1, deep + 0.15], { color: OAK });
      });
    } else if (b.color === '#e0705a') {
      // Steps, with what is left of a red carpet.
      const t = 0.31;
      c.box([b.x, b.y, b.z], [bw - 0.02, bh - 0.04, bd - 0.1], { color: dark });
      c.box([b.x - 0.02, b.y + b.hy - 0.05, b.z], [bw + 0.05, 0.1, bd], { color: '#7d5a3f', grain: 2, bevel: 0.03 });
      c.box([b.x - 0.034, b.y + b.hy - 0.03, b.z], [bw + 0.07, 0.08, 1.15], { color: '#7c2f2b', pattern: PLASTER, bevel: 0.025 });
      c.box([b.x - b.hx - 0.01, b.y + b.hy - t / 2, b.z], [0.03, t, 1.15], { color: '#66261f', pattern: PLASTER, bevel: 0.01 });
    } else if (Math.abs(b.hx - 0.3) < 0.01 && bh > 5) {
      c.box([b.x, b.y, b.z], [0.66, bh, 0.66], { color: trim, pattern: PLASTER, bevel: 0.1, rough: 0.012 });
      for (const y of [0.4, up - 0.05, up + 2.95]) c.box([b.x, y, b.z], [0.86, 0.36, 0.86], { color: '#877a65', pattern: PLASTER, bevel: 0.09 });
    } else if (b.color === '#8f3f42') {
      c.at([b.x, b.y + 0.55, b.z + 0.25], [0, 0, -0.012], () => {
        c.box([0, 0, 0], [9.4, 2.2, 0.26], { color: '#4e2c28', bevel: 0.09 });
        for (const y of [-1, 1]) c.box([0, y * 1.1, 0.06], [9.8, 0.26, 0.42], { color: FRAME, bevel: 0.07, rough: 0.02 });
        for (const x of [-1, 1]) c.box([x * 4.75, 0, 0.06], [0.28, 2.4, 0.42], { color: FRAME, bevel: 0.07, rough: 0.02 });
        c.at([0, 0, 0.1], 0, () => neon(c, 'HOTEL', 1.35, 0.95, 1.72, 1, 3));
        for (const x of [-3.4, 3.4]) c.beam([x, -0.9, -0.1], [x, 0.7, -1.7], 0.16, 0.16, { color: DARK });
        c.moss([-4.6, 1.26, 0.05], [-1.8, 1.26, 0.05], 0.17, 0.7);
      });
    } else if (['#a5623f', '#a5623e', '#a5623d', '#8f9a92', '#3b3f42'].includes(b.color)) {
      // In interiors.ts.
    } else if (b.color === '#7c5a4c') {
      // A great chimney up the back, leaning a little, with a lit crack.
      c.at([b.x, b.y - b.hy, b.z], [0, 0, 0.008], () => {
        c.stones([0, bh * 0.2, 0], [bw + 0.5, bh * 0.4, bd + 0.1], { color: '#7c5a4c', size: 0.62, rough: 0.02 });
        c.stones([0, bh * 0.68, 0], [bw - 0.1, bh * 0.56, bd], { color: '#7c5a4c', size: 0.6, rough: 0.02 });
        for (const y of [bh * 0.4, bh * 0.965]) c.box([0, y, 0], [bw + 0.4, 0.3, bd + 0.35], { color: '#82786c', pattern: STONE, bevel: 0.1 });
        for (const x of [-0.45, 0.45]) c.lathe([x, bh, 0], [[0.26, 0], [0.3, 0.1], [0.22, 0.7], [0.27, 0.8], [0.14, 0.8], [0.14, 0.2]], 10, { color: '#6d4a3c', pattern: PLASTER });
        c.moss([-bw / 2, bh * 0.4 + 0.15, -bd / 2 - 0.15], [bw / 2 - 0.3, bh * 0.4 + 0.15, -bd / 2 - 0.15], 0.15, 1);
      });
    } else if (bw > 20 && b.y > up) {
      c.box([0, b.y, 0], [bw, bh, bd], { color: trim, pattern: PLASTER, bevel: 0.1 });
    } else if (b.hy < 0.13 && b.y > 3) {
      c.box([b.x, b.y, b.z], [bw, bh, bd], { color: '#73543a' });
      for (let x = -b.hx + 0.6; x < b.hx; x += 1.5) c.box([b.x + x, b.y - 0.2, b.z], [0.2, 0.2, bd - 0.3], { color: OAK });
    } else if (b.z > slab.hz && b.hy < 0.3) c.stones([b.x, b.y, b.z], [bw, bh, bd], { color: '#8a7f72', size: 0.9 });
    else furniture(c, b);
  }
  yield;
  // The dug up plinth in the hall: a pile of earth, and two spades standing in it.
  c.part(2, () => {
    // The floor is broken open, and the earth is heaped where the statue should have stood.
    // A stone foot, and in its top an empty socket in the shape of what was taken.
    c.blob([0, 0.06, 1.6], [1.16, 0.2, 1.1], { color: '#3a2a1f', pattern: SMOOTH, lump: 0.07, fine: 14 });
    c.stones([0, 0.42, 1.6], [1.46, 0.46, 1.46], { color: '#7f756b', size: 0.7, soft: true, rows: 1 });
    c.box([0, 0.69, 1.6], [1.6, 0.13, 1.6], { color: '#8d8274', pattern: STONE, bevel: 0.05 });
    const shape = (u: number): [number, number] => {
      const a = u * Math.PI * 2;
      const ear = 0.13 * Math.exp(-(((Math.abs(Math.cos(a)) - 0.97) * 9) ** 2));
      const crown = 0.1 * Math.max(0, Math.cos(a * 9)) * Math.max(0, -Math.sin(a)) ** 2;
      const k = 0.5 + ear + crown + (Math.sin(a) > 0.3 ? 0.09 * Math.abs(Math.cos(a)) : 0);
      return [Math.cos(a) * k * 0.92, Math.sin(a) * k * 1.12];
    };
    c.sheet((u, v) => { const [x, z] = shape(u); return [x * v, 0.763, 1.6 + z * v]; }, 44, 2, { color: '#050404', pattern: SMOOTH, round: true, flip: true, light: (_u, v) => 0.4 + v });
    c.tube(Array.from({ length: 45 }, (_, i): P3 => { const [x, z] = shape(i / 44); return [x, 0.765, 1.6 + z]; }), 0.035, { color: '#b0892f', pattern: SMOOTH, sides: 5, steps: 60 });
    for (const x of [-0.17, 0.17]) c.blob([x, 0.762, 1.5], [0.085, 0.008, 0.07], { color: '#3f8a34', pattern: GLOW, lump: 0, fine: 9 });
    c.blob([-1.05, 0.2, 2.45], [0.5, 0.3, 0.42], { color: '#54402f', pattern: SMOOTH, lump: 0.08, fine: 12 });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + c.rand(-0.15, 0.15);
      c.box([Math.sin(a) * 1.12, 0.2, 1.6 + Math.cos(a) * 1.08], [0.24, 0.05, c.rand(0.45, 0.75)], { color: '#6f4f38', bevel: 0.015, turn: [-c.rand(0.25, 0.6), a, c.rand(-0.15, 0.15)], vary: 0.2 });
    }
    for (const [x, y, z, k] of [[-0.75, 0.3, 2.3, 0.42], [0.9, 0.27, 1.05, 0.36], [0.55, 0.25, 2.5, 0.26]]) c.box([x, y, z], [k * 1.2, k * 0.8, k], { color: '#8d8274', pattern: STONE, bevel: 0.08, turn: [0.2, x * 3, 0.15] });
    for (const [x, z, a, b] of [[-0.95, 2.4, 0.16, 0.12], [1.02, 0.75, -0.2, -0.1]]) c.at([x, x < 0 ? 0.42 : 0.12, z], [b, x * 2, a], () => {
      c.beam([0, 0.2, 0], [0, 1.15, 0], 0.07, 0.07, { color: '#8a6a48' });
      c.box([0, 1.18, 0], [0.3, 0.08, 0.08], { color: '#8a6a48', bevel: 0.03 });
      c.box([0, 0.12, 0], [0.27, 0.36, 0.05], { color: '#7f868a', pattern: IRON, bevel: 0.02 });
    });
    for (const x of [-1.3, 1.3]) for (const z of [0.3, 2.9]) {
      c.lathe([x, 0.15, z], [[0, 0], [0.2, 0], [0.18, 0.05], [0.05, 0.09], [0.045, 0.86], [0.09, 0.92], [0.07, 1.02], [0, 1.05]], 10, { color: '#b0892f', pattern: SMOOTH });
      if (x < 0) c.rope([x, 1.02, z], [-x, 1.02, z], 0.22, 0.045, '#8a2f2c');
    }
    c.rope([-1.3, 1.02, 0.3], [-1.3, 1.02, 2.9], 0.22, 0.045, '#8a2f2c');
  });
  yield;
  oldHotel(c);
  yield;
  // The back: a tin roof on brackets over the kitchen door, a lamp, a line of forgotten washing, bare bricks.
  c.at([5.8, 0, -d - 0.15], Math.PI, () => {
    for (let i = 0; i < 9; i++) c.box([(i - 4) * 0.42, 3.14 + c.rand(-0.02, 0.02), 0.86], [0.4, 0.07, 1.75], { color: c.pick(['#5a6663', '#6a5348', '#4e5957']), pattern: IRON, bevel: 0.025, turn: [0.2, 0, c.rand(-0.02, 0.02)] });
    c.box([0, 2.93, 1.62], [3.9, 0.15, 0.15], { color: OAK, rough: 0.015 });
    for (const s of [-1, 1]) { c.beam([s * 1.75, 2.1, 0.08], [s * 1.75, 2.92, 1.55], 0.13, 0.13, { color: OAK }); c.beam([s * 1.75, 3.2, 0.1], [s * 1.75, 2.9, 1.66], 0.12, 0.12, { color: OAK }); }
    c.moss([-1.7, 3.0, 1.72], [0.2, 3.0, 1.72], 0.12, 0.7);
    c.rope([1.75, 2.9, 1.5], [1.75, 2.62, 1.5], 0, 0.02, '#3a3028');
    c.lamp([1.75, 2.66, 1.5], 1.5);
    // Washing between the chimney and the corner of the house, over your head.
    c.rope([2.1, 3.35, 0.3], [6.6, 3.4, 0.3], 0.16, 0.02);
    for (const [x, w1, l, color] of [[2.9, 0.9, 1.1, '#a39a82'], [3.9, 0.55, 0.75, '#7a4a44'], [4.75, 0.7, 1.25, '#8f9a92']] as [number, number, number, string][]) c.sheet((u, v) => [x + (u - 0.5) * w1, 3.2 - v * l - 0.05 * Math.sin(u * 6), 0.3 + 0.07 * Math.sin(u * 7 + v * 2) * v], 8, 5, { color, pattern: CANVAS, light: (u) => 0.92 + 0.12 * Math.sin(u * 7) });
  });
  yield;
  for (const [x, y, r] of [[6.3, 2.75, 0.55], [-3.3, 1.9, 0.62], [-1.2, 2.7, 0.5]]) c.at([0, 0, -d - 0.142], Math.PI, () => hole(c, x, y, r, wall, '#7d5f4c', w, 3.5));
  c.tube([[-w + 1.2, 0, -d - 0.26], [-w + 1.2, 3.4, -d - 0.26], [-w + 1.3, 6.9, -d - 0.26]], 0.1, { color: '#56605d', pattern: IRON, sides: 8, steps: 4 });
  // A thick band between the floors, and one under the roof.
  for (const [y, out] of [[3.72, 0.32], [up + 2.86, 0.42]]) for (const s of [-1, 1]) {
    c.box([0, y, s * (d + out / 2)], [w * 2 + 0.5, 0.26, out + 0.1], { color: trim, pattern: PLASTER, bevel: 0.08 });
    c.box([s * (w + out / 2), y, 0], [out + 0.1, 0.26, d * 2 + 0.5], { color: trim, pattern: PLASTER, bevel: 0.08 });
    for (let x = -w + 0.7; x < w; x += 0.95) c.box([x, y - 0.22, s * (d + 0.24)], [0.24, 0.24, 0.24], { color: '#877a65', pattern: PLASTER, bevel: 0.05 });
    for (let z = -d + 0.7; z < d; z += 0.95) c.box([s * (w + 0.24), y - 0.22, z], [0.24, 0.24, 0.24], { color: '#877a65', pattern: PLASTER, bevel: 0.05 });
  }
  yield;
  for (const g of spot.gaps) facing(c, g, slab, (outside, room) => {
    if (!outside) return frame(c, g, OAK, { deep: 0.42, thick: 0.22 });
    // The fire escape opens onto the landing, without a window sill, blind or balcony rail.
    const door = tallGap(g);
    frame(c, g, trim, { deep: 0.5, thick: 0.24, sill: !door });
    if (door) return;
    if (g.y0 > 3) {
      shutters(c, g, '#4d6660', Math.max(room, 0.95));
      if (c.chance(0.6)) blind(c, g);
      // A little iron balcony.
      if (g.side || g.z > 0) {
        const r = g.width / 2 + 0.2;
        c.box([0, g.y0 - 0.12, 0.42], [r * 2 + 0.1, 0.12, 0.62], { color: '#877a65', pattern: PLASTER, bevel: 0.04 });
        c.box([0, g.y0 + 0.42, 0.68], [r * 2, 0.07, 0.07], { color: '#35322f', pattern: SMOOTH });
        for (let i = 0; i <= 7; i++) c.beam([(i / 7 - 0.5) * r * 2, g.y0 - 0.08, 0.68], [(i / 7 - 0.5) * r * 2 + c.rand(-0.03, 0.03), g.y0 + 0.42, 0.68], 0.045, 0.045, { color: '#35322f', pattern: SMOOTH });
        if (c.chance(0.5)) c.moss([-r, g.y0 - 0.03, 0.68], [r, g.y0 - 0.03, 0.68], 0.11, 0.6);
      }
    } else {
      // The iron stairs run right past the windows on the left wall.
      if (!g.side || g.x > 0) awning(c, g.width + 0.7, g.y1 + 0.62, '#7b3a32', '#a6987a', c.chance(0.3));
      if (c.chance(0.6)) blind(c, g);
      else if (c.chance(0.5)) nailed(c, g);
    }
  });
  yield;
  // A lit roof over the front door.
  c.at([0, 3.42, d + 1.15], [0.03, 0, 0.012], () => {
    c.box([0, 0, 0], [5.2, 0.34, 2.1], { color: '#5a2f2a', pattern: PLASTER, bevel: 0.1 });
    c.box([0, 0, 1.04], [5.4, 0.46, 0.16], { color: FRAME, bevel: 0.05 });
    for (let i = 0; i < 9; i++) if (i !== 2 && i !== 6) c.blob([(i - 4) * 0.6, 0, 1.15], [0.075, 0.075, 0.075], { color: '#ffb45a', pattern: GLOW, lump: 0, fine: 6 });
    for (const x of [-2.3, 2.3]) c.rope([x, 0.15, 0.9], [x, 1.6, -0.95], 0.05, 0.04, METAL);
  });
  // The roof: steep sides, a flat top, and windows in it.
  const [y0, hgt, inn] = [up + 3.3, 2.7, 1.9];
  const color = '#4b5560';
  const [rx, rz] = [w + 0.55, d + 0.55];
  c.box([0, y0 + hgt - 0.05, 0], [(rx - inn) * 2 + 0.3, 0.24, (rz - inn) * 2 + 0.3], { color: DARK, bevel: 0.1 });
  yield;
  for (const [turn, a, b] of [[0, rx, rz], [Math.PI / 2, rz, rx], [Math.PI, rx, rz], [-Math.PI / 2, rz, rx]]) c.at([0, y0, 0], turn, () => {
    const on = (x: number, v: number, lift: number): P3 => [x * (a - inn * v), hgt * (v + 0.12 * Math.sin(v * Math.PI) * -1) + 0.05 + lift * 0.5, b - inn * v + lift * 0.85];
    c.sheet((u, v) => on(u * 2 - 1, v, 0), 2, 4, { color: '#241d1a', pattern: PLANKS });
    const rows = 6;
    for (let r = 0; r < rows; r++) {
      const n = Math.round((a * 2) / 0.72) + (r % 2);
      for (let i = 0; i < n; i++) {
        // A hole where the sky comes in.
        if (turn === 0 && Math.hypot((i / n - 0.8) * a * 1.1, r - 3.4) < 1.6 + c.rand(-0.3, 0.3)) continue;
        if (c.chance(0.03)) continue;
        const [x0, x1] = [(i / n) * 2 - 1, ((i + 1) / n) * 2 - 1];
        const [v0, v1, t] = [(r - c.rand(0.05, 0.2)) / rows, Math.min(1, (r + 1.1) / rows), 0.09 * c.rand(1, 1.5)];
        c.part(1, () => c.tile(on(x0 + 0.003, v0, t), on(x1 - 0.003, v0, t), on(x1 - 0.003, v1, 0.02), on(x0 + 0.003, v1, 0.02), t, { color }));
      }
    }
    for (const s of [-1, 1]) c.beam(on(s, 0, 0.05), on(s, 1, 0.05), 0.2, 0.2, { color: DARK, bevel: 0.06 });
    if (turn === 0 || turn === Math.PI) for (const x of turn ? [-5.5, 5.5] : [-7.6]) {
      c.at([x, 0.95, b - 0.95], 0, () => {
        c.box([0, 0, 0], [1.6, 1.6, 1.5], { color: clap[0], pattern: PLASTER });
        c.box([0, 0.02, 0.74], [1, 1.05, 0.06], turn ? { color: '#1d2226', pattern: SMOOTH } : { color: WARM, pattern: GLOW, vary: 0 });
        c.box([0, 0.02, 0.8], [0.09, 1.05, 0.08], { color: trim, pattern: PLASTER }).box([0, 0.02, 0.8], [1, 0.09, 0.08], { color: trim, pattern: PLASTER });
        for (const s of [-1, 1]) c.beam([s * 1.1, 0.62, 0.05], [-s * 0.05, 1.5, 0.05], 0.16, 1.9, { color: DARK });
      });
    }
  });
  yield;
  for (const x of [-w + 3.4, w - 4.6]) {
    c.stones([x, y0 + hgt + 0.7, -1.5], [1.2, 1.7, 1], { color: '#7c5a4c', size: 0.5 });
    c.box([x, y0 + hgt + 1.58, -1.5], [1.45, 0.2, 1.25], { color: '#6d6258', pattern: STONE });
  }
  c.moss([-w - 0.4, y0 + 0.15, d + 0.5], [-w + 4.4, y0 + 0.15, d + 0.5], 0.18, 1.1);
  c.moss([w + 0.5, y0 + 0.12, -d], [w + 0.5, y0 + 0.12, -d + 5], 0.18, 1);
  creeper(c, [w + 0.34, 0.1, d + 0.34], 6.6);
  creeper(c, [-w - 0.34, 0.1, -d - 0.34], 5.2);
}

/** Ivy climbing a corner. `p` is the foot and `out` the way the corner points. */
function creeper(c: Clay, p: P3, high: number): void {
  const [ox, oz] = [Math.sign(p[0]), Math.sign(p[2])];
  for (const side of [0, 1]) for (let i = 0; i < 3; i++) {
    const [s, l] = [c.rand(0.1, 0.9), high * c.rand(0.6, 1)];
    const at = (t: number): P3 => { const d = s + 0.22 * Math.sin(t * 7 + i); return side ? [p[0] - ox * d, p[1] + t * l, p[2] + oz * 0.03] : [p[0] + ox * 0.03, p[1] + t * l, p[2] - oz * d]; };
    c.tube([0, 0.33, 0.66, 1].map(at), (t) => 0.05 * (1 - t * 0.7), { color: '#54442f', pattern: PLANKS, sides: 4, steps: 7 });
  }
  c.ivy(() => {
    const t = c.rand() ** 1.25;
    const d = c.rand(0, 1.5) * (1.1 - t * 0.8);
    const side = c.chance(0.5);
    return side ? { p: [p[0] - ox * d, p[1] + t * high, p[2] + oz * 0.07], n: [0.2 * ox, 0, oz] } : { p: [p[0] + ox * 0.07, p[1] + t * high, p[2] - oz * d], n: [ox, 0, 0.2 * oz] };
  }, Math.round(high * 52), 0.24);
}

/** The edge of the roof, broken at one corner, and what stands on it. */
function* flatRoof(c: Clay, hx: number, hz: number, y: number, teal: string, white: string): Generator<void, void> {
  for (const s of [-1, 1]) {
    // The edge of the roof has come apart, and one corner is gone.
    const run = (long: number, put: (at: number, l: number) => void) => { for (let q = -long / 2; q < long / 2 - 0.3;) { const l = Math.min(long / 2 - q, c.rand(1.7, 3.6)); c.chance(0.12); put(q + l / 2, l - 0.04); q += l; } };
    run(hx * 2 + 0.12, (q, l) => { if (s > 0 && q > hx - 1.9) return; c.box([q, y + 0.2 + c.rand(-0.05, 0.03), s * (hz - 0.14)], [l, 0.5, 0.36], { color: teal, pattern: PLASTER, bevel: 0.11, rough: 0.012, turn: [c.rand(-0.08, 0.08), 0, c.rand(-0.022, 0.022)] }); });
    run(hz * 2 - 0.4, (q, l) => { if ((s > 0 && q > hz - 1.8) || (s < 0 && Math.abs(q - 3.7) < 1.1 + l / 2)) return; c.box([s * (hx - 0.14), y + 0.2 + c.rand(-0.05, 0.03), q], [0.36, 0.5, l], { color: teal, pattern: PLASTER, bevel: 0.11, rough: 0.012, turn: [c.rand(-0.022, 0.022), 0, c.rand(-0.08, 0.08)] }); });
  }
  for (let i = 0; i < 7; i++) c.box([hx - c.rand(0.1, 1.6), y + c.rand(0.02, 0.2), hz - c.rand(0.1, 1.2)], [c.rand(0.3, 0.6), 0.28, c.rand(0.3, 0.5)], { color: i % 3 ? '#80584a' : white, pattern: PLASTER, bevel: 0.07, turn: [c.rand(-0.4, 0.4), c.rand(0, 3), c.rand(-0.4, 0.4)] });
  for (let i = 0; i < 4; i++) c.tube([[hx - 0.3 - i * 0.36, y - 0.1, hz - 0.25], [hx - 0.28 - i * 0.36, y + 0.45, hz - 0.2], [hx - 0.2 - i * 0.33, y + c.rand(0.6, 0.95), hz + c.rand(-0.1, 0.35)]], 0.03, { color: '#5a3a2c', pattern: IRON, sides: 5, steps: 5 });
  for (let i = 0; i < 8; i++) c.box([hx + c.rand(-1.4, 0.7), c.rand(0.02, 0.18), hz + c.rand(0.1, 0.9)], [c.rand(0.25, 0.6), 0.3, c.rand(0.25, 0.5)], { color: i % 3 ? '#80584a' : white, pattern: PLASTER, bevel: 0.07, turn: [c.rand(-0.4, 0.4), c.rand(0, 3), c.rand(-0.4, 0.4)] });
  // A water tank and a vent on the roof.
  c.lathe([5.4, y + 0.75, -2], [[0, 0], [1.15, 0], [1.2, 0.1], [1.2, 1.5], [1.25, 1.55], [0.1, 2.15], [0, 2.15]], 14, { color: '#75604b', pattern: PLANKS });
  for (const h of [0.95, 1.95]) c.lathe([5.4, y + h, -2], [[1.2, 0], [1.26, 0.05], [1.2, 0.1]], 14, { color: METAL, pattern: IRON });
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) c.beam([5.4 + sx * 0.95, y - 0.1, -2 + sz * 0.95], [5.4 + sx * 0.7, y + 0.8, -2 + sz * 0.7], 0.18, 0.18, { color: OAK });
  c.box([7.4, y + 0.4, 3.2], [1.4, 0.8, 1.1], { color: '#6c716d', pattern: IRON, bevel: 0.08 });
  yield;
}

function* hospital(c: Clay, spot: Spot, slab: Block): Generator<void, void> {
  const [white, teal, trim] = ['#a3a99f', '#527a76', '#7d8a84'];
  const [w, d] = [slab.hx - 0.4, slab.hz - 0.4];
  footing(c, slab, '#7b7a6d', '#81827c', '#6f736c');
  let cross = false;
  let roofed = false;
  yield;
  for (const b of spot.blocks) {
    yield;
    if (b === slab) continue;
    if (b.color === '#f0f0f1') { ambulance(c, b); continue; }
    // In interiors.ts.
    if (['#9fb3ae', '#8f9a92', '#8f9a93', '#8f9a94'].includes(b.color)) continue;
    const [bw, bh, bd] = [b.hx * 2, b.hy * 2, b.hz * 2];
    if (isWall(b)) {
      plaster(c, b, white, '#80584a', 1.05);
      if (b.y - b.hy < 0.1 && b.hy > 0.4) along(c, b, (long, deep) => {
        c.box([0, 0.55 - b.y, 0], [long + 0.03, 0.95, deep + 0.06], { color: teal, pattern: PLASTER, bevel: 0.003, vary: 0 });
        c.box([0, 1.03 - b.y, 0], [long + 0.038, 0.12, deep + 0.17], { color: '#3f5f5c', pattern: PLASTER, bevel: 0.03, vary: 0 });
      });
    } else if (b.color === '#ef4d5a') {
      if (cross) continue;
      cross = true;
      // The big red cross still works.
      c.at([b.x, 5.95, b.z + 0.5], [0, 0, -0.05], () => {
        c.at([0, 0, 0], [Math.PI / 2, 0, 0], () => {
          c.lathe([0, -0.16, 0], [[0, 0], [1.62, 0], [1.74, 0.08], [1.74, 0.24], [1.62, 0.32], [1.5, 0.26], [0, 0.26]], 24, { color: '#7f8078', pattern: SMOOTH, light: (_u, v) => (v < 0.3 ? 0.55 : 1) });
          c.lathe([0, 0.14, 0], [[1.5, 0], [1.66, 0.06], [1.78, 0], [1.66, -0.08]], 24, { color: '#5a6664', pattern: SMOOTH });
        });
        c.box([0, 0, 0.2], [0.72, 2.3, 0.2], { color: '#ff2f28', pattern: GLOW, vary: 0, bevel: 0.07 });
        c.box([0, 0, 0.2], [2.3, 0.72, 0.21], { color: '#ff2f28', pattern: GLOW, vary: 0, bevel: 0.07 });
        // The back: a frame of iron.
        for (let i = 0; i < 3; i++) c.box([0, 0, -0.22], [3.1, 0.14, 0.12], { turn: [0, 0, (i * Math.PI) / 3], color: METAL, pattern: IRON });
        for (const s of [-1, 1]) for (const y of [-1, 0.7]) c.beam([s * 0.9, y, -0.1], [s * 0.9, y, -0.42], 0.14, 0.14, { color: METAL, pattern: IRON });
      });
    } else if (b.y > 6 && bw > 8) {
      // The roof of the closed ward.
      const top = b.y + b.hy;
      c.box([b.x, b.y, b.z], [bw, bh, bd], { color: trim, pattern: PLASTER, bevel: 0.06 });
      c.part(2, () => {
        for (const x of [-1, 1]) for (const z of [-1, 1]) for (let i = 0; i < 5; i++) c.box([b.x + x * (b.hx - 0.25), 4.15 + i * 0.58, b.z + z * (b.hz - 0.25)], [i % 2 ? 0.44 : 0.6, 0.55, i % 2 ? 0.6 : 0.44], { color: '#8b938c', pattern: PLASTER, bevel: 0.09, vary: 0.06 });
      });
      // A broken wall round the top.
      for (const s of [-1, 1]) {
        c.box([b.x, top + 0.02, b.z + s * (b.hz - 0.1)], [bw + 0.2, 0.26, 0.5], { color: teal, pattern: PLASTER, bevel: 0.09 });
        c.box([b.x + s * (b.hx - 0.1), top + 0.02, b.z], [0.5, 0.26, bd - 0.3], { color: teal, pattern: PLASTER, bevel: 0.09 });
        for (const [x, l, h] of s > 0 ? [[-4.6, 2, 0.5], [2.6, 1.6, 0.5], [4.7, 1.2, 0.34]] : [[-3.9, 2.6, 0.42], [0.4, 1.5, 0.5], [3.8, 2.2, 0.36]]) c.box([b.x + x, top + 0.1 + h / 2, b.z + s * (b.hz - 0.12)], [l, h, 0.36], { color: white, pattern: PLASTER, bevel: 0.12, rough: 0.05 });
        for (const [z, l, h] of s > 0 ? [[-3.4, 2.2, 0.5], [2, 3, 0.4]] : [[-1.2, 3.4, 0.5], [4, 1.6, 0.36]]) c.box([b.x + s * (b.hx - 0.12), top + 0.1 + h / 2, z], [0.36, h, l], { color: white, pattern: PLASTER, bevel: 0.12, rough: 0.05 });
      }
      c.moss([b.x - b.hx, top + 0.16, b.z + b.hz], [b.x - 2.8, top + 0.16, b.z + b.hz], 0.16, 0.9);
      c.moss([b.x + b.hx, top + 0.16, b.z - 3.4], [b.x + b.hx, top + 0.16, b.z + 1.6], 0.16, 1);
    } else if (Math.abs(b.hy - 0.175) < 0.001 && b.y > 3 && b.y < 4) {
      // A piece of the floor between the storeys.
      // Every corner as dark as the room it belongs to, although it lies in the wall: a face of two triangles would carry the night right across the room.
      const room = c.room;
      // What lies under the open sky on top stays as it is.
      const open = b.x + b.hx > 2;
      if (room) c.room = (x, y, z) => (open && y > spot.y + b.y ? room(x, y, z) : room(x + (mid.x - x) * 0.12, y, z + (mid.z - z) * 0.12));
      const mid = { x: spot.x + b.x * Math.cos(spot.turn) + b.z * Math.sin(spot.turn), z: spot.z - b.x * Math.sin(spot.turn) + b.z * Math.cos(spot.turn) };
      c.box([b.x, b.y, b.z], [bw, bh, bd], { color: trim, pattern: PLASTER, bevel: 0.004, vary: 0 });
      c.room = room;
      if (roofed) continue;
      roofed = true;
      yield* flatRoof(c, w + 0.25, d + 0.25, b.y + b.hy, teal, white);
    } else if (b.color === '#bfd6d4' && bd < 1.7 && bw < 1) {
      // The stairs: poured, with an iron edge worn bright.
      c.box([b.x - 0.012, b.y - 0.006, b.z], [bw - 0.024, bh - 0.012, bd], { color: '#98a69d', pattern: PLASTER, bevel: 0.012, vary: 0.05 });
      c.box([b.x + b.hx - 0.034, b.y + b.hy - 0.022, b.z], [0.068, 0.044, bd], { color: '#2b3c37', pattern: GLOW, bevel: 0.014, vary: 0.04 });
    } else if (b.z > slab.hz && bh < 0.6) c.stones([b.x, b.y, b.z], [bw, bh, bd], { color: '#85867f', size: 0.9 });
    else furniture(c, b);
  }
  yield;
  for (const x of [-w, w]) for (const z of [-d, d]) for (let i = 0; i < 6; i++) c.box([x, 0.45 + i * 0.56, z], [i % 2 ? 0.46 : 0.6, 0.53, i % 2 ? 0.46 : 0.6], { color: '#8b938c', pattern: PLASTER, bevel: 0.08, vary: 0.06 });
  yield;
  for (const g of spot.gaps) facing(c, g, slab, (outside) => {
    frame(c, g, trim, { deep: outside ? 0.5 : 0.4, thick: 0.2 });
    if (!outside || (g.y0 > 0.5 && tallGap(g))) return;
    if (g.y0 > 0.5) {
      // A rag of a curtain, pushed aside.
      c.sheet((u, v) => [-g.width / 2 + 0.05 + u * (0.42 - 0.12 * Math.sin(v * 3)), g.y1 - 0.05 - v * (1.05 - 0.2 * Math.sin(u * 9)), -0.18 + 0.05 * Math.sin(u * 14)], 6, 4, { color: '#8fa39b', pattern: CANVAS });
      shutters(c, g, faded(teal, 0.8, 0.8), 2);
      if (c.chance(0.35)) blind(c, g, '#7fa58c', g.y0 < 3);
      else if (c.chance(0.5)) nailed(c, g);
      c.vine([g.width / 2, g.y0 - 0.05, 0.3], 0.5);
    } else {
      // A small roof over the door.
      const r = g.width / 2 + 0.55;
      for (const s of [-1, 1]) c.beam([s * r, 3.22, 0.75], [0, 3.72, 0.75], 0.16, 1.5, { color: teal, pattern: PLASTER, bevel: 0.05 });
      for (const s of [-1, 1]) c.beam([s * (r - 0.25), 2.7, 0.14], [s * (r - 0.25), 3.25, 1.2], 0.1, 0.1, { color: METAL, pattern: IRON });
    }
  });
  yield;
  hospitalRooms(c);
  yield;
  closedWard(c);
  // The way in stands higher than the rest, with the cross on top.
  const door = spot.gaps.find((g) => g.y0 < 0.1 && !g.side && g.z > d - 0.5);
  yield;
  if (door) c.at([door.x, 0, d + 0.18], 0, () => {
    const r = door.width / 2 + 0.95;
    for (const s of [-1, 1]) {
      c.box([s * r, 2.35, 0.05], [0.72, 5, 0.5], { color: '#8b938c', pattern: PLASTER, bevel: 0.13, rough: 0.012 });
      c.box([s * r, 0.4, 0.07], [0.88, 0.95, 0.6], { color: teal, pattern: PLASTER, bevel: 0.12 });
      c.box([s * r, 4.92, 0.05], [0.92, 0.28, 0.68], { color: teal, pattern: PLASTER, bevel: 0.1 });
      c.box([s * (r - 0.75), 4.95, 0], [0.85, 0.7, 0.42], { color: white, pattern: PLASTER, bevel: 0.1 });
    }
    c.box([0, 4.5, 0.02], [r * 2, 0.7, 0.42], { color: white, pattern: PLASTER, bevel: 0.05 });
  });
  yield;
  // Flat pillars break up the long walls.
  for (const [x, s] of [[4, 1], [w - 0.75, 1], [-w + 0.75, 1], [-4, -1], [2.6, -1]]) {
    c.box([x, 2, s * (d + 0.12)], [0.62, 4, 0.3], { color: '#8b938c', pattern: PLASTER, bevel: 0.1, rough: 0.012 });
    c.box([x, 0.45, s * (d + 0.14)], [0.76, 1, 0.38], { color: teal, pattern: PLASTER, bevel: 0.1 });
    c.box([x, 3.5, s * (d + 0.14)], [0.8, 0.24, 0.4], { color: teal, pattern: PLASTER, bevel: 0.08 });
  }
  yield;
  // Pipes down the walls, a cooling box, and shutters of tin.
  for (const [x, z] of [[w * 0.96, d + 0.24], [-w * 0.93, -d - 0.24], [w * 0.8, -d - 0.24]]) {
    c.tube([[x, 0, z], [x, 2.2, z], [x + 0.05, 4.2, z]], 0.085, { color: '#6f7b76', pattern: SMOOTH, sides: 8, steps: 4 });
    for (const y of [0.9, 2.3, 3.7]) c.lathe([x, y, z], [[0.085, 0], [0.13, 0.03], [0.085, 0.1]], 8, { color: METAL, pattern: IRON });
  }
  c.box([w * 0.52, 3.35, -d - 0.4], [1.2, 0.75, 0.6], { color: '#7f8a84', pattern: SMOOTH, bevel: 0.08 });
  yield;
  for (let i = 0; i < 4; i++) c.box([w * 0.52, 3.12 + i * 0.15, -d - 0.71], [1, 0.06, 0.05], { color: '#444c49', pattern: SMOOTH, vary: 0 });
  yield;
  for (const x of [-0.45, 0.45]) c.beam([w * 0.52 + x, 2.95, -d - 0.2], [w * 0.52 + x, 2.95, -d - 0.66], 0.07, 0.07, { color: METAL, pattern: IRON });
  c.moss([-w, 4.45, -d - 0.2], [-w + 6, 4.45, -d - 0.2], 0.17, 0.9);
  yield;
  // The long front has suffered most: bare bricks, a wet stain, and creepers over the edge.
  for (const [x, y, r] of [[3.05, 3.0, 0.5], [5.2, 2.6, 0.5]]) c.at([0, 0, d + 0.142], 0, () => hole(c, x, y, r, white, '#80584a', w, 3.95));
  c.moss([4.6, 4.03, d + 0.22], [7.4, 4.03, d + 0.22], 0.2, 1.5);
  c.moss([w + 0.2, 4.45, -d], [w + 0.2, 4.45, 0], 0.17, 0.8);
  creeper(c, [w + 0.3, 0.1, d + 0.3], 3.9);
  creeper(c, [-w - 0.3, 0.1, -d - 0.3], 3.6);
}

/** An old ambulance with flat tyres. Its nose points along +x. */
function ambulance(c: Clay, b: Block): void {
  const [white, red, glass] = ['#a7aaa0', '#8a2f2b', '#161c20'];
  c.at([b.x, b.y - b.hy, b.z], [0, b.turn, -0.035], () => {
    const body: Chunk = { color: white, pattern: SMOOTH, bevel: 0.24, soft: true, vary: 0.03 };
    c.box([-0.55, 1.28, 0], [3.1, 1.75, 1.9], body);
    c.box([1.15, 0.98, 0], [1.3, 1.1, 1.8], body);
    c.box([1.02, 1.62, 0], [0.95, 0.62, 1.66], { ...body, bevel: 0.2, taper: 0.84 });
    c.box([1.05, 1.62, 0], [0.82, 0.42, 1.72], { color: glass, pattern: SMOOTH, taper: 0.88, vary: 0 });
    c.box([1.16, 1.62, 0], [0.92, 0.42, 1.3], { color: glass, pattern: SMOOTH, taper: 0.84, vary: 0 });
    c.box([-0.3, 1.0, 0], [3.62, 0.2, 1.94], { color: red, pattern: SMOOTH, bevel: 0.05, vary: 0 });
    for (const s of [-1, 1]) {
      c.box([-0.75, 1.62, s * 0.95], [0.2, 0.62, 0.05], { color: red, pattern: SMOOTH, vary: 0 }).box([-0.75, 1.62, s * 0.95], [0.62, 0.2, 0.05], { color: red, pattern: SMOOTH, vary: 0 });
      for (const x of [-1.35, 1.1]) c.at([x, 0.33, s * 0.86], [Math.PI / 2, 0, 0], () => {
        c.lathe([0, -0.14, 0], [[0, 0], [0.3, 0], [0.38, 0.05], [0.38, 0.23], [0.3, 0.28], [0, 0.28]], 14, { color: '#1d1b1b', pattern: SMOOTH });
        c.lathe([0, -0.17, 0], [[0, 0], [0.19, 0.02], [0.19, 0.32], [0, 0.34]], 10, { color: '#7a7a72', pattern: IRON });
      });
      c.blob([1.81, 0.95, s * 0.6], [0.07, 0.17, 0.17], { color: s > 0 ? '#ffd07a' : '#6a675c', pattern: s > 0 ? GLOW : SMOOTH, lump: 0, fine: 10 });
    }
    c.box([1.82, 0.6, 0], [0.16, 0.2, 1.85], { color: METAL, pattern: IRON, bevel: 0.06 });
    c.box([1.8, 0.95, 0], [0.06, 0.26, 0.75], { color: '#2b2b2a', pattern: SMOOTH });
    c.box([0.55, 2.2, 0], [0.34, 0.12, 1.1], { color: METAL, pattern: IRON, bevel: 0.04 });
    for (const s of [-1, 1]) c.lathe([0.55, 2.25, s * 0.36], [[0.16, 0], [0.16, 0.12], [0.1, 0.22], [0, 0.24]], 10, { color: '#d23a2a', pattern: s > 0 ? GLOW : SMOOTH });
    c.moss([-2.05, 2.12, 0.75], [-0.5, 2.12, 0.75], 0.13, 0.6);
  });
}

function ruins(c: Clay, spot: Spot): void {
  // A lamp someone hung in the arch.
  c.rope([0, 3.4, 11], [0, 2.85, 11], 0, 0.02, '#3a3028');
  c.lamp([0, 2.9, 11], 1.5);
  for (const b of spot.blocks) {
    const [w, h, d] = [b.hx * 2, b.hy * 2, b.hz * 2];
    if (b.color === '#b8c1cc') {
      // The altar, with a bowl worn into it.
      c.stones([b.x, b.y - 0.1, b.z], [w - 0.2, h - 0.2, d - 0.2], { color: '#7f756b', size: 0.7, soft: true });
      c.box([b.x, b.y + b.hy - 0.12, b.z], [w + 0.12, 0.26, d + 0.12], { soft: true, color: '#8a8074', pattern: STONE, bevel: 0.1, rough: 0.02 });
      c.moss([b.x - w / 2, b.y + b.hy, b.z + d / 2], [b.x - 0.2, b.y + b.hy, b.z + d / 2], 0.12, 0.35);
      continue;
    }
    const post = h > 3;
    const lintel = b.y > 3;
    const wall = !post && !lintel && h > 1;
    if (post) c.pier([b.x, b.y, b.z], [w, h, d], { turn: b.turn, color: ROCK });
    else c.stones([b.x, b.y, b.z], [w, h, d], { turn: b.turn, soft: true, color: ROCK, size: lintel ? 1.15 : 0.95, rough: 0.035 });
    if (post) {
      c.box([b.x, b.y - b.hy + 0.22, b.z], [w + 0.34, 0.44, d + 0.34], { color: ROCK, pattern: STONE, bevel: 0.12, rough: 0.03 });
      c.box([b.x, b.y + b.hy - 0.16, b.z], [w + 0.26, 0.3, d + 0.22], { color: ROCK, pattern: STONE, bevel: 0.1, rough: 0.03 });
      for (const s of [-1, 1]) c.at([b.x + s * 0.9, 0, b.z - s * 0.6], s, () => c.add(fern()), 0.7);
    } else if (lintel) {
      // Curved stones under it make an arch, high enough to pass.
      const n = 9;
      for (let i = 0; i < n; i++) {
        const [a, a1] = [(i / n) * Math.PI, ((i + 1) / n) * Math.PI];
        const m = (a + a1) / 2;
        const f = (t: number, r: number): P3 => [b.x - Math.cos(t) * 2.06 * r, b.y - b.hy - 0.98 + Math.sin(t) * 0.98 * r, b.z];
        const [p, q] = [f(a, 1), f(a1, 1)];
        c.at([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + 0.12, b.z], [0, 0, Math.atan2(q[1] - p[1], q[0] - p[0])], () => c.box([0, 0, 0], [Math.hypot(q[0] - p[0], q[1] - p[1]) - 0.03, 0.46 + 0.12 * Math.sin(m), 1.12], { color: '#807469', pattern: STONE, bevel: 0.09, rough: 0.02 }));
      }
      // Broken masonry on top, higher on one side.
      for (const [x, k] of [[-2.8, 0.75], [-1.9, 0.5], [2.5, 0.95], [2.9, 0.55], [0.6, 0.3]]) c.box([b.x + x, b.y + b.hy + k / 2 - 0.05, b.z + c.rand(-0.12, 0.12)], [c.rand(0.8, 1.15), k, 1.05], { color: ROCK, pattern: STONE, bevel: 0.12, rough: 0.05, turn: [0, c.rand(-0.2, 0.2), c.rand(-0.05, 0.05)] });
      for (const s of [-1, 1]) c.moss([b.x - 3.2, b.y + b.hy + 0.05, b.z + s * 0.6], [b.x + 3.2, b.y + b.hy + 0.05, b.z + s * 0.6], 0.2, 1.1);
      for (let i = 0; i < 9; i++) c.vine([b.x + c.rand(-3, 3), b.y - b.hy + 0.1, b.z + (i % 2 ? 0.68 : -0.68)], c.rand(0.6, 1.5), 0.09);
    } else if (wall) {
      c.at([b.x, b.y, b.z], b.turn, () => {
        const long = Math.max(w, d);
        const side = d > w;
        for (const s of [-1, 1]) {
          const [p, q]: P3[] = [[-long / 2, b.hy - 0.1, s * 0.34], [c.rand(-0.1, 0.4) * long, b.hy - 0.05, s * 0.34]];
          c.at([0, 0, 0], side ? Math.PI / 2 : 0, () => c.moss(p, q, 0.17, 0.5));
        }
      });
    } else c.moss([b.x - b.hx, b.y + b.hy, b.z + b.hz - 0.1], [b.x - b.hx + c.rand(1, 2.5), b.y + b.hy, b.z + b.hz - 0.1], 0.1, 0.2);
  }
}

/** What the jungle did to the temple: a carved head over the way in, a tree on the roof, roots down the walls. */
function* temple(c: Clay, blocks: Block[]): Generator<void, void> {
  /** Is there a stone at this place? Nothing may hang in an opening. */
  const stoneAt = (x: number, y: number, z: number) => blocks.some((b) => { const [s, k] = [Math.sin(b.turn), Math.cos(b.turn)]; const [dx, dz] = [x - b.x, z - b.z]; return Math.abs(dx * k - dz * s) < b.hx + 0.1 && Math.abs(dx * s + dz * k) < b.hz + 0.1 && Math.abs(y - b.y) < b.hy + 0.05; });
  const [front, top] = [6.5, 4.4];
  // The head looks at whoever comes.
  c.at([0, top + 0.18, front + 0.75], [-0.03, 0, 0.015], () => {
    const stone = (p: P3, s: P3, more: Chunk = {}) => c.box(p, s, { color: '#7c7167', pattern: STONE, soft: true, bevel: 0.17, rough: 0.03, vary: 0.08, ...more });
    stone([0, 1.35, -0.25], [3.3, 2.7, 0.7], { color: '#4c443f' });
    for (const s of [-1, 1]) {
      stone([s * 0.98, 2.42, 0.16], [1.5, 0.52, 0.72], { turn: [0, 0, s * 0.2] });
      stone([s * 1.42, 1.3, 0.05], [0.62, 1.75, 0.66]);
      stone([s * 1.3, 0.62, 0.12], [0.62, 0.9, 0.66]);
      stone([s * 1.93, 1.62, -0.2], [0.5, 1.25, 0.5], { color: ROCK, taper: 0.8 });
      c.blob([s * 0.79, 1.58, 0.08], [0.2, 0.2, 0.1], { color: '#7dff5a', pattern: GLOW, lump: 0 });
    }
    stone([0, 1.55, 0.3], [0.58, 1.3, 0.8], { taper: 0.7, bevel: 0.15 });
    stone([0, 0.14, 0.14], [2.7, 0.34, 0.76]);
    // An open mouth with a few teeth left.
    stone([0, 0.62, 0.06], [2, 0.72, 0.2], { color: '#0d0a09', bevel: 0.2, vary: 0 });
    stone([0, 1.03, 0.2], [2.1, 0.26, 0.66], { bevel: 0.11 });
    for (const [x, y, h] of [[-0.82, 0.8, 0.42], [-0.4, 0.84, 0.3], [0.42, 0.84, 0.3], [0.84, 0.8, 0.42], [-0.6, 0.4, 0.28], [0.1, 0.4, 0.26], [0.62, 0.42, 0.34]]) stone([x, y, 0.26], [0.27, h, 0.24], { color: '#a3977f', bevel: 0.07 });
    for (const s of [-1, 1]) c.blob([s * 0.79, 1.58, 0], [0.42, 0.4, 0.14], { color: '#0d0a09', pattern: SMOOTH, lump: 0 });
    stone([0, 2.95, -0.1], [2.7, 0.52, 0.8], { color: ROCK });
    stone([0.15, 3.35, -0.15], [1.6, 0.42, 0.62], { color: ROCK });
    // Stones behind, so it is a head from the back too.
    // A round skull of big stones, a neck, plaited hair and rings in the ears.
    for (const [x, y, z, w, h, d] of [[-0.62, 2.28, -0.62, 1.35, 1.05, 0.95], [0.66, 2.24, -0.6, 1.3, 1.1, 0.95], [0.05, 1.42, -0.72, 1.25, 0.8, 0.9], [-1.12, 1.35, -0.55, 1.1, 0.95, 0.8], [1.14, 1.32, -0.55, 1.05, 0.95, 0.8], [-0.58, 0.52, -0.55, 1.3, 1, 0.7], [0.66, 0.5, -0.55, 1.35, 0.95, 0.7], [0, 2.95, -0.5, 1.9, 0.6, 0.9]]) stone([x, y, z], [w, h, d], { color: ROCK, bevel: 0.3, turn: [0, x * 0.28, -x * 0.05] });
    for (let i = 0; i < 6; i++) c.blob([0.04 * (i % 2), 2.75 - i * 0.44, -1.2 + i * 0.03], [0.27 - i * 0.02, 0.27, 0.2], { color: '#5b524b', pattern: STONE, lump: 0.03, fine: 10 });
    stone([0, 3.02, -1.05], [2.2, 0.3, 0.3], { color: '#8a7f70', bevel: 0.1 });
    for (const s of [-1, 1]) c.at([s * 2.1, 0.85, -0.2], [0, 0, Math.PI / 2], () => c.lathe([0, 0, 0], [[0.13, -0.09], [0.27, -0.09], [0.3, 0], [0.27, 0.09], [0.13, 0.09]], 12, { color: '#8a7f70', pattern: STONE }));
    c.moss([1.5, 3.05, -0.85], [0.3, 3.2, -1], 0.26, 1.5);
    c.moss([-0.35, 3.2, -1], [-1.5, 2.95, -0.8], 0.26, 1.1);
    c.moss([-1.4, 3.2, 0.2], [1.45, 3.2, 0.25], 0.26, 0.9);
    c.moss([-0.7, 3.55, 0], [0.9, 3.55, 0.05], 0.18, 0.4);
    for (const s of [-1, 1]) c.moss([s * 1.95, 2.25, -0.2], [s * 1.7, 2.25, 0.05], 0.14, 0.7);
  });
  // An arch under the head, between the two pillars.
  c.rope([0, 3.55, front + 0.75], [0, 3.05, front + 0.75], 0, 0.02, '#3a3028');
  c.lamp([0, 3.1, front + 0.75], 1.5);
  for (const s of [-1, 1]) {
    c.stones([s * 2.4, 1.2, front + 0.9], [1.7, 2.5, 1.02], { color: ROCK, size: 0.95, rough: 0.03, soft: true });
    c.box([s * 2.38, 2.6, front + 0.9], [1.95, 0.32, 1.24], { color: '#857a6d', pattern: STONE, bevel: 0.11, rough: 0.02 });
    c.box([s * 2.78, 3.32, front + 0.9], [0.94, 1.14, 0.96], { color: ROCK, pattern: STONE, bevel: 0.14, rough: 0.03 });
    c.box([s * 2.1, 3.66, front + 0.88], [0.7, 0.5, 0.9], { color: '#6a5f56', pattern: STONE, bevel: 0.1 });
    c.moss([s * 1.45, 2.78, front + 1.5], [s * 3.3, 2.78, front + 1.5], 0.11, 0.4);
  }
  c.arch([0, 2.74, front + 0.9], 1.5, 0.72, 0.5, 1.1, 9, '#857a6d');
  // Fallen stones, and steps worn by feet.
  for (const [x, z, k] of [[-4.6, 7.9, 0.6], [-5.5, 7.6, 0.8], [7.1, 7.75, 0.75], [8.5, -3, 0.7], [-8.5, 3.4, 0.8], [-8.6, 4.4, 0.5]]) c.box([x, k * 0.3, z], [k * 1.2, k * 0.85, k], { color: ROCK, pattern: STONE, soft: true, bevel: 0.14, rough: 0.05, turn: [c.rand(-0.2, 0.2), c.rand(0, 3), c.rand(-0.2, 0.2)] });
  // A row of carved stones under the roof, and a lip of moss.
  for (const [turn, half, out] of [[0, 7.5, 6.95], [Math.PI / 2, 6.5, 7.95], [Math.PI, 7.5, 6.95], [-Math.PI / 2, 6.5, 7.95]]) c.at([0, 0, 0], turn, () => {
    const n = Math.round(half / 0.62);
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * half * 2;
      if ((turn === 0 && Math.abs(x) < 3.4) || (turn === Math.PI && x > -3 && x < 8) || c.chance(0.12)) continue;
      c.box([x, 3.62, out], [(half * 2) / n - 0.06, 0.62, 0.2], { color: i % 2 ? '#857a6d' : '#665c55', pattern: STONE, bevel: 0.08, rough: 0.02 });
      if (i % 2) c.box([x, 3.62, out + 0.08], [0.34, 0.34, 0.14], { color: '#544b45', pattern: STONE, bevel: 0.06, turn: [0, 0, Math.PI / 4] });
    }
    for (let i = 0; i < 4; i++) {
      const x = -half + (i + c.rand(0, 0.4)) * half * 0.5;
      const l = Math.min(half - x, c.rand(1.2, 3));
      if (l > 0.6 && !(turn === 0 && x + l > -1.9 && x < 1.9)) c.moss([x, 4.42, out - 0.05], [x + l, 4.42, out - 0.05], c.rand(0.22, 0.34), 1.9);
    }
    // Moss that lives on the wall itself.
    for (let i = 0; i < 3; i++) {
      const x = c.rand(-half + 0.5, half - 0.5);
      if (turn === 0 && Math.abs(x) < 3.6) continue;
      const [y, l] = [c.rand(0.9, 3), c.rand(0.6, 1.3)];
      const held = (q: number) => stoneAt(Math.cos(turn) * q + Math.sin(turn) * (out - 0.3), y, Math.cos(turn) * (out - 0.3) - Math.sin(turn) * q);
      if ([0, 0.5, 1].every((t) => held(x + l * t))) c.moss([x, y, out + 0.02], [x + l, y, out + 0.02], 0.13, 0.7);
    }
  });
  yield;
  // The tree sits on the block behind the stairs. Its roots run down the walls.
  const [tx, ty, tz] = [5.6, 4.4, -7.6];
  c.at([tx, ty - 0.25, tz], 0.7, () => c.add(tree(0.75)), [1.15, 0.85, 1.15]);
  const root = (points: P3[], r: number) => c.tube(points, (t) => r * (1 - t * 0.7), { color: '#5d4a36', pattern: PLANKS, sides: 8, steps: 20, light: (u) => 0.8 + 0.25 * Math.sin(u * 6.28) });
  // Each root finds its own way down, grips the stones, forks, and goes into the ground.
  const grip = (place: (q: number, y: number, out: number) => P3, from: number, r: number, foot: number) => {
    const s = c.rand(0, 6);
    const at = (y: number) => from + (foot - from) * (1 - y / 4.2) + 0.3 * Math.sin(y * 1.9 + s);
    const line = [3.9, 3.1, 2.3, 1.5, 0.7, 0.1].map((y, i) => place(at(y), y, i % 2 ? -0.02 : 0.08));
    root([[tx, ty + 0.45, tz], place(from, ty + 0.12, -0.55), place(from, ty, -0.02), ...line, place(foot + 0.5 * Math.sign(foot - from || 1), -0.2, 0.7)], r);
    const [y0, way] = [c.rand(1.6, 2.6), c.chance(0.5) ? 1 : -1];
    root([place(at(y0), y0, 0.02), place(at(y0) + way * 0.5, y0 - 0.55, 0.05), place(at(y0) + way * 0.75, y0 - 1.3, 0), place(at(y0) + way * 1.2, -0.15, 0.35)], r * 0.55);
  };
  for (const [x, r, foot] of [[3.6, 0.2, 2.3], [5.3, 0.3, 4.9], [7, 0.24, 7.6]]) grip((q, y, out) => [q, y, -8.92 - out], x, r, foot);
  for (const [z, r, foot] of [[-7.4, 0.26, -7.9], [-5.2, 0.29, -4.6], [-3, 0.2, -1.2]]) grip((q, y, out) => [8 + out, y, q], z, r, foot);
  for (const [x, z] of [[-7.95, 6.95], [7.95, 6.95], [-7.95, -6.95]]) creeper(c, [x, 0.1, z], 4);
}

/** The chapel: stained plaster, stone corners, a round window and a cross that has turned over. */
function* chapel(c: Clay, all: Spot, slab: Block): Generator<void, void> {
  const [white, stone] = ['#9a8d78', '#746a60'];
  yield;
  // A saint in a niche beside the door. Somebody took the head.
  c.at([2.75, 1.55, 7.15], 0, () => {
    c.lathe([0, 0, 0], [[0, 0], [0.5, 0], [0.5, 0]], 4, { color: stone, pattern: STONE });
    c.sheet((u, v) => { const a = u * Math.PI; const k = v < 0.5 ? 1 : 0; const y = 0.95 + Math.sin(a) * 0.45; return u === 0 || u === 1 ? [-Math.cos(a) * 0.42 * k, k ? 0.05 : 0.6, 0.012] : [-Math.cos(a) * 0.42 * k, k ? y : 0.6, 0.012]; }, 10, 1, { color: '#1a1411', pattern: SMOOTH, flip: true });
    for (let i = 0; i < 7; i++) { const a = ((i + 0.5) / 7) * Math.PI; c.box([-Math.cos(a) * 0.53, 0.95 + Math.sin(a) * 0.55, 0.06], [0.27, 0.2, 0.24], { color: '#8a7d6c', pattern: STONE, bevel: 0.06, turn: [0, 0, Math.PI / 2 - a] }); }
    for (const s of [-1, 1]) c.box([s * 0.53, 0.5, 0.06], [0.2, 0.86, 0.24], { color: '#8a7d6c', pattern: STONE, bevel: 0.06 });
    c.box([0, 0, 0.12], [1.36, 0.2, 0.42], { color: '#8a7d6c', pattern: STONE, bevel: 0.07 });
    c.lathe([0, 0.1, 0.12], [[0, 0], [0.2, 0], [0.17, 0.1], [0.14, 0.45], [0.2, 0.66], [0.17, 0.78], [0.05, 0.84], [0, 0.82]], 10, { color: '#a39985', pattern: STONE });
    for (const s of [-1, 1]) c.tube([[s * 0.18, 0.74, 0.12], [s * 0.2, 0.55, 0.22], [s * 0.03, 0.6, 0.33]], 0.05, { color: '#a39985', pattern: STONE, sides: 6 });
    for (const [x, h] of [[-0.42, 0.15], [0.4, 0.1], [0.5, 0.17]]) { c.lathe([x, 0.1, 0.22], [[0, 0], [0.045, 0], [0.04, h], [0, h]], 7, { color: '#b9ab8c', pattern: SMOOTH }); c.blob([x, 0.16 + h, 0.22], [0.022, 0.05, 0.022], { color: '#ffb35a', pattern: GLOW, lump: 0, fine: 5 }); }
    c.moss([-0.6, 0.11, 0.26], [0.1, 0.11, 0.26], 0.08, 0.5);
  });
  yield;
  for (const b of all.blocks) if (b.color === '#d9cfb8') {
    plaster(c, b, white, '#6d5546', isWall(b) && Math.abs(b.z + 3.1) > 0.01 ? 0.25 : 9);
    if (isWall(b) && b.y - b.hy < 0.1 && b.hy > 0.4) along(c, b, (long, deep) => c.stones([0, 0.4 - b.y, 0], [long, 0.7, deep + 0.16], { color: stone, size: 0.8, rows: 1 }));
  }
  const corner = (x: number, z: number, y0: number, y1: number, r: number) => {
    const n = Math.round((y1 - y0) / 0.55);
    for (let i = 0; i < n; i++) c.box([x, y0 + ((i + 0.5) / n) * (y1 - y0), z], [i % 2 ? r : r * 1.45, (y1 - y0) / n - 0.03, i % 2 ? r * 1.45 : r], { color: stone, pattern: STONE, bevel: 0.09, rough: 0.02 });
  };
  yield;
  for (const x of [-4.42, 4.42]) for (const z of [-6.92, 6.92]) corner(x, z, 0.1, 4.05, 0.5);
  yield;
  for (const x of [4.78, 7.42]) for (const z of [3.48, 6.12]) corner(x, z, 0, 10.4, 0.42);
  c.box([6.1, 5.2, 4.8], [3.05, 0.24, 3.05], { color: stone, pattern: STONE, bevel: 0.09 });
  c.box([6.1, 10.45, 4.8], [3.15, 0.28, 3.15], { color: stone, pattern: STONE, bevel: 0.1 });
  yield;
  for (const g of all.gaps) facing(c, g, slab, () => {
    const door = g.y0 < 0.1;
    frame(c, g, '#8a7d6c', { deep: 0.5, thick: 0.24 });
    // A pointed stone over every opening.
    for (const s of [-1, 1]) c.beam([s * (g.width / 2 + 0.25), g.y1 + 0.2, 0.2], [0, g.y1 + 0.2 + g.width * 0.36, 0.2], 0.24, 0.24, { color: '#8a7d6c', pattern: STONE, bevel: 0.07 });
    if (!door) c.moss([-g.width / 2, g.y0 + 0.02, 0.3], [g.width * 0.2, g.y0 + 0.02, 0.3], 0.1, 0.5);
  });
  yield;
  // Both ends under the roof, the front one with a window that still glows.
  for (const s of [-1, 1]) {
    c.sheet((u, v) => { const x = (u - 0.5) * 9.4; return [x, 4 + v * (3.4 * (1 - Math.abs(x) / 5.15) + 0.1), s * 7.1]; }, 8, 3, { color: white, pattern: PLASTER, flip: s < 0 });
  }
  c.box([6.1, 12.35, 4.8], [2.5, 0.22, 0.24], { color: OAK });
  c.lathe([6.1, 11.15, 4.8], [[0.62, 0], [0.66, 0.06], [0.5, 0.3], [0.38, 0.62], [0.34, 0.9], [0.18, 1.04], [0, 1.08]], 16, { color: '#8a6a2e', pattern: SMOOTH });
  c.blob([6.1, 11.08, 4.8], [0.13, 0.15, 0.13], { color: METAL, pattern: SMOOTH, lump: 0 });
  yield;
  c.at([0, 5.35, 7.14], [Math.PI / 2, 0, 0], () => {
    c.lathe([0, 0, 0], [[0, 0.02], [0.3, 0.02], [0.52, 0.02], [0.72, 0.02]], 32, { color: '#d9682a', pattern: GLOW, light: (u, v) => (1.02 - 0.55 * v * v) * (Math.floor(u * 8) % 2 ? 0.8 : 1) });
    c.lathe([0, 0, 0], [[0.7, 0], [0.7, 0.16], [0.78, 0.2], [0.94, 0.18], [1.02, 0]], 32, { color: '#8a7d6c', pattern: STONE });
    for (let i = 0; i < 4; i++) c.box([0, 0.08, 0], [1.42, 0.09, 0.09], { turn: [0, (i * Math.PI) / 4, 0], color: '#3a302a', pattern: SMOOTH });
  });
  yield;
  // The cross on the roof hangs upside down by one nail.
  c.at([0, 7.95, 7.3], [0.05, 0, Math.PI + 0.14], () => {
    c.box([0, 0, 0], [0.24, 2, 0.22], { color: OAK, bevel: 0.06, rough: 0.02 });
    c.box([0, 0.42, 0.03], [1.15, 0.24, 0.22], { color: OAK, bevel: 0.06, rough: 0.02 });
  });
  yield;
  // Props against the back wall, and a boarded up window.
  for (const x of [-2.3, 2.3]) for (const [y, h, out] of [[0.55, 1.2, 0.8], [1.65, 1.1, 0.55], [2.65, 1, 0.32]]) c.box([x, y, -7.1 - out / 2], [0.7, h, out], { color: stone, pattern: STONE, bevel: 0.12, rough: 0.03 });
  yield;
  c.at([0, 0, -7.12], Math.PI, () => {
    c.box([0, 2.3, 0], [1.3, 2, 0.06], { color: '#17110e', pattern: SMOOTH });
    frame(c, { x: 0, z: 0, side: false, y0: 1.3, y1: 3.3, width: 1.3 }, '#8a7d6c', { deep: 0.3, thick: 0.22 });
    for (const [y, a] of [[1.75, 0.12], [2.3, -0.2], [2.85, 0.07]]) c.box([0, y, 0.16], [1.75, 0.24, 0.07], { color: '#7d6348', bevel: 0.03, rough: 0.02, turn: [0, 0, a] });
  });
  c.moss([-3.4, 4.05, -7.2], [1.2, 4.05, -7.2], 0.16, 1.2);
  creeper(c, [4.7, 0.1, -7.2], 4);
  creeper(c, [-4.7, 0.1, 7.2], 4.2);
  creeper(c, [7.55, 0, 6.25], 7.5);
  yield;
  // Slits in the tower, and a crooked cross on its cap.
  for (const [turn, y] of [[0, 3.2], [0, 7.6], [Math.PI / 2, 6.6], [Math.PI, 7.6]]) c.at([6.1, y, 4.8], turn, () => {
    c.box([0, 0, 1.4], [0.42, 1.25, 0.05], { color: '#17110e', pattern: SMOOTH });
    if (!turn) c.sheet((u, v) => [(u - 0.5) * 0.4, (v - 0.5) * 1.2, 1.432], 2, 6, { color: '#c2602a', pattern: GLOW, light: (u, v) => 0.28 + 0.75 * Math.exp(-(((v - 0.32) * 2.6) ** 2)) * (u === 0.5 ? 1 : 0.75) });
    for (const y1 of [-0.3, 0, 0.3]) c.box([0, y1, 1.45], [0.42, 0.035, 0.04], { color: '#2b2420', pattern: SMOOTH });
    c.box([0, 0, 1.45], [0.035, 1.2, 0.04], { color: '#2b2420', pattern: SMOOTH });
    for (const s of [-1, 1]) c.box([s * 0.31, 0, 1.42], [0.2, 1.4, 0.16], { color: '#8a7d6c', pattern: STONE, bevel: 0.05 });
    for (const y1 of [-0.72, 0.76]) c.box([0, y1, 1.43], [0.92, 0.22, 0.24], { color: '#8a7d6c', pattern: STONE, bevel: 0.06 });
  });
  yield;
  c.at([6.1, 16.1, 4.8], [0.04, 0.3, -0.16], () => {
    c.box([0, 0, 0], [0.16, 1.7, 0.16], { color: METAL, pattern: IRON, bevel: 0.04 });
    c.box([0, 0.32, 0], [0.9, 0.16, 0.16], { color: METAL, pattern: IRON, bevel: 0.04 });
  });
}

/** Bar stools, and loudspeakers that still stand by the dance floor. */
function party(c: Clay, blocks: Block[]): void {
  for (const b of blocks) c.at([b.x, b.y - b.hy, b.z], b.turn, () => {
    if (b.hx === 0.225 && b.hy === 0.31) {
      c.lathe([0, 0.5, 0], [[0, 0], [0.22, 0], [0.27, 0.05], [0.25, 0.13], [0, 0.16]], 12, { color: '#8a3a33', pattern: SMOOTH });
      for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.4; c.beam([Math.sin(a) * 0.24, 0, Math.cos(a) * 0.24], [Math.sin(a) * 0.14, 0.52, Math.cos(a) * 0.14], 0.06, 0.06, { color: OAK }); }
      c.lathe([0, 0.2, 0], [[0.2, 0], [0.225, 0.02], [0.2, 0.04]], 10, { color: METAL, pattern: IRON });
    } else if (b.color === '#3b3f42') {
      c.box([0, b.hy, 0], [b.hx * 2, b.hy * 2, b.hz * 2], { color: '#33302f', pattern: PLASTER, bevel: 0.09, soft: true });
      for (const [y, r] of [[0.48, 0.34], [1.12, 0.2]]) c.at([0, y, b.hz], [Math.PI / 2, 0, 0], () => {
        c.lathe([0, 0, 0], [[r + 0.05, -0.02], [r + 0.04, 0.05], [r - 0.03, 0.05], [r * 0.45, -0.1]], 16, { color: '#6a6660', pattern: SMOOTH });
        c.lathe([0, -0.1, 0], [[r * 0.9, 0.1], [r * 0.4, 0.01], [r * 0.3, 0.07], [0, 0.1]], 14, { color: '#191716', pattern: SMOOTH });
      });
    }
  });
}

/** The gate of the camp: two leaning logs, a board with a tent cut into it, and one tent that gave up. */
function camp(c: Clay): void {
  c.at([0, 0, 13.2], 0, () => {
    for (const s of [-1, 1]) {
      c.tube([[s * 2.5, -0.3, 0], [s * 2.46, 2.2, 0.04], [s * 2.3, 4.7, 0]], (t) => 0.25 - t * 0.06, { color: OAK, pattern: PLANKS, sides: 9, steps: 8 });
      for (const y of [3.75, 3.85, 3.95]) c.lathe([s * 2.36, y, 0], [[0.22, 0], [0.27, 0.05], [0.22, 0.1]], 9, { color: '#8d7850', pattern: CANVAS });
      c.moss([s * 2.2, 0, 0.3], [s * 2.8, 0, 0.3], 0.13);
    }
    c.tube([[-3.1, 3.82, 0.05], [0, 4.02, 0.05], [3.2, 3.8, 0.05]], 0.17, { color: FRAME, pattern: PLANKS, sides: 8, steps: 8 });
    c.at([0.05, 3.2, 0.06], [0, 0, 0.05], () => {
      for (let i = 0; i < 3; i++) c.box([c.rand(-0.06, 0.06), 0.32 - i * 0.34, 0], [2.7 - i * 0.12, 0.32, 0.12], { color: '#ab8a60', bevel: 0.05, rough: 0.02, vary: 0.14 });
      // Two open flaps read as a tent even when the frame is lost in mist.
      for (const s of [-1, 1]) c.sheet((u, v) => [s * (0.19 + u * 0.43) * v, 0.38 - 0.78 * v, 0.085], 1, 1, { color: '#ffac50', pattern: GLOW, light: () => 0.56 });
      for (const s of [-1, 1]) { c.beam([s * 0.62, -0.42, 0.1], [-s * 0.05, 0.42, 0.1], 0.13, 0.07, { color: '#ffb854', pattern: GLOW }); c.rope([s * 1.1, 0.45, 0], [s * 1.12, 0.78, 0], 0, 0.03); }
      c.beam([-0.8, -0.42, 0.1], [0.8, -0.42, 0.1], 0.11, 0.07, { color: OAK });
    });
    c.rope([1.75, 3.8, 0.5], [1.75, 3.3, 0.5], 0, 0.02);
    c.beam([1.75, 3.86, 0], [1.75, 3.84, 0.6], 0.07, 0.07, { color: OAK });
    c.lamp([1.75, 3.35, 0.5], 1.5);
  });
  // A look-out on four legs, seen over the tents. Most of the ladder is gone.
  c.at([0, 0, -11.6], [0, 0, 0.012], () => {
    for (const x of [-1, 1]) for (const z of [-1, 1]) c.tube([[x * 1.42, -0.3, z * 1.42], [x * 1.3, 2.6, z * 1.3], [x * 1.12, 6.4, z * 1.12]], (t) => 0.17 - t * 0.05, { color: OAK, pattern: PLANKS, sides: 8, steps: 5 });
    for (const [turn, up] of [[0, 1], [Math.PI / 2, -1], [Math.PI, -1], [-Math.PI / 2, 1]]) c.at([0, 0, 0], turn, () => {
      c.beam([-1.33 * up, 2.5, 1.36], [1.26 * up, 4.05, 1.28], 0.12, 0.1, { color: FRAME, rough: 0.015 });
      // Open to the steps and to where the ladder was.
      if (turn === 0 || turn === Math.PI / 2) return;
      c.box([0, 4.75, 1.24], [2.6, 0.13, 0.1], { color: FRAME, rough: 0.02, turn: [0, 0, c.rand(-0.04, 0.04)] });
      for (let i = 0; i < 6; i++) if (!c.chance(0.12)) c.box([(i - 2.5) * 0.42, 4.55, 1.3], [0.34, 0.75, 0.07], { color: '#7d6040', bevel: 0.03, rough: 0.015, vary: 0.18, turn: [0, 0, c.rand(-0.05, 0.05)] });
      c.moss([-0.9, 4.18, 1.45], [c.rand(-0.2, 0.9), 4.18, 1.45], 0.11, 0.7);
    });
    for (let i = 0; i < 8; i++) c.box([(i - 3.5) * 0.38, 4.12, 0], [0.36, 0.11, 3], { color: '#6f5338', grain: 2, rough: 0.012, vary: 0.16 });
    // A torn pennant caught on the left post, clear of the broken ladder.
    c.part(2, () => c.sheet((u, v) => [-1.71 + u * (0.7 - 0.55 * v) + 0.37 * v, 4.23 - 1.31 * v + 0.12 * Math.sin(u * 4) * v, 1.53 + 0.19 * v + 0.032 * Math.sin(11 * u)], 6, 3, { color: '#ff802e', pattern: GLOW, light: (u) => 0.22 + 0.085 * Math.sin(11 * u) }));
    // A patched cloth for a roof.
    c.sheet((u, v) => { const [x, z] = [u * 2 - 1, v * 2 - 1]; const m = Math.max(Math.abs(x), Math.abs(z)); return [x * 1.75, 7.35 - m * 1.1 - 0.22 * Math.sin(m * Math.PI) - 0.1 * (1 - Math.abs(x * z)) * m, z * 1.75]; }, 10, 10, { color: '#ff9241', pattern: GLOW, flip: true, light: (u, v) => 0.62 - 0.51 * Math.max(Math.abs(u * 2 - 1), Math.abs(v * 2 - 1)) });
    c.tube([[0, 5.9, 0], [0, 7.4, 0], [0.05, 9.7, 0]], 0.05, { color: OAK, pattern: PLANKS, steps: 4 });
    c.sheet((u, v) => [0.05 + u * (3.15 - 1.12 * Math.sin(v * Math.PI)), 9.65 - v * 1.52 - 0.16 * Math.sin(u * 5), 0.37 * Math.sin(u * 7)], 8, 2, { color: '#ff802e', pattern: GLOW, light: (u) => 0.31 + 0.1 * Math.sin(7 * u) });
    c.rope([0.5, 6.72, 0.7], [0.5, 6.25, 0.7], 0, 0.025, '#3a3028');
    c.lamp([0.5, 6.2, 0.7], 1.7);
    for (const s of [-1, 1]) c.beam([s * 0.32, s > 0 ? 1.7 : 2.3, 1.75], [s * 0.3, 4.6, 1.42], 0.08, 0.08, { color: OAK });
    for (const y of [2.6, 3.05, 3.5, 3.95]) c.box([0, y, 1.95 - y * 0.115], [0.78, 0.08, 0.08], { color: OAK, turn: [0, 0, c.rand(-0.09, 0.09)] });
  });
  // Dug earth, with a hat on it and a candle.
  c.part(2, () => {
    c.at([-7.9, 0, -9.2], 0.5, () => {
      c.blob([0, 0.02, 0], [0.62, 0.3, 1.05], { color: '#4c3a2a', pattern: SMOOTH, lump: 0.06, fine: 14 });
      c.at([0.04, 0.3, -0.45], [0.08, 0, 0.1], () => c.lathe([0, 0, 0], [[0, 0.02], [0.4, -0.02], [0.41, 0.01], [0.22, 0.04], [0.2, 0.2], [0.12, 0.25], [0, 0.22]], 16, { color: '#a88f5c', pattern: CANVAS }));
      c.lathe([0.04, 0.35, -0.45], [[0.215, 0], [0.225, 0.05], [0.205, 0.06]], 16, { color: '#8a3a33', pattern: CANVAS });
      c.lamp([0.62, 0.42, 0.2], 1);
      c.beam([-0.45, -0.1, -0.9], [-0.5, 1.15, -1], 0.07, 0.07, { color: '#8a6a48' });
      c.box([-0.5, 1.1, -1], [0.3, 0.08, 0.08], { color: '#8a6a48', bevel: 0.03 });
    });
  });
  // Cloth on the ground, with a pole sticking out.
  c.part(2, () => c.at([-9.6, 0, 6.8], 0.6, () => {
    c.sheet((u, v) => {
      const a = u * Math.PI * 2;
      const r = v * (1.5 + 0.25 * Math.sin(a * 3) + 0.15 * Math.sin(a * 5 + 1));
      return [Math.cos(a) * r, 0.04 + 0.42 * (1 - v * v) * (0.7 + 0.5 * Math.sin(a * 2 + v * 3)) * (0.4 + v), Math.sin(a) * r * 0.75];
    }, 22, 6, { color: '#74734d', round: true, flip: true });
    c.beam([0.3, 0, 0.1], [0.75, 1.25, -0.1], 0.07, 0.07, { color: OAK });
  }));
}

/** The four posts of an open hut go on up to the straw: their blocks end where the walls do, a hand below it. */
function carried(c: Clay, r: Roof, on: ReturnType<typeof roof>, x: number, y: number): void {
  for (const s of [-1, 1]) for (const k of [-1, 1]) c.beam([s * x, y - 0.1, k * 3], [s * x, on(k, 0.5 + (s * x) / r.w, 1 - 6 / r.d)[1] + 0.03, k * 3], 0.3, 0.3, { color: OAK });
}

function beachClub(c: Clay, spot: Spot, top: Roof | undefined): void {
  for (const b of spot.blocks) {
    if (b.color !== '#2fa38c') { furniture(c, b); continue; }
    // Shelves full of bottles.
    c.at([b.x, b.y - b.hy, b.z], b.turn, () => {
      const [w, h] = [b.hx * 2, b.hy * 2];
      c.box([0, h / 2, -0.09], [w - 0.05, h - 0.05, 0.05], { color: '#2b2a24' });
      for (let i = 0; i < 11; i++) c.box([((i + 0.5) / 11 - 0.5) * w, h / 2, -0.13], [w / 11 - 0.02, h, 0.1], { color: '#3f6d62', bevel: 0.03, rough: 0.01 });
      for (const y of [0.55, 1.15, 1.75]) {
        c.box([0, y, 0.05], [w, 0.08, 0.36], { color: OAK });
        for (let i = 0; i < 12; i++) if (c.chance(0.75)) {
          const k = c.rand(0.8, 1.15);
          c.lathe([((i + 0.5) / 12 - 0.5) * (w - 0.2), y + 0.04, 0.1], [[0, 0], [0.075, 0], [0.08, 0.2 * k], [0.03, 0.28 * k], [0.03, 0.38 * k], [0, 0.38 * k]], 7, { color: c.pick(['#4f7a4a', '#8a5a2e', '#3f6b7a', '#7a3a34', '#a68b4c']), pattern: SMOOTH });
        }
      }
      for (const x of [-1, 1]) c.box([x * (w / 2), h / 2, 0.05], [0.14, h + 0.1, 0.42], { color: OAK });
    });
  }
  c.part(2, () => c.at([0, 0.15, -1.38], 0, () => {
      const [w, h] = [4, 2.1];
      for (let i = 0; i < 10; i++) c.box([((i + 0.5) / 10 - 0.5) * w, h / 2 + c.rand(-0.03, 0.03), -0.13], [w / 10 - 0.02, h, 0.08], { color: c.pick(['#4f8478', '#477a70', '#5b8f80']), grain: 1, bevel: 0.025, vary: 0.14 });
      // A painted sun going down.
      c.sheet((u, v) => { const a = u * Math.PI; return [Math.cos(a) * 0.5 * v, 0.62 + Math.sin(a) * 0.5 * v, -0.182]; }, 14, 2, { color: '#d79a3c', pattern: PLASTER });
      for (let i = 0; i < 7; i++) { const a = (i / 6) * Math.PI; c.beam([Math.cos(a) * 0.6, 0.62 + Math.sin(a) * 0.6, -0.18], [Math.cos(a) * 0.85, 0.62 + Math.sin(a) * 0.85, -0.18], 0.07, 0.02, { color: '#d79a3c', pattern: PLASTER, bevel: 0.005 }); }
      // Behind: a frame, and two surfboards nobody came back for.
      for (const y of [0.25, h - 0.25]) c.box([0, y, -0.22], [w + 0.1, 0.17, 0.08], { color: OAK, rough: 0.02 });
      for (const [x, a, k, stripe] of [[-w * 0.33, 0.24, '#b85f3f', '#d9c99c'], [w * 0.35, -0.2, '#c0a04a', '#7a3a34']] as [number, number, string, string][]) c.at([x, 1.12, -0.42], [0.1, 0, a], () => {
        for (const [r, z, color] of [[1, 0, k], [0.45, -0.028, stripe]] as [number, number, string][]) c.sheet((u, v) => {
          const t = v * 2 - 1;
          const e = Math.sqrt(Math.max(0, 1 - Math.abs(t) ** 2.6)) * 0.3 * r;
          return [Math.cos(u * Math.PI * 2) * e, t * 1.2 * (r < 1 ? 0.97 : 1), z + Math.sin(u * Math.PI * 2) * 0.05];
        }, 10, 12, { color, pattern: PLASTER, round: true });
      });
  }));
  if (!top) return;
  const y = top.y - spot.y;
  const on = roof(c, top.w, top.d, top.h, y, { color: '#8f774c', thatch: true, crossed: true, mossy: 0.6 });
  carried(c, top, on, 4, y);
  for (const s of [-1, 1]) {
    c.beam([-top.w / 2 + 0.4, y + 0.02, s * 3], [top.w / 2 - 0.4, y + 0.02, s * 3], 0.2, 0.2, { color: OAK });
    const [p, q] = [on(s, 0.02, 0, -0.1), on(s, 0.98, 0, -0.1)];
    c.rope(p, q, 0.28, 0.02, '#4a3f30');
    for (let i = 1; i < 9; i++) {
      const t = i / 9;
      c.blob([p[0] + (q[0] - p[0]) * t, p[1] - 0.28 * 4 * t * (1 - t) - 0.06, p[2]], [0.07, 0.09, 0.07], { color: c.pick(['#ff8a4a', '#ffc05a', '#e8584a']), pattern: GLOW, lump: 0, fine: 6 });
    }
  }
}

/** The cargo ship: plates in rows that lean out a little, round windows, a rail one sees against the sky, and torn ribs where she broke. */
function ship(c: Clay, spot: Spot): void {
  const [HULL, DARK_BAND, HOUSE, GLASS] = ['#9c4631', '#465158', '#e3d9c0', '#1d1712'];
  const rest: Block[] = [];
  for (const b of spot.blocks) {
    const [w, h, d] = [b.hx * 2, b.hy * 2, b.hz * 2];
    const [long, thick, across] = d > w ? [d, w, false] : [w, d, true];
    const low = b.y - b.hy;
    if (b.color === HULL && thick < 0.4 && h > 0.5) c.at([b.x, 0, b.z], b.turn + (across ? 0 : Math.PI / 2), () => {
      const rows = Math.max(1, Math.round(h / 0.95));
      const many = Math.max(1, Math.round(long / 2.4));
      for (let r = 0; r < rows; r++) for (let i = 0; i < many; i++) {
        c.box([((i + 0.5) / many - 0.5) * long, low + ((r + 0.5) / rows) * h, 0], [long / many - 0.015, h / rows - 0.012, thick + (r % 2 ? 0.05 : 0)],
          { color: c.pick(['#9c4631', '#964330', '#a34c34', '#8a3f2f']), pattern: IRON, bevel: 0.025, vary: 0.08 });
      }
      // Rust that ran down.
      for (let i = 0; i < long / 1.8; i++) {
        const [x, l] = [c.rand(-0.46, 0.46) * long, Math.min(h * 0.8, c.rand(0.5, 1.7))];
        c.box([x, low + h - l / 2, 0], [c.rand(0.05, 0.16), l, thick + 0.062], { color: '#5e2f22', pattern: IRON, bevel: 0.01 });
      }
    });
    else if (b.color === DARK_BAND && thick < 0.4 && h > 0.6 && long > 2) c.at([b.x, b.y, b.z], b.turn + (across ? 0 : Math.PI / 2), () => {
      c.box([0, 0, 0], [long, h, thick + 0.03], { color: DARK_BAND, pattern: IRON, bevel: 0.03 });
      if (b.y < 3.3) for (const side of [-1, 1]) c.sheet((u, v) => [(u - 0.5) * long, -h * 0.32 + (v - 0.5) * 0.14, side * (thick / 2 + 0.021)], 1, 1, { color: '#e5b46d', pattern: IRON, flip: side < 0 });
      if (b.y < 3.3) return;
      // The rail on top, white, so that she has an outline at night.
      c.beam([-long / 2, h / 2 + 0.05, 0], [long / 2, h / 2 + 0.05, 0], 0.1, 0.1, { color: HOUSE, pattern: IRON, bevel: 0.03 });
    });
    else if (b.color === GLASS && Math.abs(w - 0.42) < 0.01 && Math.abs(d - 0.42) < 0.01) {
      const lit = c.chance(0.55);
      c.at([b.x, b.y, b.z], [0, b.turn, Math.PI / 2], () => {
        c.lathe([0, 0, 0], [[0, -0.2], [0.3, -0.2], [0.32, -0.23], [0.21, -0.25], [0.2, 0.25], [0.32, 0.23], [0.3, 0.2], [0, 0.2]], 18, { color: '#8a6a34', pattern: IRON });
        c.lathe([0, 0, 0], [[0, -0.215], [0.215, -0.215], [0.215, 0.215], [0, 0.215]], 18, lit ? { color: '#b8692a', pattern: GLOW } : { color: '#191c20', pattern: SMOOTH });
      });
    } else if (Math.abs(b.hy - 0.31) < 0.01 && Math.abs(d - 0.62) < 0.01) continue;
    // What spilled out: steel boxes with ribs, and doors at one end.
    else if (Math.abs(w - 2.2) < 0.01 && Math.abs(d - 4) < 0.01) c.at([b.x, b.y, b.z], b.turn, () => {
      c.box([0, 0, 0], [w - 0.12, h - 0.04, d - 0.12], { color: b.color, pattern: IRON, bevel: 0.03 });
      for (const s of [-1, 1]) {
        for (let i = 0; i < 13; i++) c.box([s * (b.hx - 0.05), 0, -b.hz + 0.3 + i * 0.283], [0.09, h - 0.2, 0.13], { color: b.color, pattern: IRON, bevel: 0.03 });
        for (const y of [-1, 1]) c.box([s * (b.hx - 0.04), y * (b.hy - 0.06), 0], [0.14, 0.13, d], { color: b.color, pattern: IRON, bevel: 0.03 });
        for (const z of [-1, 1]) c.box([s * (b.hx - 0.05), 0, z * (b.hz - 0.06)], [0.15, h, 0.15], { color: b.color, pattern: IRON, bevel: 0.03 });
        for (const x of [0.28, 0.62]) c.beam([s * x, -b.hy + 0.1, b.hz - 0.02], [s * x, b.hy - 0.1, b.hz - 0.02], 0.05, 0.05, { color: '#b9b4a2', pattern: IRON });
      }
      c.box([0, 0, b.hz - 0.06], [0.03, h - 0.2, 0.06], { color: '#1a1614', pattern: IRON });
    });
    else rest.push(b);
  }
  plain(c, rest);
  // Her stem leans out over the sand, and the anchor hangs from it.
  c.beam([0, -0.5, 16.2], [0, 6.35, 17.7], 0.34, 0.5, { color: DARK_BAND, pattern: IRON, bevel: 0.08 });
  for (const s of [-1, 1]) {
    for (const [y, z] of [[2.2, 16.5], [3.6, 16.85], [5.2, 17.25]]) c.beam([s * 0.9, y, 14.9], [0, y, z], 0.1, 1.3, { color: y > 3.1 ? DARK_BAND : HULL, pattern: IRON, bevel: 0.03 });
    c.beam([s * 1.1, 5.45, 14.7], [0, 6.3, 17.6], 0.1, 0.1, { color: HOUSE, pattern: IRON, bevel: 0.03 });
  }
  // Ribs and plates that point into the crack, each its own way.
  const torn = (z: number, way: number) => {
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
      const [y, l] = [0.35 + i * 0.62, c.rand(0.3, 1.05)];
      c.beam([s * 4.1, y, z], [s * (4.1 + c.rand(-0.1, 0.42)), y + c.rand(-0.25, 0.2), z + way * l], 0.09, i % 2 ? 0.55 : 0.14, { color: i % 2 ? '#8a3f2f' : '#4d3a33', pattern: IRON, bevel: 0.02 });
    }
  };
  torn(1.9, -1);
  c.at([-1.2, 0, -9.2], 0.17, () => torn(5.6, 1));
}

/** Blind glass and seized iron distinguish these dead pumps from the ship's working gauge. */
function pumpWorks(c: Clay): void {
  const brass = { color: '#947349', pattern: IRON };
  const rust = { color: '#583f32', pattern: IRON };
  c.at([-1.4, 0.88, 0.18], 0, () => {
    c.at([0, 0, 0], [Math.PI / 2, 0, 0], () => {
      c.lathe([0, 0, 0], [[0.43, -0.07], [0.46, 0.08], [0.42, 0.15], [0.36, 0.15], [0.35, 0.1]], 16, rust);
      c.lathe([0, 0.11, 0], [[0, 0], [0.37, 0]], 16, { color: '#475659', pattern: SMOOTH });
    });
    const crack = { color: '#202525', pattern: SMOOTH, bevel: 0.003 };
    for (const [x, y] of [[-0.18, 0.32], [-0.31, -0.19], [0.32, 0.18]]) {
      c.beam([-0.07, 0.05, 0.115], [x, y, 0.115], 0.019, 0.012, crack);
    }
    c.beam([0.11, 0.11, 0.115], [0.19, -0.08, 0.115], 0.014, 0.012, crack);
  });
  c.tube([[-0.48, 1.19, -0.56], [-0.22, 1.19, -0.56]], 0.22, { color: METAL, pattern: IRON, sides: 8 });
  c.tube([[2.1, 1, -0.62], [2.26, 1, -0.62]], 0.18, { color: METAL, pattern: IRON, sides: 8 });
  for (const x of [0.4, 1.68]) c.lathe([x, 0.67, -0.59], [[0.23, 0], [0.23, 0.08], [0.18, 0.12]], 8, { color: '#414449', pattern: IRON });
  c.beam([-0.44, 1.26, 0.1], [-0.1, 1.26, 0.4], 0.13, 0.13, { color: METAL, pattern: IRON });
  c.lamp([-0.1, 1.78, 0.4], 1.16);
  c.tube([[-0.38, 1.18, -0.56], [0.06, 1.15, -0.56], [0.4, 0.58, -0.56]], 0.16, { ...brass, sides: 8 });
  c.tube([[1.67, 0.55, -0.62], [1.73, 1, -0.62], [2.26, 1, -0.62]], 0.13, { ...brass, sides: 8 });
  c.at([2.6, 0.7, -0.14], 0, () => {
    c.tube([[0, 0, -0.17], [0, 0, 0.14]], 0.08, rust);
    for (let i = 0; i < 3; i++) c.box([0, 0, 0.09], [0.48, 0.044, 0.05], { ...rust, turn: [0, 0, i * Math.PI / 3] });
    c.tube(Array.from({ length: 13 }, (_, i): P3 => [0.23 * Math.cos(i * Math.PI / 6), 0.23 * Math.sin(i * Math.PI / 6), 0.09]), 0.055, { ...rust, steps: 16 });
    c.tube([[-0.17, 0.42, -0.14], [-0.18, 0.19, 0.15], [-0.08, 0.08, 0.17], [-0.14, -0.2, 0.15], [-0.16, -0.32, -0.12]], 0.026, { color: '#526038', sides: 5, steps: 10 });
  });
}

/** A tarnished spyglass stowed across the outside of the backrest, below its top edge. */
function spyglass(c: Clay): void {
  const brass = { color: '#856d46', pattern: IRON };
  const leather = { color: '#443024', pattern: PLASTER };
  c.at([0.63, 0.69, -3.08], [0, 0, -Math.PI / 2], () => {
    c.lathe([0, 0, 0], [[0.09, -0.43], [0.09, -0.25], [0.12, -0.22], [0.17, 0.26], [0.2, 0.28], [0.2, 0.39], [0.17, 0.42]], 10, brass);
    c.lathe([0, 0, 0], [[0.13, -0.18], [0.17, 0.18]], 10, { color: '#59665a', pattern: IRON });
    for (const y of [-0.43, 0.415]) c.lathe([0, y, 0], [[0, 0], [y < 0 ? 0.09 : 0.175, 0]], 10, { color: '#253132', pattern: SMOOTH });
    for (const [y, r] of [[-0.29, 0.1], [0.2, 0.18]]) {
      c.lathe([0, y, 0], [[r, -0.045], [r + 0.012, -0.036], [r + 0.012, 0.036], [r, 0.045]], 10, leather);
      c.box([0, y, -0.09], [r * 1.8, 0.07, 0.12], leather);
    }
  });
}

/** Two steel bearers under the boards across the broken hull. */
function gangway(c: Clay): void {
  c.at([-1.1, 3.18, -0.7], 0.08, () => {
    for (const side of [-1, 1]) {
      // Faded ochre on the exposed plank ends, under the walking surface.
      for (let i = 0; i < 15; i++) c.box([side * 1.285, -0.005, (i - 7) * (6.4 / 15)], [0.085, 0.16, 0.34], { color: '#c69450', pattern: PLASTER, bevel: 0.028 });
      c.box([side * 1.03, -0.2, 0], [0.2, 0.27, 6.8], { color: '#4d5354', pattern: IRON });
      c.box([side * 1.03, -0.27, 0], [0.26, 0.08, 6.8], { color: '#cc974a', pattern: IRON });
    }
  });
}

/** The tables, podiums and paths that stand on their own. */
function bits(c: Clay, spot: Spot): void {
  for (const b of spot.blocks) {
    const [w, h, d] = [b.hx * 2, b.hy * 2, b.hz * 2];
    if (b.color === '#7f8783') {
      c.stones([b.x, b.y, b.z], [w, h, d], { turn: b.turn, color: ROCK, size: 1.05, rough: 0.025 });
      for (const s of [-1, 1]) c.moss([b.x - b.hx, b.y + b.hy - 0.05, b.z + s * b.hz], [b.x + c.rand(-0.5, 1) * b.hx, b.y + b.hy - 0.05, b.z + s * b.hz], 0.12, 0.18);
    } else if (b.color === '#9c4244' || b.color === '#c9a04c') {
      // A circus podium with a gold edge.
      const [a, e] = b.color === '#9c4244' ? ['#76312f', '#a07f42'] : ['#9a8f72', '#76312f'];
      c.box([b.x, b.y, b.z], [w - 0.1, h, d - 0.1], { color: a, pattern: PLASTER, bevel: 0.08 });
      for (const y of [b.y - b.hy + 0.09, b.y + b.hy - 0.08]) c.box([b.x, y, b.z], [w, 0.17, d], { color: e, pattern: PLASTER, bevel: 0.06 });
      const n = Math.round(w / 0.45);
      for (const s of [-1, 1]) for (let i = 0; i < n; i += 2) {
        c.box([b.x + ((i + 0.5) / n - 0.5) * w * 0.94, b.y, b.z + s * (b.hz - 0.04)], [w / n * 0.94, h - 0.3, 0.05], { color: e, pattern: PLASTER, bevel: 0.02 });
        c.box([b.x + s * (b.hx - 0.04), b.y, b.z + ((i + 0.5) / n - 0.5) * d * 0.94], [0.05, h - 0.3, d / n * 0.94], { color: e, pattern: PLASTER, bevel: 0.02 });
      }
    } else if (spot.kind === 'Fishing Village') {
      // The fish market.
      deck(c, { ...b, y: b.y + b.hy - 0.07, hy: 0.07 }, '#87694a');
      for (const x of [-1, 1]) for (const z of [-1, 1]) c.beam([b.x + x * (b.hx - 0.2), 0, b.z + z * (b.hz - 0.2)], [b.x + x * (b.hx - 0.25), h - 0.1, b.z + z * (b.hz - 0.25)], 0.2, 0.2, { color: OAK });
      c.box([b.x, 0.24, b.z], [w - 0.4, 0.1, d - 0.4], { color: DARK });
      for (let i = 0; i < 6; i++) c.at([b.x - 0.95 + (i % 3) * 0.42, h + 0.08, b.z - 0.25 + Math.floor(i / 3) * 0.5], [Math.PI / 2, 0, c.rand(-0.3, 0.3) + 0.2], () => fish(c, c.pick(['#6d8a90', '#8d8f80', '#7d6a63'])));
      c.box([b.x + 0.85, h + 0.02, b.z], [0.6, 0.05, 0.9], { color: '#5a4632' });
      c.box([b.x + 0.9, h + 0.1, b.z + 0.1], [0.12, 0.05, 0.42], { color: '#9aa0a0', pattern: SMOOTH });
    } else if (h < 0.25) {
      deck(c, b, undefined, spot.kind === 'Swamp');
      // Posts and rope beside the walkway.
      c.at([b.x, b.y, b.z], b.turn, () => {
        for (const x of [-1, 1]) for (const z of [-1, 1]) c.beam([x * (b.hx - 0.25), -1.1, z * (b.hz + 0.02)], [x * (b.hx - 0.22), 0.16, z * (b.hz + 0.05)], 0.2, 0.2, { color: OAK, bevel: 0.07 });
        if (c.chance(0.6)) c.moss([-b.hx + 0.2, 0.03, b.hz - 0.05], [c.rand(-0.5, 0.8) * b.hx, 0.03, b.hz - 0.05], 0.1, 0.3);
      });
    } else furniture(c, b);
  }
}

/** Lamps on strings from hut to hut. */
function strings(add: (p: { x: number; z: number }) => Clay): void {
  const huts = SPOTS.filter((s) => s.kind === 'Fishing Village' && slabOf(s));
  huts.forEach((a, i) => {
    const b = huts[(i + 1) % huts.length];
    if (huts.length < 3 || Math.hypot(a.x - b.x, a.z - b.z) > 19) return;
    const c = add(a);
    const mid = huts.reduce((m, h) => [m[0] + h.x / huts.length, m[1] + h.z / huts.length], [0, 0]);
    const from = (s: Spot): P3 => {
      const l = Math.hypot(mid[0] - s.x, mid[1] - s.z) || 1;
      return [s.x + ((mid[0] - s.x) / l) * 3.3, s.y + 3.75, s.z + ((mid[1] - s.z) / l) * 3.3];
    };
    const [p, q] = [from(a), from(b)];
    c.rope(p, q, 0.5, 0.025, '#6d5c40');
    for (const t of [0.25, 0.5, 0.75]) c.lamp([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t - 0.5 * 4 * t * (1 - t), p[2] + (q[2] - p[2]) * t], 1.1);
  });
}

/** The head of the long table in the fishing village: one plate, a bone picked clean, and a lamp that somebody lit. */
function supper(c: Clay): void {
  c.at([0, 0, 0], 0.2, () => {
    const y = 0.86;
    c.lathe([2.7, y, 0], [[0, 0], [0.24, 0], [0.33, 0.035], [0.31, 0.045], [0.2, 0.015], [0, 0.015]], 18, { color: '#c9bfa6', pattern: SMOOTH });
    c.at([2.68, y + 0.045, 0.02], [0, 0.5, 0], () => {
      c.beam([-0.2, 0, 0], [0.16, 0, 0], 0.025, 0.025, { color: '#e2d8bd', pattern: SMOOTH });
      for (let i = 0; i < 6; i++) c.box([-0.14 + i * 0.05, 0.005, 0], [0.018, 0.018, 0.2 - i * 0.022], { color: '#e2d8bd', pattern: SMOOTH, bevel: 0.005 });
      c.blob([0.21, 0.01, 0], [0.07, 0.035, 0.06], { color: '#e2d8bd', pattern: SMOOTH, lump: 0, fine: 8 });
    });
    for (const s of [-1, 1]) c.box([2.72, y + 0.015, s * 0.42], [0.3, 0.02, 0.035], { color: '#8d8f8a', pattern: IRON, bevel: 0.006 });
    c.lathe([2.35, y, -0.36], [[0, 0], [0.07, 0], [0.085, 0.17], [0.07, 0.17], [0.06, 0.03], [0, 0.03]], 10, { color: '#7d5a3c', pattern: PLANKS });
    c.lamp([2.2, y + 0.46, 0.25], 1.1);
  });
}

/** Every building on the island, a mesh for each part of it. Stops for breath after every house. */
export function* makeBuildings(): Generator<void, THREE.Mesh[]> {
  const areas = new Map<string, Clay>();
  const near = (o: { x: number; z: number }) => {
    const key = `${Math.floor(o.x / 40)},${Math.floor(o.z / 40)}`;
    let c = areas.get(key);
    if (!c) areas.set(key, (c = new Clay(areas.size + 3)));
    return c;
  };
  for (const all of SPOTS) {
    if (!all.blocks.length) continue;
    const own = new Clay(areas.size + 3);
    if (bridge(own, all)) { areas.set(`bridge ${all.x}`, own); yield; continue; }
    // Furniture and temples are drawn as they are, in nooks.ts.
    const spot = { ...all, blocks: all.blocks.filter((b) => !b.plain) };
    const c = near(spot);
    const slab = slabOf(spot);
    walls = all.blocks.filter((b) => isWall(b) || (b.hy > 0.4 && b.hy < 1.3 && b.hx * b.hz < 2));
    const top = ROOFS.find((r) => Math.hypot(r.x - spot.x, r.z - spot.z) < 0.5);
    const [sin, cos] = [Math.sin(spot.turn), Math.cos(spot.turn)];
    const inside = slab && (([hx, hz]) => (x: number, z: number) => Math.abs(x) < hx && Math.abs(z) < hz)([slab.hx - 0.45, slab.hz - 0.45]);
    c.shade = (x, y, z) => {
      const [dx, dz, h] = [x - spot.x, z - spot.z, y - spot.y];
      const foot = 0.68 + 0.32 * Math.min(1, Math.max(0, (h + 0.3) / 1.1));
      return inside?.(dx * cos - dz * sin, dx * sin + dz * cos) ? Math.min(0.92, foot + 0.1) : foot;
    };
    // A hand's breadth into the walls, so their inner faces count.
    c.room = all.rooms.length ? (x, y, z) => {
      const [dx, dz, h] = [x - spot.x, z - spot.z, y - spot.y];
      const [px, pz] = [dx * cos - dz * sin, dx * sin + dz * cos];
      return all.rooms.reduce((most, r) => (Math.abs(px - r.x) < r.w / 2 + 0.02 && Math.abs(pz - r.z) < r.d / 2 + 0.02 && h > r.y0 - 0.4 && h < r.y1 + 0.02 ? Math.max(most, r.dark) : most), 0);
    } : undefined;
    yield* c.along([spot.x, spot.y, spot.z], spot.turn, function* () {
      const church = all.kind === 'Chapel' ? slabOf(all) : undefined;
      const dug = (b: Block) => all.kind === 'Old Hotel' && Math.abs(b.x) < 1.4 && b.z > 0.2 && b.z < 3 && b.y < 2;
      if (all.kind === 'Palm Grove') {
        // From the other side of the grove the counter needs only its solid core.
        for (const b of all.blocks) if (b.plain) c.part(b.hx === 1.7 && b.hz === 0.4 ? 2 : 0, () => plain(c, [b]));
      } else if (all.kind === 'Cargo Ship') ship(c, all);
      else {
        const blocks = all.blocks.filter((b) => b.plain && !dug(b) && b.color !== '#6f7671' && !(all.kind === 'Temple' && b.z > 7 && b.hy > 1.9) && !(church && (b.color === '#d9cfb8' || b.color === '#b0892f' || b.color === '#dfd0b4')) && !(all.kind === 'Beach Club' && ((b.hx === 0.225 && b.hy === 0.31) || b.color === '#3b3f42')));
        if (all.kind === 'Temple') yield* templeStonework(c, blocks);
        else plain(c, blocks);
      }
      if (church) { yield* chapel(c, all, church); yield; chapelRooms(c); }
      if (all.kind === 'Temple') { yield; yield* temple(c, all.blocks); templeRooms(c); }
      if (all.kind === 'Beach Club') party(c, all.blocks);
      if (all.kind === 'Campground') camp(c);
      if (all.kind === 'Fishing Village' && !slab) supper(c);
      if (!slab) spot.kind === 'Ruins' ? ruins(c, spot) : spot.kind === 'Beach Club' ? beachClub(c, spot, top) : bits(c, spot);
      else if (spot.kind === 'Old Hotel') yield* hotel(c, spot, slab);
      else if (spot.kind === 'Hospital') yield* hospital(c, spot, slab);
      else if (spot.kind === 'Moon hall') stoneHall(c, spot, slab);
      else hut(c, spot, slab, top);
    });
    c.shade = () => 1;
    c.room = undefined;
    // A real lamp where the light comes from.
    if (slab) for (const l of LAMPS) {
      const [dx, dz] = [l.x - spot.x, l.z - spot.z];
      if (Math.abs(dx * cos - dz * sin) > slab.hx || Math.abs(dx * sin + dz * cos) > slab.hz || Math.abs(l.y - spot.y) > 9) continue;
      const [lx, lz, ly] = [dx * cos - dz * sin, dx * sin + dz * cos, l.y - spot.y];
      // The stove, and the lamp over the operating table, are in interiors.ts.
      if (ly < 1 || (spot.kind === 'Hospital' && lx > 5)) continue;
      const over = all.blocks.filter((b) => b.hy < 0.2 && b.y - b.hy > ly + 0.1 && Math.abs(b.x - lx) < b.hx && Math.abs(b.z - lz) < b.hz).map((b) => b.y - b.hy);
      const up = Math.min(ly + 4.2, ...over, spot.kind === 'Old Hotel' ? 6.8 : top ? top.y - spot.y + top.h * 0.8 : ly + 0.7);
      c.rope([l.x, spot.y + up, l.z], [l.x, l.y + 0.18, l.z], 0, 0.02, '#3a3028');
      c.lamp([l.x, l.y + 0.2, l.z], 1.25);
    }
    yield;
  }
  for (const r of ROOFS) if (r.plain) {
    const c = near(r);
    c.at([r.x, r.y, r.z], r.turn, () => { const on = roof(c, r.w, r.d, r.h, 0, roofLook(r)); if (r.w === 8.6) carried(c, r, on, 3.4, 0); });
  }
  strings(near);
  // Dress the three sites last so their details never change the random boards of neighbouring huts.
  for (const spot of SPOTS) {
    if (!['Swamp', 'Radio Tower', 'Palm Grove'].includes(spot.kind)) continue;
    const c = near(spot);
    c.at([spot.x, spot.y, spot.z], spot.turn, () => {
      if (spot.kind === 'Swamp') c.part(1, () => fishHouse(c));
      else if (spot.kind === 'Palm Grove') {
        c.box([-6.2, 0.495, 3.2], [3.34, 1, 0.72], { color: '#794332', turn: [0, 0.5, 0] });
        supperGrove(c, spot);
      } else {
        const slab = slabOf(spot);
        const door = spot.gaps.find((g) => !g.side && g.y0 < 0.1 && g.z > 0);
        if (slab && door) c.part(2, () => distress(c, slab.hx - 0.25, door.z, door.x));
      }
    });
  }
  // The waterfront flags and signs use the same material and distance cuts as the houses.
  for (const spot of SPOTS) {
    if (!['Campground', 'Fishing Village', 'Hospital', 'Beach Club'].includes(spot.kind)) continue;
    const c = near(spot);
    if (spot.kind === 'Campground') flysheets(c, spot);
    c.at([spot.x, spot.y, spot.z], spot.turn, () => {
      if (spot.kind === 'Hospital') nightShift(c);
      if (spot.kind === 'Beach Club') lastOrders(c);
      const slab = spot.kind === 'Fishing Village' && slabOf(spot);
      if (slab) {
        const roof = ROOFS.find((r) => Math.hypot(r.x - spot.x, r.z - spot.z) < 0.5);
        const color = houseColor(spot);
        if (roof) carp(c, -0.41 * roof.w, roof.y - spot.y + roof.h - 0.18, color);
        catchLeft(c, spot, slab, color);
      }
    });
  }
  // Meet the landing post at the outside corner, leaving the ward door clear.
  for (const spot of SPOTS) if (spot.kind === 'Hospital') {
    const c = near(spot);
    c.at([spot.x, spot.y, spot.z], spot.turn, () => {
      const rail = { color: '#cfe6d9', pattern: SMOOTH, bevel: 0.015 };
      c.beam([-11.4975, 4.79, 2.06], [-11.65, 4.65, 2.81], 0.095, 0.095, rail);
      c.beam([-11.65, 4.65, 2.77], [-11.65, 4.65, 4.63], 0.12, 0.12, rail);
      // A painted skirt where the concrete treads meet the wall.
      c.beam([-2.28, 0.34, 0.155], [-7.05, 4.156, 0.155], 0.24, 0.075, { color: '#719888', pattern: PLASTER, bevel: 0.015 });
    });
  }
  // Add the fixtures last, without changing the boards of neighbouring buildings.
  for (const spot of SPOTS) {
    if (!['Pumps', 'Cargo Ship', 'Lookout'].includes(spot.kind)) continue;
    const c = near(spot);
    c.at([spot.x, spot.y, spot.z], spot.turn, () => {
      if (spot.kind === 'Pumps') pumpWorks(c);
      if (spot.kind === 'Lookout') spyglass(c);
      if (spot.kind === 'Cargo Ship') gangway(c);
    });
  }
  // All in one call: houses.ts picks what is in view.
  const houses = new Houses();
  for (const c of areas.values()) {
    if (c.empty) continue;
    yield;
    const g = c.geometry();
    yield;
    yield* houses.adding(g, ...c.cuts);
  }
  yield;
  return [houses.build(clayed, shadowy)];
}
