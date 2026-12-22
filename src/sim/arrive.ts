/**
 * Where people are put down, and which way they look. Nobody should wake up in a hole or with their nose to a wall.
 * Only reads the island, so every browser works out the same view from the same spot.
 */
import { BOAT, fits, floorAt, inRavine, isBlocked, landHeight, type Vec2 } from './island';
import { cos, sin } from './exact';
import { angleBetween } from './move';

type Spot = Vec2 & { y: number };

/** Nothing closer than this, whichever way you turn. */
export const ELBOW_ROOM = 3;
const VIEW = 14;
const WAYS = Array.from({ length: 24 }, (_, i) => (i / 24) * Math.PI * 2 - Math.PI);

/** How far you see at eye height before a wall, a trunk or rising ground, up to 14 m. */
export function viewFrom(p: Spot, yaw: number): number {
  const eye = p.y + 1.3;
  const [dx, dz] = [sin(yaw), cos(yaw)];
  for (let d = 0.4; d < VIEW; d += 0.4) {
    const at = { x: p.x + dx * d, y: eye - 0.5, z: p.z + dz * d };
    if (landHeight(at.x, at.z) > eye || !fits(at, 0.1, 0.5)) return d;
  }
  return VIEW;
}

/** The way to look: open, and as near as can be to the way to the boat. */
export function lookOut(p: Spot, to: Vec2 = BOAT): number {
  const way = Math.atan2(to.x - p.x, to.z - p.z);
  const worth = (yaw: number) => viewFrom(p, yaw) / VIEW - Math.abs(angleBetween(yaw, way)) / 7;
  return WAYS.reduce((best, yaw) => (worth(yaw) > worth(best) ? yaw : best), way);
}

/** Not in the ravine, no wall close by, and open on this share of all sides. */
export function roomy(p: Spot, share = 0.5): boolean {
  if (inRavine(p)) return false;
  let open = 0;
  for (const yaw of WAYS) {
    const far = viewFrom(p, yaw);
    if (far < ELBOW_ROOM) return false;
    if (far > 9) open++;
  }
  return open >= share * WAYS.length;
}

/** A roomy spot near a place, that can be walked to. Undefined where there is none. */
export function spotFor(place: Vec2, far: number, rng: () => number): Spot | undefined {
  for (let i = 0; i < 150; i++) {
    const a = rng() * Math.PI * 2;
    const d = 1.5 + rng() * (far + i * 0.1);
    const [x, z] = [place.x + cos(a) * d, place.z + sin(a) * d];
    const high = landHeight(x, z);
    if (isBlocked(x, z) || high < 0.25) continue;
    const spot = { x, z, y: floorAt(x, z, high + 0.5, 0.3).y };
    if (roomy(spot)) return spot;
  }
  return undefined;
}
