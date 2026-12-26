/**
 * The swap coin of the Ruins. R holds it up, letting go throws it at whom you look at, as far as 25 metres: a puff, and the two of you have changed places.
 * With nobody there, or if they get behind something in time, it falls to the ground and can be picked up again. It works once.
 * It takes everybody the same way, him too, and says nothing about anybody. Pure logic, in the host's browser.
 */
import { cos, hypot, sin } from './exact';
import { ON_GROUND, type Game, type Item, type Player, type World } from './game';
import { numberOf, type Use } from './gadgets';
import { LOCKS, clearLine, dist, fits } from './island';
import { Pose, canTouch, heightOf, radiusOf } from './move';
import { masked } from './gimmick';
import { absent } from './prowl';

export const FAR = 25;
/** Metres a second, and the shortest flight. He may still jump aside. */
export const SPEED = 21;
const LEAST = 0.3;
/** How far beside the aim they may be, as an angle. */
const WIDE = 0.1;

/** In the cannon or flying out of it, if the island has one. */
const BARREL = (Pose as { barrel?: number }).barrel ?? Infinity;

/** A riddle has its own way in and out. Nobody gets round it with a coin. */
const riddled = (p: Player): boolean => LOCKS.some((l) => dist(l, p) < l.r);
/** On their own feet or on the floor, not in anything, and not in anybody's hands. */
const stands = (w: World, p: Player): boolean => (p.status === 'up' || p.status === 'down') && p.hiding < 0 && !p.seat && p.limp <= 0 && p.under <= 0 && p.heldBy < 0
  && ((p as { tow?: number }).tow ?? 0) <= 0 && (p.guise ?? 0) < 90 && p.grounded && p.pose < BARREL && p.pose !== Pose.swim && p.pose !== Pose.hang && !riddled(p) && !absent(w, p);
const room = (p: Player, at: Player): boolean => fits(at, radiusOf(p) - 0.06, heightOf(p));
export const maySwap = (w: World, p: Player, q: Player): boolean => p !== q && stands(w, p) && stands(w, q) && room(p, q) && room(q, p);

const sees = (p: Player, q: Player): boolean => clearLine({ x: p.x, z: p.z, y: Math.max(p.y, q.y) }, { x: q.x, z: q.z, y: Math.max(p.y, q.y) });
/** Whom it would fly to if it were thrown now: the nearest to where they look. */
export function aimsAt(w: World, p: Player, pitch: number): Player | undefined {
  const [fx, fy, fz] = [sin(p.aim) * cos(pitch), -sin(pitch), cos(p.aim) * cos(pitch)];
  let best: Player | undefined;
  let least = WIDE;
  for (const q of w.players) {
    // Nor whom nobody sees: he lies there as a part, is under water or among leaves.
    if (q === p || (q.guise ?? 0) >= 90 || (q.status !== 'up' && q.status !== 'down') || q.hiding >= 0 || q.seat || q.under > 0 || q.pose === BARREL) continue;
    const [x, y, z] = [q.x - p.x, q.y + (q.status === 'down' ? 0.3 : 1) - p.y - 1.45, q.z - p.z];
    const d = hypot(hypot(x, z), y);
    if (d > FAR || d < 1) continue;
    const off = Math.acos(Math.min(1, (x * fx + y * fy + z * fz) / d)) - 0.35 / d;
    if (off < least && sees(p, q) && (d > 3 || canTouch(p, q))) [best, least] = [q, off];
  }
  return best;
}

/** Whom each coin in the air is after. Only the host knows. */
const after = (game: Game) => game.gadgets.after as Map<number, { by: Player; to: Player; long: number; from: { x: number; y: number; z: number } }>;

function throwIt(game: Game, p: Player, item: Item, pitch: number): void {
  const to = aimsAt(game.world, p, pitch);
  p.face = 0.45;
  const long = to ? Math.max(LEAST, dist(p, to) / SPEED) : 0;
  game.gadgets.toss(p, cos(pitch) * 13, 3 - sin(pitch) * 13, long);
  item.hot = 0;
  game.sound('coinflip', p);
  if (to) after(game).set(item.id, { by: p, to, long, from: { x: item.x, y: item.y, z: item.z } });
}

export const COIN: Use = {
  name: 'swap coin',
  deed: 'Swap',
  aims: true,
  held(game, p, item, input, down, able) {
    const mine = numberOf('coin');
    if (p.using !== mine) {
      if (down && able && p.carry < 0 && p.grip < 0) game.gadgets.turn(p, true);
      else if (down && able) throwIt(game, p, item, input.pitch);
      return;
    }
    p.face = Math.max(p.face, 0.2);
    // Hit or fallen: it stays in the pocket.
    if (!able) game.gadgets.turn(p, false);
    else if (!down) throwIt(game, p, item, input.pitch);
  },
  step(game, item, dt) {
    const go = after(game).get(item.id);
    item.stuck = Math.max(0, item.stuck - dt);
    if (!go) { item.stuck = 0; return; }
    const { by, to, long, from } = go;
    const [x, y, z] = [to.x, to.y + (to.status === 'down' ? 0.3 : 1.1), to.z];
    const t = 1 - item.stuck / long;
    // On a flat arc to where they are now, not to where they were.
    if (item.stuck > 0) return game.physics.placeItem(item.id, from.x + (x - from.x) * t, from.y + (y - from.y) * t + long * 1.1 * t * (1 - t) * 4 * 0.5, from.z + (z - from.z) * t);
    after(game).delete(item.id);
    // Somebody hid, or fell, or is behind a wall by now: it drops at their feet.
    if (!maySwap(game.world, by, to) || !sees(by, to) || dist(by, to) > FAR + 6) {
      const k = Math.max(0, 1 - 0.8 / (dist(from, to) || 1));
      return game.physics.placeItem(item.id, from.x + (x - from.x) * k, y, from.z + (z - from.z) * k, 0, 2, 0);
    }
    game.gadgets.end(item);
    game.swap(by, to);
  },
  // He stands before them and not yet upon them: where he was is behind his back. Not when he passes for somebody.
  bot: (w, p, { near, chance }) => {
    if (near < 0.2 || p.carry >= 0) return false;
    const q = aimsAt(w, p, 0);
    return !!q && q.role === 'killer' && !masked(q) && dist(p, q) > 7 && maySwap(w, p, q) && chance(0.35);
  },
};
/** In the air, on its way to somebody. */
export const flips = (i: Item): boolean => i.kind === 'coin' && i.holder === ON_GROUND && i.stuck > 0;
