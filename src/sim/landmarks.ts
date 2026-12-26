/**
 * The places with names. Each one is laid out for a chase: at least two ways in, something to run around,
 * a window or a drop only people can use, somewhere to hide, and furniture that says who lived there.
 */
import { cos, hypot, sin } from './exact';
import { LAMPS, SOLIDS, SPOTS, landHeight, pavedAt, setLava, type Place } from './island';
import { CREAM, PLANK, RED, STEEL, STONE, Site, WOOD, addDecor, doorAt, windowAt, type Rng } from './site';

export interface Kind {
  name: string;
  /** Radius of its flattened ground. */
  flat: number;
  /** Metres from the sea, for places that belong on the coast. */
  coast?: number;
  build(p: Place, rng: Rng, outward: number): void;
}

const pickFrom = <T,>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng() * list.length)];
const WALLS = ['#b98a6a', '#7d9a97', '#c4a56e', '#8f8ba0', '#8d9b78', '#a97f78'];
const ROOF_COLORS = ['#9c4a3a', '#4b6480', '#a8733f', '#8a6b45', '#4f7568'];

export const ring = (n: number, r: number, turn: number, put: (x: number, z: number, a: number, i: number) => void) => {
  for (let i = 0; i < n; i++) {
    const a = turn + (i / n) * Math.PI * 2;
    put(cos(a) * r, sin(a) * r, a, i);
  }
};

interface HouseStyle {
  w: number;
  d: number;
  h?: number;
  wall: string;
  trim: string;
  roof: string;
  /** A door at the back too, in place of the window there. */
  through?: boolean;
}

/** One room you can walk into: a doorway for everyone, and two windows for people. Returns where the door is. */
export function house(s: Site, rng: Rng, { w, d, h = 3.3, wall, trim, roof, through }: HouseStyle): number {
  const at = (rng() < 0.5 ? -1 : 1) * (0.4 + rng() * (w / 2 - 2.2));
  s.plain = false;
  s.block(0, -1.2, 0, w + 0.5, 1.35, d + 0.5, trim);
  s.wall(0, d / 2, w, h, wall, false, [doorAt(at, 2.1, 2.9)]);
  s.wall(0, -d / 2, w, h, wall, false, [through ? doorAt(-at, 2.1, 2.9) : windowAt(-at, 1.5, 1.05, 2.2)]);
  s.wall(-w / 2, 0, d, h, wall, true, [windowAt(0, 1.5, 1.05, 2.2)]);
  s.wall(w / 2, 0, d, h, wall, true);
  for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) s.block(x, 0, z, 0.42, h + 0.1, 0.42, trim);
  for (const k of through ? [1, -1] : [1]) {
    s.trim(k * at - 1.2, 0, (k * d) / 2, 0.24, 3.05, 0.42, trim);
    s.trim(k * at + 1.2, 0, (k * d) / 2, 0.24, 3.05, 0.42, trim);
    s.trim(k * at, 2.9, (k * d) / 2, 2.6, 0.24, 0.42, trim);
    s.block(k * at, -0.6, k * (d / 2 + 0.7), 2.4, 0.45, 1, trim);
  }
  s.block(0, h, 0, w + 0.3, 0.16, d + 0.3, trim);
  s.roof(0, h + 0.14, 0, w + 1.3, d + 1.3, 1.5 + w * 0.1, roof);
  s.lamp(0, h - 0.5, 0);
  s.plain = true;
  return at;
}

/** What is in a hut. `f` is the side away from the door. */
const ROOMS: ((s: Site, w: number, d: number, f: number, rng: Rng) => void)[] = [
  // Somebody slept here, and left in a hurry.
  (s, w, d, f) => {
    s.bed(f * (w / 2 - 0.95), -d / 2 + 1.4);
    s.rug(0, 0.2, 2.2, 1.6, RED);
    s.cupboard(-f * (w / 2 - 1.2), -d / 2 + 0.55);
    s.decor('locker', w / 2 - 0.6, d / 2 - 0.9, 1, -Math.PI / 2, 0.15);
    s.fallenChair(-f * 0.9, 0.6, 1);
    s.decor('suitcase', f * 0.9, 0.9, 1, 0.5, 0.15);
  },
  // Dinner for three. Two never came back.
  (s, w, d, f) => {
    s.table(0, -0.1, 1.9, 1.1);
    s.chair(0, -1.05);
    s.chair(-1.35, -0.1, Math.PI / 2);
    s.fallenChair(1.6, 0.3, -1.2);
    for (const x of [-0.6, 0, 0.55]) s.trim(x, 0.95, -0.1 - (x ? 0 : 0.25), 0.3, 0.05, 0.3, CREAM);
    s.shelf(-f * (w / 2 - 1.15), -d / 2 + 0.4);
    s.cupboard(w / 2 - 0.5, 0.3, -Math.PI / 2, 0.15, 1.7, 0.95, STEEL);
    s.loose('keg', f * (w / 2 - 0.9), d / 2 - 0.9, 0.7);
  },
  // A workshop.
  (s, w, d, f) => {
    s.table(w / 2 - 0.75, 0, 2.2, 0.95, Math.PI / 2);
    for (const z of [-0.7, 0.2, 0.7]) s.trim(w / 2 - 0.75, 0.95, z - 0.2, 0.2, 0.18, 0.3, STEEL);
    s.shelf(-f * (w / 2 - 1.15), -d / 2 + 0.4, 0, 0.15, 1.7, [STEEL, '#7a6248', RED]);
    s.loose('crate', -0.6, -0.8, 0.7);
    s.loose('crate', -0.6, -0.8, 1.7);
    s.decor('barrel', f * (w / 2 - 0.75), d / 2 - 0.75, 1, 0, 0.15);
  },
  // They took it home, and prayed to it.
  (s, w, d, f) => {
    s.block(0, 0.15, -0.3, 1.3, 0.35, 1.3, STONE);
    s.decor('idol', 0, -0.3, 0.8, 0, 0.5);
    for (const [x, z] of [[-0.55, 0.25], [0.55, 0.25], [-0.55, -0.85], [0.55, -0.85]]) s.trim(x, 0.5, z, 0.1, 0.22, 0.1, CREAM);
    s.decor('bones', 0.2, 1, 1, 0.4, 0.15);
    s.decor('locker', w / 2 - 0.6, d / 2 - 0.9, 1, -Math.PI / 2, 0.15);
    s.cupboard(f * (w / 2 - 1.2), -d / 2 + 0.55, 0, 0.15, 1.6, 2, PLANK);
  },
  // Held out here until the tins ran out. The cupboard stands in front of the window.
  (s, w, d, f, rng) => {
    s.cupboard(-w / 2 + 0.52, 0, Math.PI / 2, 0.15, 1.9, 2, PLANK);
    s.block(w / 2 - 0.5, 0.15, -0.5, 0.5, 1.35, 2.2, CREAM);
    s.trim(w / 2 - 0.8, 0.15, -0.5, 0.1, 1.45, 2.3, WOOD);
    s.trim(0.2, 0.15, -0.6, 1, 0.12, 1.9, '#4b6480', 0.3);
    s.trim(0.45, 0.27, -1.2, 0.6, 0.12, 0.4, CREAM, 0.3);
    for (let i = 0; i < 8; i++) s.trim(-f * (0.9 + rng() * 1.2), 0.15, -d / 2 + 0.5 + rng() * 1.2, 0.16, 0.12 + (i % 3) * 0.05, 0.16, i % 3 ? STEEL : RED, rng());
    for (let i = 0; i < 3; i++) s.trim(f * 1.2 + i * 0.12, 0.15 + i * 0.05, 0.9 + i * 0.2, 1.7, 0.05, 0.22, PLANK, 0.5 + i * 0.7);
    s.decor('locker', -f * (w / 2 - 0.7), -d / 2 + 0.6, 1, 0, 0.15);
  },
  // Still calling for help. Nobody answers. (Has a back door.)
  (s, w) => {
    s.table(w / 2 - 0.72, 0, 2.2, 0.85, Math.PI / 2);
    s.after(() => s.block(w / 2 - 0.62, 0.95, -0.35, 0.5, 0.55, 0.95, STEEL));
    s.trim(w / 2 - 0.9, 1.1, -0.55, 0.05, 0.22, 0.32, '#c9a04c');
    for (const [z, c] of [[-0.2, RED], [-0.05, '#4f7568']] as const) s.trim(w / 2 - 0.9, 1.15, z, 0.06, 0.1, 0.1, c);
    s.trim(w / 2 - 0.62, 0.95, 0.5, 0.45, 0.35, 0.5, '#3b3f42');
    s.trim(w / 2 - 0.62, 1.5, -0.7, 0.05, 1.3, 0.05, STEEL);
    s.fallenChair(w / 2 - 2, 0.3, 1.9);
    s.cupboard(-w / 2 + 0.52, -0.2, Math.PI / 2, 0.15, 2.4, 0.95, PLANK);
    s.trim(-w / 2 + 0.5, 1.12, 0.3, 0.35, 0.4, 0.45, STEEL);
  },
  // A child's room, and what the child saw.
  (s, w, d, f) => {
    s.bed(-w / 2 + 0.95, -d / 2 + 1.45);
    s.rug(0.2, -0.1, 2, 2, '#4b6480', 0.4);
    for (const [x, z, c] of [[0.1, 0.3, RED], [0.36, 0.34, '#c9a04c'], [0.22, 0.02, '#4f7568'], [-0.7, 0.7, CREAM]] as const) s.trim(x, 0.2, z, 0.2, 0.2, 0.2, c, x * 3);
    s.trim(0.22, 0.4, 0.33, 0.2, 0.2, 0.2, '#4b6480', 0.4);
    // Drawn on the wall: three small ones, and something tall with green eyes.
    const wall = w / 2 - 0.17;
    s.trim(wall, 0.8, -0.9, 0.04, 1.5, 0.75, '#2c2430');
    s.trim(wall, 1.7, -0.9, 0.05, 0.7, 1.1, '#2c2430');
    for (const z of [-1.1, -0.7]) s.trim(wall - 0.03, 2, z, 0.04, 0.14, 0.16, '#8fd45a');
    for (const [z, c] of [[0.2, RED], [0.65, '#c9a04c'], [1.1, '#4b6480']] as const) { s.trim(wall, 0.8, z, 0.04, 0.42, 0.2, c); s.trim(wall, 1.24, z, 0.04, 0.2, 0.2, CREAM); }
    s.loose('ball', f * 1.4, 1.1, 0.7);
    s.decor('locker', f > 0 ? w / 2 - 0.6 : -w / 2 + 0.6, d / 2 - 0.9, 1, (-f * Math.PI) / 2, 0.15);
  },
  // The island's only shop: run round the counter and out at the back.
  (s, w, d, f) => {
    s.block(0, 0.15, 0.15, w - 3.7, 0.95, 0.65, PLANK);
    s.trim(0, 1.1, 0.15, w - 3.5, 0.08, 0.8, WOOD);
    s.trim(-0.5, 1.18, 0.15, 0.42, 0.34, 0.4, STEEL);
    for (const x of [0.2, 0.42, 0.62]) s.trim(x, 1.18, 0.1, 0.15, 0.22, 0.15, x > 0.5 ? RED : CREAM);
    s.shelf(-f * (w / 2 - 1.15), -d / 2 + 0.4, 0, 0.15, 1.7, [CREAM, RED, '#c9a04c', STEEL]);
    s.trim(-f * 0.6, 0.15, 1.5, 0.5, 0.06, 0.32, RED, 0.7);
    s.loose('keg', -w / 2 + 0.8, d / 2 - 0.8, 0.7);
  },
];
/** Rooms with a second door, straight through to the jungle. */
const THROUGH = [1, 2, 5, 7];

/** The little things on walls and floor that make a room somebody's. Nothing here gets in the way. */
function livedIn(s: Site, w: number, d: number, door: number, room: number, rng: Rng): void {
  const wall = w / 2 - 0.2;
  const cloth = ['#9c4244', '#4b6480', '#a8733f', '#5f7355'];
  // A board on the closed wall, with jars and tins.
  const z = -d / 2 + 1.5 + rng() * (d - 3.4);
  const bare = room !== 5 && room !== 6;
  if (bare) s.trim(wall - 0.12, 1.72, z, 0.34, 0.06, 1.5, PLANK);
  for (let i = 0; i < 5; i++) {
    if (rng() < 0.2 || !bare) continue;
    const h = 0.14 + rng() * 0.18;
    s.trim(wall - 0.12, 1.78, z - 0.58 + i * 0.29, 0.15, h, 0.15, pickFrom(rng, [CREAM, STEEL, '#7a6248', '#5f7355', RED]));
  }
  // Pictures, one of them crooked, one fallen.
  if (bare && room !== 4) {
    s.trim(wall, 1.1, z + 0.35, 0.05, 0.42, 0.5, '#4a3526');
    s.trim(wall - 0.03, 1.15, z + 0.35, 0.04, 0.32, 0.4, CREAM);
    s.trim(wall - 0.1, 0.16, z - 0.5, 0.05, 0.4, 0.5, '#4a3526');
  }
  // Coats and a rope by the door, and what was dropped on the way out.
  const side = door > 0 ? -1 : 1;
  const hook = door + side * 1.75;
  if (Math.abs(hook) < w / 2 - 0.4) {
    s.trim(hook, 1.86, d / 2 - 0.2, 0.7, 0.08, 0.08, WOOD);
    s.trim(hook - 0.18, 0.95, d / 2 - 0.24, 0.3, 0.92, 0.1, pickFrom(rng, cloth));
    s.trim(hook + 0.2, 1.25, d / 2 - 0.23, 0.24, 0.6, 0.08, pickFrom(rng, cloth));
  }
  for (let i = 0; i < 3; i++) s.trim(door + (rng() - 0.5) * 2.4, 0.17, d / 2 - 0.9 - i * 0.55, 0.22 + rng() * 0.34, 0.035, 0.2 + rng() * 0.25, i === 1 ? pickFrom(rng, cloth) : CREAM, rng() * 3);
  // Beams under the roof.
  for (const x of [-w / 5, w / 5]) s.trim(x, 3.02, 0, 0.18, 0.2, d - 0.3, WOOD);
  const [back, far] = [-d / 2 + 0.17, -w / 2 + 0.17];
  // A map of the island, pinned up beside the window, with a cross on it.
  const map = Math.sign(door) * (w / 2 - 1.3);
  s.trim(map, 1.42, back, 1.15, 0.85, 0.04, '#d8c08c');
  for (const [x, y, l, h] of [[-0.12, 1.62, 0.5, 0.4], [0.16, 1.72, 0.42, 0.36]]) s.trim(map + x, y, back + 0.02, l, h, 0.04, '#7f8f5a');
  for (const t of [0, 1]) s.trim(map + 0.2, t ? 1.87 : 1.8, back + 0.045, t ? 0.2 : 0.06, t ? 0.06 : 0.2, 0.03, RED);
  // Pans on hooks, or days counted in fives.
  const z2 = d / 2 - 1.1;
  if (rng() < 0.5) {
    s.trim(far, 2.02, z2, 0.07, 0.07, 1.1, WOOD);
    for (const [i, r] of [0.3, 0.38, 0.24].entries()) {
      s.trim(far + 0.03, 1.72, z2 - 0.36 + i * 0.36, 0.04, 0.3, 0.05, WOOD);
      s.trim(far + 0.04, 1.72 - r, z2 - 0.36 + i * 0.36, 0.09, r, r, i === 1 ? '#a8733f' : STEEL);
    }
  } else for (let i = 0; i < 9; i++) s.trim(far - 0.01, 1.5 + (i > 4 ? -0.42 : 0), z2 - 0.4 + (i % 5) * 0.15, 0.04, 0.3, 0.05, CREAM);
  // Bottles and candle ends in the corner.
  for (let i = 0; i < 5; i++) s.trim(far + 0.3 + rng() * 0.5, 0.15, -d / 2 + 0.4 + rng() * 0.9, 0.12, 0.14 + rng() * 0.24, 0.12, pickFrom(rng, ['#5f7355', '#7a4a34', CREAM]));
  if (room === 2) s.rug(door * 0.4, d / 2 - 1.6, 1.5, 1, pickFrom(rng, cloth));
}

/** Every hut on an island gets the next room, so none comes back before all have been. */
function nextRoom(kind: string): number {
  // Two spots each: the clearing and the hut in it.
  const same = SPOTS.filter((o) => o.kind === kind);
  return (Math.floor(Math.abs(same[0]?.x ?? 0)) + (same.length >> 1) * 3) % ROOMS.length;
}

export function hut(kind: string, rng: Rng, x: number, z: number, turn: number, y?: number, room = nextRoom(kind)): Site {
  const s = new Site(kind, x, z, turn, y);
  const w = 6 + rng() * 1.5;
  const d = 5.4 + rng() * 1.1;
  const at = house(s, rng, { w, d, wall: pickFrom(rng, WALLS), trim: WOOD, roof: pickFrom(rng, ROOF_COLORS), through: THROUGH.includes(room) });
  ROOMS[room](s, w, d, at > 0 ? -1 : 1, rng);
  livedIn(s, w, d, at, room, rng);
  return s;
}

/** A row of low stones people can vault, with a gap here and there. */
export function lowWall(s: Site, points: [number, number][], h = 0.95, color = STONE): void {
  for (let i = 1; i < points.length; i++) {
    const [[ax, az], [bx, bz]] = [points[i - 1], points[i]];
    if (Number.isNaN(ax + bx)) continue;
    // Where a path comes through, there is a gap.
    if ([0.15, 0.5, 0.85].some((k) => { const p = s.at(ax + (bx - ax) * k, az + (bz - az) * k); return pavedAt(p.x, p.z) > 0.85; })) continue;
    const l = hypot(bx - ax, bz - az);
    // The block's length runs along x, so find that turn from the ends.
    s.in((ax + bx) / 2, (az + bz) / 2, 0, () => s.along(bx - ax, bz - az, () => s.block(0, -0.5, 0, l, h + 0.5 - (i % 3) * 0.08, 0.5, color)));
  }
}
const GAP: [number, number] = [NaN, NaN];

/** In the hospital's upper floor: over the stairs, and where it gave way. */
const WELL = { x0: -7.1, x1: -2.1, z0: -1.46, z1: 0.16 };
const FELL = { x0: -6.4, x1: -4, z0: -5.5, z1: -3.4 };

/** The one house of the village with an upstairs: a stair inside, a hole in the floor, and a balcony with a gap in its rail. */
export function tallHouse(kind: string, rng: Rng, x: number, z: number, turn: number, y?: number): Site {
  const s = new Site(kind, x, z, turn, y);
  const [w, d, h, up] = [9.6, 7.4, 3.3, 3.54];
  const wall = pickFrom(rng, WALLS);
  const roof = pickFrom(rng, ROOF_COLORS);
  s.plain = false;
  s.block(0, -1.2, 0, w + 0.5, 1.35, d + 0.5, WOOD);
  // As high as the floor above, or the night shows between them.
  s.wall(0, d / 2, w, up, wall, false, [doorAt(2.3, 2.1, 2.9), windowAt(-2.2, 1.5, 1.05, 2.2)]);
  s.wall(0, -d / 2, w, up, wall);
  s.wall(-w / 2, 0, d, up, wall, true, [doorAt(1.4, 2.1, 2.9)]);
  s.wall(w / 2, 0, d, up, wall, true, [windowAt(-1.2, 1.5, 1.05, 2.2)]);
  for (const [dx, dz, side] of [[2.3, d / 2 + 0.7, false], [-w / 2 - 0.7, 1.4, true]] as const) s.block(dx, -0.6, dz, side ? 1 : 2.4, 0.45, side ? 2.4 : 1, WOOD);
  const [x0, x1, z1] = [-2.6, 2.45, -1.2];
  const floor = (a: number, b: number, c: number, e: number) => s.block((a + b) / 2, h, (c + e) / 2, b - a, 0.24, e - c, PLANK);
  const hole = { x0: 1.9, x1: 4.1, z0: -0.5, z1: 1.6 };
  floor(-w / 2, x0, -d / 2, z1);
  floor(x1, w / 2, -d / 2, z1);
  floor(-w / 2, hole.x0, z1, d / 2);
  floor(hole.x1, w / 2, z1, d / 2);
  floor(hole.x0, hole.x1, z1, hole.z0);
  floor(hole.x0, hole.x1, hole.z1, d / 2);
  s.in(1.82, -2.54, Math.PI, () => s.stairs(0, 0, 11, 0.31, 0.42, 2.04, PLANK, 0, true));
  s.climb([2.6, -2.54], [-3.2, -2.54], up);
  s.wall(0, d / 2, w, 2.9, wall, false, [doorAt(-1.6, 2.1, 2.7), windowAt(2.6, 1.5, 1.05, 2.2)], up);
  s.wall(0, -d / 2, w, 2.9, wall, false, [windowAt(-0.6, 1.5, 1.05, 2.2)], up);
  s.wall(-w / 2, 0, d, 2.9, wall, true, [windowAt(0.6, 1.5, 1.05, 2.2)], up);
  s.wall(w / 2, 0, d, 2.9, wall, true, [windowAt(-0.6, 1.5, 1.05, 2.2)], up);
  for (const a of [-w / 2, w / 2]) for (const b of [-d / 2, d / 2]) s.block(a, 0, b, 0.42, up + 3, 0.42, WOOD);
  s.block(0, up + 2.9, 0, w + 0.3, 0.16, d + 0.3, WOOD);
  s.roof(0, up + 3.04, 0, w + 1.3, d + 1.3, 2.3, roof);
  // The balcony.
  s.block(-1.5, h, d / 2 + 1.2, 6.2, 0.24, 2.4, PLANK);
  s.plain = true;
  for (const a of [-4.4, 1.4]) s.block(a, 0, d / 2 + 2.2, 0.2, h, 0.2, WOOD);
  s.block(-3.35, up, d / 2 + 2.32, 2.5, 0.9, 0.12, WOOD);
  s.block(1.05, up, d / 2 + 2.32, 1.1, 0.9, 0.12, WOOD);
  for (const a of [-4.54, 1.54]) s.block(a, up, d / 2 + 1.2, 0.12, 0.9, 2.4, WOOD);
  s.block((x0 + x1) / 2, up, z1 + 0.06, x1 - x0, 0.9, 0.12, WOOD);
  s.room(0, 0, w, d, h, 0.7);
  s.room(0, 0, w, d, 2.9, 0.8, up);
  s.lamp(-1, 2.7, 1.6, 6, 5.5);
  s.lamp(-3.4, up + 2.2, 1, 5, 5);
  s.table(-2.6, 1.9, 1.7, 1);
  s.bed(-3.7, 2.2, 0, up);
  s.decor('locker', 4.3, 3.1, 1, -Math.PI / 2, up);
  s.prize('rod', 0.6, 2.9, up);
  // To throw down at somebody.
  s.loft('coconut', -3.9, d / 2 + 1.7, up);
  s.loft('coconut', -3.4, d / 2 + 1.9, up);
  return s;
}

export const KINDS: Kind[] = [
  {
    name: 'Lighthouse', flat: 14, coast: 21,
    build(p, rng, out) {
      addDecor('lighthouse', p.x, p.z, 1, out);
      const s = new Site('Lighthouse', p.x, p.z, out);
      // The keeper's cottage behind it, and a yard with a wall you can hop over.
      const c = s.at(-5.8, -8.2);
      hut('Lighthouse', rng, c.x, c.z, out + 0.4, s.y, 1).prize('flare', 0, -1.6, 0.15);
      lowWall(s, [[-9, 1], [-7.5, 6.5], [-2.2, 9], GAP, [1.4, 9.2], [6.8, 7], [9.4, 2], GAP, [9.6, -1.6], [8.4, -6.5]]);
      for (const [x, z] of [[4.6, -5], [5.4, -4.2], [4.2, 4.4]]) s.loose(rng() < 0.5 ? 'keg' : 'crate', x, z, 0.5);
      s.decor('rowboat', -5.6, 3.4, 1, 2.2);
      s.decor('barrel', 6.8, 3.6);
      s.decor('lamp', 0.4, -11, 1, 0.4);
    },
  },
  {
    name: 'Fishing Village', flat: 19, coast: 27,
    build(p, rng, out) {
      const n = 4 + Math.floor(rng() * 2);
      const first = Math.floor(rng() * ROOMS.length);
      const s = new Site('Fishing Village', p.x, p.z, out);
      // An arc of huts, open towards the sea.
      for (let i = 0; i < n; i++) {
        const a = Math.PI + (i / (n - 1) - 0.5) * 3.9;
        const c = s.at(sin(a) * 12.8, cos(a) * 12.8);
        // The second one has an upstairs.
        if (i === 1) tallHouse('Fishing Village', rng, c.x, c.z, out + a + Math.PI, s.y);
        else hut('Fishing Village', rng, c.x, c.z, out + a + Math.PI + (rng() - 0.5) * 0.5, s.y, (first + i * 3) % ROOMS.length);
      }
      // One long table, laid for one.
      s.table(0, 0, 6.4, 1.3, 0.2, 0);
      s.in(0, 0, 0.2, () => {
        for (const x of [-2.3, -0.8, 0.8, 2.3]) s.chair(x, -1.1, 0, 0);
        s.chair(3.8, 0, -Math.PI / 2, 0);
        s.trim(2.7, 0.8, 0, 0.7, 0.06, 0.7, CREAM);
      });
      s.decor('bones', 1.2, 1.6, 1.2);
      s.decor('rack', -4.6, 5.6, 1, 0.5);
      s.decor('rack', -1.2, 7.4, 1, 0.1);
      s.decor('rowboat', 4.2, 9.6, 1, 0.5);
      s.decor('rowboat', 1.4, 11.4, 1, 0.9);
      s.decor('lamp', -4, -3.4, 1, 0.6);
      s.decor('lamp', 5, 3.4, 1, -2);
      s.decor('barrel', 3.6, -4.4);
      for (let i = 0; i < 4; i++) s.loose(i % 2 ? 'keg' : 'crate', -6.4 + i * 1.1, 1.6 + (i % 2) * 1.2, 0.5);
    },
  },
  {
    name: 'Circus', flat: 19,
    build(p, _rng, front) {
      const s = new Site('Circus', p.x, p.z, front);
      s.decor('bigtop', 0, 0);
      // Twelve wall panels with two ways in.
      for (let i = 0; i < 12; i++) {
        if (i === 3 || i === 9) continue;
        // Each in two pieces, as the canvas is round.
        s.after(() => { for (const a of [i / 12 - 1 / 48, i / 12 + 1 / 48].map((k) => k * Math.PI * 2)) s.solid(cos(a) * 10.3, -1, sin(a) * 10.3, 0.3, 5, 2.75, -a); });
        const a = (i / 12) * Math.PI * 2;
        s.spare(() => s.solid(cos(a) * 10.2, -1, sin(a) * 10.2, 0.5, 5, 5.5, -a));
      }
      // The gold posts of the two gates.
      for (const x of [-2.6, 2.6]) for (const z of [-10.8, 10.8]) s.solid(x, -1, z, 0.7, 5, 0.75);
      // The ring, and two rows of guests who never leave.
      ring(10, 4.6, 0.31, (x, z, a, i) => i % 5 !== 2 && s.block(x, 0, z, 0.5, 0.42, 2.3, i % 2 ? RED : CREAM, { turn: -a }));
      s.decor('trampoline', 0, 1.6);
      s.decor('trampoline', -1.6, -2.1, 0.8);
      for (const [row, r] of [6.9, 8.6].entries()) for (let i = -2; i <= 2; i++) {
        const a = i * (row ? 0.27 : 0.33);
        const [x, z] = [cos(a) * r, sin(a) * r];
        s.block(x, 0, z, 0.8, 0.4 + row * 0.3, 1.5, PLANK, { turn: -a });
        if ((i + row * 2 + 7) % 4) s.decor('dummy', x, z, 1, -Math.PI / 2 - a, 0.4 + row * 0.3);
      }
      s.dressed(() => {
        s.block(-7, 0, 1.6, 2.6, 0.8, 2.6, RED);
        s.block(-7, 0.8, 1.6, 1.5, 0.8, 1.5, '#c9a04c');
      });
      s.decor('locker', -6.4, -4.6, 1, 0.9);
      s.lamp(0, 4, 0);
      for (let i = 0; i < 4; i++) s.loose('ball', -3 + i * 1.6, -0.5 - i * 0.4, 0.8);
      // Behind the scenes.
      s.decor('tent', 13.4, 3.7, 1, 1);
      s.decor('tent', -14, -6, 1, 4);
      s.cannon(-13.6, 3.4, 0.5);
      s.prize('cannon', -15.4, 3.4, 0.15);
      s.decor('cart', 12.6, -7.4, 1.1, 2.2);
      s.decor('lamp', 1.8, 13.6, 1, 3.4);
      s.decor('lamp', -1.8, -13.6, 1, 0.3);
      s.loose('crate', 7, -12, 0.5);
      s.loose('crate', 6.2, -12.6, 0.5);
    },
  },
  {
    name: 'Old Hotel', flat: 20,
    build(p, rng, front) {
      const s = new Site('Old Hotel', p.x, p.z, front);
      const [w, d, h] = [22, 14, 3.6];
      const wall = pickFrom(rng, ['#cdb68e', '#c49f8c', '#a9bcc2']);
      const trim = '#fff6e8';
      const floor = '#c98f5d';
      const up = h + 0.24;
      s.plain = false;
      s.block(0, -1.2, 0, w + 1, 1.35, d + 1, '#d8c3a5');
      s.block(0, -0.65, d / 2 + 1.1, 5, 0.5, 1.6, '#d8c3a5');
      s.block(5.8, -0.65, -d / 2 - 0.9, 3, 0.5, 1.2, '#d8c3a5');
      s.block(-2.6, -0.6, -d / 2 - 0.6, 1.9, 12, 0.95, '#7c5a4c');
      // Under the windows at the front end the corridor and the larder.
      s.wall(0, d / 2, w, h, wall, false, [windowAt(-8.9), windowAt(-5.5), doorAt(0, 3.2), windowAt(5.5), windowAt(9.2)]);
      s.wall(0, -d / 2, w, h, wall, false, [windowAt(-8.9), doorAt(5.8, 2.4), windowAt(9)]);
      s.wall(-w / 2, 0, d, h, wall, true, [windowAt(-3.5), windowAt(3.6)]);
      s.wall(w / 2, 0, d, h, wall, true, [windowAt(-5), windowAt(1.4)]);
      // Left of the hall a corridor with two rooms, open at its far end beside the stairs. Right of it the kitchen, and a scullery behind.
      s.wall(-4.2, 1.7, d - 3.4, h, trim, true, [doorAt(2.6, 2.2, 2.75)]);
      s.wall(-6.8, 0, d, h, trim, true, [doorAt(-2.2, 2.2, 2.75), doorAt(2.4, 2.2, 2.75)]);
      s.wall(-8.9, 0.4, 4.2, h, trim);
      s.wall(4.2, 0, d, h, trim, true, [doorAt(-4.8, 2.2, 2.75), doorAt(1.2, 2.2, 2.75)]);
      s.wall(7.6, -2.6, 6.8, h, trim, false, [doorAt(1.4, 2.1, 2.75)]);
      // The corridor is low.
      s.trim(-5.5, 3.02, 0, 2.6, 0.1, d - 0.3, floor);
      s.room(0, 0, 8.4, d, up + 3);
      s.room(-7.6, 0, 6.8, d, up + 3);
      s.room(7.6, 0, 6.8, d, up + 3);
      s.corner(9.35, 5.35, -2.36);
      // Upstairs: two wings and a gallery over the front door, with stairs inside and out.
      s.stairs(-2.4, -d / 2 + 1.4, 12, 0.31, 0.42, 2.2, '#e0705a', 0, true);
      s.block(-7.6, h, 0, 6.8, 0.24, d, floor);
      s.block(7.6, h, 0, 6.8, 0.24, d, floor);
      s.block(3.4, h, -d / 2 + 1.4, 1.8, 0.24, 2.7, floor);
      s.block(0, h, d / 2 - 1.6, 8.4, 0.24, 3.2, floor);
      s.plain = true;
      for (const x of [-3.9, -2, 0, 2, 3.9]) s.trim(x, up, d / 2 - 3.1, 0.1, 0.8, 0.1, trim);
      s.trim(0, up + 0.8, d / 2 - 3.1, 8, 0.1, 0.14, trim);
      s.solid(0, up, d / 2 - 3.1, 8, 0.9, 0.14);
      s.plain = false;
      s.wall(0, d / 2, w, 3, wall, false, [windowAt(-8), windowAt(-3), windowAt(3), windowAt(8)], up);
      s.wall(0, -d / 2, w, 3, wall, false, [windowAt(-8), windowAt(0), windowAt(8)], up);
      s.wall(-w / 2, 0, d, 3, wall, true, [doorAt(4.6, 1.9, 2.7), windowAt(-2, 2.2, 0.8, 2.6)], up);
      s.wall(w / 2, 0, d, 3, wall, true, [windowAt(0, 2.2, 0.8, 2.6)], up);
      s.block(0, up + 3, 0, w + 0.6, 0.3, d + 0.6, trim);
      // The fire escape, down the side.
      s.plain = true;
      s.block(-w / 2 - 1.2, h - 0.12, 4.6, 2.1, 0.36, 2.2, STEEL);
      s.in(-w / 2 - 1.2, -4.4, -Math.PI / 2, () => s.stairs(0, 0, 12, 0.315, 0.67, 1.7, STEEL));
      for (const z of [3.7, 5.5]) s.block(-w / 2 - 2.15, 0, z, 0.14, up + 1, 0.14, STEEL);
      s.dressed(() => {
        for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) s.block(x, 0, z, 0.6, up + 3.4, 0.6, trim);
        s.trim(0, up + 3.3, d / 2 + 0.2, 9, 1.6, 0.4, '#8f3f42');
      });
      // Hall: the desk with its pigeonholes, and the plinth where something small and hungry was going to stand.
      s.dressed(() => {
        s.block(0, 0.15, -2.6, 3.6, 1.05, 0.9, '#a5623f');
        s.block(1.1, 0.15, -4.22, 2.6, 2.1, 0.3, '#a5623e');
        s.block(-3.87, 0.15, -0.5, 0.36, 2.2, 0.62, '#a5623d');
      });
      s.block(0, 0.15, 1.6, 1.5, 0.6, 1.5, STONE);
      for (const z of [0.3, 2.9]) s.solid(0, 0.15, z, 2.7, 0.95, 0.1);
      s.decor('suitcase', -3, 5.4, 1, 0.4, 0.15);
      s.decor('suitcase', -2.4, 5.8, 0.85, 1, 0.15);
      // Dinner was laid for five in the back room.
      s.table(-10, -3.6, 1.25, 3, 0);
      for (const z of [-4.5, -2.7]) s.chair(-8.95, z, -Math.PI / 2);
      s.chair(-10, -1.7, Math.PI);
      s.chair(-10, -5.6);
      s.fallenChair(-8.3, -3.4, 0.8);
      s.cupboard(-8.9, 0.02, Math.PI, 0.15, 2.4, 0.95, '#8a6b45');
      // The front room: bed, wardrobe, and somebody's bag, still packed.
      s.bed(-9.85, 2.05);
      s.cupboard(-8.75, 0.95, 0, 0.15, 0.55, 0.6, '#8a6b45');
      s.decor('locker', -7.42, 6.28, 1, -Math.PI / 2, 0.15);
      s.decor('suitcase', -9, 4.6, 1, 0.7, 0.15);
      // At the end of the corridor somebody sat and watched the road.
      s.chair(-5.35, 5.95);
      // Kitchen, with a block to run around.
      s.dressed(() => {
        s.block(7.3, 0.15, 1, 1.2, 0.95, 2.4, '#8f9a92');
        s.block(10.35, 0.15, -1.3, 0.95, 1.05, 1.5, '#3b3f42');
      });
      s.decor('barrel', 5, 6.2, 1, 0, 0.15);
      s.shelf(9.9, 6.6, Math.PI);
      // Scullery.
      s.dressed(() => s.block(8.9, 0.15, -6.4, 2.6, 0.9, 0.75, '#8f9a92'));
      s.decor('locker', 10.35, -3.35, 1, -Math.PI / 2, 0.15);
      s.shelf(5.1, -2.98, Math.PI, 0.15, 1.5);
      // Bedrooms.
      for (const x of [-9.6, 9.6]) {
        s.bed(x, -5.4, 0, up);
        s.bed(x * 0.66, -5.4, 0, up);
        s.dressed(() => s.wall(x * 0.93, -1.2, 3.4, 2.6, trim, false, [], up));
        s.cupboard(x * 0.79, 0, 0, up);
      }
      s.bed(9.6, 5.2, Math.PI, up);
      s.decor('locker', -7.4, 6.3, 1, Math.PI, up);
      s.rug(-6.6, 2.6, 2.6, 1.8, RED, 0, up);
      s.rug(7, 2.8, 2.6, 1.8, '#4b6480', 0, up);
      for (const [x, z] of [[9.8, 4.6], [7.4, -4.6], [2.6, 5.2]]) s.loose('crate', x, z, 0.8);
      s.loose('ball', 7, 3, 5);
      s.prize('suit', 7, 2.6, up);
      // Weak ones, and the glow of the stove.
      s.lamp(0, 3.1, 1.8, 8, 6.5);
      s.lamp(-6.35, 2.5, -4.9, 4, 4.2);
      s.lamp(-9.9, 1.75, -3.6, 4.5, 4.2);
      s.lamp(9.5, 0.75, -1.3, 4.5, 4.4);
      s.lamp(-7.6, 6.2, 1.5, 6, 5.5);
      s.decor('lamp', -4, 9.8, 1, 0.5);
      s.decor('lamp', 4, 9.8, 1, -0.5);
    },
  },
  {
    name: 'Radio Tower', flat: 15,
    build(p, rng, front) {
      const s = new Site('Radio Tower', p.x, p.z, front);
      s.decor('mast', 0, 0);
      const c = s.at(6.8, -5.6);
      hut('Radio Tower', rng, c.x, c.z, s.turn - 0.7, s.y, 5).prize('walkie', 0, -1.2, 0.15);
      // The generator, still warm, and a fence with holes in it.
      s.block(-5.2, 0, -3.4, 2.4, 1.35, 1.4, STEEL);
      s.block(-5.2, 0, -1.2, 1.2, 0.8, 1.1, RED);
      s.after(() => s.block(-5.2, 1.35, -3.6, 0.3, 0.9, 0.3, '#3b3f42'));
      for (let i = 0; i < 5; i++) s.trim(-5.65, 0.3 + i * 0.17, -2.69, 1.05, 0.07, 0.06, '#3b3f42');
      s.trim(-4.55, 0.75, -2.69, 0.42, 0.34, 0.06, '#3b3f42');
      s.trim(-4.55, 0.82, -2.66, 0.24, 0.2, 0.05, CREAM);
      s.trim(-4.55, 0.4, -2.69, 0.1, 0.12, 0.08, RED);
      s.trim(-5.5, 0.8, -1.2, 0.26, 0.12, 0.26, '#3b3f42');
      for (const x of [-5.15, -4.85]) s.trim(x, 0.8, -1.2, 0.06, 0.14, 0.06, STEEL);
      s.trim(-5, 0.92, -1.2, 0.4, 0.06, 0.08, STEEL);
      s.trim(-5.2, 0.35, -2.2, 0.12, 0.12, 1.1, '#3b3f42');
      s.lamp(-5.2, 1.9, -2.4);
      for (const [ax, az, bx, bz] of [[-9, -7, -2, -9.6], [-10.6, -4, -10.4, 3.4], [-8.4, 7, -2.4, 9.8], [2.6, 9.8, 8.8, 6.6], [10.4, 3, 10.8, -0.4]]) {
        s.in((ax + bx) / 2, (az + bz) / 2, 0, () => s.along(bx - ax, bz - az, () => {
          const l = hypot(bx - ax, bz - az);
          s.block(0, -0.4, 0, l, 1.45, 0.16, WOOD);
          for (let i = 0; i <= 3; i++) s.trim((i / 3 - 0.5) * l, 0, 0, 0.18, 1.45, 0.24, PLANK);
        }));
      }
      s.block(4.6, 0, 4.4, 1.6, 0.9, 1.6, PLANK);
      s.loose('keg', -4, 2.4, 0.6);
      s.loose('keg', -4.8, 3, 0.6);
      s.loose('crate', 4.6, 4.4, 1.5);
      s.decor('barrel', 6.2, 5.4);
      s.decor('barrel', -7, -3);
    },
  },
  {
    name: 'Ruins', flat: 16,
    build(p, _rng, front) {
      const s = new Site('Ruins', p.x, p.z, front);
      s.plain = false;
      // A sunken court: two arches in, and broken walls to weave between.
      s.decor('arch', 0, 11, 1, 0);
      s.decor('arch', 11, -2, 1, Math.PI / 2);
      ring(7, 11.4, 2.3, (x, z, _, i) => i !== 5 && hypot(x, z - 11) > 3.6 && hypot(x - 11, z + 2) > 3.6 && s.decor('pillar', x, z, 0.55 + ((i * 37) % 5) * 0.14));
      s.lamp(0, 2.5, 11);
      s.block(0, 0, 0, 6, 0.4, 6, STONE);
      s.block(0, 0.4, 0, 4.2, 0.4, 4.2, STONE);
      s.block(0, 0.8, 0, 2.2, 0.9, 1.4, '#b8c1cc');
      s.decor('bones', 0.3, 0, 0.9, 0.4, 1.7);
      s.prize('coin', 0, 1.4, 0.8);
      s.wall(-6.6, 2, 7, 2.7, STONE, true, [windowAt(-1.2, 1.6, 0.95, 2.2)], -0.2, 0.8);
      s.wall(-3.4, -7, 6, 2.3, STONE, false, [windowAt(0.8, 1.6, 0.95, 3)], -0.2, 0.8);
      s.block(6.2, -0.3, 5.6, 4.4, 1.4, 0.8, STONE, { turn: 0.5 });
      s.block(4.6, -0.3, -6.2, 0.8, 2.6, 3.6, STONE, { turn: 0.25 });
      s.block(-4.4, -0.3, 7.4, 2.6, 1.2, 0.8, STONE, { turn: -0.3 });
      for (const [x, z] of [[-2.4, 2.4], [2.4, -2.4]]) s.decor('torch', x, z, 1, 0, 0.4);
      s.decor('torch', 3.2, 12);
      s.decor('bush', -8.2, 5.8);
      s.decor('barrel', 6.4, -8);
      s.loose('log', 5, 2.6, 0.5);
      s.loose('crate', -4.8, -5, 0.5);
    },
  },
  {
    name: 'Palm Grove', flat: 15,
    build(p, rng, front) {
      const s = new Site('Palm Grove', p.x, p.z, front);
      // Someone's private paradise, between the trees.
      s.decor('hammock', -2.6, -2.4, 1, 0.5);
      s.decor('hammock', 3.4, 2.8, 1, -0.9);
      s.table(1.2, -1.6, 1.7, 1.1, 0.4, 0);
      s.chair(-0.2, -1.2, 1.9, 0);
      s.fallenChair(2.8, -2.4, 2.2, 0);
      s.decor('lamp', -0.6, 1.4, 1, 2);
      s.block(-6.2, 0, 3.2, 3.4, 1.05, 0.8, PLANK, { turn: 0.5 });
      s.decor('umbrella', -5.6, 5.4);
      s.decor('lounger', -4.4, 6.4, 1, 0.6);
      s.decor('barrel', -7.6, 1.4);
      s.prize('hive', 0.6, 0.6);
      // What stood here before: walls to jump and to look through.
      s.wall(7.4, -4.6, 5.4, 2.3, STONE, true, [windowAt(0.3, 1.7, 0.95, 3)], -0.2, 0.7);
      lowWall(s, [[-8.4, -2.6], [-7.2, -6.6], [-3.2, -8.8]]);
      lowWall(s, [[3.4, 9.2], [7.6, 7]], 1.05);
      s.loose('log', 1, 4.8, 0.5);
      s.loose('ball', 4.4, -4.8, 0.8);
      for (let i = 0, put = 0; i < 90 && put < 22; i++) {
        const a = rng() * 6.28;
        const r = 4.5 + rng() * 11;
        const q = s.at(cos(a) * r, sin(a) * r);
        if (SOLIDS.some((o) => Math.abs(o.x - q.x) + Math.abs(o.z - q.z) < 9 && hypot(o.x - q.x, o.z - q.z) < 2.1 + (o.r || hypot(o.hx, o.hz)))) continue;
        addDecor('palm', q.x, q.z, 0.85 + rng() * 0.45, rng() * 6);
        put++;
      }
    },
  },
  {
    name: 'Hospital', flat: 18,
    build(p, rng, front) {
      const s = new Site('Hospital', p.x, p.z, front);
      const [w, d, h] = [19, 12, 3.5];
      const [white, mint, pale] = ['#f4fbff', '#7fb3b0', '#bfd6d4'];
      s.plain = false;
      s.block(0, -1.2, 0, w + 0.8, 1.35, d + 0.8, '#c9d8df');
      s.block(-4, -0.65, d / 2 + 1, 4, 0.5, 1.4, '#c9d8df');
      s.block(6, -0.65, -d / 2 - 1, 3.4, 0.5, 1.4, '#c9d8df');
      s.wall(0, d / 2, w, h, white, false, [doorAt(-4), windowAt(0.4), windowAt(7.3)]);
      s.wall(0, -d / 2, w, h, white, false, [windowAt(-6.5), windowAt(-1.6), doorAt(6)]);
      s.wall(-w / 2, 0, d, h, white, true, [windowAt(3.6)]);
      s.wall(w / 2, 0, d, h, white, true, [windowAt(1)]);
      // Two doors between the ward and the theatre, so there is a way round.
      s.wall(2, 0, d, h, pale, true, [doorAt(-3.6, 2.1, 2.75), doorAt(rng() < 0.5 ? 3.4 : 1.6, 2.1, 2.75)]);
      // Reception in front, the ward behind it, and behind the theatre the cold store: one goes all the way round.
      s.wall(-3.75, 0.3, 11.5, h, pale, false, [doorAt(3, 2.1, 2.75)]);
      s.wall(5.75, -1.6, 7.5, h, pale, false, [doorAt(-1.9, 2.1, 2.75)]);
      s.room(-3.75, 0, 11.5, d, h);
      s.room(5.75, 0, 7.5, d, h);
      s.corner(7.85, 4.35, -2.36);
      // The floor above, with a hole over the stairs and one where it fell in on a bed.
      const up = h + 0.35;
      const [l, r, far, near] = [-w / 2 - 0.25, w / 2 + 0.25, -d / 2 - 0.25, d / 2 + 0.25];
      const slab = (x0: number, x1: number, z0: number, z1: number) => s.block((x0 + x1) / 2, h, (z0 + z1) / 2, x1 - x0, 0.35, z1 - z0, mint);
      slab(WELL.x1, r, far, near);
      slab(l, WELL.x0, far, near);
      slab(WELL.x0, WELL.x1, WELL.z1, near);
      slab(WELL.x0, WELL.x1, FELL.z1, WELL.z0);
      slab(WELL.x0, WELL.x1, far, FELL.z0);
      slab(WELL.x0, FELL.x0, FELL.z0, FELL.z1);
      slab(FELL.x1, WELL.x1, FELL.z0, FELL.z1);
      s.in(-2.5, -0.64, Math.PI, () => s.stairs(0, 0, 12, 0.32, 0.4, 1.6, pale, 0, true));
      s.climb([-1.7, -0.64], [-7.6, -0.64], up);
      s.climb([-w / 2 - 1.2, -6.1], [-w / 2 - 1.2, 3.7], up);
      // The closed ward: in by the stairs or the iron ones outside, out by either, through the floor, or over the roof.
      s.wall(-3.75, d / 2, 11.5, 3, white, false, [windowAt(-3.9), windowAt(4.1)], up);
      s.wall(-3.75, -d / 2, 11.5, 3, white, false, [windowAt(-3.9), windowAt(3.4)], up);
      s.wall(-w / 2, 0, d, 3, white, true, [doorAt(3.7, 2.1, 2.75), windowAt(-2.6)], up);
      s.wall(2, 0, d, 3, white, true, [doorAt(3.2, 2.1, 2.75), windowAt(-2.8)], up);
      s.wall(-3.9, 2.7, 5, 3, pale, false, [], up);
      s.block(-3.75, up + 3, 0, 12, 0.3, d + 0.5, mint);
      s.room(-3.75, 0, 11.5, d, 3, 1, up);
      s.trim(6.8, 0, d / 2 + 5.4, 4, 2.1, 1.9, '#f0f0f1', -2.7);
      s.spare(() => s.solid(6.8, 0, d / 2 + 5.4, 4, 2.1, 1.9, -2.7));
      s.after(() => s.in(6.8, d / 2 + 5.4, -2.7, () => { s.solid(-0.55, 0, 0, 3.1, 2.1, 1.9); s.solid(1.02, 0, 0, 0.95, 1.9, 1.66); s.solid(1.4, 0, 0, 0.9, 1.5, 1.85); }));
      s.trim(-4, h + 0.35, d / 2, 0.8, 2.4, 0.4, '#ef4d5a');
      s.trim(-4, h + 1.15, d / 2 + 0.02, 2.4, 0.8, 0.4, '#ef4d5a');
      s.plain = true;
      // Iron stairs to the roof, where a water tank and a vent stand. The way down is a jump.
      s.block(-w / 2 - 1.2, h - 0.01, 3.7, 2.1, 0.36, 2.2, STEEL);
      s.in(-w / 2 - 1.2, -5.3, -Math.PI / 2, () => s.stairs(0, 0, 12, 0.32, 0.67, 1.7, STEEL));
      for (const z of [2.8, 4.6]) s.after(() => s.block(-w / 2 - 2.15, 0, z, 0.14, h + 1.2, 0.14, STEEL));
      s.trim(-w / 2 - 2.15, h + 1.1, 3.7, 0.1, 0.1, 1.9, STEEL);
      s.after(() => s.solid(-w / 2 - 2.15, up, 3.7, 0.1, 0.85, 1.9));
      // The edge of the roof, low enough to step on. One corner is gone.
      for (const z of [-1, 1]) s.after(() => s.solid(z < 0 ? 5.9 : 4.95, up, z * (d / 2 + 0.11), z < 0 ? 7.6 : 5.7, 0.4, 0.36));
      s.after(() => s.solid(w / 2 + 0.11, up, -0.9, 0.36, 0.4, 10.6));
      s.solid(5.4, h + 0.3, -2, 2, 2.2, 2);
      s.solid(7.4, h + 0.3, 3.2, 1.4, 0.8, 1.1);
      s.solid((WELL.x0 + WELL.x1) / 2, up, WELL.z1 + 0.09, WELL.x1 - WELL.x0, 0.9, 0.12);
      s.solid(WELL.x1 + 0.06, up, (WELL.z0 + WELL.z1) / 2, 0.12, 0.9, WELL.z1 - WELL.z0);
      s.loose('crate', 1.1, -0.9, up + 0.05);
      // The ward: three beds. Between the last one and the door the curtain is drawn, and it is not empty.
      for (const x of [-8.2, -1.65]) s.bed(x, -4.6, 0, 0.15, true);
      s.bed(-8.2, -4.6, 0, up, true);
      s.bed(0.7, -4.6, 0, up, true);
      s.loft('bandage', -4.4, 4.6, up);
      s.decor('dummy', -1.65, -4.4, 1, 0, 0.6);
      // Open on the side of the other beds, or it would be a place no killer gets into.
      s.solid(-0.85, 0.15, -4.55, 0.1, 2.3, 2.5);
      s.solid(-1.25, 0.15, -3.25, 0.9, 2.3, 0.1);
      s.decor('locker', -8.95, -1.2, 1, Math.PI / 2, 0.15);
            s.fallenChair(-4.4, -1.8, 0.7);
      s.prize('drink', 1.5, 1.2, up);
      // Reception: a counter to stand behind, the files, and a row of chairs for those who waited.
      s.dressed(() => s.block(-7.4, 0.15, 3.1, 3.2, 1.05, 0.75, '#9fb3ae'));
      s.cupboard(-7.4, 0.78, 0, 0.15, 2.6, 1.7, STEEL);
      for (const z of [4.9, 5.5]) s.chair(1.55, z, -Math.PI / 2);
      s.chair(1.5, 0.85, -Math.PI / 2);
      // The theatre: one table under one lamp.
      s.dressed(() => s.block(7.5, 0.15, 0.7, 2.4, 0.85, 1.1, '#8f9a92'));
      // The tray beside it.
      s.after(() => s.solid(5.9, 0.15, 0.1, 0.6, 0.9, 0.4, 0.2));
      s.decor('bones', 3.2, 5.1, 1, 0.3, 0.15);
      s.shelf(2.42, -0.35, Math.PI / 2, 0.15, 1.5, ['#b8434b', white, mint]);
      // The cold store: a wall of drawers for people. One stands open.
      s.dressed(() => {
        s.block(8.75, 0.15, -4.15, 1.2, 1.95, 2.9, '#8f9a93');
        s.block(7.7, 0.85, -4.15, 0.95, 0.24, 0.8, '#8f9a94');
      });
      s.decor('barrel', 2.75, -5.2, 1, 0, 0.15);
      s.decor('locker', 6.3, -2.2, 1, Math.PI, 0.15);
      s.loose('crate', 8.4, 4.9, 0.8);
      s.loose('keg', -8.6, 5.2, 0.8);
      s.lamp(-7.4, 1.72, 3.1, 4.5, 4.4);
      s.lamp(-4.8, 2.9, -2.4, 5, 4.6);
      s.lamp(7.5, 2.45, 0.7, 7, 5);
      s.decor('lamp', -7.6, 8.6, 1, 0.5);
    },
  },
  {
    name: 'Swamp', flat: 20,
    build(p, rng, front) {
      const s = new Site('Swamp', p.x, p.z, front);
      // Walkways cross over the mud, and meet at a shack on stilts.
      const walk = (ax: number, az: number, bx: number, bz: number) => {
        const l = hypot(bx - ax, bz - az);
        s.in(ax, az, 0, () => s.along(bx - ax, bz - az, () => {
          for (let i = 0; i < Math.round(l / 2.6); i++) s.plain = false, s.block(1.3 + i * 2.6, 0.16 + (i % 2) * 0.05, (i % 3 - 1) * 0.14, 2.5, 0.2, 2, PLANK);
        }));
      };
      walk(-3.6, 0, -18, 4);
      walk(3.6, 1, 17, 7);
      walk(0.4, -3.4, 4, -18);
      s.plain = true;
      s.block(0, 0.1, 0, 7.6, 0.3, 6.8, PLANK);
      for (const x of [-3.4, 3.4]) for (const z of [-3, 3]) s.block(x, -1, z, 0.36, 4.4, 0.36, WOOD);
      s.wall(0, 3, 6.6, 2.6, '#7a7a58', false, [windowAt(-1, 1.7, 0.9, 2.2)], 0.4);
      s.wall(-3.4, -1, 3.6, 2.6, '#7a7a58', true, [], 0.4);
      s.roof(0, 3.4, 0, 8.6, 8, 1.7, '#5f6b45');
      s.table(1.4, 1.6, 1.8, 1, 0, 0.4);
      s.cupboard(-2.7, -1.6, Math.PI / 2, 0.4);
      s.decor('bones', 1.2, -0.6, 1, 0.2, 0.4);
      s.lamp(0, 2.8, 0);
      s.prize('hive', 1.8, -1.9, 0.4);
      s.decor('rowboat', -7.6, -5.4, 1, 0.7);
      s.decor('fallen', 9.4, -7, 0.9, 0.6);
      s.decor('barrel', -2.4, 2.1, 1, 0, 0.4);
      for (let i = 0, put = 0; i < 90 && put < 24; i++) {
        const a = rng() * 6.28;
        const r = 6 + rng() * 14;
        const q = s.at(cos(a) * r, sin(a) * r);
        if (SOLIDS.some((o) => Math.abs(o.x - q.x) + Math.abs(o.z - q.z) < 10 && hypot(o.x - q.x, o.z - q.z) < 1.7 + (o.r || hypot(o.hx, o.hz)))) continue;
        addDecor(put % 3 === 2 ? 'dead' : put % 7 === 0 && landHeight(q.x, q.z) > 0.15 ? 'bush' : 'reeds', q.x, q.z, 0.8 + rng() * 0.5, rng() * 6);
        put++;
      }
      s.loose('log', 0, 7, 1);
      s.loose('log', -9, 7, 1);
    },
  },
  {
    name: 'Beach Club', flat: 16, coast: 20,
    build(p, _rng, out) {
      const s = new Site('Beach Club', p.x, p.z, out);
      // A bar you can run rings around, and the last party's mess.
      s.block(0, -0.8, 0, 9.4, 0.95, 7.4, PLANK);
      for (const x of [-4, 4]) for (const z of [-3, 3]) s.block(x, 0.15, z, 0.35, 3, 0.35, WOOD);
      s.dressed(() => s.roof(0, 3.1, 0, 10.4, 8.4, 2.2, '#c79a52'));
      s.block(0, 0.15, 1.2, 4.6, 1.05, 0.7, WOOD);
      s.after(() => s.block(0, 1.2, 1.2, 5, 0.12, 1, PLANK));
      s.shelf(0, -1.3, 0, 0.15, 4, ['#4f7568', RED, '#c9a04c', '#4b6480']);
      for (const x of [-1.6, -0.5, 1.7]) s.block(x, 0.15, 2.5, 0.45, 0.62, 0.45, RED);
      s.lamp(0, 2.7, 1);
      for (const [i, x] of [-7.5, 7.5, -11.6, 11.6].entries()) {
        s.decor('umbrella', x, 6.5);
        s.decor('lounger', x + 1.2, 6.8, 1, 0.1);
        if (i !== 1) s.decor('lounger', x - 1.2, 6.8, 1, -0.1);
      }
      s.prize('umbrella', 2.9, -0.6, 0.15);
      // Changing cabins.
      for (const [i, x] of [-8.6, -7.2, -5.8].entries()) {
        if (i === 1) s.decor('locker', x, -6.4);
        else {
          s.block(x, 0, -6.4, 1.1, 2.3, 1.1, i ? '#4b6480' : RED);
          s.roof(x, 2.3, -6.4, 1.5, 1.6, 0.5, '#c79a52');
          // Slatted doors on both sides, with a dark gap over them.
          for (const k of [-1, 1]) {
            const out = -6.4 + k * 0.56;
            s.trim(x, 0.12, out, 0.86, 1.98, 0.05, '#2a2326');
            for (let n = 0; n < 6; n++) s.trim(x, 0.24 + n * 0.25, out + k * 0.03, 0.72, 0.19, 0.05, CREAM);
            s.trim(x + 0.28, 0.95, out + k * 0.07, 0.07, 0.16, 0.06, '#b0892f');
          }
        }
      }
      s.block(8.4, 0, -4.6, 4, 0.5, 3, PLANK);
      for (const x of [7, 9.8]) {
        s.block(x, 0.5, -5.4, 0.9, 1.5, 0.8, '#3b3f42');
        for (const [y, r] of [[0.62, 0.66], [1.42, 0.4]]) { s.trim(x, y, -4.99, r, r, 0.05, STEEL); s.trim(x, y + 0.09, -4.96, r - 0.18, r - 0.18, 0.05, '#1c1d20'); }
      }
      for (let i = 0; i < 3; i++) s.loose('ball', -4 + i * 4, 9, 0.6);
      s.decor('torch', -5.6, 5);
      s.decor('torch', 5.6, 5);
      s.decor('lamp', 5.4, -7.4, 1, 0.5);
      s.decor('barrel', -4.4, -4.4);
      s.loose('keg', 2.8, -2.4, 0.8);
    },
  },
  {
    name: 'Giant Totem', flat: 16,
    build(p, _rng, front) {
      const s = new Site('Giant Totem', p.x, p.z, front);
      s.block(0, 0, 0, 8.4, 0.38, 8.4, STONE);
      s.decor('tiki', 0, 0, 1, 0, 0.36);
      for (const [x, z] of [[-5.4, 4.6], [5.4, 4.6], [-5.4, -4.6], [5.4, -4.6]]) s.decor('torch', x, z);
      // A stage in front, with what people have brought it over the years.
      s.block(0, 0, 6.6, 4.4, 0.3, 2.2, STONE);
      s.decor('bones', -1.2, 6.8, 1, 0, 0.3);
      s.decor('bones', 0.2, 6.4, 0.8, 1.4, 0.3);
      s.decor('suitcase', 1.4, 6.8, 1, 0.3, 0.3);
      s.prize('monkey', 0.4, 6.9, 0.3);
      // Smaller ones stand around it and watch.
      ring(6, 11.4, 0.2, (x, z, a, i) => {
        s.block(x, -0.4, z, 1.5, 0.9, 1.5, STONE, { turn: -a });
        s.decor('idol', x, z, 0.9 + (i % 3) * 0.12, -a - Math.PI / 2, 0.5);
      });
      lowWall(s, [[-9.8, -9], [-5, -11.6], GAP, [3.6, -12], [9, -9.4]], 1.05);
      s.block(-7.6, 0, 0, 1, 2.4, 3, STONE);
      s.block(7.6, 0, 0, 1, 2.4, 3, STONE);
      s.decor('barrel', 8.8, 2.4);
      s.loose('crate', 7, 6.4, 0.5);
      s.loose('keg', -7.4, 5, 0.5);
    },
  },
  {
    name: 'Shipwreck', flat: 14, coast: 16,
    build(p, rng, out) {
      const s = new Site('Shipwreck', p.x, p.z, out + 1.2);
      s.decor('wreck', 0, 0);
      // Two sides that meet at the bow. The stern is open, and a plank is missing on the +x side.
      s.solid(-1.75, -1, 0, 0.5, 3.2, 10.4, 0.05);
      s.solid(1.75, -1, -2.6, 0.5, 3.2, 5.2, -0.05);
      s.solid(1.68, -1, 4.2, 0.5, 3.2, 2, -0.05);
      for (const k of [-1, 1]) s.solid(k * 0.86, -1, 6.5, 0.5, 3.6, 3.4, -k * 0.53);
      // The stem, the foot of the mast, and the rudder that leans on the stern.
      s.solid(0, -1, 8.2, 0.4, 3.6, 0.8);
      s.solid(0.6, -1, -0.9, 0.5, 3.4, 0.5);
      s.solid(-2.9, -1, -5.3, 0.9, 3, 1);
      s.prize('flare', 0, 3.9);
      s.decor('rowboat', 6.4, 5, 1, 0.8);
      s.decor('suitcase', 3.2, 2.2, 1, 0.8);
      s.decor('suitcase', 4.4, 3.4, 0.85, 2.4);
      s.decor('suitcase', 0.4, -7.2, 1, 0.2);
      s.decor('bonfire', -6.4, -1, 0.6);
      s.lamp(-6.4, 1, -1);
      s.decor('tent', -8.4, 3.2, 1, 1.9);
      s.decor('barrel', 4.8, -4.4);
      s.decor('rack', -5.2, -6.6, 1, 0.7);
      for (let i = 0; i < 5; i++) s.loose(i % 2 ? 'keg' : 'crate', 5.4 + rng() * 2.4, -2.4 + i * 1.4, 0.5);
      s.loose('crate', 0, 1, 1);
    },
  },
  {
    name: 'Campground', flat: 17,
    build(p, _rng, front) {
      const s = new Site('Campground', p.x, p.z, front);
      ring(5, 9.4, 0.3, (x, z, a, i) => s.decor('tent', x, z, 1, -a - Math.PI / 2 + (i === 3 ? 0.5 : 0)));
      s.decor('bonfire', 0, 0, 0.8);
      s.lamp(0, 1.2, 0);
      for (const x of [-2.45, 2.45]) s.solid(x, -0.3, 13.2, 0.4, 4.8, 0.4);
      // The legs of the look-out.
      for (const x of [-1.36, 1.36]) for (const z of [-1.36, 1.36]) s.solid(x, -0.3, z - 11.6, 0.3, 4.3, 0.3);
      // Up to it by steps they cut themselves, down by the hole where the ladder was.
      s.solid(0, 3.9, -11.6, 3, 0.28, 3);
      s.solid(0, 4.18, -13, 3, 0.55, 0.16);
      s.solid(-1.4, 4.18, -11.6, 0.16, 0.55, 3);
      s.prize('crackers', -0.85, -12.45, 4.18);
      s.in(9.35, -11.6, Math.PI, () => s.stairs(0, 0, 13, 0.32, 0.62, 1.5, WOOD));
      lowWall(s, [[-12.8, 6], [-10.4, 9.8], [-6.4, 12.4]], 1, WOOD);
      lowWall(s, [[6.4, 12.4], [9.8, 10]], 1, WOOD);
      lowWall(s, [[13.2, 0], [12.6, -6]], 1, WOOD);
      s.table(3.8, -3.4, 2.4, 0.9, 0.7, 0);
      s.block(4.5, 0, -2.6, 2.4, 0.42, 0.45, PLANK, { turn: 0.7 });
      s.block(3.1, 0, -4.2, 2.4, 0.42, 0.45, PLANK, { turn: 0.7 });
      // One of them missed the boat. He has been counting.
      s.block(-5.4, -0.3, -3.8, 0.3, 2.1, 2.2, WOOD, { turn: -0.6 });
      for (let i = 0; i < 9; i++) s.in(-5.4, -3.8, -0.6, () => s.trim(0.17, 0.7 + (i % 3) * 0.34, -0.8 + i * 0.2, 0.03, 0.26, 0.05, CREAM));
      s.decor('suitcase', -4, -5.2, 1, 0.6);
      s.decor('cart', 11.6, 4.6, 1, 0.4);
      s.decor('lamp', -12, 2, 1, 1.6);
      s.decor('barrel', 6.8, 7.8);
      s.loose('log', 2.8, 0.8, 0.5);
      s.loose('log', -2.8, 0.4, 0.5);
      s.loose('crate', 5.4, 4, 0.5);
      s.loose('crate', -3.6, -5, 0.5);
    },
  },
  {
    name: 'Temple', flat: 18,
    build(p, rng, front) {
      const s = new Site('Temple', p.x, p.z, front);
      const [w, d, h] = [15, 13, 4];
      const dark = '#6f7672';
      s.block(0, -1.2, 0, w + 2.4, 1.35, d + 2.4, dark);
      s.wall(0, d / 2, w, h, STONE, false, [doorAt(0, 2.8, 3.2)], 0, 0.9);
      s.wall(0, -d / 2, w, h, STONE, false, [windowAt(-4.4, 1.6, 1, 2.4)], 0, 0.9);
      s.wall(-w / 2, 0, d, h, STONE, true, [doorAt(rng() < 0.5 ? -2.4 : 1.2, 2.6, 3.2)], 0, 0.9);
      s.wall(w / 2, 0, d, h, STONE, true, [windowAt(2.4, 1.6, 1, 2.4)], 0, 0.9);
      for (const x of [-2.4, 2.4]) s.block(x, 0, d / 2 + 0.9, 1.7, 3.9, 1, dark);
      s.block(0, 3.9, d / 2 + 0.9, 7, 0.7, 1.2, dark);
      s.lamp(0, 2.7, d / 2 + 0.75);
      // The carved head over the way in. buildings.ts draws it.
      s.block(0, 4.6, d / 2 + 0.7, 3.4, 2.9, 0.8, '#6f7671');
      // The roof has a hole over the altar. Drop in, or climb up behind.
      for (const k of [-1, 1]) {
        s.block(k * (w / 4 + 0.8), h, 0, w / 2 - 1.2, 0.4, d + 1, dark);
        s.block(0, h, k * (d / 4 + 0.95), 4, 0.4, d / 2 - 1.4, dark);
      }
      s.in(-4.6, -d / 2 - 1.4, 0, () => s.stairs(0, 0, 13, 0.335, 0.62, 1.8, STONE, 0, true));
      s.block(5.4, 0, -d / 2 - 1.4, 3.2, h + 0.4, 1.8, STONE);
      for (const [x, z] of [[-6.6, 5.6], [6.6, 5.6], [6.6, -5.6]]) s.block(x, h + 0.4, z, 1.5, 0.95, 1.5, STONE);
      for (const x of [-3.7, 3.7]) for (const z of [-3, 3]) s.block(x, 0.15, z, 1.1, h - 0.15, 1.1, dark);
      // Behind the altar a wall shuts off the room of those who were given. Round it on either side.
      s.wall(0, -2.75, 6.3, h - 0.02, STONE, false, [windowAt(1.3, 1.5, 1.05, 2.3)], 0.02, 0.6);
      s.block(-0.4, 0.15, -5.72, 2.6, 0.75, 0.6, dark);
      s.room(0, 1.8, w - 0.9, 8.3, h, 0.34);
      s.room(0, -4.2, w - 0.9, 3.7, h, 0.7);
      s.prize('monkey', 2.4, -4.6, 0.15);
      s.block(0, 0.15, 0, 2.6, 0.4, 2.6, dark);
      s.block(0, 0.55, 0, 1.5, 0.45, 1.5, STONE);
      s.decor('idol', 0, 0, 1.1, 0, 1);
      s.decor('bones', -1.6, 1.9, 1, 0, 0.15);
      s.decor('bones', 1.7, -1.7, 0.8, 1, 0.15);
      s.decor('torch', -5.8, 4.9, 1, 0, 0.15);
      s.decor('torch', 5.8, -4.9, 1, 0, 0.15);
      s.decor('torch', -4.2, d / 2 + 2.6);
      s.decor('torch', 4.2, d / 2 + 2.6);
      s.decor('barrel', 6, 1.4, 1, 0, 0.15);
      s.decor('pillar', -6.4, 11, 0.7);
      s.decor('pillar', 6, 11.6, 0.5);
      s.loose('crate', -6, -4.8, 0.8);
      s.loose('keg', 5.6, 4.6, 0.8);
    },
  },
  {
    name: 'Chapel', flat: 18,
    build(p, rng, front) {
      const s = new Site('Chapel', p.x, p.z, front);
      const [w, d, h] = [9, 14, 4];
      const wall = '#d9cfb8';
      s.block(0, -1.2, 0, w + 0.8, 1.35, d + 0.8, STONE);
      s.block(0, -0.65, d / 2 + 0.9, 3.4, 0.5, 1.2, STONE);
      s.wall(0, d / 2, w, h, wall, false, [doorAt(0)]);
      s.wall(0, -d / 2, w, h, wall, false, []);
      s.wall(-w / 2, 0, d, h, wall, true, [doorAt(-4.6, 2.1, 2.8), windowAt(-0.6), windowAt(3.4)]);
      s.wall(w / 2, 0, d, h, wall, true, [windowAt(-4.6), windowAt(-0.6), windowAt(3.4)]);
      s.block(0, h, 0, w + 0.3, 0.16, d + 0.3, WOOD);
      s.in(0, 0, Math.PI / 2, () => s.roof(0, h + 0.14, 0, d + 1.3, w + 1.3, 3.4, '#4b6480'));
      // The bell tower.
      s.block(6.1, -0.5, 4.8, 2.8, 11, 2.8, wall);
      for (const x of [5, 7.2]) for (const z of [3.7, 5.9]) s.block(x, 10.5, z, 0.4, 2, 0.4, WOOD);
      s.roof(6.1, 12.5, 4.8, 3.8, 3.8, 3.1, '#4b6480');
      s.trim(6.1, 11.1, 4.8, 0.9, 1, 0.9, '#b0892f');
      // The stones that hold up the back wall.
      for (const x of [-2.3, 2.3]) s.after(() => s.solid(x, -0.6, -d / 2 - 0.5, 0.7, 1.75, 0.8));
      // Pews. The last prayer was not for God.
      for (let i = 0; i < 3; i++) for (const k of [-1, 1]) {
        if (i === 1 && k === 1) s.in(2.3, 2.3, 0.4, () => { s.block(0, 0.15, 0, 2.6, 0.5, 0.5, WOOD); });
        else s.in(k * 2.4, 4.4 - i * 2, Math.PI, () => { s.block(0, 0.15, 0, 2.7, 0.45, 0.5, WOOD); s.after(() => s.block(0, 0.6, -0.22, 2.7, 0.5, 0.08, WOOD)); });
      }
      s.block(0, 0.15, -1.95, 2.9, 0.3, 1.9, STONE);
      s.block(0, 0.45, -2.15, 2.2, 0.8, 0.9, CREAM);
      s.decor('idol', 0, -2.2, 0.62, 0, 1.25);
      // Behind the altar, where the priest put on his robe: a low room with a door of its own.
      s.wall(0, -3.1, w - 0.28, h, wall, false, [doorAt(-2.6, 2.1, 2.8)]);
      s.block(0, 3.06, -5.03, w - 0.1, 0.12, 3.78, WOOD);
      s.room(0, 2, w, 10, 3.9, 0.7);
      s.room(0, -5.05, w, 3.9, 3);
      s.corner(2.85, -5.35, -Math.PI / 4);
      s.table(-2.75, -6.42, 1.5, 0.75);
      s.cupboard(0.2, -3.57, Math.PI, 0.15, 1.5, 0.95, '#8a6b45');
      s.decor('locker', -0.7, -6.35, 1, 0, 0.15);
      s.lamp(0, 2.6, -1.1, 7, 6.5);
      s.lamp(-2.75, 1.75, -6.1, 4.5, 4.2);
      s.decor('bones', 2.6, -1.9, 0.8, 0.2, 0.15);
      // The graveyard. The newest hole is still open.
      for (let i = 0; i < 9; i++) if (i !== 4) s.decor('grave', -8 - (i % 3) * 2.2 + (rng() - 0.5) * 0.4, -3.4 + Math.floor(i / 3) * 3 + (rng() - 0.5) * 0.4, 0.9 + rng() * 0.3, Math.PI / 2 + (rng() - 0.5) * 0.3);
      s.trim(-9.6, -0.02, -0.4, 2, 0.06, 0.9, '#1d1712');
      s.block(-9.6, -0.2, 0.7, 2, 0.6, 0.8, '#5a4632');
      lowWall(s, [[-6.4, 6.6], [-13.8, 6.4], [-14.4, 1.4], GAP, [-14.4, -1.4], [-13.6, -6.6], [-7.6, -7]]);
      s.decor('lamp', -3, 10, 1, 0.5);
      s.decor('bush', -12.6, 5);
      s.decor('barrel', 6.2, -3.4);
      s.loose('crate', 6.4, -1.6, 0.5);
    },
  },
];

/** Blocks of rock that stand round the crater, with gaps to get in. */
export const CRAGS: { x: number; z: number; y: number; r: number; high: number }[] = [];

/** Always on the island, because everyone finds their way by it. */
export const VOLCANO: Kind = {
  name: 'Volcano', flat: 0,
  build(p, rng) {
    // Lava throws you back out.
    const y = landHeight(p.x, p.z) + 0.35;
    setLava({ x: p.x, z: p.z, y });
    SOLIDS.push({ x: p.x, z: p.z, y0: y - 3, y1: y, r: 3, hx: 0, hz: 0, sin: 0, cos: 1, bounce: 11 });
    LAMPS.push({ x: p.x, z: p.z, y: y + 2 });
    CRAGS.length = 0;
    ring(20, 10.4, p.x, (x, z, _, i) => {
      const k = 0.5 + 0.5 * sin(i * 2.4 + p.z);
      const [cx, cz, r] = [p.x + x * (0.97 + k * 0.08), p.z + z * (0.97 + k * 0.08), 1.35 + 0.35 * k];
      if (i % 5 === 0 || [0, 2.4, -2.4].some((o) => pavedAt(cx + o, cz) > 0.05 || pavedAt(cx, cz + o) > 0.05)) return;
      const [h, high] = [landHeight(cx, cz), 2.3 + 2.9 * (0.5 + 0.5 * sin(i * 1.7 + p.x))];
      CRAGS.push({ x: cx, z: cz, y: h, r, high });
      SOLIDS.push({ x: cx, z: cz, y0: h - 1, y1: h + high * 0.85, r: r * 0.95, hx: 0, hz: 0, sin: 0, cos: 1, bounce: 0 });
    });
    for (const [n, r] of [[5, 14], [7, 22], [8, 31]]) {
      ring(n, r, rng() * 6, (x, z, _, i) => {
        const [bx, bz] = [p.x + x * (0.9 + rng() * 0.2), p.z + z * (0.9 + rng() * 0.2)];
        const size = 0.55 + rng() * 0.5;
        // No pocket to be caught in between two rocks.
        if (CRAGS.some((o) => hypot(o.x - bx, o.z - bz) < o.r + 2.1 * size + 1.7)) return;
        if (landHeight(bx, bz) > 1 && [0, 2.6, -2.6].every((o) => pavedAt(bx + o, bz) < 0.05 && pavedAt(bx, bz + o) < 0.05)) addDecor(i % 3 === 2 && r > 20 ? 'dead' : 'boulder', bx, bz, size, rng() * 6);
      });
    }
  },
};
