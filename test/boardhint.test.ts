/** The key signs for a newcomer lie in the middle at the bottom, and so over the photos under the map: they wait while somebody looks there. */
import { beforeAll, expect, it } from 'vitest';
import { Game } from '../src/sim/game';
import { LOCKS, withLock } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { BOARD, fromHouse } from '../src/sim/vaulthouse';
import { atWorks, worksAt } from '../src/sim/vaults';
import { madeUpPage } from './page';
import { people } from './play';

const box = madeUpPage();
const { Hud } = await import('../src/hud');
beforeAll(() => physicsReady);

it.each(['["look","move"]', '["look","move","run"]'])('says nothing before the photos, and goes on when you turn away (%s)', (known) => {
  const game = new Game(people(3), 5, withLock(7, 'slides')), { world } = game, p = world.players.find((q) => q.role !== 'killer')!;
  Object.assign(world, { phase: 'play', killerWait: 9999, time: 25 });
  const l = LOCKS[0];
  Object.assign(p, fromHouse(l.works, BOARD.x, BOARD.z + 1.4), { y: l.y, lantern: true });
  const to = worksAt(l), there = Math.atan2(to.x - p.x, to.z - p.z);
  localStorage.setItem('learned', known);
  const hud = new Hud();
  hud.begin(p, 'fisherman', true);
  let t = 1;
  const seen = (seconds: number) => { let n = 0; for (const end = t + seconds; t < end; t += 0.1) { hud.update(world, p.id, t, 0.1, false, true); if (box('hint').innerHTML || hud.teaches) n++; } return n; };
  p.yaw = p.aim = there;
  expect(atWorks(p)).toBe(true);
  expect(seen(30)).toBe(0);
  p.yaw = p.aim = there + Math.PI;
  expect(atWorks(p)).toBe(false);
  expect(seen(15)).toBeGreaterThan(20);
  // One that is up already goes, too, and is not taken for learned.
  p.yaw = p.aim = there;
  seen(0.2);
  expect(seen(5)).toBe(0);
  game.physics.free();
});
