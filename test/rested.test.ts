/** Nobody is told how tired a friend is, and the screen of whoever hosts shows no more than any other. */
import { expect, it } from 'vitest';
import { HostSession } from '../src/net/session';
import { Game } from '../src/sim/game';
import { people } from './play';

it('no screen shows how tired somebody else is: whoever has just signed never is', () => {
  const game = new Game(people(5), 3, 7);
  Object.assign(game.world, { phase: 'play' });
  const host = new HostSession(game, new Map(), 2, 0, () => undefined);
  const shown = (stamina: number, tired: boolean) => {
    for (const p of game.world.players) Object.assign(p, { stamina, tired });
    host.frame(1);
    return host.world.players.map((p) => [p.stamina, p.tired]);
  };
  const [spent, fresh] = [shown(3, true), shown(100, false)];
  expect(spent[2]).toEqual([3, true]);
  expect(spent.filter((_, i) => i !== 2)).toEqual(fresh.filter((_, i) => i !== 2));
  host.end();
});
