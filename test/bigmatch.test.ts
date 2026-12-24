/** Eight people late in the evening: the match is bigger than one message may be, and still goes on when the host goes. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Lobby, type LobbyEvents, type Member } from '../src/net/lobby';
import { Parts, cut } from '../src/net/parts';
import { HostSession, type Session } from '../src/net/session';
import { TICK, idleInput, type Input } from '../src/sim/game';
import { makeRng, setMovable } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { propSolids } from '../src/sim/props';
import { FakeNet } from './fakenet';
import { sameLuck } from './play';

beforeAll(() => physicsReady);
const CODE = 'ABCDE';
/** Sealing takes real time, whatever the pretend clock says, and how much depends on the machine. So it is waited for, however long it takes. */
const { busy } = vi.hoisted(() => ({ busy: new Set<Promise<unknown>>() }));
vi.mock('../src/net/heir', async (original) => {
  const all = await original<typeof import('../src/net/heir')>();
  const watch = <A extends unknown[], R>(work: (...a: A) => Promise<R>) => (...a: A): Promise<R> => {
    const job = work(...a), done = () => void busy.delete(job);
    busy.add(job);
    job.then(done, done);
    return job;
  };
  return { ...all, seal: watch(all.seal), unseal: watch(all.unseal), squeeze: watch(all.squeeze), unsqueeze: watch(all.unsqueeze) };
});
const wait = setTimeout;
async function breathe(): Promise<void> {
  do {
    await Promise.allSettled(busy);
    // Whoever waited for it goes on first, and may begin the next.
    await new Promise<void>((done) => void wait(done));
  } while (busy.size);
}

/** A browser as main.ts runs it: it keeps the island while the host is away, and the pack for a reload. */
class Tab {
  session?: Session;
  lobby!: Lobby;
  pack?: string;
  running = false;
  reason = '';
  starts = 0;
  count = 0;
  look = 1;
  keys: Partial<Input> = {};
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
      keep: (pack) => { this.pack = pack; },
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
    if (this.session instanceof HostSession) setMovable(propSolids(this.session.game.world.props));
    if (this.lobby.hosting || !this.lobby.awaited) this.session.tick({ ...idleInput(), ...this.keys });
    this.session.frame(1);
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
    await breathe();
  }
  return seconds;
}
/** In their third match, with everything thrown about, as it is after some minutes. */
async function late(friends = 7) {
  const net = new FakeNet({ delay: 20, jitter: 10 });
  net.keep = true;
  const host = new Tab(net, 'Host', true);
  const all = [host, ...Array.from({ length: friends }, (_, i) => new Tab(net, `G${i + 1}`))];
  run(all, 1);
  for (let n = 0; n < 2; n++) {
    host.lobby.start(8);
    run(all, 0.5);
    host.host.game.world.phase = 'over';
    host.lobby.finish();
    run(all, 0.5);
  }
  host.lobby.start(8);
  run(all, 1);
  for (const b of all) expect([b.name, b.session?.world.players.length, b.starts]).toEqual([b.name, 8, 3]);
  const { game } = host.host, w = game.world, rng = makeRng(5);
  Object.assign(w, { phase: 'play', killerWait: 0 });
  game.killer!.stun = 1e5;
  const { props, items } = (game as any).physics as Record<string, { setLinvel(v: object, wake: boolean): void; setAngvel(v: object, wake: boolean): void }[]>;
  for (const body of [...props, ...items]) for (const set of ['setLinvel', 'setAngvel'] as const) body[set]({ x: rng() * 4 - 2, y: rng() * 3, z: rng() * 4 - 2 }, true);
  all.forEach((b, i) => { b.keys = { mx: Math.sin(i), mz: Math.cos(i), yaw: i }; });
  // Far more than it says in a match, so that it stays too big however light a save becomes.
  const story = (game as any).story as { used: Set<string> };
  for (let i = 0; i < 260; i++) story.used.add(`Line ${i}: ${Array.from({ length: 30 }, () => String.fromCharCode(97 + Math.floor(rng() * 26))).join('')}`);
  await flow(all, 9);
  return { net, host, all, g: all.slice(1), w, seats: all.map((b) => b.session!.me), roles: w.players.map((p) => p.role) };
}
type Room = Awaited<ReturnType<typeof late>>;
/** All seven in one match, each in their own body, and it is the one from before. */
function goesOn({ g, seats, roles }: Room, time: number): void {
  const heirs = g.filter((b) => b.session instanceof HostSession);
  expect(heirs.map((b) => b.name)).toHaveLength(1);
  const { world } = heirs[0].host.game;
  expect(world.players.map((p) => p.role)).toEqual(roles);
  expect(g.map((b) => b.session?.me)).toEqual(seats.slice(1));
  expect(world.time).toBeGreaterThan(time);
  for (const b of g) expect(Math.abs(b.session!.world.time - world.time)).toBeLessThan(1);
}
const biggest = (net: FakeNet) => Math.max(...net.log.filter((m) => m.sure).map((m) => JSON.stringify(m.message).length));

describe('a match of eight, too big for one message', () => {
  beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
  afterEach(() => void (vi.useRealTimers(), vi.restoreAllMocks()));

  const sealed = (net: FakeNet) => net.log.map((m) => m.message as any).filter((m) => m.t === 'sealed');
  /** The next one is on its way, and only its first part has gone out. */
  const halfway = async ({ net, all }: Room) => {
    const before = sealed(net).length;
    await flow(all, 12, () => sealed(net).length > before && sealed(net).at(-1).part === 0);
    expect([sealed(net).length > before, sealed(net).at(-1).part]).toEqual([true, 0]);
  };

  it('goes on when somebody comes in halfway through sending it, and the page of the host is gone halfway through the next', async () => {
    const room = await late(6);
    const { net, host, all, g, w, seats } = room;
    await halfway(room);
    const { set, of } = sealed(net).findLast((m) => m.part === m.of - 1);
    // Three friends get it.
    const size = sealed(net).filter((m) => m.set === set).reduce((sum, m) => sum + m.data.length, 0) / 3;
    // It is too big, or this test shows nothing.
    expect(size).toBeGreaterThan(32768);
    expect(of).toBeGreaterThan(2);
    expect(biggest(net)).toBeLessThan(16000);
    const eighth = new Tab(net, 'Eighth');
    all.push(eighth);
    g.push(eighth);
    await flow(all, 2);
    seats.push(eighth.session!.me);
    // Nothing of the match before it is over: they could be somebody's second tab.
    expect(net.log.filter((m) => m.to.startsWith('Eighth') && ['sealed', 'heir'].includes((m.message as any).t))).toEqual([]);
    await halfway(room);
    const { time } = w;
    host.crash();
    let from: number | undefined;
    await flow(g, 40, () => (from = g.find((b) => b.session instanceof HostSession)?.session!.world.time));
    // A few seconds of it are lost, no more.
    expect(from).toBeGreaterThan(time - 8);
    expect(from).toBeLessThan(time);
    await flow(g, 7);
    goesOn(room, from!);
  });

  it('goes on when the host leaves', async () => {
    const room = await late();
    const { time } = room.w;
    let left: boolean | undefined;
    void room.host.lobby.handOver().then((taken) => { left = taken; });
    await breathe();
    room.host.session = undefined;
    await flow(room.g, 12);
    expect(left).toBe(true);
    goesOn(room, time);
    expect(biggest(room.net)).toBeLessThan(16000);
  });
});

describe('parts', () => {
  const text = Array.from({ length: 41000 }, (_, i) => String.fromCharCode(97 + (i * 7) % 26)).join('');
  it('are whole or nothing, in any order, and the newest text counts', () => {
    const [a, b] = [cut(text)!, cut(`${text}!`)!];
    const parts = new Parts();
    for (const p of a.slice(1)) expect(parts.add(p)).toBeUndefined();
    // The rest of the first never comes.
    const all = [...b].reverse().map((p) => parts.add(p));
    expect(all.pop()).toBe(`${text}!`);
    expect(all.every((v) => v === undefined)).toBe(true);
    expect(parts.add(a[0])).toBeUndefined();
    expect(parts.add(cut('small')![0])).toBe('small');
  });
  it('take nothing that is none, and hold no more than one text', () => {
    const parts = new Parts();
    const [good] = cut(text)!;
    for (const bad of [{}, { of: 1e9 }, { of: 0 }, { of: 1.5 }, { part: -1 }, { part: 4 }, { part: NaN }, { set: 'x' }, { data: 5 }, { data: 'x'.repeat(12001) }]) expect(parts.add((Object.keys(bad).length ? { ...good, ...bad } : {}) as any)).toBeUndefined();
    for (let set = 1; set < 500; set++) parts.add({ ...good, set });
    expect(JSON.stringify(parts).length).toBeLessThan(13000);
    expect(cut('x'.repeat(200_000))).toBeUndefined();
  });
});
