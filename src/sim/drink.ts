/**
 * The energy drink of the Hospital: for eight seconds one runs and does not tire, and for the eight after that one has hiccups that he hears from afar.
 * Being hit, hiding or throwing the can away does not help: they come. Pure logic, in the host's browser.
 */
import type { Game, Item, Player } from './game';
import { numberOf, type Use } from './gadgets';
import { Pose } from './move';

/** It is drunk while one runs already. */
export const RUNS = 8;
export const HICS = 8;
/** When each one comes, in seconds from the last of the running. The same for everybody. */
export const HIC_AT: readonly number[] = [0.35, 1.6, 2.7, 4.1, 5, 6.5, 7.6];

/** Who has drunk one, and how long ago. The hiccups outlive the can, so they go by the person: below nought, where no thing has its number. */
const of = (game: Game) => game.gadgets.after as Map<number, { left: number; can: Item }>;
const mine = (p: Player): number => -1 - p.id;

export const DRINK: Use = {
  name: 'energy drink',
  deed: 'Drink',
  press(game, p, item) {
    if (p.pose === Pose.swim || of(game).has(mine(p))) return;
    game.gadgets.turn(p, true);
    of(game).set(mine(p), { left: RUNS, can: item });
    p.tired = false;
    game.sound('gulp', p);
  },
  // Close behind, and out of breath.
  bot: (_w, p, { near, unseen, chance }) => near > 0.35 && unseen < 3 && p.stamina < 60 && chance(0.25),
};

/** Every tick. */
export function hiccups(game: Game, dt: number): void {
  const all = of(game);
  for (const p of game.world.players) {
    const on = p.using === numberOf('drink');
    let one = all.get(mine(p));
    // The host has changed, and nobody knows since when: half of it is left.
    if (!one && on) all.set(mine(p), (one = { left: RUNS / 2, can: game.world.items[p.gadget] }));
    if (!one) continue;
    if (p.status !== 'up') {
      all.delete(mine(p));
      if (on) game.gadgets.spend(p);
      continue;
    }
    // Thrown away for something else: it is empty all the same, and has done what it does.
    if (one.left > 0 && !on) { game.gadgets.end(one.can); one.left = 0; }
    const was = one.left;
    one.left -= dt;
    if (was > 0) { if (one.left <= 0) game.gadgets.spend(p); continue; }
    if (HIC_AT.some((t) => t > -was && t <= -one!.left)) hic(game, p);
    if (one.left <= -HICS) all.delete(mine(p));
  }
}
function hic(game: Game, p: Player): void {
  game.sound('hiccup', p);
  // He is told where, as with a cough.
  game.ping(p, 'cough');
}
