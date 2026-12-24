/** A boat part floats beyond the pier. Computer friends get wet for it, like anybody else. */
import { beforeAll, expect, it } from 'vitest';
import { Bots } from '../src/sim/bots';
import { Game, IN_BOAT, isPart } from '../src/sim/game';
import { PIER_SIZE, pierPoint } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { moveTo } from './play';

beforeAll(() => physicsReady);

it('computer friends swim out for a boat part, and back with it', () => {
  const game = new Game(['killer', 'survivor', 'survivor'].map((wants, i) => ({ name: `P${i}`, bot: true, look: i, wants: wants as 'killer' | 'survivor' })), 3);
  const bots = new Bots(game, 3);
  const { world } = game;
  Object.assign(world, { phase: 'play', killerWait: 999, bloodMoon: true });
  const [part, ...rest] = world.items.filter(isPart);
  for (const i of rest) {
    game.physics.takeItem(i.id);
    Object.assign(i, { holder: IN_BOAT, stuck: 0 });
  }
  const out = pierPoint(PIER_SIZE.length + 8);
  Object.assign(part, { x: out.x, y: 0.1, z: out.z, stuck: 0 });
  game.physics.placeItem(part.id, part.x, part.y, part.z);
  const [killer, ...crew] = world.players;
  crew.forEach((p, i) => moveTo(p, pierPoint(-6 - i * 3).x, pierPoint(-6 - i * 3).z));
  let taken = false;
  while (part.holder !== IN_BOAT && world.time < 150) {
    for (const p of crew) game.drive(p, bots.think(p));
    game.step();
    for (const e of game.events.splice(0)) bots.hear(e);
    taken ||= part.holder > 0;
  }
  expect([killer.status, taken, part.holder], `part at ${part.x.toFixed()}, ${part.z.toFixed()} after ${world.time.toFixed()} s`).toEqual(['up', true, IN_BOAT]);
  game.physics.free();
});
