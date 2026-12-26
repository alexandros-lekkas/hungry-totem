/** The flare: one red star high over whoever fires it. Everybody sees where, he as well. Under a roof it has nowhere to go. */
import type { Game, Item, Player } from './game';
import { ON_GROUND, type World } from './game';
import { dist, landHeight, roomAt, type Vec2 } from './island';
import type { Use } from './gadgets';

/** It climbs for so long, bursts, and hangs. */
export const CLIMBS = 1.1;
export const HANGS = 22;
/** In a room it is over sooner. */
export const FIZZLES = 3;
/** Higher than any tree, or nobody would see it from the next valley. */
const [HIGH, LOW] = [38, 27];
/** So far from under it everybody stands in red light. */
export const LIT = 22;
/** In a room it throws over whoever is this near. */
const ROOM = 4.5;

/** `loaded`: it went off in a room. The word travels to guests as it is. */
export const shut = (i: Item): boolean => i.kind === 'flare' && !!i.loaded;
export const burns = (i: Item): boolean => i.kind === 'flare' && i.holder === ON_GROUND && i.stuck > 0 && (shut(i) || i.stuck <= HANGS);

/** Where the star is. The same on every screen, so all look up at one place. */
export function starOf(i: Item, time: number): Vec2 & { y: number } {
  if (shut(i)) return { x: i.x + Math.sin(time * 9.1) * 1.3, y: i.y + 1.1 + Math.sin(time * 13.7) * 0.8, z: i.z + Math.cos(time * 7.3) * 1.3 };
  const ground = Math.max(0, landHeight(i.x, i.z));
  const up = Math.min(1, (CLIMBS + HANGS - i.stuck) / CLIMBS);
  const hung = Math.max(0, HANGS - i.stuck) / HANGS;
  const top = ground + HIGH;
  // On its little parachute it swings.
  const sway = Math.min(1, hung * 8);
  return { x: i.x + Math.sin(time * 0.9) * 0.8 * sway, y: up < 1 ? i.y + (top - i.y) * (1 - (1 - up) ** 2) : top - (HIGH - LOW) * hung, z: i.z + Math.cos(time * 0.7) * 0.8 * sway };
}
/** Under somebody's star, for him to see from far away. */
export const litUp = (w: World, p: Vec2 & { y: number }): boolean => w.items.some((i) => burns(i) && !shut(i) && dist(i, p) < LIT && roomAt(p.x, p.y + 1, p.z) < 0.3);

const fire = (game: Game, p: Player, item: Item): void => {
  const inside = roomAt(p.x, p.y + 1, p.z) > 0.3;
  game.gadgets.toss(p, 0.4, 1.6, inside ? FIZZLES : CLIMBS + HANGS);
  item.loaded = inside;
  item.hot = 0;
  game.sound('ignite', p);
  if (!inside) return;
  game.ping(p, 'redstar');
  // Everybody near lands on their back, whoever they are, and whoever was so clever as well.
  for (const q of game.world.players) {
    const far = dist(p, q);
    if (q.status !== 'up' || q.hiding >= 0 || q.under > 0 || far > ROOM || Math.abs(q.y - p.y) > 1.5) continue;
    const way = q === p ? p.aim + Math.PI : Math.atan2(q.x - p.x, q.z - p.z);
    game.topple(q, 0.9, Math.sin(way) * 3.5, 4, Math.cos(way) * 3.5);
  }
};

export const FLARE: Use = {
  name: 'flare', deed: 'Fire',
  press: fire,
  step(game, i, dt) {
    const was = i.stuck;
    i.stuck = Math.max(0, i.stuck - dt);
    if (!shut(i) && was > HANGS && i.stuck <= HANGS) game.ping(i, 'redstar');
    if (i.stuck <= 0) game.gadgets.end(i);
  },
  // They call for a second pair of hands, when nobody is after them.
  bot: (_w, p, { near, unseen, chance }) => near <= 0 && unseen > 12 && p.carry >= 0 && (p.load ?? 1) < 1 && chance(0.02),
};
