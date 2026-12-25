/** Each side can do its work, whatever the balance is like today. How often each wins is counted in match.test.ts. */
import { beforeAll, expect, it } from 'vitest';
import { didWin } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { botMatch } from './play';

beforeAll(() => physicsReady);

it('survivors who are left alone find every part, mend the boat and get away', () => {
  // Match 1, not 2: in 1 of 14 such matches one friend is too far off when the boat leaves. Counted before and after the
  // lines on the ground went (25 December): the same number, in another match.
  const { world, over, log } = botMatch(1, 4, 'killer');
  expect(over, log).toBe(true);
  // Whoever sold the others came along to the boat, and the totem took them out again (weight.ts).
  for (const p of world.players) expect([p.name, p.status], log).toEqual([p.name, p.role === 'killer' ? 'up' : p.role === 'traitor' ? 'ghost' : 'escaped']);
});

it('a killer finds and catches people who do nothing', () => {
  const { world, over, away, log } = botMatch(3, 4, 'survivor');
  expect([over, away], log).toEqual([true, 0]);
  expect(didWin(world.players.find((p) => p.role === 'killer')!, world.players), log).toBe(true);
});
