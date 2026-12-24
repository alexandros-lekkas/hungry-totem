/** Work that is only done once in a while must not all fall into one picture, and must come out the same. */
import { beforeAll, expect, test } from 'vitest';
import { clues, firstNests, marksOf } from '../src/sim/clues';
import { Game } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { people } from './play';

beforeAll(() => physicsReady);

test('taking a part away and putting it back leaves the marks that lead to it', () => {
  const { world } = new Game(people(5), 5);
  for (const nest of firstNests(world)) {
    const before = clues(nest);
    for (const went of [1.2, undefined, -2.4]) {
      const now = clues({ ...nest, went });
      expect(now).toEqual(marksOf({ ...nest, went }));
      // The very same marks, not found again.
      for (const [i, m] of before.entries()) expect(now[i]).toBe(m);
      expect(now.length > before.length).toBe(went !== undefined);
    }
  }
});
