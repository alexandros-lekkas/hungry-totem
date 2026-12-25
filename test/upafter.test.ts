import { expect, it } from 'vitest';
import { Bots } from '../src/sim/bots';
import { TICK, idleInput } from '../src/sim/game';
import { SOLIDS, indexSolids, landHeight } from '../src/sim/island';
import { meadow, started } from './play';

it('the computer killer glares at whoever stands on a wall, and then comes up', () => {
  const game = started(3), w = game.world, at = meadow(), g = landHeight(at.x, at.z);
  SOLIDS.push({ x: at.x, z: at.z, y0: g - 1, y1: g + 2.6, r: 0, hx: 1.5, hz: 0.4, sin: 0, cos: 1, bounce: 0 });
  indexSolids();
  const [k, p, far] = w.players;
  Object.assign(p, { ...at, y: g + 2.6, grounded: true });
  Object.assign(k, { x: at.x, z: at.z - 2, y: landHeight(at.x, at.z - 2), yaw: 0, aim: 0 });
  far.status = 'ghost';
  const bots = new Bots(game, 1);
  let caught = -1;
  for (let t = 0; t < 30 / TICK && caught < 0; t++) {
    for (const q of w.players) game.drive(q, q === k ? bots.think(q) : idleInput(q.aim));
    game.step();
    if (p.stun > 0 || p.status !== 'up' || p.heldBy >= 0) caught = t * TICK;
  }
  expect(caught).toBeGreaterThan(0);
});
