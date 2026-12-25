/** Where the locked house is, on both maps. */
import { beforeAll, expect, it } from 'vitest';
import { lockSigns } from '../src/hud-map';
import { mapSign } from '../src/map-icons';
import { Game } from '../src/sim/game';
import { LOCKS, withLock } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { people } from './play';

beforeAll(() => physicsReady);

it.each(['wheels', 'slides', 'plates', 'bells', 'heads'] as const)('a riddle at the house with the %s, solved once the gate is open', (kind) => {
  const { world } = new Game(people(5), 3, withLock(3, kind));
  world.phase = 'reveal';
  expect(lockSigns(world)).toEqual([]);
  world.phase = 'play';
  expect(lockSigns(world)).toEqual([{ at: LOCKS[0], name: 'riddle', must: true }]);
  world.vaults![0].open = true;
  expect(lockSigns(world)).toEqual([{ at: LOCKS[0], name: 'solved riddle', must: false }]);
});

it('no riddle where nothing is locked, and two signs of its own', () => {
  const { world } = new Game(people(5), 3, 3);
  world.phase = 'play';
  expect(lockSigns(world)).toEqual([]);
  expect(new Set(['riddle', 'solved riddle', 'no such sign'].map(mapSign)).size).toBe(3);
});
