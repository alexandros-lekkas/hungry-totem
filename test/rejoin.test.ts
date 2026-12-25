import { beforeAll, describe, expect, it } from 'vitest';
import { Bots } from '../src/sim/bots';
import { Game } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { loadGame, saveGame, guessGame } from '../src/sim/save';
import { sameLuck } from './play';

beforeAll(() => physicsReady);

/** Computer players at it for a while. */
function played(seed: number, seconds: number, n = 5) {
  const game = new Game(Array.from({ length: n }, (_, i) => ({ name: `B${i}`, bot: true, look: i })), seed);
  play(game, seconds, seed);
  return game;
}
function play(game: Game, seconds: number, seed = 5) {
  const bots = new Bots(game, seed);
  for (let t = 0; t < seconds * 60 && game.world.phase !== 'over'; t++) {
    for (const p of game.world.players) game.drive(p, bots.think(p));
    game.step();
    for (const e of game.events) bots.hear(e);
    game.events = [];
  }
}

describe('a saved match', () => {
  it('comes back exactly the same, at any moment, and goes on', () => {
    sameLuck();
    for (const [seed, seconds] of [[1, 3], [2, 40], [3, 90], [4, 200]]) {
      const game = played(seed, seconds);
      const text = JSON.stringify(saveGame(game));
      const back = loadGame(JSON.parse(text), Math.random);
      expect(back.world).toEqual(game.world);
      const [was, is] = [JSON.parse(text), JSON.parse(JSON.stringify(saveGame(back)))];
      // The physics keeps shorter numbers, and evens out how a thing is turned (4 to 7): there the last digit may move by one.
      is.bodies.forEach((b: number[], n: number) => b.forEach((v, i) => expect(Math.abs(v - was.bodies[n][i])).toBeLessThan(i >= 4 && i <= 7 ? 1.5e-4 : 1e-4)));
      delete was.bodies;
      delete is.bodies;
      expect(is).toEqual(was);
      console.log(`${seconds} s: ${(text.length / 1024).toFixed(0)} KB`);
      const before = back.world.time;
      play(back, 20);
      expect(back.world.phase === 'over' || back.world.time > before + 19).toBe(true);
      for (const p of back.world.players) expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
    }
  });

  it('can be guessed from what one guest sees', () => {
    const game = played(6, 60);
    const back = guessGame(game.world, Math.random);
    expect(back.world.players).toEqual(game.world.players);
    play(back, 20);
    for (const p of back.world.players) expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
  });
});
