/** Everybody who plays for real is down: the computer friends get longer to come. */
import { beforeAll, expect, it } from 'vitest';
import { Game } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { run } from './play';

beforeAll(() => physicsReady);

/** Seats 1 and up are the crew. How long the first of them lies there with nobody coming. */
function lies(bots: boolean[], down: number[]): number {
  const game = new Game(bots.map((bot, i) => ({ name: `P${i}`, bot, look: i, wants: i ? 'survivor' : 'killer' })), 1);
  Object.assign(game.world, { phase: 'play', killerWait: 999 });
  for (const id of down) {
    game.world.players[id].hp = 1;
    game.wound(game.world.players[id]);
  }
  const from = game.world.time;
  while (game.world.players[down[0]].status === 'down' && game.world.time < from + 100) run(game, 1);
  game.physics.free();
  return game.world.time - from;
}

it('with both people down there is time for a computer friend to come', () => {
  expect(lies([false, false, false, true, true], [1, 2])).toBeGreaterThan(75);
});

it('it stays as it was while somebody real can come, alone, and without computer friends', () => {
  expect(lies([false, false, false, true, true], [1])).toBeLessThan(42);
  expect(lies([true, false, true, true, true], [1])).toBeLessThan(42);
  expect(lies([false, false, false, false], [1, 2])).toBeLessThan(42);
});
