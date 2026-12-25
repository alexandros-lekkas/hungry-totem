import { expect, test } from 'vitest';
import { Game, REACH, TICK, idleInput, movePlayer } from '../src/sim/game';
import { DECOR, SOLIDS, buildIsland, dist, landHeight, sizeFor } from '../src/sim/island';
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

test('what lies on a boulder with a barrel beside it comes down: that way up is one hardly anybody finds', async () => {
  await physicsReady;
  // Storm 46: a battery thrown onto it stayed there. The boulder is a jump and a step above the barrel, and as far from it as one can hop.
  const pairs = () => SOLIDS.filter((o) => o.r > 1.5 && o.r < 4 && !o.bounce && o.y1 + 0.55 - landHeight(o.x, o.z) > 3).flatMap((o) => DECOR.filter((b) => b.kind === 'barrel').map((b) => ({ o, b, top: b.y + 1.15 })))
    .filter(({ o, b, top }) => o.y1 - top > 1.4 && o.y1 - top < 1.75 && dist(o, b) - o.r < 1.8);
  let map = 8;
  while (buildIsland(map, sizeFor(4)), !pairs().length) if (++map > 68) throw new Error('no boulder with a barrel');
  const { o, b, top } = pairs()[0];
  const at = { x: o.x, y: o.y1 + 0.55, z: o.z };
  expect(at.y - landHeight(at.x, at.z)).toBeGreaterThan(3);
  expect(stranded(at, REACH)).toBe(true);
  // On top of the barrel anybody can take it.
  expect(stranded({ x: b.x, y: top + 0.17, z: b.z }, REACH)).toBe(false);
});
