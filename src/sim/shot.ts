/**
 * The cannon of the circus as a thing that throws people: where one sits in it, how one flies, and where one may come down.
 * Only reads the island, so every browser sees the same mark. The rules around it are in cannon.ts.
 */
import {
  CANNONS, DECOR, EDGE, LAVA, LOCKS, ROOFS, SPOTS, dist, fits, floorHeight, inRavine, isBlocked, landHeight, roofAt, type Vec2,
} from './island';
import { cos, hypot, sin } from './exact';
import { joined } from './stranded';

export interface Gun extends Vec2 { y: number; turn: number }

/** The barrel: how high it hangs in its carriage, how steeply it points, and how far it is from there to the mouth. */
export const PIVOT = 1.3;
export const TILT = 0.87;
export const BARREL = 1.75;
/** From the feet to the chin, which rests on the mouth of it. */
const CHIN = 1.42;
/** The barrel is heavy: radians a second. */
export const TURNS = 2.4;
/** Ticks in the air, and how hard the ground pulls meanwhile: high and slow enough to scream. */
export const FLIGHT = 168;
export const PULL = 14;
const TICK = 1 / 60;
/** How far it carries, the best first. */
const FAR = [45, 43.5, 46.5, 42, 48, 40.5, 49.5, 39, 51];
const WAYS = 90;

export const mouthOf = (g: Gun, yaw: number) => ({ x: g.x + sin(yaw) * cos(TILT) * BARREL, y: g.y + PIVOT + sin(TILT) * BARREL, z: g.z + cos(yaw) * cos(TILT) * BARREL });
/** Where the body of somebody inside counts as standing. */
export const seatOf = (g: Gun, yaw: number) => { const m = mouthOf(g, yaw); return { ...m, y: m.y - CHIN }; };

/** The push that brings a body from `a` to `b` in exactly FLIGHT ticks of `soar` in move.ts. */
export function shotFrom(a: Vec2 & { y: number }, b: Vec2 & { y: number }): { vx: number; vy: number; vz: number } {
  const t = FLIGHT * TICK;
  return { vx: (b.x - a.x) / t, vy: (b.y - a.y) / t + (PULL * TICK * (FLIGHT + 1)) / 2, vz: (b.z - a.z) / t };
}

/** Under a roof, in a house or in the tent, with so much room to spare. */
function housed(x: number, z: number, room: number): boolean {
  return ROOFS.some((r) => {
    const [s, c, dx, dz] = [sin(r.turn), cos(r.turn), x - r.x, z - r.z];
    return Math.abs(dx * c - dz * s) < r.w / 2 + room && Math.abs(dx * s + dz * c) < r.d / 2 + room;
  }) || SPOTS.some((p) => {
    const [s, c, dx, dz] = [sin(p.turn), cos(p.turn), x - p.x, z - p.z];
    const [lx, lz] = [dx * c - dz * s, dx * s + dz * c];
    return p.rooms.some((r) => Math.abs(lx - r.x) < r.w / 2 + room && Math.abs(lz - r.z) < r.d / 2 + room);
  }) || LOCKS.some((l) => dist(l, { x, z }) < l.r + room) || DECOR.some((d) => d.kind === 'bigtop' && dist(d, { x, z }) < 11.5 + room);
}

/** Open level ground that can be walked to, with room to roll. */
export function good(x: number, z: number): boolean {
  const y = landHeight(x, z);
  if (Math.abs(x) > EDGE - 12 || Math.abs(z) > EDGE - 12 || y < 0.8 || isBlocked(x, z) || !joined(x, z) || inRavine({ x, z })) return false;
  if (Math.abs(floorHeight(x, z, y + 0.5, 0.35) - y) > 0.1 || roofAt(x, z, y, 0.6) < Infinity || !fits({ x, y, z }, 0.7, 2)) return false;
  for (let k = 0; k < 16; k++) {
    const [a, r] = [(k / 8) * Math.PI, k < 8 ? 1.4 : 3];
    const [px, pz] = [x + cos(a) * r, z + sin(a) * r];
    const h = landHeight(px, pz);
    if (h < 0.5 || Math.abs(h - y) > (k < 8 ? 0.45 : 1) || !fits({ x: px, y: h, z: pz }, k < 8 ? 0.5 : 0.1, 1.6)) return false;
  }
  if (LAVA && dist(LAVA, { x, z }) < 14) return false;
  return !housed(x, z, 1.5);
}

/** Nothing in the way up or down: no hill, no wall, no roof and no trunk. */
function clear(a: Vec2 & { y: number }, b: Vec2 & { y: number }): boolean {
  const v = shotFrom(a, b);
  const far = dist(a, b);
  // Only those along the way.
  const roofs = ROOFS.filter((r) => dist(r, a) + dist(r, b) < far + hypot(r.w, r.d) + 1);
  let { x, y, z } = a;
  let vy = v.vy;
  for (let i = 1; i < FLIGHT; i++) {
    vy -= PULL * TICK;
    x += v.vx * TICK;
    y += vy * TICK;
    z += v.vz * TICK;
    if (i % 3 || i < 6 || i > FLIGHT - 5) continue;
    if (y < landHeight(x, z) + 0.2 || !fits({ x, y: y - 0.4, z }, 0.6, 2.4)) return false;
    if (roofs.some((r) => y > r.y - 2 && y < r.y + r.h + 0.5 && hypot(x - r.x, z - r.z) < hypot(r.w, r.d) / 2 + 0.5)) return false;
  }
  return true;
}

let known: { of: Gun; to: ((Vec2 & { y: number }) | undefined)[] } | undefined;
/** Where a shot this way comes down: the good spot nearest to it. Worked out once for each island and way. */
export function landing(g: Gun, yaw: number): (Vec2 & { y: number }) | undefined {
  if (known?.of !== g) known = { of: g, to: [] };
  const at = (n: number) => {
    const i = ((n % WAYS) + WAYS) % WAYS;
    if (i in known!.to) return known!.to[i];
    const a = (i / WAYS) * Math.PI * 2;
    let to: (Vec2 & { y: number }) | undefined;
    for (const far of FAR) {
      const [x, z] = [g.x + sin(a) * far, g.z + cos(a) * far];
      if (!good(x, z)) continue;
      const spot = { x, z, y: landHeight(x, z) };
      if (!clear(seatOf(g, a), spot)) continue;
      to = spot;
      break;
    }
    return (known!.to[i] = to);
  };
  const n = Math.round((yaw / (Math.PI * 2)) * WAYS);
  for (let k = 0; k <= WAYS / 2; k++) {
    const to = at(n + k) ?? at(n - k);
    if (to) return to;
  }
  return undefined;
}

/** The one cannon, if the circus is on this island. */
export const theGun = (): Gun | undefined => CANNONS[0];
