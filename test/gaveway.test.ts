/** Whoever hosted and was away for long comes back, and by now the friends play another match without them. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { physicsReady } from '../src/sim/physics';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';

beforeAll(() => physicsReady);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] });
  sameLuck();
});
afterEach(() => void (vi.useRealTimers(), vi.restoreAllMocks()));

/** Ann wakes, looks who hosts, and hears of a match of Cleo's in which `seat` is hers. */
function back(seat: number) {
  const net = new FakeNet();
  const [ann, ben] = [new Browser(net, 'AWAY', true, 'Ann'), new Browser(net, 'AWAY', false, 'Ben')];
  run([ann, ben], 1);
  ann.lobby.start(3);
  run([ann, ben], 1);
  const { session } = ann;
  ann.lobby.wake();
  expect(ann.lobby.hosting).toBe(false);
  expect(ann.session).toBe(session);
  const members = ['Cleo', 'Ann'].map((name) => ({ name, look: 1 }));
  Reflect.get(ann.lobby, 'fromHost').call(ann.lobby, 'Cleo', { t: 'lobby', members, playing: true, who: [['', 0], ['Ann', seat]], you: 1, away: [], term: 1 });
  return { ann, close: () => [ann, ben].forEach((b) => b.lobby.close()) };
}

it('with no body free they go to the waiting room, not on standing in a match that nobody runs', () => {
  const { ann, close } = back(-1);
  expect([ann.waits, ann.session]).toEqual([1, undefined]);
  close();
});
it('with their own body kept they go straight on in it', () => {
  const { ann, close } = back(0);
  expect(ann.waits).toBe(0);
  expect(ann.session).toBeDefined();
  close();
});
