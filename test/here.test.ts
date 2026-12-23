/** Everybody starts together: when a match begins, and who is waited for. */
import { beforeAll, expect, it } from 'vitest';
import { Game, REVEAL_TIME, type Seat } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { run } from './play';

beforeAll(() => physicsReady);
const seats = (people: number, bots: number): Seat[] => Array.from({ length: people + bots }, (_, i) => ({ name: `P${i}`, bot: i >= people, look: i }));

it('begins after the card once every person is there', () => {
  const game = new Game(seats(2, 2), 3);
  expect(game.world.players.map((p) => p.here)).toEqual([false, false, true, true]);
  run(game, REVEAL_TIME - 0.2, () => ({ here: true }));
  expect(game.world.phase).toBe('reveal');
  run(game, 0.4, () => ({ here: true }));
  expect(game.world.phase).toBe('play');
});

it('waits for somebody who is still loading, but not for ever', () => {
  const game = new Game(seats(2, 1), 3);
  const press = (id: number) => ({ here: id === 0 });
  run(game, REVEAL_TIME + 1, press);
  expect(game.world.phase).toBe('reveal');
  expect(game.world.players.map((p) => p.here)).toEqual([true, false, true]);
  run(game, 2, press);
  expect(game.world.phase).toBe('play');
});

it('does not wait for somebody whose body a computer player looks after, and coming back changes nothing', () => {
  const game = new Game(seats(2, 1), 3);
  game.world.players[1].bot = true;
  run(game, REVEAL_TIME + 0.2, (id) => ({ here: id === 0 }));
  expect(game.world.phase).toBe('play');
  game.world.players[1].bot = false;
  run(game, 0.5);
  expect(game.world.phase).toBe('play');
  expect(game.world.players[1].here).toBe(false);
});
