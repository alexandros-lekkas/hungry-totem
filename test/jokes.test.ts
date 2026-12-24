/** The host is gone, and a friend goes on from what they saw (`guessGame`). What the clown had laid is still his. */
import { expect, it } from 'vitest';
import { GONE, Game, ON_GROUND } from '../src/sim/game';
import { makeRng } from '../src/sim/island';
import { guessGame, loadGame, saveGame } from '../src/sim/save';
import { people, run } from './play';

it('the clown still has his jokes when somebody else goes on with the match, and those that lie about are no food', () => {
  const game = new Game(people(4), 3);
  Object.assign(game.world, { phase: 'play', killerWait: 0, killerLook: 'clown' });
  const trick = (g: Game) => {
    g.killer!.trick = 0;
    run(g, 0.5, (id) => ({ feed: id === 0 && g.killer!.trick <= 0 }));
  };
  trick(game);
  trick(game);
  const jokes = game.world.items.filter((i) => i.fake).map((i) => i.id);
  expect(jokes.map((id) => game.world.items[id].holder)).toEqual([ON_GROUND, ON_GROUND]);
  // Nobody is ever told which they are.
  const seen = structuredClone(game.world);
  for (const i of seen.items) i.fake = false;
  const back = guessGame(seen, makeRng(1));
  expect(back.world.items.filter((i) => i.fake).map((i) => i.id)).toEqual(jokes);
  trick(back);
  expect(back.killer!.guise).toBeGreaterThanOrEqual(0);
  expect(back.world.items.filter((i) => i.fake && i.holder === GONE)).toEqual([]);
  for (const g of [game, back]) g.physics.free();
});

it('and that match can be saved and handed on like any other, on the night of the cake too', () => {
  const game = new Game(people(4), 3, 3, undefined, undefined, 'drop');
  const back = guessGame(structuredClone(game.world), makeRng(1));
  loadGame(JSON.parse(JSON.stringify(saveGame(back)))).physics.free();
  for (const g of [game, back]) g.physics.free();
});
