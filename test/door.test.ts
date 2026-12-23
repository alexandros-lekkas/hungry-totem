/** The host sends somebody away, and they stay away. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { physicsReady } from '../src/sim/physics';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';

beforeAll(() => physicsReady);
beforeEach(() => { vi.useFakeTimers(); sameLuck(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('somebody the host sends away is gone, also under a new name, and friends still come back', () => {
  const net = new FakeNet();
  const join = (name: string, id = name, key = `key-${name}`) => new Browser(net, 'ABCDE', false, name, id, key);
  const host = new Browser(net, 'ABCDE', true, 'Host');
  const [ann, bad] = [join('Ann'), join('Bad')];
  run([host, ann, bad], 1);
  host.lobby.start(5);
  run([host, ann, bad], 1);
  const seat = bad.session!.me;
  ann.lobby.remove(2);
  expect(host.members.map((m) => m.name)).toEqual(['Host', 'Ann', 'Bad']);

  host.lobby.remove(2);
  run([host, ann, bad], 1);
  expect(bad.reason).toMatch(/full/);
  expect(host.members.map((m) => m.name)).toEqual(['Host', 'Ann']);
  expect(ann.lobby.who.map((w) => w.name)).toEqual(['Host', 'Ann']);
  // A computer player goes on in their body.
  expect(host.host.game.world.players[seat].bot).toBe(true);

  const [same, other] = [join('Bad', 'bad2', 'key-Bad'), join('Nice', 'bad3', 'key-new')];
  ann.lobby.close();
  const back = join('Ann', 'ann2', 'key-Ann');
  run([host, same, other, back], 2);
  expect([same.reason, other.reason].every((r) => /full/.test(r))).toBe(true);
  expect(host.members.map((m) => m.name)).toEqual(['Host', 'Ann']);
  expect(back.session?.me).toBe(1);

  host.lobby.shut = false;
  const friend = join('Zoe');
  run([host, back, friend], 1);
  expect(host.members.map((m) => m.name)).toEqual(['Host', 'Ann', 'Zoe']);
  host.lobby.close();
});
