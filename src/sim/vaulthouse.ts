/**
 * The houses with a cage in them (docs/hill-climb/escape.md), built like the small places of nooks.ts.
 * All points are measured in the house: x along the front, z towards the front door, from the middle of the floor.
 */
import { atan2, cos, hypot, sin } from './exact';
import { LOCKS, SOLIDS, type Solid, type Vec2 } from './island';
import { STONE, Site, WOOD, doorAt, windowAt } from './site';

export type LockKind = 'wheels' | 'slides' | 'plates' | 'bells' | 'heads';
/** The buildings, and which puzzles can stand in each. The post office has a room at the back, so there the signs are not seen from the drums. */
export type House = 'boathouse' | 'post office' | 'mill' | 'bell house' | 'moon hall';
export const HOUSES: Record<LockKind, readonly House[]> = { wheels: ['boathouse', 'post office'], slides: ['post office'], plates: ['mill'], bells: ['bell house'], heads: ['moon hall'] };
/** Where something stands, how high its floor is, and which way it is turned. */
export interface Frame extends Vec2 {
  y: number;
  turn: number;
}
/** One of these buildings on this island. The frame is that of the building. */
export interface Lock extends Frame {
  kind: LockKind;
  /**
   * Its pieces. Each is measured in the metres of the boathouse, wherever it stands: a frame moves the whole of it.
   * `works`: drums or map. `lamp`: the projector and its picture. `covers`: what hangs or lies over the paint, one each.
   */
  cage: Frame;
  works: Frame;
  lamp: Frame;
  covers: Frame[];
  /** How far the rooms reach from the middle, and how far off somebody can still be in it. */
  w: number;
  d: number;
  r: number;
  /** For computer friends: out of the way of all of it, and where to wait outside the door. */
  aside: Vec2[];
  porch: Vec2;
  /** In its own building, boathouse or post office, with what belongs there. */
  dressed: boolean;
  house?: House;
}

/** Room for the house and a step round it. */
export const HOUSE = { r: 8.5, w: 9, d: 7, h: 3.2, floor: 0.15 };
/** The cage fills the back right corner. Its gate is in the front, its boarded way out in the side wall. */
export const CAGE = { left: 1.9, right: 4.5, front: -0.9, back: -3.5 };
/** The killer is 2.55 m tall and has to get through. */
export const GATE = { x: 3.1, z: -0.9, w: 1.5, h: 2.72 };
export const BOARDS = { x: 4.5, z: -2.2, w: 1.3, h: 2.05 };
/** Where the part lies. */
export const SHELF = { x: 3.1, z: -2.45, h: 0.55 };
export const DRUMS = [{ x: 0.42, z: -0.98 }, { x: 0.95, z: -0.98 }, { x: 1.48, z: -0.98 }];
export const DRUM = { r: 0.215, y0: 1, y1: 1.5 };
/**
 * What somebody could have hidden paint under: a cloth on the wall, a picture on the wall, a mat on the floor.
 * `out` is the way it looks, as a yaw. Where you stand to use it is a step out from it.
 */
export const COVERS = [
  { is: 'cloth', x: -4.34, z: 0.3, y: 1.55, out: Math.PI / 2 },
  { is: 'picture', x: -2.1, z: 3.34, y: 1.6, out: Math.PI },
  { is: 'mat', x: -1.5, z: 0.75, y: 0.17, out: 0 },
] as const;

/** The slides: a row of brass plates under a map of the world, in front of the winch, where the drums are in the other house. */
export const PLACES_ON_MAP = 6;
export const BOARD = { x: 0.7, z: -0.94, y: 1.2, step: 0.36 };
export const plateX = (k: number) => BOARD.x + (k - (PLACES_ON_MAP - 1) / 2) * BOARD.step;
/** The wall between the two rooms has no door: talk through it, or walk round by the back door. The projector behind it, and where its picture falls. */
export const DIVIDE = { x: -0.7 };
/** A pane of milky glass in that wall: from the front one sees whether the projector burns, and never what it shows. */
export const PANE = { z: 0.95, y: 1.75, w: 1.5, h: 0.95 };
export const PROJECTOR = { x: -3.1, z: -1.2, y: 1.12 };
export const PICTURE = { x: -4.33, z: -1.2, y: 1.72, w: 1.9, h: 1.35 };

/**
 * The mill: two stone plates in the floor, too far apart for one person. Whatever is heavy keeps one down: somebody, or a crate.
 * While both are down the gate is up.
 */
export const PLATES = [{ x: -3.1, z: 1.75 }, { x: -0.4, z: -2.15 }] as const;
export const PLATE = { half: 0.62, up: 0.07 };
/** The bell house: four bells, big to small, round a music box that plays what they want to hear. Each looks at the box. */
export const BELLS = [{ x: -1.3, z: -2.7 }, { x: -3.5, z: -1.35 }, { x: -3.5, z: 1.35 }, { x: -1.3, z: 2.7 }].map((b) => ({ ...b, turn: atan2(0.6 - b.x, 0.3 - b.z) }));
export const BELL_Y = 1.62;
export const CHIME = { x: 0.6, z: 0.3, y: 1.02 };
/** Where one stands to set it off: well clear of the bars. */
export const LISTEN = { x: 1.85, z: 0.45 };

/**
 * The moon hall: light falls through the roof on one of four stone heads, and each passes it on to where it looks. One of them stands so
 * that the glass eye beside the gate sees it. All stand clear of each other's lines.
 */
export const HEADS = [{ x: -3.4, z: -2.3 }, { x: -3.3, z: 1.9 }, { x: -0.6, z: 2.3 }, { x: -1, z: -0.4 }] as const;
export const EYE = { x: 1.45, z: -1.3 };
/** How high the light goes from head to head. */
export const GAZE = 1.56;

/**
 * For the camera: the free room inside the house and inside the cage, in the house's own metres, y from its floor (toHouse, fromHouse).
 * Between the two stand bars. `spot` is what they are built round, and hangs or stands in the way: lamp, lock, winch.
 */
export const ROOMS = {
  house: { x0: -4.36, x1: 4.36, y0: 0, y1: 3.03, z0: -3.36, z1: 3.36 },
  cage: { x0: 1.97, x1: 4.36, y0: 0, y1: 3.03, z0: -3.36, z1: -0.97 },
  lock: { x0: 0.03, x1: 1.87, y0: 0, y1: 1.7, z0: -1.32, z1: -0.68 },
  winch: { x0: 0.02, x1: 1.82, y0: 0, y1: 2.1, z0: -3.45, z1: -1.32 },
} as const;

/** From the house, or one of its pieces, to the island. */
export function fromHouse(l: Vec2 & { turn: number }, x: number, z: number): Vec2 {
  const [s, c] = [sin(l.turn), cos(l.turn)];
  return { x: l.x + x * c + z * s, z: l.z - x * s + z * c };
}
/** From the island to the house. */
export function toHouse(l: Vec2 & { turn: number }, p: Vec2): Vec2 {
  const [s, c] = [sin(l.turn), cos(l.turn)];
  const [dx, dz] = [p.x - l.x, p.z - l.z];
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}
export const inCage = (l: Lock, p: Vec2): boolean => {
  const q = toHouse(l.cage, p);
  return q.x > CAGE.left && q.x < CAGE.right && q.z < CAGE.front && q.z > CAGE.back;
};
export const inHouse = (l: Lock, p: Vec2): boolean => {
  const q = toHouse(l, p);
  return Math.abs(q.x) < l.w / 2 && Math.abs(q.z) < l.d / 2;
};
/** A box in the house, for what moves. */
export function boxIn(l: Frame, x: number, y: number, z: number, w: number, h: number, d: number): Solid {
  return { ...fromHouse(l, x, z), y0: l.y + y, y1: l.y + y + h, r: 0, hx: w / 2, hz: d / 2, sin: sin(l.turn), cos: cos(l.turn), bounce: 0 };
}

/** Where a piece is put: the middle of the gate, of the drums or the map, of the projector, of a cover. Turn 0 looks towards +z, the projector's too. */
export interface Pose extends Vec2 { turn: number }
export interface Layout {
  cage?: Pose;
  works?: Pose;
  lamp?: Pose;
  covers?: Pose[];
  w?: number;
  d?: number;
  /** Height of its rooms, for the bars. */
  h?: number;
  aside?: Vec2[];
  porch?: Vec2;
  house?: House;
}
/** What has to be done to a piece so that its `from` comes to stand at `to`. */
function move(from: Pose, to?: Pose): Pose {
  if (!to) return { x: 0, z: 0, turn: 0 };
  const turn = to.turn - from.turn;
  const at = fromHouse({ x: 0, z: 0, turn }, from.x, from.z);
  return { x: to.x - at.x, z: to.z - at.z, turn };
}
const ASIDE: Record<LockKind, Vec2[]> = {
  wheels: [{ x: -3.75, z: -2.45 }, { x: 4, z: 1.7 }, { x: -2, z: -5.4 }],
  slides: [{ x: 4, z: 1.7 }, { x: -3.6, z: 0.9 }, { x: -2, z: -5.4 }],
  plates: [{ x: 0.6, z: 1.6 }, { x: -3.6, z: -1.6 }, { x: -2, z: -5.4 }],
  heads: [{ x: 4, z: 1.7 }, { x: 2.3, z: 1.9 }, { x: -2, z: -5.4 }],
  bells: [{ x: 3.6, z: 1.7 }, { x: 2.2, z: 2.9 }, { x: 0.6, z: 5.6 }],
};
/**
 * Puts a puzzle into any building: bars, solids and rules, all but the walls. Without a pose a piece stands where it does in the
 * boathouse or the post office. What each needs round it is in docs/hill-climb/escape.md.
 */
export function fitLock(s: Site, kind: LockKind, at: Layout = {}): Lock {
  const { floor } = HOUSE;
  const { w = HOUSE.w, d = HOUSE.d, h = HOUSE.h } = at;
  const put = (m: Pose, build?: () => void): Frame => {
    if (build) s.in(m.x, m.z, m.turn, build);
    return { ...s.at(m.x, m.z), y: s.y + floor, turn: s.turn + m.turn };
  };
  const lock: Lock = {
    kind, ...put({ x: 0, z: 0, turn: 0 }), w, d, dressed: !at.cage, house: at.house, r: Math.max(9, hypot(w, d) / 2 + 1),
    aside: at.aside ?? ASIDE[kind], porch: at.porch ?? { x: 3.3, z: 5 },
    cage: put(move({ ...GATE, turn: 0 }, at.cage), () => cage(s, h)),
    works: put(move(kind === 'bells' ? { ...CHIME, turn: 0 } : kind === 'plates' || kind === 'heads' ? { x: 0, z: 0, turn: 0 } : { x: kind === 'slides' ? BOARD.x : DRUMS[1].x, z: BOARD.z, turn: 0 }, at.works), () => {
      // Plates lie in the floor, and nobody bumps into a floor.
      if (kind === 'plates') return;
      if (kind === 'heads') {
        for (const h of HEADS) s.solid(h.x, floor, h.z, 0.66, 1.95, 0.66);
        s.solid(EYE.x, floor, EYE.z, 0.5, 1.85, 0.5);
        return;
      }
      if (kind === 'bells') {
        s.solid(CHIME.x, floor, CHIME.z, 0.62, 0.95, 0.62);
        for (const b of BELLS) s.in(b.x, b.z, b.turn, () => s.solid(0, floor, -0.05, 1.15, 2.4, 0.4));
        return;
      }
      if (kind === 'slides') return s.solid(BOARD.x, floor, -1.1, 2.3, 2.2, 0.32);
      s.solid(0.95, floor, -1, 1.75, 0.85, 0.56);
      s.solid(0.95, floor + 0.85, -1, 1.5, 0.6, 0.4);
    }),
    lamp: put(move({ x: PROJECTOR.x, z: PROJECTOR.z, turn: -Math.PI / 2 }, at.lamp), kind === 'slides' ? () => s.solid(PROJECTOR.x, floor, PROJECTOR.z, 0.62, 0.95, 0.42) : undefined),
    covers: kind === 'wheels' ? COVERS.map((c, k) => put(move({ x: c.x, z: c.z, turn: c.out }, at.covers?.[k]))) : [],
  };
  LOCKS.push(lock);
  return lock;
}

/** The corner with the bars. */
function cage(s: Site, h: number): void {
  const { floor } = HOUSE;
  // Bars stop bodies and hands, not eyes.
  const bars = (x: number, z: number, long: number, side: boolean, from = floor, to: number = h) => {
    s.solid(x, from, z, side ? 0.14 : long, to - from, side ? long : 0.14);
    SOLIDS[SOLIDS.length - 1].thin = true;
  };
  bars(CAGE.left, (CAGE.front + CAGE.back) / 2, CAGE.front - CAGE.back, true);
  const [l, r] = [GATE.x - GATE.w / 2, GATE.x + GATE.w / 2];
  bars((CAGE.left + l) / 2, CAGE.front, l - CAGE.left, false);
  bars((r + CAGE.right) / 2, CAGE.front, CAGE.right - r, false);
  bars(GATE.x, CAGE.front, GATE.w, false, floor + GATE.h);
  // The stone the part lies on.
  s.solid(SHELF.x, floor, SHELF.z, 0.85, SHELF.h, 0.6);
}

const TAR = '#5b4a3a';
/** Wheels: a boathouse. A boat before the door, oars and nets inside. */
export function boathouse(s: Site): void {
  const { w, d, h, floor } = HOUSE;
  s.room(0, 0, w, d, h, 0.7);
  s.dressed(() => {
    s.block(0, -1.2, 0, w + 0.5, 1.35, d + 0.5, WOOD);
    s.wall(0, d / 2, w, h, TAR, false, [doorAt(1.2, 2.1, 2.7)]);
    s.wall(0, -d / 2, w, h, TAR, false, [doorAt(-2, 2, 2.7)]);
    s.wall(-w / 2, 0, d, h, TAR, true);
    s.wall(w / 2, 0, d, h, TAR, true, [{ at: BOARDS.z, width: BOARDS.w, from: 0, to: BOARDS.h + floor }, windowAt(1.75, 1.4, 1.05, 2.2)]);
    for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) s.block(x, 0, z, 0.42, h + 0.1, 0.42, WOOD);
    for (const [at, k] of [[1.2, 1], [-2, -1]]) s.block(at, -0.6, k * (d / 2 + 0.7), 2.4, 0.45, 1, WOOD);
    s.block(0, h, 0, w + 0.3, 0.16, d + 0.3, WOOD);
    s.roof(0, h + 0.14, 0, w + 1.3, d + 1.3, 2.3, TAR);
  });
  // The winch behind the drums.
  s.solid(0.95, floor, -2.4, 1.75, 1.9, 2.1);
  SOLIDS[SOLIDS.length - 1].thin = true;
  s.decor('locker', -3.95, 2.95, 1, Math.PI * 0.75, floor);
  s.loose('crate', 3.75, 2.75, 0.5);
  s.loose('keg', -0.45, -2.85, 0.5);
  s.lamp(0.4, 2.55, 0.75);
  s.decor('rowboat', -3.3, 5.5, 1, 1.35);
  fitLock(s, 'wheels', { house: 'boathouse' });
}

const SLATE = '#5f6b69';
/** With drums in it, all three covers are in the back room: the cloth and the picture hang there anyway. The mat is read from the back door, the only one to that room. */
const BEHIND: Pose[] = COVERS.map((c) => (c.is === 'mat' ? { x: -2.45, z: c.z, turn: Math.PI } : { x: c.x, z: c.z, turn: c.out }));
/**
 * Where people have to get through in the post office (x and z from, to): from the front door to the bars, and past the projector from
 * the back door. Squares askew to a wall would close the way for computer players now and then. Each is at least 1.42 wide, so squares
 * stay joined however it is turned, and none opens a square on both sides of the wall.
 */
export const LANES = [[-0.05, 3.8, 0, 2.95], [-2.68, -1.26, -2.95, 2.89]] as const;
/** A post office in two rooms, with a mast. In front the drums or the map, and the cage; behind the wall the projector, or the signs. */
export function postOffice(s: Site, kind: LockKind = 'slides'): void {
  const { w, d, h, floor } = HOUSE;
  s.room(0, 0, w, d, h, 0.7);
  s.dressed(() => {
    s.block(0, -1.2, 0, w + 0.5, 1.35, d + 0.5, WOOD);
    s.wall(0, d / 2, w, h, SLATE, false, [doorAt(1.2, 2.1, 2.7)]);
    s.wall(0, -d / 2, w, h, SLATE, false, [doorAt(-2, 2, 2.7)]);
    // The second way out of the back room.
    s.wall(-w / 2, 0, d, h, SLATE, true, [windowAt(1.9, 1.2, 1.05, 2.2)]);
    s.wall(w / 2, 0, d, h, SLATE, true, [{ at: BOARDS.z, width: BOARDS.w, from: 0, to: BOARDS.h + floor }, windowAt(1.75, 1.4, 1.05, 2.2)]);
    s.wall(DIVIDE.x, 0, d - 0.28, h - floor, SLATE, true, [], floor);
    for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) s.block(x, 0, z, 0.42, h + 0.1, 0.42, WOOD);
    for (const [at, k] of [[1.2, 1], [-2, -1]]) s.block(at, -0.6, k * (d / 2 + 0.7), 2.4, 0.45, 1, WOOD);
    s.block(0, h, 0, w + 0.3, 0.16, d + 0.3, WOOD);
    s.roof(0, h + 0.14, 0, w + 1.3, d + 1.3, 1.7, SLATE);
  });
  // The works behind the map.
  s.solid(0.95, floor, -2.4, 1.75, 1.9, 2.1);
  SOLIDS[SOLIDS.length - 1].thin = true;
  s.decor('locker', -3.95, 2.95, 1, Math.PI * 0.75, floor);
  s.loose('crate', 3.75, 2.75, 0.5);
  s.loose('crate', -1.5, -2.9, 0.5);
  s.lamp(1.4, 2.55, 0.9);
  // Clear of the eave.
  s.decor('mast', -6.3, -2.2, 0.55);
  fitLock(s, kind, { house: 'post office', ...(kind === 'wheels' && { covers: BEHIND }) });
}

const LOAM = '#a39a83';
/** Plates: a mill. Its sails stand still until both plates are down. */
export function mill(s: Site): void {
  const { w, d, h, floor } = HOUSE;
  s.room(0, 0, w, d, h, 0.7);
  s.dressed(() => {
    s.block(0, -1.2, 0, w + 0.5, 1.35, d + 0.5, STONE);
    s.wall(0, d / 2, w, h, LOAM, false, [doorAt(1.2, 2.1, 2.7)]);
    s.wall(0, -d / 2, w, h, LOAM, false, [doorAt(-2, 2, 2.7)]);
    s.wall(-w / 2, 0, d, h, LOAM, true, [windowAt(-1.2, 1.2, 1.05, 2.2)]);
    s.wall(w / 2, 0, d, h, LOAM, true, [{ at: BOARDS.z, width: BOARDS.w, from: 0, to: BOARDS.h + floor }, windowAt(1.75, 1.4, 1.05, 2.2)]);
    for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) s.block(x, 0, z, 0.5, h + 0.1, 0.5, STONE);
    for (const [at, k] of [[1.2, 1], [-2, -1]]) s.block(at, -0.6, k * (d / 2 + 0.7), 2.4, 0.45, 1, STONE);
    s.block(0, h, 0, w + 0.3, 0.16, d + 0.3, WOOD);
    s.roof(0, h + 0.14, 0, w + 1.1, d + 1.1, 3.6, '#6b4a35');
  });
  // The answer for whoever is alone: they stand where one sees them from the door, and between the plates.
  s.loose('crate', 3.7, 2.75, 0.5);
  s.loose('crate', 2.55, 2.8, 0.5);
  // The millstones.
  s.solid(1.4, floor, -2.95, 0.9, 0.8, 0.9);
  s.decor('locker', -3.95, -2.95, 1, Math.PI * 0.25, floor);
  s.lamp(-0.6, 2.55, 0.4);
  fitLock(s, 'plates', { house: 'mill' });
}

/** Heads: a hall of stone without windows, so that the light in it is seen. The moon comes in by a hole in the roof. */
export function moonHall(s: Site): void {
  const { w, d, h, floor } = HOUSE;
  s.room(0, 0, w, d, h, 0.85);
  s.dressed(() => {
    s.block(0, -1.2, 0, w + 0.7, 1.35, d + 0.7, STONE);
    s.wall(0, d / 2, w, h, STONE, false, [doorAt(1.2, 2.1, 2.7)]);
    s.wall(0, -d / 2, w, h, STONE, false, [doorAt(-2, 2, 2.7)]);
    s.wall(-w / 2, 0, d, h, STONE, true);
    s.wall(w / 2, 0, d, h, STONE, true, [{ at: BOARDS.z, width: BOARDS.w, from: 0, to: BOARDS.h + floor }]);
    for (const x of [-w / 2, 0, w / 2]) for (const z of [-d / 2, d / 2]) if (x || z < 0) s.block(x, 0, z, 0.6, h + 0.5, 0.6, STONE);
    for (const [at, k] of [[1.2, 1], [-2, -1]]) s.block(at, -0.6, k * (d / 2 + 0.7), 2.4, 0.45, 1, STONE);
    s.block(0, h, 0, w + 0.5, 0.3, d + 0.5, STONE);
    for (const [k, low] of [[1, 0.3], [0.68, 0.62], [0.36, 0.94]]) s.block(0, h + low, 0, w * k, 0.34, d * k, STONE);
  });
  s.decor('locker', 3.9, 2.95, 1, -Math.PI * 0.75, floor);
  s.decor('torch', 3.2, d / 2 + 1.4);
  s.decor('torch', -0.8, d / 2 + 1.4);
  fitLock(s, 'heads', { house: 'moon hall' });
}

/** Bells: a roof on posts, open to all sides but for the corner with the cage. Whoever rings is heard, and seen. */
export function bellHouse(s: Site): void {
  const { w, d, h, floor } = HOUSE;
  s.room(0, 0, w, d, h, 0.3);
  s.dressed(() => {
    s.block(0, -1.2, 0, w + 0.9, 1.35, d + 0.9, STONE);
    // Round the cage only.
    s.wall(3, -d / 2, 3, h, LOAM);
    s.wall(w / 2, -1.9, 3.2, h, LOAM, true, [{ at: BOARDS.z + 1.9, width: BOARDS.w, from: 0, to: BOARDS.h + floor }]);
    for (const [x, z] of [[-w / 2, -d / 2], [-w / 2, 0], [-w / 2, d / 2], [0.4, d / 2], [w / 2, d / 2], [w / 2, -0.3], [1.5, -d / 2], [w / 2, -d / 2]]) s.block(x, 0, z, 0.34, h + 0.1, 0.34, WOOD);
    s.block(0, h, 0, w + 0.4, 0.2, d + 0.4, WOOD);
    s.roof(0, h + 0.18, 0, w + 1.9, d + 1.9, 2.6, '#54605a');
    s.roof(0, h + 2.3, 0, 2.6, 2.6, 1.5, '#54605a');
  });
  s.loose('crate', 3.7, 2.75, 0.5);
  s.lamp(-0.6, 2.75, 0);
  fitLock(s, 'bells', { house: 'bell house', w: w + 2, d: d + 2 });
}
