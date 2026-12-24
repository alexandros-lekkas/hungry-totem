/** Somebody goes on alone from what they saw, because whoever ran the match is gone (`guessGame` in save.ts). */
import { expect, it } from 'vitest';
import { Game } from '../src/sim/game';
import { makeRng } from '../src/sim/island';
import { guessGame } from '../src/sim/save';
import { Deal } from '../src/sim/weight';
import { people, run } from './play';

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));

it('a match guessed from what one friend saw does not begin again', () => {
  const game = new Game(people(5), 2);
  const { world } = game;
  game.step();
  Object.assign(world, { phase: 'play', killerWait: 0, time: 250, bloodMoon: true, engine: 1, sailing: 40 });
  Object.assign(world.players.find((p) => p.role === 'survivor')!, { status: 'down', bleed: 30, hp: 0, caught: true });
  for (const i of game.parts) i.holder = -2;
  const said = (g: Game) => { g.step(); return g.events.flatMap((e) => (e.type === 'news' ? [e.text] : [])); };
  const back = guessGame(copy(world), makeRng(1));
  expect(said(back)).toEqual([]);
  back.physics.free();
  // The moon has not come yet, and does not come just because somebody took over.
  Object.assign(world, { bloodMoon: false, engine: 0, sailing: 0 });
  game.parts.at(-1)!.holder = -1;
  const early = guessGame(copy(world), makeRng(1));
  expect(said(early)).toEqual([]);
  expect(early.world.bloodMoon).toBe(false);
  for (const g of [game, early]) g.physics.free();
});

it.each([[Deal.paid, true], [Deal.tell, false], [Deal.steal, false]])('whoever has paid the totem has still paid it: %i', (deal, paid) => {
  const seats = people(5);
  seats[2].wants = 'traitor';
  const game = new Game(seats, 3);
  Object.assign(game.world, { phase: 'play', killerWait: 0, time: 100 });
  game.world.players[2].deal = deal;
  const back = guessGame(copy(game.world), makeRng(1));
  for (const p of back.world.players) if (p.role === 'survivor') p.status = 'ghost';
  run(back, 0.1);
  expect(back.world.phase).toBe('over');
  expect(back.world.players[2].paid).toBe(paid);
  for (const g of [game, back]) g.physics.free();
});
