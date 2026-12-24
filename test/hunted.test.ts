import { beforeAll, expect, it } from 'vitest';
import { SUNK, UNSEEN } from '../src/sim/gimmick';
import { hunted } from '../src/sim/offer';
import { physicsReady } from '../src/sim/physics';
import { started } from './play';

beforeAll(() => physicsReady);

it('the dead are shown whom the killer is near, and never while the living could not know that he is about', () => {
  const game = started(5);
  const { world } = game;
  const [killer, ghost, far, near, traitor] = world.players;
  Object.assign(killer, { x: 0, z: 0 });
  Object.assign(ghost, { status: 'ghost', x: 2, z: 0 });
  Object.assign(far, { x: 40, z: 0 });
  Object.assign(near, { x: 20, z: 0 });
  Object.assign(traitor, { x: 60, z: 0 });
  expect(hunted(world)).toBe(near);
  // The nearest to him, and a traitor is a friend like any other.
  Object.assign(traitor, { role: 'traitor', x: 10 });
  expect(hunted(world)).toBe(traitor);
  traitor.hiding = 0;
  expect(hunted(world)).toBe(near);
  for (const guise of [2, SUNK, UNSEEN]) expect(hunted({ ...world, players: world.players.map((p) => (p === killer ? { ...p, guise } : p)) }), `guise ${guise}`).toBeUndefined();
  near.x = 30;
  expect(hunted(world)).toBeUndefined();
  game.physics.free();
});
