import { expect, test } from 'vitest';
import { GONE, ON_GROUND, TICK, idleInput, type Item, type Player, type World } from '../src/sim/game';
import { landHeight } from '../src/sim/island';
import { farEnd, outlet } from '../src/sim/walkie';
import { LEAK, radioed, shouldSend } from '../src/voice';
import { visibleRole } from '../src/net/wire';
import { meadow, started } from './play';

function pair() {
  const game = started(5, 5);
  const w = game.world;
  const [a, b, c] = w.players.filter((q) => q.role !== 'killer');
  const k = w.players.find((q) => q.role === 'killer')!;
  const m = meadow();
  const put = (p: Player, x: number) => Object.assign(p, { x: m.x + x, z: m.z, y: landHeight(m.x, m.z), hiding: -1, vx: 0, vz: 0 });
  put(a, 0); put(b, 150); put(c, 155); put(k, 400);
  for (const i of w.items) if ((i.kind as string) === 'walkie') i.holder = GONE;
  const [one, two] = w.items.filter((i) => i.kind === 'coconut' && !i.fake).slice(0, 2).map((i) => Object.assign(i, { kind: 'walkie', hot: 0, lost: 0 }) as Item);
  game.gadgets.take(a, one);
  const talk = (down = true) => { w.time += TICK; game.gadgets.drive(a, { ...idleInput(0), gadget: down }, true); };
  return { game, w, a, b, c, k, one, two, put, talk };
}

test('with R held a voice comes out of the other one, and near it for whoever stands there, he too', () => {
  const { game, w, a, b, c, k, two, put, talk } = pair();
  game.gadgets.take(b, two);
  expect(shouldSend(b.id, a.id, w)).toBe(false);
  talk();
  expect(shouldSend(b.id, a.id, w)).toBe(true);
  expect(radioed(b.id, a.id, w).gain).toBe(1);
  expect(radioed(c.id, a.id, w).gain).toBeGreaterThan(0.2);
  expect([shouldSend(k.id, a.id, w), radioed(k.id, a.id, w).gain]).toEqual([false, 0]);
  put(k, 154);
  expect([shouldSend(k.id, a.id, w), radioed(k.id, a.id, w).gain > 0.2]).toEqual([true, true]);
  // One way only: the other has to press as well.
  expect(shouldSend(a.id, b.id, w)).toBe(false);
  talk(false);
  expect([a.using, shouldSend(b.id, a.id, w)]).toEqual([0, false]);
});

test('who somebody is changes nothing', () => {
  const { game, w, a, b, two, talk } = pair();
  game.gadgets.take(b, two);
  talk();
  const all = () => w.players.map((_, i) => [shouldSend(i, a.id, w), radioed(i, a.id, w).gain]);
  const before = all();
  // Swapped among those who carry them, and among the others.
  const roles = w.players.map((p) => p.role);
  w.players.forEach((p, i) => (p.role = roles[(i + 1) % roles.length]));
  expect(all()).toEqual(before);
  a.role = 'traitor';
  expect(visibleRole(a, b, false)).toBe('survivor');
});

test('the dead have no line, and give it up', () => {
  const { game, w, a, b, two, talk } = pair();
  game.gadgets.take(b, two);
  b.status = 'ghost';
  two.holder = GONE;
  talk();
  expect(farEnd(w as World, a.id)).toBeUndefined();
  expect([a.using, outlet(w, a.id)]).toEqual([0, undefined]);
});

test('alone it is bait: the one that lies there calls out loud', () => {
  const { game, a, two, talk } = pair();
  game.putDown(two, { x: a.x + 60, z: a.z, y: landHeight(a.x + 60, a.z) + 0.3 });
  two.holder = ON_GROUND;
  game.events.length = 0;
  for (let t = 0; t < 3; t += TICK) talk();
  const heard = game.events.filter((e) => e.type === 'sound' && e.name === 'squawk') as { x: number }[];
  expect(heard.length).toBeGreaterThan(1);
  expect(Math.abs(heard[0].x - two.x)).toBeLessThan(1);
  expect(LEAK).toBeLessThan(15);
});
