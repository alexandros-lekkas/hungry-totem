/** Between the host's Start and the first picture a guest is told what is so: they are in this match, not the next one. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Lobby } from '../src/net/lobby';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';

const CODE = 'ABCDE';
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => void vi.useRealTimers());

/** A guest who writes down what they were told: r, room; c, called into the match; n, the next one. */
function guest(net: FakeNet, name: string) {
  const seen = { told: '', started: 0 };
  const lobby = new Lobby(CODE, false, { name, look: 1 }, {
    members: (_, playing, called) => void (seen.told += called ? 'c' : playing ? 'n' : 'r'),
    start: () => void seen.started++, closed() {},
  }, net.join(name), `key-${name}`);
  return { seen, lobby };
}

it('a guest in the room is called into every match, and never told to wait for the next', () => {
  const net = new FakeNet();
  const host = new Browser(net, CODE, true, 'Ann');
  const { seen, lobby } = guest(net, 'Bob');
  run([host], 3);
  for (let round = 1; round <= 3; round++) {
    expect(seen.told).toMatch(/r$/);
    host.lobby.start(5);
    run([host], 2);
    expect(seen.started).toBe(round);
    expect(seen.told).toMatch(/c$/);
    host.host.game.world.phase = 'over';
    run([host], 1);
    host.lobby.finish();
    run([host], 1);
  }
  expect(seen.told).not.toContain('n');
  lobby.close();
  host.lobby.close();
});

it('whoever comes while the others look at the results does wait for the next', () => {
  const net = new FakeNet();
  const host = new Browser(net, CODE, true, 'Ann');
  run([host], 1);
  host.lobby.start(5);
  run([host], 1);
  host.host.game.world.phase = 'over';
  run([host], 1);
  const { seen, lobby } = guest(net, 'Bob');
  run([host], 3);
  expect(seen).toEqual({ told: expect.stringMatching(/^n+$/), started: 0 });
  lobby.close();
  host.lobby.close();
});
