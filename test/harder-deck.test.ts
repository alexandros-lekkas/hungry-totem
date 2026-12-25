/** The deck of nights and the harder locks: what is called what, and what counts as met before. */
import { expect, it } from 'vitest';
import { nightOf } from '../src/deck';
import { nextIsland } from '../src/nights';
import { hardOf, withLock } from '../src/sim/island';

it.each([['wheels', 'drums'], ['slides', 'slides']] as const)('the harder %s are still a night of %s', (kind, night) => {
  for (const hard of [false, true]) expect(nightOf({ twist: undefined, map: withLock(7, kind, hard) })).toBe(night);
  expect(nightOf({ twist: undefined, map: 7 })).toBe('plain');
});

it.each([['plates', 'mill'], ['bells', 'bells'], ['heads', 'heads']] as const)('a house with %s is a night of its own', (kind, night) => {
  expect(nightOf({ twist: undefined, map: withLock(7, kind) })).toBe(night);
});

it('the island chosen just before a match begins knows of that match', () => {
  expect(hardOf(nextIsland(undefined, 'wheels'))).toBe(false);
  expect(hardOf(nextIsland(withLock(9), 'wheels'))).toBe(true);
  expect(hardOf(nextIsland(9, 'slides'))).toBe(false);
});
