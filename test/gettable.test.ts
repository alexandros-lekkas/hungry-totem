import { expect, test } from 'vitest';
import { Game, REACH, TICK, idleInput, movePlayer } from '../src/sim/game';
import { landHeight } from '../src/sim/island';
import { reach } from '../src/sim/move';
import { physicsReady } from '../src/sim/physics';
import { stranded } from '../src/sim/stranded';
import { gettable } from './storm';

test('what lies on the rope bridge can be got, though those who stand below it in the gorge cannot', async () => {
  await physicsReady;
  // Storm 39: a totem figure thrown onto the planks, 7 m over the water.
  const seats = Array.from({ length: 5 }, (_, i) => ({ name: `P${i}`, bot: false, look: i }));
  const game = new Game(seats, 39, 1039);
  const at = { x: -61.2, y: 8.7, z: 1.2 };
  expect(at.y - landHeight(at.x, at.z)).toBeGreaterThan(6);
  // Somebody walks there from the end of the bridge, without a jump.
  const p = { ...game.world.players[0], x: -64.5, z: -8, y: landHeight(-64.5, -8), role: 'survivor' as const, status: 'up' as const };
  let near = 99;
  for (let t = 0; t < 400; t++) {
    const a = Math.atan2(at.x - p.x, at.z - p.z);
    movePlayer(p, { ...idleInput(a), mx: Math.sin(a), mz: Math.cos(a) }, TICK, false, false);
    near = Math.min(near, reach(p, at));
  }
  expect(near).toBeLessThan(REACH);
  expect(stranded(at, REACH)).toBe(false);
  expect(gettable(game.world.players[0], at)).toBe(true);
});
