/**
 * Would it hit if I let go now? And where to aim at somebody who runs? Only drawn: nothing here moves a coconut or a ball.
 * The flight is that of `launch` in game.ts, as physics.ts lets things fall. He is taken to run on as he runs.
 */
import { KNEEL, RANGE, SPREAD, WAKES, flight, gunOf } from '../sim/musket';
import { AIMS, angleBetween, heightOf, radiusOf } from '../sim/move';
import { clearLine, dist, landHeight } from '../sim/island';
import type { Player, World } from '../sim/game';

const { sin, cos, atan2, sqrt, max, min } = Math;
const [FALL, DRAG, STEP] = [22, 0.1, 1 / 30];
/** Food: how fast it leaves the hand, and how far off it is worth a thought. */
const [SPEED, LIFT, FAR] = [15, 3, 14];
const [SIZE, BOUNCE, SCRAPE] = [0.4, 0.3, 0.72];
/** After a fall nothing puts him down again for so long: a coconut, a ball. As in game.ts. */
const [SHAKES, HARDENED] = [4, 6];

export interface Aim { sure: boolean; spot?: { x: number; y: number; z: number } }

/** Whether food thrown like this meets him. `late`: he is this many seconds further than he is seen. */
export function meets(p: Player, k: Player, yaw: number, pitch: number, late = 0): boolean {
  const out = cos(pitch) * SPEED;
  let [x, y, z] = [p.x + sin(yaw) * 0.7, p.y + heightOf(p) * 0.7, p.z + cos(yaw) * 0.7];
  let [vx, vy, vz] = [sin(yaw) * out + p.vx * 0.5, LIFT - sin(pitch) * SPEED, cos(yaw) * out + p.vz * 0.5];
  // A little less than the rules allow: a promise is kept.
  const [reach, tall] = [radiusOf(k) + 0.22, heightOf(k) + 0.3];
  for (let t = 0; t < 1.5; t += STEP) {
    const [hx, hz] = [k.x + k.vx * (t + late), k.z + k.vz * (t + late)];
    // It is quick: half a metre between two looks.
    if ((x - hx) ** 2 + (z - hz) ** 2 < reach * reach && y > k.y - 0.3 && y < k.y + tall) return true;
    vy -= FALL * STEP;
    [vx, vy, vz] = [vx * (1 - DRAG * STEP), vy * (1 - DRAG * STEP), vz * (1 - DRAG * STEP)];
    [x, y, z] = [x + vx * STEP, y + vy * STEP, z + vz * STEP];
    // Short of him it bounces on, and still trips him while it is quick.
    const floor = landHeight(x, z) + SIZE;
    if (y < floor && vy < 0) [y, vx, vy, vz] = [floor, vx * SCRAPE, -vy * BOUNCE, vz * SCRAPE];
    if (vx * vx + vy * vy + vz * vz < 16) return false;
  }
  return false;
}

/** Where he will be when it gets there, or nothing if it does not get there. */
export function ahead(p: Player, k: Player, late = 0): Vec | undefined {
  let t = 0;
  const at = { x: k.x, y: k.y + 1.3, z: k.z };
  for (let i = 0; i < 4; i++) {
    [at.x, at.z] = [k.x + k.vx * (t + late), k.z + k.vz * (t + late)];
    t = max(0, dist(p, at) - 0.7) / SPEED;
  }
  const yaw = atan2(at.x - p.x, at.z - p.z);
  // Straight at him, or a little higher for whoever is far.
  for (const up of [0, 0.12, 0.24]) if (meets(p, k, yaw, atan2(p.y + 1.5 - at.y, dist(p, at)) - up, late)) return at;
  return undefined;
}
type Vec = NonNullable<Aim['spot']>;

/** He is down: until when nothing puts him down again. Otherwise 0. */
export const firmUntil = (k: Player, now: number): number => (k.limp > 0 ? now + k.limp + SHAKES : k.stun > WAKES ? now + min(k.stun, KNEEL) + HARDENED : 0);

export class Aiming {
  private map = 0;
  private free = 0;
  private at = -1;
  now: Aim = { sure: false };

  /** `yaw` and `pitch`: what the keys would send. */
  update(world: World, me: number, yaw: number, pitch: number, late: number): Aim {
    // Twenty times a second is as often as anybody can tell.
    if (Math.abs(world.time - this.at) < 0.05) return this.now;
    this.at = world.time;
    return (this.now = this.look(world, world.players[me], yaw, pitch, late));
  }

  private look(world: World, p: Player | undefined, yaw: number, pitch: number, late: number): Aim {
    if (this.map !== world.map) [this.map, this.free] = [world.map, 0];
    const k = world.players.find((q) => q.role === 'killer');
    if (k) this.free = max(this.free, firmUntil(k, world.time));
    const none = { sure: false };
    if (!k || !p || p === k || p.role === 'killer' || p.status !== 'up' || p.hiding >= 0 || p.stun > 0 || p.limp > 0 || world.phase !== 'play') return none;
    // He is down, or has just been: it would do nothing.
    if (k.status !== 'up' || world.time < this.free || (k.under ?? 0) > 0) return none;
    const d = dist(p, k);
    const gun = gunOf(world, p);
    if (gun) return { sure: !!gun.loaded && d < RANGE && ball(p, k, yaw, pitch) };
    if (p.carry >= 0 || p.food <= 0 || d > FAR || d < 1.2 || !clearLine(p, k)) return none;
    const spot = Math.abs(angleBetween(yaw, atan2(k.x - p.x, k.z - p.z))) < 1.2 ? ahead(p, k, late) : undefined;
    return { spot, sure: meets(p, k, yaw, pitch, late) };
  }
}

function ball(p: Player, k: Player, yaw: number, pitch: number): boolean {
  const [dx, dy, dz] = [sin(yaw) * cos(pitch), -sin(pitch), cos(yaw) * cos(pitch)];
  const from = { x: p.x, y: p.y + 1.5, z: p.z };
  const on = (k.x - from.x) * dx + (k.z - from.z) * dz;
  if (on <= 0) return false;
  const far = on / max(0.2, dx * dx + dz * dz);
  const [x, y, z] = [from.x + dx * far, from.y + dy * far, from.z + dz * far];
  // From the hip only where it cannot miss.
  const loose = p.grip === AIMS ? 0 : SPREAD * far;
  if (sqrt((x - k.x) ** 2 + (z - k.z) ** 2) + loose > radiusOf(k) + 0.1 || y < k.y || y > k.y + heightOf(k)) return false;
  return flight(from, { x, y, z }) >= far - radiusOf(k) - 0.2;
}
