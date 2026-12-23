import { expect, it } from 'vitest';
import type { World } from '../src/sim/game';
import { mended } from '../src/mended';

const at = (time: number, phase = 'play', map = 3, me = 1) => ({ me, world: { map, time, phase } as World });

it('goes on without loading after a line was mended, and only then', () => {
  expect(mended(at(100), at(98), false)).toBe(true);
  expect(mended(at(100, 'over'), at(101, 'over'), true)).toBe(true);
  expect(mended(at(100), at(5), false)).toBe(false);
  expect(mended(at(100), at(101, 'play', 4), false)).toBe(false);
  expect(mended(at(100), at(101, 'play', 3, 2), false)).toBe(false);
});

it('leaves the results when the host fell out right after the end and the match goes on from before it', () => {
  expect(mended(at(300, 'over'), at(297), true)).toBe(false);
});
