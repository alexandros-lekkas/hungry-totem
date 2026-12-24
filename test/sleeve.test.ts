/** The cake is up somebody's sleeve until its crate is open. Until then nothing may move it, or every tick of the night pays for it. */
import { beforeAll, expect, it } from 'vitest';
import { GONE, Game, ON_GROUND } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { people, run } from './play';

beforeAll(() => physicsReady);

it('does not fall through the island while it waits, and lies there once it is out', () => {
  const game = new Game(people(3), 1, 1, undefined, undefined, 'drop');
  Object.assign(game.world, { phase: 'play', killerWait: 0 });
  const cake = game.world.items.find((i) => i.kind === 'cake')!;
  expect(cake.holder).toBe(GONE);
  run(game, 3);
  expect(Math.abs(game.physics.itemVelocity(cake.id).y)).toBeLessThan(0.01);
  // Out of the crate.
  const { x, y, z } = game.world.players[1];
  Object.assign(cake, { holder: ON_GROUND, x, y: y + 1, z });
  game.physics.placeItem(cake.id, x, y + 1, z);
  run(game, 0.3);
  expect(cake.y).toBeLessThan(y + 1);
  expect(cake.y).toBeGreaterThan(y - 0.5);
});
