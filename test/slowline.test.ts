/** A host who is there but slow, or loses lines, is not gone. When enough friends go on without them there are two matches for a while: in the end one, and nobody hears more than their own role. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { HostSession } from '../src/net/session';
import { physicsReady } from '../src/sim/physics';
import { sameLuck } from './play';
import { flow, match, type Tab } from './slowline';

vi.mock('../src/net/heir', async (heir) => (await import('./sealing')).watched(heir));
beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
let open: Tab[] = [];
afterEach(() => { for (const b of open.splice(0)) b.lobby.close('', true); vi.useRealTimers(); });

const room = async () => { const m = await match(4); open = m.all; return m; };
/** One runs it, the others are with that one, and everybody has the body and role they began with. */
const whole = (all: Tab[]) => {
  expect(all.filter((b) => b.runs)).toHaveLength(1);
  expect(all.find((b) => b.runs)!.inside.guests.size).toBe(all.length - 1);
  for (const b of all) expect(new Set(b.seen.map((s) => s.replace(/^\w+ /, ''))).size).toBe(1);
};

it('stops for eight seconds again and again: still the host', async () => {
  const { net, host, all } = await room();
  for (let i = 0; i < 2; i++) { net.stall.set('Host', performance.now() + 8000); await flow(all, 10); }
  whole(all);
  expect(host.runs).toBe(true);
});

it('loses two of four lines: still the host, and nobody else runs it meanwhile', async () => {
  const { net, host, all, g } = await room();
  for (const b of g.slice(0, 2)) net.lose('Host', b.name, 18);
  let two = false;
  await flow(all, 21, () => { two ||= g.some((b) => b.runs); });
  expect(two).toBe(false);
  whole(all);
  expect(host.runs).toBe(true);
});

it('loses three: a friend goes on after 14 s, and once the lines are back there is one match', async () => {
  const { net, host, all, g } = await room();
  for (const b of g.slice(0, 3)) net.lose('Host', b.name, 20);
  await flow(all, 18);
  expect(all.filter((b) => b.runs)).toHaveLength(2);
  await flow(all, 9);
  whole(all);
  expect(host.runs).toBe(false);
});

it('and when it ended for the old host meanwhile, who saw the results is not put back into the match', async () => {
  const { net, host, all, g } = await room();
  for (const b of g.slice(0, 3)) net.lose('Host', b.name, 20);
  await flow(all, 18);
  (host.session as HostSession).game.world.phase = 'over';
  const stayed = g[3];
  let read = false;
  const { frame } = stayed.session!;
  stayed.session!.frame = function (...a) { frame.apply(this, a); read ||= this.world.phase === 'over'; };
  await flow(all, 1);
  expect(read).toBe(true);
  await flow(all, 9);
  const next = all.find((b) => b.runs)!;
  expect(next.inside.guests.size).toBe(4);
  for (const b of [host, stayed]) {
    expect(b.seen).toHaveLength(1);
    expect(b.session!.world.phase).toBe('over');
  }
  // They are in the next one.
  next.lobby.start(5);
  await flow(all, 2);
  for (const b of [host, stayed]) expect([b.seen.length, b.session!.world.phase]).not.toEqual([1, 'over']);
});

it('and when it ended for as many as still play, it ends for all, and nobody waits', async () => {
  const { net, host, all, g } = await room();
  for (const b of g.slice(0, 3)) net.lose('Host', b.name, 20);
  await flow(all, 18);
  (host.session as HostSession).game.world.phase = 'over';
  const next = g.find((b) => b.runs)!;
  // One of the three who play goes home, so there are two and two.
  const home = g.slice(0, 3).find((b) => b !== next)!;
  await home.lobby.handOver();
  home.lobby.close('', true);
  const here = all.filter((b) => b !== home);
  await flow(here, 14);
  expect(here.map((b) => b.session!.world.phase)).toEqual(['over', 'over', 'over', 'over']);
  expect(next.inside.guests.size).toBe(3);
});

it('a friend who only says so ends nothing: neither in a match nobody took over, nor alone against more', async () => {
  const { host, all, g } = await room();
  const { match } = host.session as HostSession;
  for (const b of g) (b.lobby as unknown as { tell(to: string, m: object): void; }).tell(b.inside.hostPeer, { t: 'seen', match });
  await flow(all, 5);
  expect(host.runs).toBe(true);
});
