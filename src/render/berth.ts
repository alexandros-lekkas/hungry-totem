import { BOAT, PIER } from '../sim/island';

const { sin, cos, abs } = Math;
/** Half its width and length, as deep as people stand in it. */
const [WIDE, LONG] = [1.25, 2.6];
/** Somebody's place in the boat: across it, and along to the bow. Undefined when they do not stand in it. */
export function berthOf(p: { x: number; y: number; z: number }): { side: number; ahead: number } | undefined {
  const [dx, dz] = [p.x - BOAT.x, p.z - BOAT.z];
  const [s, c] = [sin(PIER.yaw), cos(PIER.yaw)];
  const [side, ahead] = [dx * c - dz * s, dx * s + dz * c];
  return abs(side) < WIDE && abs(ahead) < LONG && p.y > -0.3 && p.y < 1 ? { side, ahead } : undefined;
}
