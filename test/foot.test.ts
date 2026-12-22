/** Every island can be finished on foot: from where you start to every part, and with it to the boat. */
import { beforeAll, expect, it } from 'vitest';
import { Game, REACH, TICK, idleInput } from '../src/sim/game';
import { CAMP, HELM, dist } from '../src/sim/island';
import { movePlayer } from '../src/sim/move';
import { clearWalk, findPath } from '../src/sim/path';
import { physicsReady } from '../src/sim/physics';
import { LONG, moveTo, people } from './play';

beforeAll(() => physicsReady);

/** Two for every size of group. */
const MAPS = LONG ? 140 : 14;

it('there is a way to everything that is needed', () => {
  for (let map = 0; map < MAPS; map++) {
    const game = new Game(people(2 + (map % 7)), map + 50, map);
    const { players, items } = game.world;
    for (const i of items.filter((o) => ['fuel can', 'battery', 'propeller', 'totem'].includes(o.kind))) {
      const end = findPath(HELM, i).at(-1);
      expect(end && dist(end, i), `map ${map}, ${players.length} players: ${i.kind} at ${i.x.toFixed()}, ${i.z.toFixed()}`).toBeLessThan(REACH);
    }
    for (const p of players) expect(findPath(p, HELM).length, `map ${map}, ${players.length} players: start of ${p.name}`).toBeGreaterThan(0);
    game.physics.free();
  }
});

it('and legs can walk it, from the campfire to the boat', () => {
  for (let map = 0; map < (LONG ? 40 : 6); map++) {
    const game = new Game(people(5), 1, map);
    const p = game.world.players[1];
    moveTo(p, CAMP.x + 3, CAMP.z);
    const path = findPath(p, HELM);
    let [t, slow] = [0, 0];
    for (; t < 150 && dist(p, HELM) > 2; t += TICK) {
      while (path.length > 1 && (dist(p, path[0]) < 0.35 || (dist(p, path[0]) < 2 && clearWalk(p, path[1])))) path.shift();
      const a = Math.atan2(path[0].x - p.x, path[0].z - p.z);
      slow = p.speed < 1 ? slow + TICK : 0;
      // Anybody would try a jump.
      movePlayer(p, { ...idleInput(a), mx: Math.sin(a), mz: Math.cos(a), sprint: true, jump: slow > 0.5 && slow % 0.6 < 0.1 }, TICK, false, false);
    }
    expect(dist(p, HELM), `map ${map}, stuck at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBeLessThan(2.1);
    game.physics.free();
  }
});
