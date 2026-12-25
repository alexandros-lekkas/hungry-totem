/** While the totem has everybody dance, a guest with a key held down stays put on their own screen too, as the host has them. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { isBlocked } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { made } from '../src/sim/twists/chaos';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';

beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => void vi.useRealTimers());

it('a guest who keeps a key down in the dance does not slide off', () => {
  const net = new FakeNet({ delay: 100 });
  const host = new Browser(net, 'ABCDE', true, 'Host'), g = new Browser(net, 'ABCDE', false, 'G1'), all = [host, g];
  run(all, 2);
  host.lobby.rules = { ...host.lobby.rules, night: 'chaos' };
  host.lobby.start(5);
  run(all, 2);
  const { game } = host.host, { world } = game;
  Object.assign(world, { phase: 'play', killerWait: 0, time: 30 });
  for (const p of world.players) p.safe = 1e6;
  run(all, 1);
  const { me } = g.guest, own = world.players[me];
  const { mischief } = (game as any).twists;
  // Asked for until it can be: not while the boar roars, or while he is in the middle of a blow.
  for (let i = 0; i < 200 && !made(world, own); i++) {
    Object.assign(mischief, { trick: 'dance', laughed: world.time - 3.1, loud: world.time - 9, next: 1 });
    run(all, 0.05);
  }
  expect(made(world, own)).toBe(true);
  run(all, 0.3);
  const way = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => ({ mx: Math.sin(k * 0.785), mz: Math.cos(k * 0.785) })).find((d) => [1, 2, 3].every((m) => !isBlocked(own.x + d.mx * m, own.z + d.mz * m)))!;
  g.press = () => way;
  let off = 0;
  for (let i = 0; i < 20; i++) {
    run(all, 0.1);
    const { self } = g.guest as any;
    off = Math.max(off, Math.hypot(self.x - own.x, self.z - own.z));
  }
  expect(made(world, own)).toBe(true);
  expect(off).toBeLessThan(0.1);
  // And afterwards they walk.
  const from = { x: own.x, z: own.z };
  run(all, 2.5);
  expect(Math.hypot(own.x - from.x, own.z - from.z)).toBeGreaterThan(0.5);
});
