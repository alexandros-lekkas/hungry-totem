/**
 * A string of firecrackers. R lights it in the hand, letting go throws it, and then it bangs like a musket for four seconds.
 * Nobody hears a step near it, neither his nor yours. Whoever holds on too long has it go off in the hand. Pure logic.
 */
import { ON_GROUND, type Game, type Item, type Player, type World } from './game';
import type { Use } from './gadgets';
import { dist, type Vec2 } from './island';
import { Pose } from './move';

/** Seconds of bangs, from the throw to the first one, and the longest a hand should hold it. */
export const BANGS = 4;
export const FIZZ = 0.8;
export const HOT = 2.4;
/** No step is heard this near to it. */
export const DROWNS = 20;

/** The seconds that are left at each bang: one by one, then a clatter, then the last few late ones. The same everywhere, so nobody has to be told. */
export const BANG_AT: readonly number[] = ((): number[] => {
  const all: number[] = [];
  for (let t = 0, n = 0; t < BANGS - 0.1; n++) {
    all.push(BANGS - t);
    const busy = t > 0.7 && t < 2.9;
    t += (busy ? 0.09 : 0.2) + (busy ? 0.13 : 0.24) * ((n * 0.618) % 1);
  }
  return all;
})();
/** How many bangs lie between two moments. */
export const bangs = (was: number, left: number): number => BANG_AT.filter((t) => t < was + 1e-9 && t >= left).length;

export const banging = (i: Item): boolean => i.kind === 'crackers' && i.holder === ON_GROUND && i.stuck > 0 && i.stuck <= BANGS;
/** Steps here are lost in the noise. */
export const drowned = (w: Pick<World, 'items'>, at: Vec2): boolean => w.items.some((i) => banging(i) && dist(i, at) < DROWNS);

/** How long each has burnt in a hand. Only the host counts. */
const lit = (game: Game) => game.gadgets.after as Map<number, { t: number }>;

function throwIt(game: Game, p: Player, item: Item, push: number, lift: number, runs: number): void {
  lit(game).delete(item.id);
  p.face = 0.45;
  game.gadgets.toss(p, push, lift, runs);
  // Paper: it knocks nobody over.
  item.hot = 0;
}

export const CRACKERS: Use = {
  name: 'firecrackers',
  deed: 'Throw',
  aims: true,
  held(game, p, item, input, down, able) {
    const one = lit(game).get(item.id);
    if (!one) {
      // Not with wet matches.
      if (!down || !able || p.pose === Pose.swim) return;
      if (p.carry >= 0 || p.grip >= 0) return throwIt(game, p, item, Math.cos(input.pitch) * 9, 3.2 - Math.sin(input.pitch) * 9, FIZZ + BANGS);
      lit(game).set(item.id, { t: 0 });
      return game.gadgets.turn(p, true);
    }
    const { t } = one;
    one.t += 1 / 60;
    p.face = Math.max(p.face, 0.2);
    // Hit, hidden or fallen with it: it drops out of the hand and goes on burning.
    if (!able) return throwIt(game, p, item, 1.5, 1.5, FIZZ + BANGS);
    if (t >= HOT) {
      throwIt(game, p, item, 1, 2, BANGS + 0.001);
      return game.topple(p, 1.1, -Math.sin(p.aim) * 5, 4.5, -Math.cos(p.aim) * 5);
    }
    if (!down) throwIt(game, p, item, Math.cos(input.pitch) * 13, 3.4 - Math.sin(input.pitch) * 13, FIZZ + BANGS);
  },
  // He is close behind and hears no more where they run.
  bot: (_w, p, { near, unseen, chance }) => near > 0.3 && unseen < 4 && p.pose !== Pose.swim && chance(0.15),
  step(game, item, dt) {
    const was = item.stuck;
    item.stuck = Math.max(0, was - dt);
    // From afar it is a musket: the same mark on everybody's map, once.
    if (was > BANGS && item.stuck <= BANGS) {
      game.ping(item, 'shot');
      game.sound('crackers', item);
    }
    // It hops about.
    if (item.stuck < BANGS && bangs(was, item.stuck) && Math.floor(item.stuck * 3) !== Math.floor((item.stuck + 0.2) * 3)) game.physics.slowItem(item.id);
    if (item.stuck <= 0) game.gadgets.end(item);
  },
};
