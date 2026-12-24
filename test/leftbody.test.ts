/** Whose body a friend gets who comes into a match without a computer friend. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { Lobby } from '../src/net/lobby';
import { HostSession } from '../src/net/session';
import { physicsReady } from '../src/sim/physics';
import { Browser, FakeNet, run } from './fakenet';
import { playUntil, sameLuck } from './play';

beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => void vi.useRealTimers());

const CODE = 'ABCDE';
let all: Browser[] = [];
afterEach(() => { for (const b of all.splice(0)) b.lobby.close('', true); });
/** So many people in a match of eight, and none of the guests is hurt. `killer`: one of them has to be it. */
function match(people = 8, killer = false) {
  const net = new FakeNet();
  const host = new Browser(net, CODE, true, 'A');
  const guests = Array.from('BCDEFGH'.slice(0, people - 1), (n) => new Browser(net, CODE, false, n));
  all = [host, ...guests];
  run(all, 0.5);
  const next = () => { host.lobby.start(8); run(all, 0.5); };
  next();
  if (killer) playUntil(() => guests.some((g) => g.session!.me === host.host.game.killer!.id), next, 20);
  const role = (b: Browser) => host.host.game.world.players[b.session!.me].role;
  return { net, host, guests, role };
}
const come = (net: FakeNet, name: string) => { const b = new Browser(net, CODE, false, name); all.push(b); run(all, 0.5); return b; };
async function leave(b: Browser) {
  all.splice(all.indexOf(b), 1);
  if (!(await b.lobby.handOver())) b.lobby.close('', true);
  run(all, 0.5);
}

for (const killer of [false, true]) it(`that of ${killer ? 'a killer' : 'a survivor'} who pressed Leave, and only the friend hears what it is`, async () => {
  const { net, host, guests, role } = match(8, killer);
  const leaver = guests.find((g) => (role(g) === 'killer') === killer)!;
  const { me } = leaver.session!;
  const others = guests.filter((g) => g !== leaver);
  const known = () => others.map((g) => g.session!.world.players.map((p) => p.role));
  const before = known();
  await leave(leaver);
  net.keep = true;
  const friend = come(net, 'Friend');
  expect(friend.session?.me).toBe(me);
  expect(friend.session!.world.players[me].role).toBe(host.host.game.world.players[me].role);
  expect(known()).toEqual(before);
  // Nothing says where the body came from.
  for (const { to, message } of net.log) if (to !== 'Friend' && to !== 'A' && !(message instanceof Uint8Array)) expect(JSON.stringify(message)).not.toMatch(/key-|"left"/);
  expect(host.host.game.world.players[me].name).toBe('Friend');
  // Whoever left is somebody new now: with another body free that one, and otherwise none.
  const second = others.find((g) => role(g) !== 'killer')!;
  const seat = second.session!.me;
  await leave(second);
  expect(come(net, leaver.name).session?.me).toBe(seat);
});

it('that of a computer friend, as long as there is one, and the other waits', async () => {
  const { net, guests, host } = match(7);
  const { me } = guests[1].session!;
  const bot = host.host.game.world.players.find((p) => p.bot)!;
  // A computer may be the killer, and that one is nobody's.
  if (bot.role === 'killer') throw new Error('other luck, please');
  await leave(guests[1]);
  expect(come(net, 'Friend').session?.me).toBe(bot.id);
  expect(come(net, 'C').session?.me).toBe(me);
});

it('never that of somebody whose page only went', async () => {
  const { net, host, guests } = match();
  const { me } = guests[1].session!;
  guests[1].lobby.close('', true);
  all.splice(all.indexOf(guests[1]), 1);
  run(all, 0.5);
  vi.advanceTimersByTime(61000);
  const friend = come(net, 'Friend');
  expect(host.members).toHaveLength(8);
  expect(friend.session).toBeUndefined();
  await leave(guests[2]);
  expect(come(net, 'C').session?.me).toBe(me);
});

it('and whoever comes again and again under other names sees only one', async () => {
  const { net, guests } = match(8, true);
  for (const g of guests.slice(0, 4)) await leave(g);
  for (const kind of ['leaves', 'goes']) {
    const seen = new Set<number | undefined>();
    for (let i = 0; i < 5; i++) {
      const spy = come(net, `${kind}${i}`);
      seen.add(spy.session?.me);
      if (kind === 'leaves') await leave(spy);
      else { spy.lobby.close('', true); all.splice(all.indexOf(spy), 1); run(all, 0.5); }
    }
    seen.delete(undefined);
    expect(seen.size).toBe(1);
  }
});

it('the next host knows it too, also of the one before', async () => {
  const { net, host, guests } = match();
  await leave(guests[1]);
  const { me } = guests[1].session!;
  const pack = JSON.parse(host.lobby.pack()!);
  expect(pack.left).toEqual(['key-C']);
  for (const b of all.splice(0)) b.lobby.close('', true);
  const next = new Browser(net, CODE, true, 'none', 'B9', 'key-B');
  next.lobby.close('', true);
  next.lobby = new Lobby(CODE, true, { name: 'B', look: 1 }, { members: () => undefined, start: (s) => { next.session = s; }, closed: () => undefined }, net.join('B10'), 'key-B', JSON.stringify(pack));
  all = [next];
  await Promise.resolve();
  expect(next.session).toBeInstanceOf(HostSession);
  // The room is full only of those who are awaited: one place is free, and it is the one of C.
  run(all, 8);
  expect(come(net, 'Friend').session?.me).toBe(me);
});
