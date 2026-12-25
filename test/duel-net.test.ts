/** The duel between two browsers: start, sides swapped, silence, reloads, leaving, a third friend, and a host who lies. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { Lobby } from '../src/net/lobby';
import { GuestSession, HostSession, type Session } from '../src/net/session';
import { cleanInfo, fits, packInfo } from '../src/net/wire';
import { DUEL_SIZE, hunts } from '../src/sim/duel';
import { LOCKED } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { Browser, FakeNet, run } from './fakenet';
import { sameLuck } from './play';
import { sealed } from './sealing';

vi.mock('../src/net/heir', async (heir) => (await import('./sealing')).watched(heir));

let tab: Map<string, string>;
beforeAll(() => physicsReady);
beforeEach(() => {
  sameLuck();
  tab = new Map();
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => tab.get(k) ?? null, setItem: (k: string, v: string) => void tab.set(k, v) });
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] });
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

type Two = { net: FakeNet; host: Browser; ben: Browser };
const off = new Map<Browser, string[]>();
/** As the page does it: with the duel off one is back in the room. */
function watch(b: Browser): Browser {
  off.set(b, []);
  const { on } = b.lobby as unknown as { on: { off?(who: string): void } };
  on.off = (who) => { off.get(b)!.push(who); b.session = undefined; };
  // A duel that stands still stays on the screen (`away.ts`).
  const waiting = (on as unknown as { waiting(): void }).waiting;
  (on as unknown as { waiting(): void }).waiting = () => { const s = b.session; waiting(); if (b.lobby.awaited) b.session = s; };
  return b;
}
function room(): Two {
  const net = new FakeNet({ delay: 20 });
  const host = watch(new Browser(net, 'DUELS', true, 'Ann')), ben = watch(new Browser(net, 'DUELS', false, 'Ben'));
  run([host, ben], 1);
  return { net, host, ben };
}
function begun(): Two {
  const two = room();
  for (const b of [two.host, two.ben]) b.press = () => ({ here: true });
  two.host.lobby.challenge();
  run([two.host, two.ben], 8);
  return two;
}
const real = (b: Browser) => b.host.game.world;
const role = (b: Browser) => b.session!.world.players[b.session!.me].role;
/** This round ends with him caught. */
const caught = ({ host }: Two) => { real(host).players.find((p) => p.role !== 'killer')!.status = 'ghost'; };
function reopened(net: FakeNet, old: Browser, hosting: boolean, page: string, pack?: string): Browser {
  const b = watch(new Browser(net, 'DUELS', hosting, old.name, `${old.name}${page}`));
  b.press = () => ({ here: true });
  if (pack === undefined) return b;
  b.lobby.close('', true);
  const on = { members: () => undefined, start: (s: Session) => { b.session = s; b.starts++; }, closed: (why: string) => { b.reason = why; }, off: (who: string) => { off.get(b)!.push(who); b.session = undefined; } };
  b.lobby = new Lobby('DUELS', hosting, { name: old.name, look: 1 }, on, net.join(`${old.name}${page}b`), `key-${old.name}`, pack);
  return b;
}
const close = (...all: Browser[]) => all.forEach((b) => b.lobby.close());

it('is for exactly two', () => {
  const { net, host, ben } = room();
  expect([host.lobby.mayDuel, ben.lobby.mayDuel]).toEqual([true, false]);
  const cleo = new Browser(net, 'DUELS', false, 'Cleo');
  run([host, ben, cleo], 1);
  expect(host.lobby.mayDuel).toBe(false);
  host.lobby.challenge();
  expect(host.session).toBeUndefined();
  close(host, ben, cleo);
});

it('begins for both without computers, swaps the sides on the same island, and says who won', () => {
  const two = begun(), { host, ben } = two;
  expect(ben.guest).toBeInstanceOf(GuestSession);
  expect(real(host).players.map((p) => [p.name, p.bot])).toEqual([['Ann', false], ['Ben', false]]);
  expect([real(host).size, ben.session!.world.size]).toEqual([DUEL_SIZE, DUEL_SIZE]);
  expect(real(host).phase).toBe('play');
  const [first, map, part] = [role(host), real(host).map, real(host).items.find((i) => i.kind === 'propeller')!];
  expect(map).toBeLessThan(LOCKED);
  expect(new Set([role(host), role(ben)]).size).toBe(2);
  const at = { x: part.x, z: part.z };
  caught(two);
  run([host, ben], 1);
  expect(ben.session!.world.duel!.runs).toHaveLength(1);
  run([host, ben], 16);
  expect(real(host).duel).toMatchObject({ round: 1, runs: [{ out: 'caught' }] });
  expect(ben.session!.world.duel).toEqual(real(host).duel);
  expect([real(host).map, role(ben), hunts(real(host).duel!) === 0]).toEqual([map, first, role(host) === 'killer']);
  const now = real(host).items.find((i) => i.kind === 'propeller')!;
  expect(Math.hypot(now.x - at.x, now.z - at.z)).toBeGreaterThan(15);
  caught(two);
  run([host, ben], 12);
  expect(host.starts).toBe(2);
  expect(ben.session!.world.duel!.runs).toHaveLength(2);
  expect(ben.session!.world.phase).toBe('over');
  // The next one begins the other way round.
  const { hunter } = real(host).duel!;
  expect(host.lobby.mayDuel).toBe(true);
  host.lobby.challenge();
  run([host, ben], 8);
  expect(real(host).duel).toEqual({ round: 0, hunter: hunter ? 0 : 1, runs: [] });
  expect(ben.session!.world.duel).toEqual(real(host).duel);
  close(host, ben);
});

it('knows in the very moment the second round ends that the duel is over', () => {
  for (const leaves of [false, true]) {
    const two = begun(), { host, ben } = two;
    caught(two);
    run([host, ben], 17);
    expect(real(host).duel).toMatchObject({ round: 1, runs: [{ out: 'caught' }] });
    caught(two);
    // The page asks on the first picture after the end whether it may offer another one.
    let asked: unknown[] | undefined;
    for (let i = 0; i < 400 && !asked; i++) {
      run([host, ben], 0.01);
      if (real(host).phase === 'over') asked = [host.lobby.between, host.lobby.mayDuel];
    }
    expect(asked).toEqual([false, true]);
    // Nor does it take the results away when the other one is gone at once.
    if (leaves) {
      ben.lobby.close();
      run([host], 1);
      expect([off.get(host), host.session?.world.duel?.runs.length]).toEqual([[], 2]);
    }
    close(host, ben);
  }
});

it('keeps the result when the friend leaves on the very last blow', async () => {
  const two = begun(), { host, ben } = two;
  caught(two);
  run([host, ben], 17);
  expect(real(host).duel!.round).toBe(1);
  // The room looks only four times a second: just after it did, so that the goodbye is quicker.
  const room = host.lobby as unknown as { look(): void };
  const looked = vi.spyOn(room, 'look');
  for (let i = 0; i < 60 && !looked.mock.calls.length; i++) run([host, ben], 0.01);
  expect(looked).toHaveBeenCalledTimes(1);
  caught(two);
  run([host, ben], 0.04);
  expect([real(host).phase, looked.mock.calls.length]).toEqual(['over', 1]);
  void ben.lobby.handOver();
  run([host], 0.05);
  expect([host.members.length, looked.mock.calls.length]).toEqual([1, 1]);
  run([host], 2);
  expect([off.get(host), host.session?.world.duel?.runs.length, host.lobby.awaited, host.lobby.between]).toEqual([[], 2, '', false]);
  looked.mockRestore();
  close(host, ben);
});

it('gives everybody time to read how it went, also after the film of the boat', () => {
  // Until the board is there: at once, or when the boat is gone.
  for (const [status, film] of [['ghost', 0], ['escaped', 6.1]] as const) {
    const two = begun(), { host, ben } = two;
    real(host).players.find((p) => p.role !== 'killer')!.status = status;
    let over = 0;
    run([host, ben], 20, () => { if (real(host).phase === 'over' && !real(host).duel!.round) over += 1 / 60; });
    expect(real(host).duel!.round).toBe(1);
    expect(over - film).toBeGreaterThan(6);
    expect(over - film).toBeLessThan(10);
    close(host, ben);
  }
});

it('is called off when a round ends without a result, and nobody is said to have left', () => {
  for (const second of [false, true]) {
    const two = begun(), { host, ben } = two;
    if (second) {
      caught(two);
      run([host, ben], 17);
      expect(real(host).duel!.round).toBe(1);
    }
    real(host).phase = 'over';
    run([host, ben], 1);
    expect([off.get(host), off.get(ben)]).toEqual([[''], []]);
    // Both are in the room, and another one can begin.
    expect([host.lobby.duel, host.lobby.mayDuel, ben.running, host.members.length, ben.members.length]).toEqual([undefined, true, false, 2, 2]);
    host.lobby.challenge();
    run([host, ben], 8);
    expect(ben.session!.world.duel).toMatchObject({ round: 0, runs: [] });
    close(host, ben);
  }
});

it('leaves turns, special nights and first matches as they were', () => {
  const two = begun(), { host, ben } = two;
  caught(two);
  run([host, ben], 14);
  expect(real(host).duel!.round).toBe(1);
  expect([...tab.keys()].filter((k) => /^(turns|deck|rounds) /.test(k))).toEqual([]);
  close(host, ben);
});

it('stands still when one of them says nothing, and goes on when they are back', () => {
  const { host, ben } = begun();
  ben.asleep = true;
  run([host], 4);
  const { ran, players } = real(host);
  expect(host.lobby.awaited).toBe('Ben');
  expect(players[1].bot).toBe(false);
  run([host], 20);
  expect(real(host).ran).toBe(ran);
  ben.asleep = false;
  run([host, ben], 1);
  // Not at once: both find their feet.
  expect([real(host).ran, ben.lobby.awaited]).toEqual([ran, 'Ann']);
  run([host, ben], 4);
  expect([host.lobby.awaited, ben.lobby.awaited]).toEqual(['', '']);
  expect(real(host).ran!).toBeGreaterThan(ran! + 0.5);
  close(host, ben);
});

it('a friend who reloads has their place again, and the clock has waited', () => {
  const { net, host, ben } = begun();
  const was = role(ben);
  ben.lobby.close('', true);
  run([host], 10);
  const { ran } = real(host);
  const again = reopened(net, ben, false, '2');
  run([host, again], 9);
  expect(role(again)).toBe(was);
  expect(again.session!.me).toBe(1);
  expect(real(host).ran!).toBeGreaterThan(ran!);
  expect(real(host).ran!).toBeLessThan(ran! + 9);
  close(host, again);
});

it('ends without a winner when they stay away, and at once when they leave', async () => {
  for (const how of ['away', 'leave'] as const) {
    const { host, ben } = begun();
    if (how === 'away') ben.lobby.close('', true);
    else void ben.lobby.handOver();
    run([host], how === 'away' ? 55 : 1);
    if (how === 'away') { expect(off.get(host)).toEqual([]); run([host], 12); }
    expect(off.get(host), how).toEqual(['Ben']);
    expect([host.lobby.duel, host.lobby.mayDuel, host.running]).toEqual([undefined, false, false]);
    close(host, ben);
  }
});

it('a host who reloads in a round goes on with it', async () => {
  const { net, host, ben } = begun();
  const was = structuredClone(real(host));
  const pack = host.lobby.pack()!;
  host.lobby.close('', true);
  run([ben], 5);
  expect(ben.lobby.awaited).toBe('Ann');
  const again = reopened(net, host, true, '2', pack);
  await Promise.resolve();
  run([again], 1);
  expect(again.session).toBeInstanceOf(HostSession);
  // Longer than an ordinary match waits.
  run([again], 20);
  expect(real(again).ran).toBe(was.ran);
  run([again, ben], 15);
  expect(real(again).duel).toEqual(was.duel);
  expect(real(again).ran!).toBeGreaterThan(was.ran!);
  expect(ben.session!.world.phase).toBe('play');
  expect(real(again).players.map((p) => p.role)).toEqual(was.players.map((p) => p.role));
  caught({ net, host: again, ben });
  run([again, ben], 18);
  expect(real(again).duel!.round).toBe(1);
  close(again, ben);
});

it('and between the rounds the score is kept', async () => {
  const two = begun(), { net, host, ben } = two;
  caught(two);
  run([host, ben], 1);
  const pack = host.lobby.pack()!, { map } = real(host);
  expect(JSON.parse(pack).match).toBeUndefined();
  host.lobby.close('', true);
  const again = reopened(net, host, true, '2', pack);
  await Promise.resolve();
  run([again, ben], 12);
  expect(real(again)).toMatchObject({ map, duel: { round: 1 } });
  expect(real(again).duel!.runs[0].out).toBe('caught');
  expect(role(ben)).toBe(real(again).players[1].role);
  close(again, ben);
});

it('a saved duel that cannot be opened leaves an ordinary room', async () => {
  const { net, host, ben } = begun();
  const pack = JSON.parse(host.lobby.pack()!);
  delete pack.duel;
  host.lobby.close('', true);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const again = reopened(net, host, true, '2', JSON.stringify(pack));
  await Promise.resolve();
  run([again, ben], 12);
  expect([again.session, again.lobby.mayDuel]).toEqual([undefined, true]);
  close(again, ben);
});

it('a host who is gone for good leaves no match with computers behind', () => {
  const { host, ben } = begun();
  host.lobby.close('', true);
  run([ben], 50);
  expect(off.get(ben)).toEqual([]);
  expect([ben.session?.world.duel?.round, ben.starts]).toEqual([0, 1]);
  run([ben], 25);
  expect(off.get(ben)).toEqual(['Ann']);
  expect([ben.starts, ben.lobby.hosting, ben.reason]).toEqual([1, false, '']);
  close(ben);
});

it('a host who leaves gives away the room, and not the round', async () => {
  const { net, host, ben } = begun();
  const packs: string[] = [];
  const whole = Lobby.prototype as unknown as { packed(): string };
  const { packed } = whole;
  const spy = vi.spyOn(whole, 'packed').mockImplementation(function (this: Lobby) { const pack = packed.call(this); if (this === host.lobby) packs.push(pack); return pack; });
  void host.lobby.handOver();
  spy.mockRestore();
  // Packing takes real time, whatever the pretend clock says.
  for (let i = 0; i < 60; i++) { run([ben], 0.1); await sealed(); }
  // Neither where he hides nor where the part lies.
  expect(packs).toHaveLength(1);
  expect(JSON.parse(packs[0])).not.toHaveProperty('match');
  expect(JSON.parse(packs[0])).not.toHaveProperty('duel');
  expect([ben.lobby.hosting, off.get(ben), ben.session]).toEqual([true, ['Ann'], undefined]);
  // It is an ordinary room, and whoever left may come in again as a guest.
  const again = watch(new Browser(net, 'DUELS', false, 'Ann', 'Ann9'));
  run([ben, again], 3);
  expect([again.members.length, ben.lobby.mayDuel]).toEqual([2, true]);
  close(ben, again);
});

it('a third friend waits in the room, also for the second round', () => {
  const two = begun(), { net, host, ben } = two;
  const cleo = new Browser(net, 'DUELS', false, 'Cleo');
  run([host, ben, cleo], 5);
  expect([cleo.session, cleo.running, cleo.members.length]).toEqual([undefined, true, 3]);
  caught(two);
  run([host, ben, cleo], 18);
  expect(real(host).duel!.round).toBe(1);
  expect([cleo.starts, real(host).players.length]).toEqual([0, 2]);
  caught(two);
  run([host, ben, cleo], 2);
  expect(host.lobby.mayDuel).toBe(false);
  close(host, ben, cleo);
});

it('takes no duel of another shape', () => {
  const { host, ben } = begun();
  const info = () => JSON.parse(JSON.stringify(packInfo(real(host))));
  expect(fits(info()) && !!cleanInfo(info())).toBe(true);
  for (const duel of [5, {}, { round: 2, hunter: 0, runs: [] }, { round: 0, hunter: 0, runs: [{ out: 'won', at: 1, got: 0 }] }, { round: 0, hunter: 0, runs: [{ out: 'time', at: -1, got: 0 }] }, { round: 0, hunter: 1, runs: Array(3).fill({ out: 'time', at: 1, got: 0 }) }]) {
    const bad = info();
    bad.world.duel = duel;
    expect(cleanInfo(bad), JSON.stringify(duel)).toBeUndefined();
  }
  close(host, ben);
});
