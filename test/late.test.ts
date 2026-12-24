/** Coming late, and a host whose phone is locked before the match. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { Lobby, type LobbyEvents, type Member } from '../src/net/lobby';
import { HostSession, type Session } from '../src/net/session';
import { TICK, idleInput, type Input } from '../src/sim/game';
import { setMovable } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { propSolids } from '../src/sim/props';
import { FakeNet } from './fakenet';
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
  fresh?: number;
  keys: Partial<Input> = {};
  constructor(readonly net: FakeNet, readonly name: string, readonly hosting = false, readonly resting = false, fresh?: number) {
    this.fresh = fresh;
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
    this.lobby = new Lobby(CODE, hosting, { name: this.name, look: this.look, ...(this.fresh && { fresh: this.fresh }) }, on, this.net.join(`${this.name}${++this.count}`), `key-${this.name}`, this.pack, resting);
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
    await sealed();
  }
  return seconds;
}
function room(guests: number) {
  const net = new FakeNet({ delay: 20, jitter: 10 });
  const host = new Tab(net, 'Host', true);
  const all = [host, ...Array.from({ length: guests }, (_, i) => new Tab(net, `G${i + 1}`))];
  run(all, 1);
  return { net, host, all, g: all.slice(1) };
}
/** Their phone is locked: the line dies after a while, and they say nothing. */
function lock(net: FakeNet, b: Tab, others: Tab[], ms: number) {
  const id = `${b.name}${b.count}`;
  net.cut.add(id);
  setTimeout(() => { for (const o of others) net.flap(CODE, `${o.name}${o.count}`, id, 1e9); }, 5000);
  setTimeout(() => { net.cut.delete(id); b.lobby.wake(); }, ms);
}


const plain = (b: Tab) => (b.lobby as unknown as { here: Member[] }).here.map((m) => m.fresh ?? 0);

it('a new friend who comes in the middle of a match has had it, and only once', () => {
  const { net, host, all } = room(1);
  host.lobby.start(5);
  run(all, 1);
  const late = new Tab(net, 'Late', false, false, 2);
  run([...all, late], 1);
  expect(late.session).toBeDefined();
  expect(plain(host)).toEqual([0, 0, 1]);
  // The line breaks, and they are back in the same match.
  late.lobby.close('', true);
  run(all, 1);
  late.open();
  run([...all, late], 1);
  expect(late.session).toBeDefined();
  expect(plain(host)).toEqual([0, 0, 1]);
});

it('the first night is no match yet', () => {
  const { net, host, all } = room(1);
  host.lobby.start(5, true);
  run(all, 1);
  const late = new Tab(net, 'Late', false, false, 2);
  run([...all, late], 1);
  expect(late.session).toBeDefined();
  expect(plain(host)).toEqual([0, 0, 2]);
});

it('whoever found no body gets one as soon as a computer player is on their feet again', async () => {
  const { net, host, all } = room(2);
  host.lobby.start(4);
  run(all, 1);
  const bots = host.host.game.world.players.filter((p) => p.bot && p.role !== 'killer');
  expect(bots.length).toBeGreaterThan(0);
  for (const p of bots) p.status = 'down';
  const late = new Tab(net, 'Late');
  await flow([...all, late], 5);
  expect(late.session).toBeUndefined();
  bots[0].status = 'up';
  await flow([...all, late], 3);
  expect(late.session?.me).toBe(bots[0].id);
  expect(late.starts).toBe(1);
});

it('a host who locks the phone for a minute before the match finds everybody still there', () => {
  const { net, host, all, g } = room(2);
  lock(net, host, g, 60_000);
  run(all, 90);
  expect(g.map((b) => b.reason)).toEqual(['', '']);
  expect(host.lobby.who).toHaveLength(3);
});
