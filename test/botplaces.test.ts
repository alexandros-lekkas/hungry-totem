/** Where computer players stand at the boat. */
import { beforeAll, expect, it } from 'vitest';
import { Bots } from '../src/sim/bots';
import { IN_BOAT, TICK, idleInput, type Game } from '../src/sim/game';
import { dist, pierPoint } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { moveTo, started } from './play';

beforeAll(() => physicsReady);

/** A match past its opening with only computer survivors. The killer sleeps at the other end of the island. */
function crew(n: number): Game {
  const game = started(n);
  for (const p of game.world.players) p.bot = true;
  moveTo(game.world.players[0], 0, 0);
  return game;
}
function play(game: Game, seconds: number, see: () => boolean | void): void {
  const bots = new Bots(game, 1);
  for (let t = 0; t < seconds / TICK; t++) {
    for (const p of game.world.players) game.drive(p, p.role === 'killer' ? idleInput(p.aim) : bots.think(p));
    game.step();
    if (see()) return;
  }
}

it('gives everybody a place of their own on the pier', () => {
  const game = crew(8);
  const { players } = game.world;
  for (const i of game.parts) i.holder = IN_BOAT;
  for (const p of players.slice(1)) moveTo(p, pierPoint(4 + p.id).x, pierPoint(4 + p.id).z, 1.7);
  // One far off, so that the boat waits.
  moveTo(players[1], 0, 6);
  game.world.sailing = 60;
  let [close, seen] = [0, 0];
  play(game, 20, () => {
    if (game.world.sailing > 48) return;
    seen++;
    if (dist(players[2], players[6]) < 0.75 || dist(players[3], players[7]) < 0.75) close++;
  });
  expect(seen).toBeGreaterThan(300);
  expect(close / seen).toBeLessThan(0.05);
});
