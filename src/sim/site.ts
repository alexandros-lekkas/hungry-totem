/** Puts blocks, furniture and scenery on the island. What stands where is decided in landmarks.ts and nooks.ts. */
import { atan2, cos, sin } from './exact';
import {
  BLOCKS, DECOR, LAMPS, LOOSE, ROOFS, SOLIDS, SPOTS, landHeight, pavedAt,
  type Decor, type DecorKind, type LooseKind, type Spot, type Vec2,
} from './island';

export type Rng = () => number;

/** What grows or lies about by itself, and so never in the middle of a path. */
const WILD: DecorKind[] = ['bush', 'fern', 'flower', 'reeds', 'rock', 'boulder', 'stump', 'shroom', 'dead'];

export const WOOD = '#7d5a3c';
export const PLANK = '#97724e';
export const CREAM = '#dfd0b4';
export const STONE = '#7f8783';
export const RED = '#9c4244';
export const STEEL = '#6d7a80';

export interface Gap {
  at: number;
  width: number;
  from: number;
  to: number;
}
/** People climb through a window. The killer has to go round. */
export const windowAt = (at: number, width = 1.7, from = 1.05, to = 2.4): Gap => ({ at, width, from, to });
export const doorAt = (at: number, width = 2.4, to = 3): Gap => ({ at, width, from: 0, to });

/** Kinds you bump into: radius and height at scale 1, and how hard they throw you up. */
export const BODY: Partial<Record<DecorKind, [r: number, h: number, bounce?: number]>> = {
  palm: [0.32, 6], tree: [0.42, 5], jungle: [0.85, 9], dead: [0.35, 5], rock: [0.85, 0.95], boulder: [2.1, 2.3], stump: [0.55, 0.55],
  shroom: [1.05, 0.95], lamp: [0.14, 3], torch: [0.12, 1.8], lighthouse: [3, 18], mast: [1.3, 17], pillar: [0.65, 3.6],
  umbrella: [0.08, 2.4], barrel: [0.5, 1.15], locker: [0.45, 2], bonfire: [1, 1], trampoline: [1.7, 0.75, 13], rowboat: [0.95, 0.6], sign: [0.1, 1.6],
  grave: [0.3, 0.9], idol: [0.5, 1.3], well: [1.05, 0.9], dummy: [0.3, 1],
};
/** Long things are bumped into as boxes instead: middle x, z, bottom, then width, height and depth. */
const BOXES: Partial<Record<DecorKind, [x: number, z: number, y: number, w: number, h: number, d: number][]>> = {
  arch: [[-1.9, 0, -0.5, 1.15, 4.6, 1], [1.9, 0, -0.5, 1.15, 4.6, 1], [0, 0, 3.2, 5, 0.9, 1]],
  plane: [[0, 0, -0.5, 1.9, 2.5, 7.4], [3.4, 0.4, -0.3, 4.8, 0.62, 1.4]],
  rack: [[0, 0, -0.3, 2.5, 2.1, 0.3]],
  fallen: [[0, 0, -0.4, 6.8, 1.75, 1.25]],
  cart: [[0, 0, -0.2, 1.3, 1.2, 1.9]],
  hammock: [[-1.6, 0, 0, 0.2, 1.6, 0.2], [1.6, 0, 0, 0.2, 1.6, 0.2], [0, 0, 0.3, 2.4, 0.7, 0.5]],
  tent: [[0, 0, -0.3, 1.6, 2, 2.6]],
  // Arms and all.
  tiki: [[0, 0, -1, 7.3, 9, 7.3]],
};

export function addDecor(kind: DecorKind, x: number, z: number, scale = 1, turn = 0, y = landHeight(x, z)): Decor {
  const item = { kind, x, z, y, scale, turn };
  DECOR.push(item);
  const body = BODY[kind];
  if (body) SOLIDS.push({ x, z, y0: y - 1, y1: y + body[1] * scale, r: body[0] * scale, hx: 0, hz: 0, sin: 0, cos: 1, bounce: body[2] ?? 0 });
  const [s, c] = [sin(turn), cos(turn)];
  for (const [bx, bz, by, w, h, d] of BOXES[kind] ?? []) {
    SOLIDS.push({
      x: x + (bx * c + bz * s) * scale, z: z + (bz * c - bx * s) * scale, y0: y + by * scale, y1: y + (by + h) * scale,
      r: 0, hx: (w / 2) * scale, hz: (d / 2) * scale, sin: s, cos: c, bounce: 0,
    });
  }
  if (kind === 'lamp') LAMPS.push({ x: x + s * 0.55, z: z + c * 0.55, y: y + 2.55 });
  if (kind === 'torch') LAMPS.push({ x, z, y: y + 2.1 });
  return item;
}

/** Builds in its own turned space, so a hut can be described once and placed anywhere. */
export class Site {
  private sin: number;
  private cos: number;
  private spot: Spot;
  /** A smaller turned space inside this one, for furniture. */
  private ox = 0;
  private oz = 0;
  private oturn = 0;
  private osin = 0;
  private ocos = 1;
  readonly y: number;
  /** Whether blocks are drawn as they are, or dressed up by buildings.ts. */
  plain = true;

  constructor(kind: string, private cx: number, private cz: number, readonly turn: number, y?: number) {
    this.sin = sin(turn);
    this.cos = cos(turn);
    this.y = y ?? landHeight(cx, cz);
    SPOTS.push((this.spot = { kind, x: cx, z: cz, y: this.y, turn, blocks: [], gaps: [], rooms: [] }));
  }

  /** Runs `build` with x and z measured from a spot in this site, turned. */
  in(x: number, z: number, turn: number, build: () => void): void {
    const old = [this.ox, this.oz, this.oturn];
    const p = this.inner(x, z);
    this.shift(p.x, p.z, this.oturn + turn);
    build();
    this.shift(old[0], old[1], old[2]);
  }
  /** The same, with x running along a direction. */
  along(dx: number, dz: number, build: () => void): void {
    this.in(0, 0, atan2(-dz, dx), build);
  }
  private shift(x: number, z: number, turn: number): void {
    [this.ox, this.oz, this.oturn] = [x, z, turn];
    [this.osin, this.ocos] = turn ? [sin(turn), cos(turn)] : [0, 1];
  }
  private inner(x: number, z: number): Vec2 {
    return { x: this.ox + x * this.ocos + z * this.osin, z: this.oz - x * this.osin + z * this.ocos };
  }

  at(x: number, z: number): Vec2 {
    const p = this.inner(x, z);
    return { x: this.cx + p.x * this.cos + p.z * this.sin, z: this.cz - p.x * this.sin + p.z * this.cos };
  }

  /** A block standing on height `y`, measured from the floor of the site. */
  block(x: number, y: number, z: number, w: number, h: number, d: number, color: string, { solid = true, bounce = 0, turn = 0 } = {}): void {
    const p = this.at(x, z);
    const q = this.inner(x, z);
    const own = this.oturn + turn;
    BLOCKS.push({ ...p, y: this.y + y + h / 2, hx: w / 2, hy: h / 2, hz: d / 2, turn: this.turn + own, color, plain: this.plain });
    this.spot.blocks.push({ ...q, y: y + h / 2, hx: w / 2, hy: h / 2, hz: d / 2, turn: own, color, plain: this.plain });
    if (solid) this.solid(x, y, z, w, h, d, turn, bounce);
  }
  /** Something to look at but not bump into. */
  trim(x: number, y: number, z: number, w: number, h: number, d: number, color: string, turn = 0): void {
    this.block(x, y, z, w, h, d, color, { solid: false, turn });
  }
  /** Something to bump into that is drawn by a model. */
  solid(x: number, y: number, z: number, w: number, h: number, d: number, turn = 0, bounce = 0): void {
    const all = this.turn + this.oturn + turn;
    SOLIDS.push({ ...this.at(x, z), y0: this.y + y, y1: this.y + y + h, r: 0, hx: w / 2, hz: d / 2, sin: sin(all), cos: cos(all), bounce });
  }

  /** Blocks made here are walls, floors and the like, for buildings.ts to dress up. */
  dressed(build: () => void): void {
    const before = this.plain;
    this.plain = false;
    build();
    this.plain = before;
  }

  /** A wall along x (or along z when `side` is set), with doors and windows cut out of it. */
  wall(x: number, z: number, length: number, h: number, color: string, side = false, gaps: Gap[] = [], y = 0, thick = 0.28): void {
    const put = (from: number, to: number, y0: number, y1: number) => {
      if (to - from < 0.05 || y1 - y0 < 0.05) return;
      const mid = (from + to) / 2;
      if (side) this.block(x, y + y0, z + mid, thick, y1 - y0, to - from, color);
      else this.block(x + mid, y + y0, z, to - from, y1 - y0, thick, color);
    };
    let from = -length / 2;
    for (const g of [...gaps].sort((a, b) => a.at - b.at)) {
      this.spot.gaps.push({ x: side ? x : x + g.at, z: side ? z + g.at : z, side, y0: y + g.from, y1: y + g.to, width: g.width });
      put(from, g.at - g.width / 2, 0, h);
      put(g.at - g.width / 2, g.at + g.width / 2, 0, g.from);
      put(g.at - g.width / 2, g.at + g.width / 2, g.to, h);
      from = g.at + g.width / 2;
    }
    put(from, length / 2, 0, h);
  }

  roof(x: number, y: number, z: number, w: number, d: number, h: number, color: string): void {
    ROOFS.push({ ...this.at(x, z), y: this.y + y, w, d, h, turn: this.turn + this.oturn, color, plain: this.plain });
  }
  decor(kind: DecorKind, x: number, z: number, scale = 1, turn = 0, y?: number): void {
    const p = this.at(x, z);
    if (y === undefined && WILD.includes(kind) && pavedAt(p.x, p.z) > 0.4) return;
    addDecor(kind, p.x, p.z, scale, this.turn + this.oturn + turn, y === undefined ? undefined : this.y + y);
  }
  loose(kind: LooseKind, x: number, z: number, y = 0.2): void {
    LOOSE.push({ kind, ...this.at(x, z), y: this.y + y });
  }
  /** Indoors a weak one that ends before the next room, as light goes through walls here. */
  lamp(x: number, y: number, z: number, power?: number, reach?: number): void {
    LAMPS.push({ ...this.at(x, z), y: this.y + y, ...(power && { power }), ...(reach && { reach }) });
  }
  /** The air of a room, from wall to wall. */
  room(x: number, z: number, w: number, d: number, h: number, dark = 1, y = 0): void {
    this.spot.rooms.push({ x, z, w, d, y0: y, y1: y + h, dark });
  }
  /** See `climbs` of Spot. */
  climb([fx, fz]: [number, number], [x, z]: [number, number], y: number): void {
    (this.spot.climbs ??= []).push({ top: { ...this.at(x, z), y: this.y + y }, foot: { ...this.at(fx, fz), y: this.y } });
  }

  /** See `loft` of Spot. */
  loft(kind: 'bandage' | 'coconut', x: number, z: number, y: number): void {
    (this.spot.loft ??= []).push({ kind, ...this.at(x, z), y: this.y + y });
  }
  /** See `corner` of Spot. */
  corner(x: number, z: number, turn: number): void {
    this.spot.corner = { ...this.at(x, z), y: this.y + 0.15, turn: this.turn + turn };
  }

  // --- Furniture. Backs are towards -z, so turn it to stand against a wall. ---

  bed(x: number, z: number, turn = 0, y = 0.15, iron = false): void {
    // buildings.ts makes beds out of blocks of these two colours.
    this.dressed(() => this.block(x, y, z, 1.4, iron ? 0.62 : 0.5, 2.3, iron ? '#ffffff' : CREAM, { turn }));
  }
  table(x: number, z: number, w = 1.8, d = 1, turn = 0, y = 0.15): void {
    this.in(x, z, turn, () => {
      this.block(0, y + 0.68, 0, w, 0.12, d, PLANK);
      for (const a of [-1, 1]) for (const b of [-1, 1]) this.trim(a * (w / 2 - 0.12), y, b * (d / 2 - 0.12), 0.12, 0.68, 0.12, WOOD);
    });
  }
  chair(x: number, z: number, turn = 0, y = 0.15): void {
    this.in(x, z, turn, () => {
      this.block(0, y, 0, 0.48, 0.42, 0.48, WOOD);
      this.trim(0, y + 0.42, -0.2, 0.48, 0.55, 0.08, WOOD);
    });
  }
  /** Knocked over in a hurry. */
  fallenChair(x: number, z: number, turn = 0, y = 0.15): void {
    this.in(x, z, turn, () => {
      this.trim(0, y, 0, 0.48, 0.48, 0.08, WOOD);
      this.trim(0, y, 0.3, 0.48, 0.08, 0.55, WOOD);
    });
  }
  shelf(x: number, z: number, turn = 0, y = 0.15, w = 1.7, things = ['#8a3a33', '#4b6480', '#a8733f']): void {
    this.in(x, z, turn, () => {
      this.solid(0, y, 0, w, 2.1, 0.45);
      this.trim(0, y, -0.18, w, 2.1, 0.08, WOOD);
      for (const a of [-1, 1]) this.trim(a * (w / 2 - 0.05), y, 0, 0.1, 2.1, 0.45, WOOD);
      for (let i = 0; i < 4; i++) this.trim(0, y + 0.1 + i * 0.62, 0, w - 0.1, 0.07, 0.42, PLANK);
      for (let i = 0; i < 7; i++) {
        if ((i * 5 + things.length) % 4 === 0) continue;
        this.trim(-w / 2 + 0.3 + ((i * 0.47) % (w - 0.55)), y + 0.17 + (i % 3) * 0.62, 0.04, 0.2, 0.22 + ((i * 3) % 4) * 0.06, 0.24, things[i % things.length]);
      }
    });
  }
  /** A cupboard with doors: a long low one to run around, or a tall one. */
  cupboard(x: number, z: number, turn = 0, y = 0.15, w = 1.6, h = 0.95, color = PLANK): void {
    this.in(x, z, turn, () => {
      this.block(0, y, 0, w, h, 0.62, color);
      this.trim(0, y + h, 0.03, w + 0.12, 0.07, 0.72, WOOD);
    });
  }
  rug(x: number, z: number, w: number, d: number, color: string, turn = 0, y = 0.15): void {
    this.trim(x, y, z, w, 0.03, d, color, turn);
    this.trim(x, y, z, w - 0.4, 0.04, d - 0.4, '#b9a274', turn);
  }
  /** Steps up along +x, floating, each low enough to walk up. */
  stairs(x: number, z: number, count: number, rise: number, run: number, width: number, color: string, y = 0, solid = false): void {
    for (let i = 0; i < count; i++) {
      const top = y + rise * (i + 1);
      const h = solid ? top : 0.36;
      this.block(x + i * run, top - h, z, run + 0.06, h, width, color);
    }
  }
}
