/** The wind-up monkey: put it down, walk away, and eight seconds later it claps for all it is worth. He comes to see, and you are not there. */
import { dist } from './island';
import type { Item } from './game';
import { ON_GROUND } from './game';
import type { Use } from './gadgets';

/** It ticks this long, and then it plays. */
export const WINDS = 8;
export const PLAYS = 16;
export const BEAT = 0.75;
export const plays = (i: Item): boolean => i.kind === 'monkey' && i.holder === ON_GROUND && i.stuck > 0 && i.stuck <= PLAYS;

export const MONKEY: Use = {
  name: 'wind-up monkey', deed: 'Wind up', breaks: true,
  press(game, p) {
    game.gadgets.toss(p, 0.6, 0.3, WINDS + PLAYS);
    game.sound('windsup', p);
  },
  step(game, i, dt) {
    const was = i.stuck;
    i.stuck = Math.max(0, i.stuck - dt);
    // Its first clap tells him which way. After that he has ears.
    if (was > PLAYS && i.stuck <= PLAYS) game.reveal(i);
    if (i.stuck <= PLAYS && Math.floor(was / BEAT) !== Math.floor(i.stuck / BEAT)) game.sound('cymbals', i);
    if (i.stuck > 0) return;
    game.sound('rundown', i);
    game.gadgets.end(i);
  },
  // Once he is about but not here: it plays where they were, and they are gone by then.
  bot: (w, p, { near, unseen, chance }) => near > 0.05 && near < 0.6 && unseen > 1.5 && !w.items.some((i) => i.kind === 'monkey' && i.stuck > 0 && dist(i, p) < 40) && chance(0.05),
};
