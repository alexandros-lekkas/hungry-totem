import { expect, test } from 'vitest';
import { FACE_WAIT } from '../src/sim/gimmick';
import { TRICKS } from '../src/sim/game';

test('every trick has its wait, the Clown too', () => {
  expect(TRICKS.clown).toBe(FACE_WAIT);
  for (const wait of Object.values(TRICKS)) expect(wait).toBeGreaterThan(0);
});
