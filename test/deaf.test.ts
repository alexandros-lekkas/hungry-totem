/** The line breaks for the host only. The friend's browser still thinks that all is well, and hears nothing more. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { physicsReady } from '../src/sim/physics';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';

beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'queueMicrotask'] })));
afterEach(() => void vi.useRealTimers());

function room() {
  const net = new FakeNet({ delay: 30 });
  const ann = new Browser(net, 'DEAFS', true, 'Ann');
  const ben = new Browser(net, 'DEAFS', false, 'Ben');
  run([ann, ben], 1);
  ann.lobby.start(5);
  run([ann, ben], 3);
  expect(ben.guest.silence).toBeLessThan(0.5);
  return { net, ann, ben, all: [ann, ben], seat: ben.session!.me };
}

it('the friend is back within twenty seconds', () => {
  const { net, ann, ben, all, seat } = room();
  // It does not mend by itself.
  net.flap('DEAFS', 'Ann', 'Ben', 1e6);
  run(all, 4);
  expect(ben.lobby.awaited).toBe('Ann');
  run(all, 16);
  expect(ben.reason).toBe('');
  expect(ben.guest?.silence).toBeLessThan(0.5);
  expect(ben.lobby.awaited).toBe('');
  expect(ben.session!.me).toBe(seat);
  expect(ann.host.game.world.players[seat].bot).toBe(false);
  all.forEach((b) => b.lobby.close());
});

it('a host whose page stood still for nine seconds: everybody goes on at once, on the same line', () => {
  const { ann, ben, all, seat } = room();
  ann.asleep = true;
  run(all, 9);
  ann.asleep = false;
  run(all, 0.5);
  expect(ben.waits).toBe(0);
  expect(ben.guest?.silence).toBeLessThan(0.5);
  expect(ben.session!.me).toBe(seat);
  expect(ann.host.game.world.players[seat].bot).toBe(false);
  all.forEach((b) => b.lobby.close());
});

it('on the first night nobody is sent away while the way back takes long', () => {
  const { net, ann, ben, all, seat } = room();
  net.stale = 30000;
  net.flap('DEAFS', 'Ann', 'Ben', 1e6);
  run(all, 38);
  expect(ben.reason).toBe('');
  expect(ben.guest?.silence).toBeLessThan(0.5);
  expect(ben.session!.me).toBe(seat);
  expect(ann.host.game.world.players[seat].bot).toBe(false);
  all.forEach((b) => b.lobby.close());
});

it('in a lesson of an older page, with the host gone for good, it does end', () => {
  const { net, ann, ben, all } = room();
  Object.assign(ann.host.game.world, { lesson: { step: 'walk', n: 0, done: [] } });
  run(all, 1);
  net.kill('DEAFS', 'Ann');
  run([ben], 45);
  expect(ben.reason).toMatch('The host left');
});
