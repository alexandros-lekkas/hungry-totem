/** One thumb button beside a hiding place and a crate: it does what you look at. */
import { beforeAll, expect, it } from 'vitest';
import { HIDING_SPOTS } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { mainOffer } from '../src/sim/offer';
import { thumbOffer } from '../src/thumb';
import { moveTo, started } from './play';

beforeAll(() => physicsReady);

it('grabs the crate you look at and hides in the bush you look at', () => {
  const game = started();
  const { world } = game;
  const a = world.players.find((p) => p.role === 'survivor')!;
  const spot = HIDING_SPOTS.find((h) => !world.items.some((i) => Math.hypot(i.x - h.x, i.z - h.z) < 6))!;
  for (const p of world.players) if (p !== a) moveTo(p, spot.x + 60, spot.z);
  Object.assign(a, { carry: -1, grip: -1, food: 0, lantern: true });
  moveTo(a, spot.x + 1.4, spot.z);
  a.y = spot.y;
  Object.assign(world.props[0], { x: a.x + 1.1, y: a.y + 0.4, z: a.z });
  world.props.forEach((o, i) => { if (i && Math.hypot(o.x - a.x, o.z - a.z) < 6) o.x += 40; });

  a.aim = a.yaw = Math.PI / 2;
  expect(mainOffer(world, a)?.does).toBe('hide');
  expect(thumbOffer(world, a)).toMatchObject({ key: 'grab', on: { kind: 'prop', id: 0 } });
  a.aim = a.yaw = -Math.PI / 2;
  expect(thumbOffer(world, a)?.does).toBe('hide');
  // Halfway round nothing else is in front, so the hiding place stays.
  a.aim = a.yaw = 0;
  expect(thumbOffer(world, a)?.does).toBe('hide');
});
