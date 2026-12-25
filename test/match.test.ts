/** Whole matches between computer players, as anybody would play them. */
import { beforeAll, expect, it } from 'vitest';
import { physicsReady } from '../src/sim/physics';
import { LONG, botMatch } from './play';

beforeAll(() => physicsReady);

/** Small, usual and full groups. The quick run has one here and two in bots.test.ts. */
const SIZES = [5, 8, 3, 5, 6, 4];
const COUNT = LONG ? 24 : 1;
let [escapes, wipes] = [0, 0];

it.each(Array.from({ length: COUNT }, (_, i) => [i + 1, SIZES[i % SIZES.length]]))('match %i with %i players comes to an end', (seed, n) => {
  const { over, away, log } = botMatch(seed, n);
  console.log(log);
  expect(over, log).toBe(true);
  if (away) escapes++;
  else wipes++;
});

// Two matches say nothing about balance: with three out of four won, all five of the old test were won one time in four.
it.runIf(LONG)('neither side always wins', () => {
  console.log(`escapes ${escapes}, wipes ${wipes}`);
  // These killers win about one in six. Who wins how often is counted elsewhere, over hundreds of matches.
  expect(escapes).toBeGreaterThan(0);
  expect(wipes).toBeGreaterThan(0);
});
