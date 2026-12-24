import { beforeAll, expect, it } from 'vitest';
import './measure';
import { ownOffer } from '../src/sim/offer';
import { physicsReady } from '../src/sim/physics';
import type { Player, World } from '../src/sim/game';
import { meadow, moveTo, run, started, tap } from './play';

const { Touch } = await import('../src/touch');
/** The big button on a phone. */
const button = (world: World, p: Player) => (Touch.prototype as unknown as { best(w: World, p: Player): { name: string; tone: string } }).best.call({ haunt: 'ghost' }, world, p);

beforeAll(() => physicsReady);

it('a shout at a killer who lies there costs the ghost nothing, and has no sign', () => {
  const game = started(3);
  const [killer, ghost] = game.world.players;
  const at = meadow();
  moveTo(killer, at.x, at.z);
  moveTo(ghost, at.x + 2, at.z);
  Object.assign(ghost, { status: 'ghost', hp: 0, trick: 0 });
  game.topple(killer, 1, 0, 1, 0);
  expect(ownOffer(game.world, ghost)).toBeUndefined();
  expect(button(game.world, ghost)).toMatchObject({ name: 'Boo', tone: 'plain' });
  tap(game, 1, { feed: true });
  expect(ghost.trick).toBe(0);
  run(game, 3);
  moveTo(ghost, killer.x + 2, killer.z);
  expect(ownOffer(game.world, ghost)?.does).toBe('ghost');
  expect(button(game.world, ghost).tone).toBe('gold');
  tap(game, 1, { feed: true });
  expect([ghost.trick > 5, killer.stun > 0]).toEqual([true, true]);
  game.physics.free();
});

it('the deal of a dead traitor sends the killer after nobody any more', () => {
  const smells = (status: 'up' | 'ghost') => {
    const game = started(3);
    const [killer, traitor, friend] = game.world.players;
    const at = meadow();
    moveTo(killer, at.x, at.z);
    let n = 0;
    Object.assign(game, { smell: () => void n++ });
    Object.assign(traitor, { role: 'traitor', status, grace: 60 });
    for (let i = 0; i < 60 * 25; i++) {
      // Near him, so that the totem has no reason of its own to help.
      moveTo(friend, killer.x + 6, killer.z);
      moveTo(traitor, killer.x + 9, killer.z);
      Object.assign(killer, { stun: 1 });
      run(game, 1 / 60);
    }
    game.physics.free();
    return n;
  };
  expect(smells('up')).toBeGreaterThan(0);
  expect(smells('ghost')).toBe(0);
});
