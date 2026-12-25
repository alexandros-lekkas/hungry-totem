/**
 * The sea takes whoever swims out: a gentle push by the shore, further out a current that a swimmer can still beat, and in the
 * deep it tires them. Nothing but the place decides, so host and guest reckon the same. render/current.ts draws it.
 */
import { EDGE, PIER_SIZE, alongPier, clamp, inlandAt, type Vec2 } from './island';
import { hypot } from './exact';
import { Pose, type Mover } from './move';

/** Metres from land: here it begins to pull, here it pulls hardest, and from here on it takes your strength. */
export const PULLS = 9;
export const HARDEST = 22;
export const DEEP = 18;
/** How hard, m/s. Swimming is 2.4, in a hurry 3.6. */
const GENTLE = 0.3;
const HARD = 1.6;
/** Strength a second out there, and how fast somebody swims who has none left. */
export const DRAIN = 9;
export const WEARY = 1.6;
/** Seconds without strength in the deep until the sea takes a heart. */
export const TAKES = 1.5;

/** Metres from land; land counts as less than nothing. The map knows it for every square metre, and between them it goes over smoothly: the pull must not jerk. */
export function offshore(x: number, z: number): number {
  const [i, j] = [Math.floor(x), Math.floor(z)];
  const [u, v] = [x - i, z - j];
  const inland = (inlandAt(i, j) * (1 - u) + inlandAt(i + 1, j) * u) * (1 - v) + (inlandAt(i, j + 1) * (1 - u) + inlandAt(i + 1, j + 1) * u) * v;
  // Beyond the edge of the map it is ever further.
  return Math.max(0, Math.abs(x) - EDGE + 1) + Math.max(0, Math.abs(z) - EDGE + 1) - inland;
}

/** The water round the pier and the boat is calm: 0 there, 1 in the open. */
function open(p: Vec2): number {
  const { out, side } = alongPier(p);
  return clamp((hypot(out - clamp(out, 0, PIER_SIZE.length + 4), side) - 12) / 8, 0, 1);
}

export interface Current extends Vec2 {
  /** m/s. */
  pull: number;
  deep: boolean;
}
const STILL: Current = { x: 0, z: 0, pull: 0, deep: false };

/** Which way the water goes here, away from land. */
export function currentAt(x: number, z: number): Current {
  // Most are nowhere near.
  if (inlandAt(x, z) > -4) return STILL;
  const far = offshore(x, z);
  if (far <= 5) return STILL;
  const calm = open({ x, z });
  if (!calm) return STILL;
  const gx = offshore(x + 1, z) - offshore(x - 1, z);
  const gz = offshore(x, z + 1) - offshore(x, z - 1);
  // Between two shores it has no way to go. It turns there without a jump.
  const n = Math.max(1, hypot(gx, gz));
  const t = clamp((far - PULLS) / (HARDEST - PULLS), 0, 1);
  const pull = (GENTLE * clamp((far - 5) / 4, 0, 1) + HARD * t * t * (3 - 2 * t)) * calm;
  return { x: (gx / n) * pull, z: (gz / n) * pull, pull, deep: far >= DEEP && calm > 0.5 };
}

/** What takes this body along. The killer knows these waters: the Fisherman's sea is as it was, and for the others it is no trap either. */
export const carriedBy = (p: Mover): Current => (p.pose === Pose.swim && p.role !== 'killer' && p.status === 'up' ? currentAt(p.x, p.z) : STILL);
