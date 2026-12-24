/**
 * Somebody who is down and carried lies over a shoulder. Only the picture: where the rules have them does not change.
 * Every browser works it out from who holds whom.
 */
import { floorAt, roofAt } from './island';
import { cos, sin } from './exact';
import type { Player } from './game';
import { masked } from './gimmick';
import type { Mover } from './move';
import type { Quat } from './props';

const HEIGHT = 1.02;
const SIDE = 0.27;
const ACROSS = Math.SQRT1_2;

/** Over the left shoulder of `by`, face down, the head behind. `up` goes from 0, before their feet, to 1. */
export function shoulder(by: Mover, up = 1): { x: number; y: number; z: number; yaw: number; q: Quat } {
  const [s, c] = [sin(by.yaw), cos(by.yaw)];
  const [side, ahead] = [SIDE * up, 0.75 * (1 - up)];
  const [a, b] = [sin(by.yaw / 2) * ACROSS, cos(by.yaw / 2) * ACROSS];
  const y = by.y + 0.3 + (HEIGHT + (by.role === 'killer' && !masked(by) ? 0.9 : 0) - 0.3) * up;
  return {
    x: by.x + c * side + s * ahead, z: by.z - s * side + c * ahead,
    // Under a low ceiling too.
    y: Math.min(y, roofAt(by.x, by.z, by.y + 1.4, 0.35) - 0.75),
    yaw: by.yaw + Math.PI, q: [-a, b, -b, -a],
  };
}

/** Where somebody who is down was last drawn, who had them, and how far that was from their new place when the hands changed. */
interface Drawn { x: number; y: number; z: number; by: number; dx: number; dy: number; dz: number; since: number }
const drawn = new WeakMap<object, Map<number, Drawn>>();
/** Picked up or let go of, that is made up for within about a third of a second. */
const MEND = 9;

/** Whoever is down and carried is where the one who carries them is drawn. `time` in seconds is that of the pictures: a guest's match only moves on 20 times a second. True when that moved `me`. */
export function ride(world: { players: Player[] }, time: number, me = -1): boolean {
  let mine = false;
  let all = drawn.get(world);
  for (const q of world.players) {
    let d = all?.get(q.id);
    const by = q.status === 'down' ? world.players[q.heldBy] : undefined;
    const left = d ? Math.exp(-MEND * (time - d.since)) : 0;
    // On their feet again, they still come down from the shoulder first.
    if (q.status !== 'down' && !(d && (d.by >= 0 || (left > 0.02 && left <= 1)))) {
      if (d) all!.delete(q.id);
      continue;
    }
    const to = by ? shoulder(by) : { x: q.x, y: q.y, z: q.z };
    const who = by ? by.id : -1;
    if (!d) {
      if (!all) drawn.set(world, (all = new Map()));
      all.set(q.id, (d = { ...to, by: who, dx: 0, dy: 0, dz: 0, since: -1e9 }));
    } else if (d.by !== who) {
      Object.assign(d, { by: who, dx: d.x - to.x, dy: d.y - to.y, dz: d.z - to.z, since: time });
      // Further than hands reach: they were put somewhere else.
      if (Math.hypot(d.dx, d.dy, d.dz) > 2.5) d.since = -1e9;
    }
    const k = Math.exp(-MEND * (time - d.since));
    const part = k < 0.02 || k > 1 ? 0 : k;
    if (part) {
      const low = by ? -Infinity : Math.min(to.y, floorAt(to.x, to.z, to.y, 0.3).y);
      to.x += d.dx * part;
      to.y = Math.max(low, to.y + d.dy * part);
      to.z += d.dz * part;
    }
    d.x = to.x; d.y = to.y; d.z = to.z;
    if (!by && !part) continue;
    Object.assign(q, to);
    mine ||= q.id === me;
  }
  return mine;
}
