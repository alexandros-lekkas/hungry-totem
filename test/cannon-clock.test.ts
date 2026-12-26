/** What a host says of the cannon comes from somebody else's browser: no fuse hisses longer than one can. */
import { expect, it } from 'vitest';
import { HISS, left } from '../src/sim/cannon';

it('a fuse has never more than its three seconds left, whatever the host sends', () => {
  const time = 100;
  const at = (n: number) => left({ time, cannon: { who: 1, at: n, dead: 0 } });
  for (const n of [1e5, 1e300, time + HISS + 1]) expect(at(n)).toBe(HISS);
  // An honest one is told as it is.
  expect(at(time + 1.25)).toBeCloseTo(1.25);
  expect([at(time - 9), at(0), at(-1e5)]).toEqual([0, 0, 0]);
});
