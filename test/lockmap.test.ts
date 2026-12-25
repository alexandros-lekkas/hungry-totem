/** Where the locked house is, on both maps. */
import { beforeAll, expect, it } from 'vitest';
import { lockSigns } from '../src/hud-map';
import { mapSign } from '../src/map-icons';
import { Game } from '../src/sim/game';
import { LOCKS, withLock } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { people } from './play';

beforeAll(() => physicsReady);

it.each(['wheels', 'slides', 'plates', 'bells', 'heads'] as const)('a padlock at the house with the %s, open once the gate is', (kind) => {
  const { world } = new Game(people(5), 3, withLock(3, kind));
  world.phase = 'reveal';
  expect(lockSigns(world)).toEqual([]);
  world.phase = 'play';
  expect(lockSigns(world)).toEqual([{ at: LOCKS[0], name: 'padlock', must: true }]);
  world.vaults![0].open = true;
  expect(lockSigns(world)).toEqual([{ at: LOCKS[0], name: 'open padlock', must: false }]);
});

it('no padlock where nothing is locked, and two signs of its own', () => {
  const { world } = new Game(people(5), 3, 3);
  world.phase = 'play';
  expect(lockSigns(world)).toEqual([]);
  expect(new Set(['padlock', 'open padlock', 'no such sign'].map(mapSign)).size).toBe(3);
});
