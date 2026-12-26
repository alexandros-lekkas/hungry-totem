/**
 * The umbrella of the beach club. It opens by itself over whoever falls from high up, or with R in the air, and then one sails down and steers.
 * With R on the ground it opens in front: his next blow or hook from there bounces off, he reels, and it is broken.
 * How one sails is in move.ts, for host and guest alike. `item.loaded`: it is up over the head, not held in front.
 */
import type { Game, Item, Player } from './game';
import type { Use } from './gadgets';
import { pocketOf, uses } from './gadgets';
import { floorHeight, type Vec2 } from './island';
import { Pose, angleBetween, climbing } from './move';

/** Falling further than this it opens by itself. */
export const HIGH = 2.5;
/** So wide it covers, to either side of where they look, in radians. */
const COVERS = 1.15;
/** How long he reels, and how long nothing else reaches them. */
export const REELS = 0.5;
const AWAY = 0.9;

const shut = (game: Game, p: Player, item: Item) => {
  if (!uses(p, 'umbrella')) return;
  game.gadgets.turn(p, false);
  item.loaded = false;
  game.sound('umbrellacloses', p);
};
const open = (game: Game, p: Player, item: Item, over: boolean) => {
  game.gadgets.turn(p, true);
  item.loaded = over;
  game.sound('umbrellaopens', p);
};
/** Another pose has the body. */
const busy = (p: Player) => climbing(p) || p.pose === Pose.swim || p.pose > Pose.kick || p.heldBy >= 0;

export const UMBRELLA: Use = {
  name: 'umbrella',
  deed: 'Open',
  held(game, p, item, _input, down, able) {
    if (!able || busy(p)) return shut(game, p, item);
    if (uses(p, 'umbrella')) {
      if (p.grounded && item.loaded) shut(game, p, item);
      else if (!p.grounded && p.vy < -2) item.loaded = true;
    } else if (!down && !p.grounded && p.vy < -1 && p.y - Math.max(0, floorHeight(p.x, p.z, p.y, 0.3)) > HIGH) open(game, p, item, true);
  },
  press(game, p, item) {
    if (busy(p)) return;
    if (uses(p, 'umbrella')) shut(game, p, item);
    else open(game, p, item, !p.grounded);
  },
  // Face to face with him there is nothing better to do.
  bot: (w, p, { near, unseen, chance }) => near > 0.8 && unseen < 0.5 && p.grounded && !uses(p, 'umbrella') && chance(0.5)
    && w.players.some((k) => k.role === 'killer' && covers(p, k, 0.8)),
};

const covers = (p: Player, from: Vec2, wide: number) => Math.abs(angleBetween(p.aim, Math.atan2(from.x - p.x, from.z - p.z))) < wide;

/** His blow, or his hook: true when it bounced off. */
export function fendsOff(game: Game, p: Player, by: Player): boolean {
  const item = pocketOf(game.world, p);
  if (!item || !uses(p, 'umbrella') || !covers(p, by, COVERS)) return false;
  item.loaded = false;
  game.gadgets.spend(p);
  game.sound('umbrellabreaks', p);
  p.safe = Math.max(p.safe, AWAY);
  const d = Math.hypot(by.x - p.x, by.z - p.z) || 1;
  const [x, z] = [(by.x - p.x) / d, (by.z - p.z) / d];
  by.stun = Math.max(by.stun, REELS);
  by.windup = 0;
  // Only from close by does it push him.
  if (d < 4) Object.assign(by, { vx: x * 4.5, vz: z * 4.5 });
  p.vx -= x * 2.5;
  p.vz -= z * 2.5;
  return true;
}
