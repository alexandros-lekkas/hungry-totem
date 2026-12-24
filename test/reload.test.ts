import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { Lobby, type Member } from '../src/net/lobby';
import { HostSession, type Session } from '../src/net/session';
import { physicsReady } from '../src/sim/physics';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';

beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it('a host who reloads in the waiting room does not send everybody through the first night again', () => {
  const tab = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => tab.get(k) ?? null, setItem: (k: string, v: string) => void tab.set(k, v) });
  const net = new FakeNet();
  const host = new Browser(net, 'NIGHT', true, 'Host');
  const friend = new Browser(net, 'NIGHT', false, 'Friend');
  run([host, friend], 1);
  host.lobby.start(5, true);
  expect(!!(host.session as HostSession).night).toBe(true);
  (host.session as HostSession).night!.skip();
  run([host, friend], 0.5);
  expect(!!(host.session as HostSession).night).toBe(false);
  host.lobby.finish();
  host.lobby.close('', true);
  const again = new Browser(net, 'NIGHT', true, 'Host', 'Host2');
  run([again, friend], 12);
  again.lobby.start(5, true);
  expect(!!(again.session as HostSession).night).toBe(false);
  again.lobby.close();
  friend.lobby.close();
});

/** What the page knows when it opens: no match seen to its end yet. */
const beginner = { fresh: 1, quiet: 2 };
type Inside = { self: Member; guests: Map<string, { key: string; member: Member }>; tonight: string };
const inside = (b: Browser) => b.lobby as unknown as Inside;
/** The same person in a new page. `pack`: what the tab has kept, for whoever hosts. */
function opened(net: FakeNet, name: string, hosting: boolean, page: number, pack?: string): Browser {
  const b = new Browser(net, 'NIGHT', hosting, name, `${name}${page}`);
  if (pack === undefined) { Object.assign(inside(b).self, beginner); return b; }
  b.lobby.close('', true);
  const on = { members: () => undefined, start: (s: Session) => { b.session = s; b.starts++; }, closed: (why: string) => { b.reason = why; } };
  b.lobby = new Lobby('NIGHT', hosting, { name, look: 1, ...beginner }, on, net.join(`${name}${page}b`), `key-${name}`, pack);
  return b;
}
const left = (b: Browser) => [inside(b).self.fresh ?? 0, inside(b).self.quiet ?? 0];

it('a host who reloads in the very first match has had it: the second one is a special night', async () => {
  const net = new FakeNet();
  const host = opened(net, 'Host', true, 1), friend = opened(net, 'Friend', false, 1);
  run([host, friend], 1);
  host.lobby.start(5);
  run([host, friend], 1);
  expect([left(host), left(friend)]).toEqual([[0, 1], [0, 1]]);
  const pack = host.lobby.pack()!;
  host.lobby.close('', true);
  const again = opened(net, 'Host', true, 2, pack);
  // The match goes on a moment after the page has opened.
  await Promise.resolve();
  run([again, friend], 15);
  expect(again.session).toBeInstanceOf(HostSession);
  expect(left(again)).toEqual([0, 1]);
  expect([...inside(again).guests.values()].map((g) => [g.member.fresh ?? 0, g.member.quiet ?? 0])).toEqual([[0, 1]]);
  expect(inside(again).tonight).not.toBe('plain');
  again.lobby.close();
  friend.lobby.close();
});

it('and so has a friend who reloads in it', () => {
  const net = new FakeNet();
  const host = opened(net, 'Host', true, 1), friend = opened(net, 'Friend', false, 1);
  run([host, friend], 1);
  host.lobby.start(5);
  run([host, friend], 1);
  friend.lobby.close('', true);
  const again = opened(net, 'Friend', false, 2);
  run([host, again], 3);
  expect(again.starts).toBe(1);
  expect(left(again)).toEqual([0, 1]);
  expect([...inside(host).guests.values()].map((g) => [g.member.fresh ?? 0, g.member.quiet ?? 0])).toEqual([[0, 1]]);
  expect(inside(host).tonight).not.toBe('plain');
  host.lobby.close();
  again.lobby.close();
});

it('counts a match once for whoever takes it over', () => {
  const net = new FakeNet();
  const host = opened(net, 'Host', true, 1), friend = opened(net, 'Friend', false, 1);
  run([host, friend], 1);
  host.lobby.start(5);
  run([host, friend], 1);
  const pack = host.lobby.pack()!;
  host.lobby.close('', true);
  (friend.lobby as unknown as { become(pack: string, more: number): void }).become(pack, 1);
  run([friend], 9);
  expect(friend.session).toBeInstanceOf(HostSession);
  expect(left(friend)).toEqual([0, 1]);
  friend.lobby.close();
});

it('and when both have reloaded, or another friend runs it by then, it is still counted', async () => {
  for (const how of ['reloads', 'is gone']) {
    const net = new FakeNet();
    const host = opened(net, 'Host', true, 1), friend = opened(net, 'Friend', false, 1), third = opened(net, 'Third', false, 1);
    run([host, friend, third], 1);
    host.lobby.start(5);
    run([host, friend, third], 1);
    const pack = host.lobby.pack()!;
    host.lobby.close('', true);
    let runs = friend;
    if (how === 'reloads') { runs = opened(net, 'Host', true, 2, pack); await Promise.resolve(); } else (friend.lobby as unknown as { become(pack: string, more: number): void }).become(pack, 1);
    const others = how === 'reloads' ? [friend, third] : [third];
    run([runs, ...others], 15);
    third.lobby.close('', true);
    const again = opened(net, 'Third', false, 2);
    const all = [runs, ...others.filter((b) => b !== third), again];
    run(all, 5);
    expect(runs.session, how).toBeInstanceOf(HostSession);
    expect([...inside(runs).guests.values()].map((g) => g.member.fresh ?? 0), how).toEqual(others.map(() => 0));
    expect(inside(runs).tonight, how).not.toBe('plain');
    all.forEach((b) => b.lobby.close());
  }
});
