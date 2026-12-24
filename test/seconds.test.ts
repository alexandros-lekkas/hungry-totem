import { expect, it } from 'vitest';
import { lastSeconds, waits } from '../src/seconds';

it('tells the last ten seconds in figures, and none while the boat waits for the first one aboard', () => {
  const said = (s: number) => lastSeconds(s).replace(/<[^>]*>/g, '');
  expect([40, 10, 9.99, 9, 0.4, 0.05, 1 / 60, 0].map(said)).toEqual(['', '', '10', '9', '1', '', '', '']);
  // As the host has it, as guests get it, and not before or after.
  expect([1 / 60, 0.02, 0.4, 0].map(waits)).toEqual([true, true, false, false]);
});
