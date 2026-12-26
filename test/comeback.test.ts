/** Leaving and coming back, on the fake line: guests, the killer and the host. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { join, unseal } from '../src/net/heir';
import { Parts } from '../src/net/parts';
import { Lobby, type LobbyEvents, type Member } from '../src/net/lobby';
import { GuestSession, HostSession, type Session } from '../src/net/session';
import { MOST_INPUTS, writeKeys, type PackedInput } from '../src/net/wire';
import { TICK, idleInput, type Input } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import * as nights from '../src/nights';
import { FakeNet, tickAlone } from './fakenet';
import { sameLuck } from './play';
import { sealed } from './sealing';

vi.mock('../src/net/heir', async (heir) => (await import('./sealing')).watched(heir));

beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => void vi.useRealTimers());
const CODE = 'ABCDE';

/** A browser as main.ts runs it: it keeps the island while the host is away, and the pack for a reload. */
class Tab {
  session?: Session;
  lobby!: Lobby;
  pack?: string;
  running = false;
  reason = '';
  starts = 0;
  /** Its browser has been told that the room is its own. */
  owns = false;
  count = 0;
  look = 1;
  keys: Partial<Input> = {};
  private ticks = 0;
  constructor(readonly net: FakeNet, readonly name: string, readonly hosting = false, readonly resting = false) {
    this.open();
  }
  open(hosting = this.hosting, resting = this.resting): void {
    this.reason = '';
    this.session = undefined;
    const on: LobbyEvents = {
      members: (_list: Member[], playing) => {
        this.running = playing;
        if (!playing && !this.lobby?.hosting) this.session = undefined;
      },
      start: (s) => { this.session = s; this.starts++; },
      closed: (why) => { this.reason = why; this.session = undefined; },
      waiting: () => undefined,
      keep: (pack) => { this.pack = pack; this.owns = true; },
    };
    this.lobby = new Lobby(CODE, hosting, { name: this.name, look: this.look }, on, this.net.join(`${this.name}${++this.count}`), `key-${this.name}`, this.pack, resting);
  }
  /** The page goes and comes back. */
  reload(hosting = this.hosting): void {
    this.lobby.close('', true);
    this.open(hosting);
  }
  crash(): void {
    this.net.kill(CODE, `${this.name}${this.count}`);
    const { pack } = this;
    this.lobby.close('', true);
    this.pack = pack;
    this.session = undefined;
  }
  get host() { return this.session as HostSession; }
  get me() { return this.session!.world.players[this.session!.me]; }
  tick(): void {
    if (!this.session) return;
    if (this.lobby.hosting || !this.lobby.awaited) tickAlone(this.session, { ...idleInput(), ...this.keys });
    // Who hosts and who plays does not hang on pictures: 15 a second.
    if (this.ticks++ % 4 === 0) this.session.frame(1);
  }
}
function run(tabs: Tab[], seconds: number, until?: () => unknown): number {
  for (let t = 0; t < seconds; t += TICK) {
    if (until?.()) return t;
    for (const b of tabs) b.tick();
    vi.advanceTimersByTime(TICK * 1000);
  }
  return seconds;
}
/** The same, with time to seal and open. */
async function flow(tabs: Tab[], seconds: number, until?: () => unknown): Promise<number> {
  for (let t = 0; t < seconds; t += 0.25) {
    if (until?.()) return t;
    run(tabs, 0.25);
    await sealed();
  }
  return seconds;
}
function match(guests: number) {
  const net = new FakeNet({ delay: 20, jitter: 10 });
  net.keep = true;
  const host = new Tab(net, 'Host', true);
  const all = [host, ...Array.from({ length: guests }, (_, i) => new Tab(net, `G${i + 1}`))];
  run(all, 1);
  host.lobby.start(5);
  run(all, 1);
  const w = host.host.game.world;
  Object.assign(w, { phase: 'play', killerWait: 0 });
  host.host.game.killer!.stun = 1e5;
  return { net, host, all, g: all.slice(1), w };
}

describe('a guest', () => {
  it('gets the same body, role, hearts and things back, however often, in under a second', () => {
    const { host, all, g: [g] } = match(2);
    const seat = g.session!.me;
    const p = host.host.game.world.players[seat];
    const part = host.host.game.world.items.find((i) => i.kind === 'battery')!;
    if (p.role !== 'killer') Object.assign(p, { carry: part.id, hp: 2, food: 2 }), (part.holder = seat);
    const { role } = p;
    for (let i = 0; i < 4; i++) {
      g.reload();
      const t = run(all, 5, () => g.session);
      expect(t).toBeLessThan(1);
      expect(g.session!.me).toBe(seat);
      expect(g.me.role).toBe(role);
      if (role !== 'killer') expect([g.me.carry, g.me.hp, g.me.food]).toEqual([part.id, 2, 2]);
      expect(p.bot).toBe(false);
      run(all, 1);
      expect(host.lobby.away).toEqual([]);
    }
  });

  it('is looked after while away: friends are told, and nothing is thrown away', ({ onTestFinished }) => {
    // Keep this island whatever the previous room played.
    const island = vi.spyOn(nights, 'nextIsland').mockReturnValue(32330138859);
    onTestFinished(() => island.mockRestore());
    const { host, all, g: [a, b] } = match(2);
    const seat = a.session!.me;
    const { world } = host.host.game;
    // A rope makes anyone drop what they carry. Here we check what the stand-in chooses to do.
    world.nooses = [];
    const p = world.players[seat];
    p.role = 'traitor';
    if (host.host.game.killer === undefined) world.players[4].role = 'killer';
    const part = host.host.game.parts[0];
    host.host.game.physics.takeItem(part.id);
    p.carry = part.id;
    part.holder = seat;
    a.crash();
    run([host, b], 6);
    expect(b.lobby.away).toEqual([seat]);
    expect(p.bot).toBe(true);
    run([host, b], 40);
    expect(part.holder === seat || part.holder === -2 || p.hp < 3).toBe(true);
    a.open();
    run(all, 2, () => a.session);
    expect(a.session!.me).toBe(seat);
    run(all, 0.5);
    expect(b.lobby.away).toEqual([]);
  });

  it('comes back as the ghost it became', () => {
    const { host, all, g: [g] } = match(1);
    const seat = g.session!.me;
    g.crash();
    host.host.game.world.players[seat].status = 'ghost';
    run([host], 6);
    g.open();
    run(all, 2, () => g.session);
    expect(g.me.status).toBe('ghost');
  });

  it('hears in the menu whether the match still runs, and tells nobody who sits where', () => {
    const { host, all, g: [g] } = match(1);
    const seat = g.session!.me;
    g.lobby.close('', true);
    g.open(false, true);
    run(all, 1);
    expect([g.running, g.session]).toEqual([true, undefined]);
    expect(host.lobby.away).toEqual([seat]);
    expect(g.lobby.who).toEqual([]);
    g.reload();
    run(all, 2, () => g.session);
    expect(g.session!.me).toBe(seat);
    g.lobby.close('', true);
    g.open(false, true);
    run(all, 1);
    host.host.game.world.phase = 'over';
    host.lobby.finish();
    host.session = undefined;
    run(all, 0.5);
    expect(g.running).toBe(false);
  });

  it('sees how it ended when the page reloads on the results', () => {
    const { host, all, g: [g] } = match(1);
    host.host.game.world.phase = 'over';
    run(all, 0.5);
    g.reload();
    run(all, 2, () => g.session);
    expect(g.session!.world.phase).toBe('over');
  });
});

describe('the host', () => {
  it('reloads: everybody stands still, and the same match goes on for all', async () => {
    const { host, all, g } = match(2);
    run(all, 2);
    const before = structuredClone(host.host.game.world);
    const seats = g.map((b) => b.session!.me);
    host.lobby.close('', true);
    host.session = undefined;
    run(all, 2);
    for (const b of g) expect(b.lobby.awaited).toBe('Host');
    for (const b of g) expect(b.session).toBeDefined();
    host.open();
    await Promise.resolve();
    const t = run(all, 10, () => host.session && !host.host.paused);
    expect(t).toBeLessThan(2);
    const { world } = host.host.game;
    expect(world.time - before.time).toBeLessThan(0.1);
    expect(world.players.map((p) => p.role)).toEqual(before.players.map((p) => p.role));
    run(all, 1);
    expect(g.map((b) => b.session!.me)).toEqual(seats);
    for (const b of g) {
      expect(b.lobby.awaited).toBe('');
      expect(b.session!.world.time).toBeGreaterThan(before.time + 0.5);
      expect(b.session).toBeInstanceOf(GuestSession);
      const { x, z } = b.me;
      Object.assign(b.keys, { mx: 1 });
      run(all, 1);
      const p = world.players[b.session!.me];
      expect(Math.hypot(b.me.x - p.x, b.me.z - p.z)).toBeLessThan(1);
      expect(p.bot).toBe(false);
      void [x, z];
    }
    expect(world.players.filter((p) => !p.bot).length).toBe(3);
  });

  it('is gone: with one friend the friend goes on alone, and both are together again later', async () => {
    const { host, all, g: [g] } = match(1);
    run(all, 3);
    host.crash();
    run([g], 6);
    expect(g.lobby.awaited).toBe('Host');
    run([g], 16);
    expect(g.lobby.awaited).toBe('');
    expect(g.session).toBeInstanceOf(HostSession);
    const { time } = g.session!.world;
    run([g], 2);
    expect(g.session!.world.time).toBeGreaterThan(time + 1.5);
    host.open();
    await Promise.resolve();
    run(all, 15, () => host.session && g.session instanceof GuestSession);
    run(all, 1);
    expect(g.session).toBeInstanceOf(GuestSession);
    expect(host.host.paused).toBe(false);
  });
});

describe('the match moves to a friend', () => {
  /** Everybody is in one match, run by exactly one of them, each in the body they had. */
  function together(tabs: Tab[], seats: Map<Tab, number>, roles: string[]): Tab {
    const hosts = tabs.filter((b) => b.session instanceof HostSession);
    expect(hosts).toHaveLength(1);
    const [heir] = hosts;
    expect(heir.lobby.hosting).toBe(true);
    for (const b of tabs) {
      expect([b.name, b.session?.me, b.lobby.awaited]).toEqual([b.name, seats.get(b), '']);
      expect(heir.host.game.world.players[b.session!.me].bot).toBe(false);
      expect(Math.abs(b.session!.world.time - heir.session!.world.time)).toBeLessThan(0.6);
    }
    expect(heir.host.game.world.players.map((p) => p.role)).toEqual(roles);
    return heir;
  }
  const seatsOf = (all: Tab[]) => new Map(all.map((b) => [b, b.session!.me]));

  it('when the host leaves on purpose, within three seconds, and the old host comes back as a guest', async () => {
    const { host, all, g, w } = match(2);
    await flow(all, 3);
    const [seats, roles, time] = [seatsOf(all), w.players.map((p) => p.role), w.time];
    const over = host.lobby.handOver();
    await sealed();
    host.session = undefined;
    const took = await flow(g, 10, () => g.every((b) => b.session && !b.lobby.awaited) && g.some((b) => b.session instanceof HostSession) && g.some((b) => b.session instanceof GuestSession));
    expect(took).toBeLessThanOrEqual(3);
    // The line closes a little later: longer, the more parts the match went in.
    await flow(g, 1);
    expect(await over).toBe(true);
    const heir = together(g, seats, roles);
    expect(heir.session!.world.time).toBeGreaterThan(time + 0.5);
    expect(heir.lobby.away).toEqual([0]);
    host.pack = undefined;
    host.open(false);
    const back = await flow(all, 5, () => host.session);
    expect(back).toBeLessThan(1);
    await flow(all, 1);
    together(all, seats, roles);
  });

  it('and nobody who stays is frozen: old keys that come late do not make the new ones look older', async () => {
    const { host, all, g } = match(2);
    // Long enough for a high count.
    await flow(all, 8);
    const old = g.map((b) => writeKeys({ match: (b.session as GuestSession).match, got: 0, heard: 0, inputs: (b.session as unknown as { pending: PackedInput[] }).pending.slice(-MOST_INPUTS) }));
    void host.lobby.handOver();
    await sealed();
    host.session = undefined;
    const remotes = (b: Tab) => [...((b.session as unknown as { remotes?: Map<string, { quiet: number }> }).remotes ?? [])];
    let heir: Tab | undefined;
    await flow(g, 10, () => (heir = g.find((b) => b.session instanceof HostSession && remotes(b).length)));
    const other = g.find((b) => b !== heir)!;
    const [[peer, remote]] = remotes(heir!);
    heir!.host.receive(peer, old[g.indexOf(other)]);
    await flow(g, 3, () => other.session instanceof GuestSession && !other.lobby.awaited && !heir!.host.paused);
    let quiet = 0;
    for (let i = 0; i < 12; i++) { await flow(g, 0.25); if (i > 2) quiet = Math.max(quiet, remote.quiet); }
    expect(remotes(heir!)[0][1]).toBe(remote);
    // In moments: his keys are used all the time.
    expect(quiet).toBeLessThan(15);
  });

  it('when the host is gone for good, and again when the next one is', async () => {
    const { host, all, g, w } = match(4);
    await flow(all, 5);
    const [seats, roles] = [seatsOf(all), w.players.map((p) => p.role)];
    host.crash();
    const took = await flow(g, 60, () => g.some((b) => b.session instanceof HostSession));
    console.log('a crashed host is replaced after', took, 's');
    expect(took).toBeLessThan(24);
    await flow(g, 9);
    const heir = together(g, seats, roles);
    const rest = g.filter((b) => b !== heir);
    heir.crash();
    expect(await flow(rest, 45, () => rest.some((b) => b.session instanceof HostSession))).toBeLessThan(45);
    await flow(rest, 9);
    const next = together(rest, seats, roles);
    // Both come back, long after, with what they remember.
    host.open(false);
    heir.open(false);
    await flow(all, 14);
    expect(together(all, seats, roles)).toBe(next);
  });

  it('when the host was only asleep, that one finds the others and does not fight over it', async () => {
    const { net, host, all, g, w } = match(2);
    await flow(all, 5);
    const [seats, roles] = [seatsOf(all), w.players.map((p) => p.role)];
    net.kill(CODE, 'Host1');
    await flow(g, 35);
    together(g, seats, roles);
    host.lobby.wake();
    await flow(all, 12);
    expect(together(all, seats, roles)).not.toBe(host);
  });

  it('when a guest tells an old host that a friend runs the match, that one goes and looks for them', async () => {
    const { host, all, g, w } = match(2);
    await flow(all, 5);
    const [seats, roles] = [seatsOf(all), w.players.map((p) => p.role)];
    host.lobby.pack();
    // Both guests lose sight of the host, but not of each other. The host never sleeps.
    const { cut } = host.net;
    cut.add('Host1');
    for (const b of g) host.net.flap(CODE, `${b.name}1`, 'Host1', 40000), host.net.flap(CODE, 'Host1', `${b.name}1`, 40000);
    await flow(all, 35);
    expect(g.some((b) => b.lobby.hosting)).toBe(true);
    cut.clear();
    await flow(all, 40);
    expect(all.filter((b) => b.lobby.hosting)).toHaveLength(1);
    expect(together(all, seats, roles)).not.toBe(host);
  });

  it('keeps the room on the results, and whose turn it is', async () => {
    const { host, all, g, w } = match(2);
    w.phase = 'over';
    await flow(all, 3);
    void host.lobby.handOver();
    await sealed();
    host.session = undefined;
    await flow(g, 6);
    expect(g.map((b) => b.reason)).toEqual(['', '']);
    const heir = g.find((b) => b.lobby.hosting)!;
    // Nobody is sent off the results while they read them.
    for (const b of g) expect([!!b.session, b.running]).toEqual([true, true]);
    heir.lobby.start(5);
    await flow(g, 1);
    expect(new Set(g.map((b) => b.session!.world.map)).size).toBe(1);
  });

  it('gives a guest nothing to read: fewer shares than needed open nothing, and with a host nobody gives theirs away', async () => {
    const { net, all, g } = match(4);
    await flow(all, 5);
    const sent = net.log.filter((m) => m.sure).map((m) => ({ ...m, message: m.message as any }));
    // One of the friends who get it, put together again from its parts.
    const parts = new Parts();
    const seals = sent.filter((m) => m.message.t === 'sealed' && m.to === sent.find((o) => o.message.t === 'sealed')!.to)
      .flatMap((m) => { const data = parts.add(m.message); return data === undefined ? [] : [{ message: { id: m.message.id as string, data } }]; });
    expect(seals.length).toBeGreaterThan(0);
    const shares = sent.filter((m) => m.message.t === 'heir' && m.message.id === seals.at(-1)!.message.id);
    expect(shares.length).toBe(4);
    expect(shares[0].message.need).toBe(3);
    // Not even two together: that can be one person with two tabs.
    expect(await unseal(seals.at(-1)!.message.data, join([shares[0].message.share, shares[1].message.share]))).toBeUndefined();
    const open = await unseal(seals.at(-1)!.message.data, join([shares[1].message.share, shares[2].message.share, shares[3].message.share]));
    expect(JSON.parse(open!).match.game).toBeDefined();
    // Whatever another guest says, nobody answers with a share.
    const before = net.log.length;
    const rogue = `${g[0].name}1`;
    const line = (g[0].lobby as any).link;
    for (const b of g.slice(1)) for (const message of [{ t: 'share', id: shares[0].message.id, share: shares[0].message.share }, { t: 'bye', heir: true }, { t: 'lobby', members: [], playing: false, term: 9 }, { t: 'yours', data: 'x' }, { t: 'heir' }]) line.tell(`${b.name}1`, message);
    await flow(all, 3);
    expect(net.log.slice(before).filter((m) => (m.message as any).t === 'share' && m.from !== rogue)).toEqual([]);
    for (const b of g) expect([b.session instanceof GuestSession, b.lobby.awaited]).toEqual([true, '']);
  });
});

/** Bug 47: a friend who had left and come back played on alone, while another one ran the match for everybody else. */
describe('the next match began without me', () => {
  it('and has no body free: I stay with the host, and am in the one after', async () => {
    const { net, host, all, g } = match(4);
    await flow(all, 3);
    const late = g[3];
    net.cut.add('G41');
    for (const b of all.slice(0, 4)) {
      net.flap(CODE, `${b.name}1`, 'G41', 10_000);
      net.flap(CODE, 'G41', `${b.name}1`, 10_000);
    }
    await flow(all, 3);
    host.lobby.finish();
    host.lobby.start(4);
    await flow(all, 5);
    net.cut.clear();
    // The line is back.
    await flow(all, 3);
    let lost = 0;
    await flow(all, 25, () => { if (late.running && !(late.lobby as unknown as { hostPeer: string }).hostPeer) lost++; });
    expect([lost, late.lobby.awaited]).toEqual([0, '']);
    host.lobby.finish();
    host.lobby.start(5);
    await flow(all, 2);
    expect((late.session as GuestSession).match).toBe(host.host.match);
  });
});

describe('a room never splits', () => {
  const matchOf = (b: Tab) => (b.session as HostSession | GuestSession | undefined)?.match;
  /** Who runs a match, for others or alone. */
  const running = (all: Tab[]) => all.filter((b) => b.session instanceof HostSession);
  const together = (all: Tab[]) => running(all).length === 1 && new Set(all.map(matchOf)).size === 1 && all.every((b) => b.session && !b.lobby.awaited)
    && Math.max(...all.map((b) => b.session!.world.time)) - Math.min(...all.map((b) => b.session!.world.time)) < 1;
  const split = (all: Tab[]) => all.map((b) => `${b.name} ${b.lobby.hosting ? 'hosts' : 'is a guest'}, ${b.session ? (b.session instanceof HostSession ? 'runs it' : 'plays') : 'no match'} ${b.session?.world.time.toFixed(1)}`).join('; ');
  const back = async (all: Tab[], b: Tab) => {
    b.crash();
    await flow(all.filter((o) => o !== b), 6);
    b.open();
    await flow(all, 6);
  };
  it.each([[[1]], [[0]], [[0, 1]], [[]]])('when friends %j had come back before and the host is gone for 15 s, and then returns', async (who) => {
    const { net, host, all, g } = match(2);
    net.stale = 60_000;
    await flow(all, 5);
    for (const i of who) await back(all, g[i]);
    host.crash();
    await flow(g, 35);
    expect(running(g).length, split(g)).toBe(1);
    expect(together(g), split(g)).toBe(true);
    // Away for more than 12 s, the old host comes as a guest (main.ts, longAgo).
    host.open(false);
    await flow(all, 12);
    expect(together(all), split(all)).toBe(true);
    expect(host.lobby.hosting).toBe(false);
  });
  it('when a friend comes back exactly while the host is gone', async () => {
    const { net, host, all, g } = match(2);
    net.stale = 60_000;
    await flow(all, 5);
    g[1].crash();
    await flow([host, g[0]], 3);
    host.crash();
    await flow([g[0]], 5);
    g[1].open();
    await flow(g, 10);
    host.open(false);
    await flow(all, 30);
    if (g[1].reason) g[1].open();
    await flow(all, 15);
    expect(together(all), split(all)).toBe(true);
  });
  it('and two who both believe that they host it become one again: the match that was handed over last goes on', async () => {
    const { host, all, g } = match(2);
    await flow(all, 5);
    host.crash();
    await flow(g, 25);
    const heir = running(g)[0];
    expect(heir.lobby.hosting).toBe(true);
    host.open(true);
    // In a browser the match is open before anybody can be found.
    await sealed();
    await flow(all, 20);
    expect(together(all), split(all)).toBe(true);
    expect(running(all)[0]).toBe(heir);
  });
  it('and the same when both were handed nothing: one of the two goes on', async () => {
    const { host, all, g } = match(2);
    await flow(all, 5);
    const twin = new Tab(host.net, 'Twin', true);
    twin.lobby.close();
    twin.pack = host.pack;
    twin.open(true);
    await sealed();
    await flow([...all, twin], 25);
    expect(running([...all, twin]).length, split([...all, twin])).toBe(1);
    expect(new Set(g.map(matchOf)).size).toBe(1);
  });
});

describe('the host is gone and the match is over', () => {
  const PLACES = ['results'] as const;
  async function evening(guests: number) {
    const { host, all, w } = match(guests);
    await flow(all, 1);
    w.phase = 'over';
    all.forEach((b, i) => b.lobby.change({ name: b.name, look: (b.look = i) }));
    await flow(all, 3);
    return { host, all, g: all.slice(1) };
  }
  const hosts = (list: Tab[]) => list.filter((b) => b.lobby.hosting);
  /** Whose turn it is as the killer, which nights they have had, and how the evening stands. */
  const turns = (b: Tab) => { const { turns: t, deck, rounds } = b.lobby as unknown as Record<'turns' | 'deck' | 'rounds', { saved: string }>; return t.saved + deck.saved + rounds.saved; };
  /** Time goes by, and at no moment do two of them host. */
  async function alone(list: Tab[], seconds: number, until?: () => unknown): Promise<void> {
    let most = 0;
    await flow(list, seconds, () => { most = Math.max(most, hosts(list).length); return until?.(); });
    expect(most).toBeLessThan(2);
  }
  /** One of them hosts, and everybody named is in the next match, as themselves. */
  async function next(list: Tab[]): Promise<Tab> {
    expect(list.map((b) => b.reason)).toEqual(list.map(() => ''));
    const [heir, ...more] = hosts(list);
    expect([!!heir, more.length]).toEqual([true, 0]);
    const starts = list.map((b) => b.starts);
    heir.lobby.start(5);
    await flow(list, 1.5);
    expect(list.map((b, i) => b.starts - starts[i])).toEqual(list.map(() => 1));
    expect(new Set(list.map((b) => b.session!.world.map)).size).toBe(1);
    expect(new Set(list.map((b) => b.session!.me)).size).toBe(list.length);
    for (const b of list) expect([b.me.bot, b.me.name, b.me.look]).toEqual([false, b.name, b.look]);
    return heir;
  }

  it('and the browser of whoever hosts knows at once that the room is its own: a phone may kill the page', async () => {
    const maker = new Tab(new FakeNet(), 'Host', true);
    await flow([maker], 0.5);
    expect(maker.owns).toBe(true);
    const { host, g } = await evening(2);
    host.crash();
    await alone(g, 40, () => hosts(g).length);
    expect(g.map((b) => b.owns)).toEqual(g.map((b) => b.lobby.hosting));
  });

  it.each(PLACES.flatMap((at) => [2, 3].map((n) => [at, n] as const)))('%s, %i friends: one of them goes on, and the old host comes back as a friend', async (_at, guests) => {
    const { host, all, g } = await evening(guests);
    const before = turns(host);
    host.crash();
    await alone(g, 40, () => hosts(g).length);
    await alone(g, 1);
    // Nobody is sent off the results while they read them.
    for (const b of g) expect([!!b.session, b.running]).toEqual([true, true]);
    expect(turns(hosts(g)[0])).toBe(before);
    // By the link, with what the browser kept.
    host.open(false);
    await alone(all, 12);
    expect(host.lobby.hosting).toBe(false);
    await next(all);
  });

  it('and whose turn it is stays known when the new host reloads in the waiting room', async () => {
    const { host, g } = await evening(2);
    const before = turns(host);
    host.crash();
    // What the new host's own tab remembers.
    const tab = new Map<string, string>();
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => tab.get(k) ?? null, setItem: (k: string, v: string) => void tab.set(k, v) });
    try {
      await alone(g, 40, () => hosts(g).length);
      const [heir] = hosts(g);
      heir.lobby.finish();
      heir.session = undefined;
      await flow(g, 1);
      heir.reload(true);
      await flow(g, 1);
      expect(before).not.toBe('[]');
      expect(turns(heir)).toBe(before);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('dies in the same moment as the match ends, and nobody has to play the end again', async () => {
    const { host, all, g, w } = match(2);
    await flow(all, 5);
    w.phase = 'over';
    run(all, 0.4);
    host.crash();
    await alone(g, 40, () => hosts(g).length);
    await alone(g, 1);
    for (const b of g) expect(b.session!.world.phase).toBe('over');
    hosts(g)[0].lobby.start(5);
    await flow(g, 1.5);
    for (const b of g) expect([b.starts, b.session!.world.phase === 'over']).toEqual([2, false]);
  });

  it.each(['results', 'waiting room'])('was only cut off, and finds a friend hosting from the %s: one of the two does', async (at) => {
    const { host, all, g } = await evening(2);
    const { net } = host;
    net.cut.add('Host1');
    for (const b of g) {
      net.flap(CODE, 'Host1', `${b.name}1`, 35_000);
      net.flap(CODE, `${b.name}1`, 'Host1', 35_000);
    }
    await flow(all, 25);
    expect(hosts(g).length).toBe(1);
    // Nobody is there to tell them that the room goes on elsewhere.
    if (at === 'waiting room') { host.lobby.finish(); host.session = undefined; }
    await flow(all, 4);
    net.cut.clear();
    // Whoever presses the button while they look for the friend begins nothing of their own.
    await flow(all, 15, () => !host.lobby.hosting);
    host.lobby.start(5);
    await flow(all, 15);
    await next(all);
  });

  it.each(PLACES)('%s, one friend: stays as long as it takes, and both go on together', async () => {
    const { host, all, g } = await evening(1);
    host.crash();
    await alone(g, 120);
    expect([g[0].reason, g[0].lobby.hosting]).toEqual(['', false]);
    host.open(false);
    await alone(all, 15);
    await next(all);
  });

  it.each(['leaves', 'dies'])('and again when the next host %s while they read', async (how) => {
    const { host, g } = await evening(3);
    host.crash();
    await alone(g, 40, () => hosts(g).length);
    await alone(g, 5);
    const [heir] = hosts(g);
    const rest = g.filter((b) => b !== heir);
    if (how === 'dies') heir.crash();
    else {
      const over = heir.lobby.handOver().then((taken) => { if (!taken) heir.lobby.close(); });
      await sealed();
      await alone(rest, 1);
      await over;
    }
    await alone(rest, 50, () => hosts(rest).length);
    await alone(rest, 1.5);
    await next(rest);
  });
});
