/** Saves a match in the middle of something and plays both on with the same keys and the same luck: they must stay the same, tick by tick. */
import { expect } from 'vitest';
import { TICK, idleInput, type Game, type Input } from '../src/sim/game';
import { makeRng, setMovable } from '../src/sim/island';
import { Physics } from '../src/sim/physics';
import { loadGame, saveGame } from '../src/sim/save';
import { looseSolids } from '../src/sim/twists';

/** Returns every sound that was heard after it. */
export function goesOn(game: Game, keys: (id: number) => Partial<Input>, seconds: number): string[] {
  const saved = JSON.parse(JSON.stringify(saveGame(game)));
  const { props, items, players } = game.world;
  game.physics.free();
  const physics = new Physics(props, items, players);
  physics.put(props, items, saved.bodies);
  (game as { physics: Physics }).physics = physics;
  const heard: string[] = [];
  const play = (g: Game): string[] => {
    setMovable(looseSolids(g.world));
    Object.assign(g, { rng: makeRng(5), turns: makeRng(6) });
    (g as unknown as { story: { rng: () => number } }).story.rng = makeRng(7);
    g.events.length = heard.length = 0;
    const said: string[] = [];
    for (let t = 0; t < seconds; t += TICK) {
      for (const p of g.world.players) g.drive(p, { ...idleInput(p.aim), here: true, ...keys(p.id) });
      g.step();
      for (const e of g.events) if (e.type === 'sound') heard.push(e.name);
      said.push(JSON.stringify([g.world.players, g.world.items, g.events.splice(0)]));
    }
    return said;
  };
  const mine = play(game);
  const his = play(loadGame(saved));
  const at = his.findIndex((s, i) => s !== mine[i]);
  if (at >= 0) expect(JSON.parse(his[at]), `${at + 1} ticks later`).toEqual(JSON.parse(mine[at]));
  return heard;
}
