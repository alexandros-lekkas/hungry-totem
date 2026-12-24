import { expect, it } from 'vitest';
import type { Mover } from '../src/sim/move';
import { shoulder } from '../src/sim/shoulder';

const at = { x: 0, y: 40, z: 0, yaw: 0 };
const up = (who: object) => shoulder({ ...at, ...who } as unknown as Mover).y;

it('lifts nobody higher in a borrowed face than a friend would', () => {
  const friend = up({ role: 'survivor' });
  expect(up({ role: 'killer', guise: 2 })).toBeCloseTo(friend, 6);
  expect(up({ role: 'killer', guise: -1 })).toBeGreaterThan(friend + 0.5);
});
