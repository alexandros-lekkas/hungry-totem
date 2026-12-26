/**
 * People who know where everything is and do odd things there (monkeys.ts), and what has to stay true meanwhile (truths.ts).
 * What is said here to be broken has no test of its own yet: play the same night again with `new Monkeys(night).play()`,
 * and write the small test that shows it.
 */
import { beforeAll, expect, it } from 'vitest';
import { physicsReady } from '../src/sim/physics';
import { TWISTS } from '../src/sim/twists';
import { Monkeys, type Night } from './monkeys';
import { LONG } from './play';

beforeAll(() => physicsReady);

const NIGHTS: Night[] = Array.from({ length: 30 }, (_, i) => ({ seed: i + 1, players: [3, 5, 8, 4, 6][i % 5], seconds: 200, twist: [...TWISTS, 'rowboat' as const, undefined][i % 7], kegs: i % 4 > 0, fitted: [0, 2, 1][i % 3], out: i % 5 === 0, friends: i % 7 === 0 }));

// Half a minute a night: only in `npm run test:long`.
it.skipIf(!LONG).each(NIGHTS)('nothing impossible happens in night $seed, with $players people and $twist', (night) => {
  const { truths, reached, game } = new Monkeys(night).play();
  expect(Object.fromEntries(truths.broken)).toEqual({});
  // Or they stand about, and all of this says nothing. A short match of three has few ways to walk.
  expect(reached.get('got there')).toBeGreaterThan(3);
  if (game.world.killerLook === 'junkman') expect(reached.get('saved as a part')).toBeGreaterThan(2);
});
