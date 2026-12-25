/** A fallen friend can be carried, and somebody new is told so exactly when the key would do it, on a phone as well. */
import { beforeAll, expect, it } from 'vitest';
import { carryOffer, mainOffer } from '../src/sim/offer';
import { physicsReady } from '../src/sim/physics';
import { meadow, moveTo, started, tap } from './play';

beforeAll(() => physicsReady);

function fallen(far: number) {
  const game = started();
  const { world } = game;
  const [a, b] = world.players.filter((p) => p.role === 'survivor');
  const at = meadow();
  moveTo(a, at.x, at.z);
  for (const p of world.players) if (p !== a && p !== b) moveTo(p, a.x + 60, a.z);
  Object.assign(a, { carry: -1, grip: -1 });
  a.aim = a.yaw = 0;
  moveTo(b, a.x, a.z + far);
  Object.assign(b, { status: 'down', bleed: 40, hp: 0, limp: 0 });
  world.props.forEach((o) => { if (Math.hypot(o.x - a.x, o.z - a.z) < 6) o.x += 40; });
  return { game, world, a, b };
}

it('offers it beside "Hold to help", and the key then lifts that friend', () => {
  const { game, world, a, b } = fallen(1.2);
  expect(mainOffer(world, a)).toMatchObject({ key: 'E', does: 'heart' });
  expect(carryOffer(world, a)).toMatchObject({ key: 'grab', on: { kind: 'person', id: b.id }, text: 'Carry' });
  tap(game, a.id, { grab: true });
  expect([a.grip >= 0, b.heldBy]).toEqual([true, a.id]);
  expect(carryOffer(world, a)).toBe(undefined);
});
it('says nothing where the key would do nothing', () => {
  const { world, a, b } = fallen(1.2);
  a.carry = 0;
  expect(carryOffer(world, a)).toBe(undefined);
  a.carry = -1;
  a.aim = Math.PI;
  expect(carryOffer(world, a)).toBe(undefined);
  a.aim = 0;
  b.heldBy = 9;
  expect(carryOffer(world, a)).toBe(undefined);
  Object.assign(b, { heldBy: -1, status: 'up' });
  expect(carryOffer(world, a)).toBe(undefined);
  Object.assign(b, { status: 'down' });
  a.role = 'killer';
  expect(carryOffer(world, a)).toBe(undefined);
});
