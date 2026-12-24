/** The end of one action never runs on into something nobody asked for. */
import { expect, it } from 'vitest';
import { IN_BOAT, ON_GROUND, TICK, type Player } from '../src/sim/game';
import { HELM, PIER_SIZE, landHeight } from '../src/sim/island';
import { meadow, moveTo, run, started } from './play';

it('whoever still holds E after helping a friend up at the helm does not leave the others behind', () => {
  const game = started(4);
  const { world } = game;
  const [killer, a, b, ashore] = world.players;
  const far = meadow();
  world.killerWait = 500;
  moveTo(killer, far.x, far.z);
  moveTo(ashore, far.x + 3, far.z);
  for (const part of game.parts) {
    part.holder = IN_BOAT;
    game.physics.takeItem(part.id);
  }
  Object.assign(world, { engine: 1, sailing: 40 });
  const board = (p: Player, x: number) => moveTo(p, x, HELM.z, PIER_SIZE.top + 0.3);
  board(a, HELM.x);
  board(b, HELM.x + 0.8);
  Object.assign(b, { status: 'down', hp: 0, bleed: 30 });
  const holds = (id: number) => ({ use: id === 1 });
  for (let t = 0; t < 5 && b.status === 'down'; t += TICK) run(game, TICK, holds);
  expect(b.status).toBe('up');
  const left = world.sailing;
  run(game, 3, holds);
  expect(left - world.sailing).toBeCloseTo(3, 1);
  // Pressed anew it is meant.
  run(game, TICK);
  run(game, 3, holds);
  expect(left - world.sailing).toBeGreaterThan(8);
  game.physics.free();
});

it('whoever pulls the propeller loose has it, whatever lies beside it', () => {
  const game = started(3);
  const { world } = game;
  world.killerWait = 500;
  const at = meadow();
  const a = world.players[1];
  moveTo(a, at.x, at.z);
  const lay = (kind: string, x: number, z: number) => {
    const i = world.items.find((o) => o.kind === kind && o.holder === ON_GROUND)!;
    Object.assign(i, { x: at.x + x, z: at.z + z, y: landHeight(at.x + x, at.z + z) + 0.1 });
    game.physics.placeItem(i.id, i.x, i.y, i.z);
    return i;
  };
  const propeller = lay('propeller', 0, 1.3);
  propeller.stuck = 0.3;
  lay('coconut', 0.4, 0.7);
  run(game, 1, (id) => ({ use: id === 1, yaw: 0 }));
  expect(propeller.stuck).toBe(0);
  expect([a.carry, a.food]).toEqual([propeller.id, 0]);
  game.physics.free();
});

it('a killer whom the ground has when the match is called off is there at the end', () => {
  const game = started(3);
  game.world.players[0].under = 1.5;
  game.calledOff = 1;
  run(game, 1);
  expect(game.world.phase).toBe('over');
  expect(game.world.players[0].under).toBe(0);
  game.physics.free();
});
