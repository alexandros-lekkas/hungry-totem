/**
 * The houses with a cage in them (docs/hill-climb/escape.md), built like the small places of nooks.ts.
 * All points are measured in the house: x along the front, z towards the front door, from the middle of the floor.
 */
import { cos, sin } from './exact';
import { LOCKS, SOLIDS, type Solid, type Vec2 } from './island';
import { Site, WOOD, doorAt, windowAt } from './site';

export type LockKind = 'wheels';
/** One of these houses on this island. */
export interface Lock extends Vec2 {
  kind: LockKind;
  /** Height of the floor. */
  y: number;
  turn: number;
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

/** From the house to the island. */
export function fromHouse(l: Lock, x: number, z: number): Vec2 {
  const [s, c] = [sin(l.turn), cos(l.turn)];
  return { x: l.x + x * c + z * s, z: l.z - x * s + z * c };
}
/** From the island to the house. */
export function toHouse(l: Lock, p: Vec2): Vec2 {
  const [s, c] = [sin(l.turn), cos(l.turn)];
  const [dx, dz] = [p.x - l.x, p.z - l.z];
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}
export const inCage = (l: Lock, p: Vec2): boolean => {
  const q = toHouse(l, p);
  return q.x > CAGE.left && q.x < CAGE.right && q.z < CAGE.front && q.z > CAGE.back;
};
export const inHouse = (l: Lock, p: Vec2): boolean => {
  const q = toHouse(l, p);
  return Math.abs(q.x) < HOUSE.w / 2 && Math.abs(q.z) < HOUSE.d / 2;
};
/** A box in the house, for what moves. */
export function boxIn(l: Lock, x: number, y: number, z: number, w: number, h: number, d: number): Solid {
  return { ...fromHouse(l, x, z), y0: l.y + y, y1: l.y + y + h, r: 0, hx: w / 2, hz: d / 2, sin: sin(l.turn), cos: cos(l.turn), bounce: 0 };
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
  // The stone the part lies on, the stone the drums stand on, and the winch behind them.
  s.solid(SHELF.x, floor, SHELF.z, 0.85, SHELF.h, 0.6);
  s.solid(0.95, floor, -1, 1.75, 0.85, 0.56);
  s.solid(0.95, floor + 0.85, -1, 1.5, 0.6, 0.4);
  s.solid(0.95, floor, -2.4, 1.75, 1.9, 2.1);
  SOLIDS[SOLIDS.length - 1].thin = true;
  s.decor('locker', -3.95, 2.95, 1, Math.PI * 0.75, floor);
  s.loose('crate', 3.75, 2.75, 0.5);
  s.loose('keg', -0.45, -2.85, 0.5);
  s.lamp(0.4, 2.55, 0.75);
  s.decor('rowboat', -3.3, 5.5, 1, 1.35);
  LOCKS.push({ kind: 'wheels', ...s.at(0, 0), y: s.y + floor, turn: s.turn });
}
