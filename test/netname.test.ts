/** A page that has slept comes back under a new name (src/net/stale.ts), while the others may still hold its old line. */
import '../src/net/stale';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { Connect } from '../src/net/link';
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
    this.lobby = new Lobby(CODE, hosting, { name: this.name, look: this.look, ...(this.fresh && { fresh: this.fresh }) }, on, this.named, `key-${this.name}`, this.pack, resting);
  }
  /** As the library with rightTime (vite.config.ts): another name when the page has slept. Then the old line hangs on for a while. */
  private named: Connect = (code, hosting, on) => {
    if ((globalThis as unknown as { slept(): boolean }).slept() || !this.count) this.count++;
    const link = this.net.join(`${this.name}${this.count}`)(code, hosting, on);
    return { ...link, close: () => void setTimeout(() => link.close(), this.hangs) };
  };
  hangs = 0;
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

const seated = (host: Tab) => host.host.game.world.players.filter((p) => !p.bot).length;

it('a friend who slept in the middle of a match has the same body again, and nobody else moves', () => {
  const { host, all, g } = room(2);
  host.lobby.start(5);
  run(all, 2);
  const seats = g.map((b) => b.session!.me), roles = host.host.game.world.players.map((p) => p.role);
  const [away] = g;
  for (let n = 0; n < 3; n++) {
    away.hangs = 8000;
    const was = away.count;
    away.lobby.wake();
    expect(away.count).toBe(was + 1);
    expect(run(all, 10, () => away.session && !away.lobby.awaited && seated(host) === 3)).toBeLessThan(4);
    // Also when the old line is seen to be dead at last.
    run(all, 12);
    expect(g.map((b) => b.session!.me)).toEqual(seats);
    expect(host.host.game.world.players.map((p) => p.role)).toEqual(roles);
    expect(seated(host)).toBe(3);
    expect(host.lobby.who.length).toBe(3);
  }
});
it('a host who slept for a moment in a match goes on with it, with everybody in their own body', async () => {
  const { host, all, g } = room(2);
  host.lobby.start(5);
  run(all, 2);
  const seats = g.map((b) => b.session!.me), roles = host.host.game.world.players.map((p) => p.role), { time } = host.host.game.world;
  host.hangs = 8000;
  host.lobby.wake();
  await flow(all, 30, () => host.lobby.hosting && host.session && g.every((b) => b.session && !b.lobby.awaited));
  await flow(all, 10);
  const boss = all.find((b) => b.lobby.hosting)!;
  expect(all.filter((b) => b.lobby.hosting).length).toBe(1);
  expect(g.map((b) => b.session!.me)).toEqual(seats);
  expect(boss.host.game.world.players.map((p) => p.role)).toEqual(roles);
  expect(boss.host.game.world.time).toBeGreaterThan(time);
  expect(seated(boss)).toBe(3);
});
it('a host who slept in the waiting room is one person, and so are the friends', () => {
  const { host, all, g } = room(2);
  host.hangs = 8000;
  host.lobby.wake();
  expect(run(all, 20, () => host.lobby.who.length === 3)).toBeLessThan(12);
  run(all, 15);
  for (const b of all) expect(b.lobby.who.map((w) => w.name).sort()).toEqual(['G1', 'G2', 'Host']);
  host.lobby.start(5);
  run(all, 2);
  for (const b of g) expect(b.session).toBeDefined();
});
it('any other joining keeps its name', () => {
  const { all, g } = room(1);
  g[0].lobby.close('', true);
  g[0].open();
  run(all, 2);
  expect(g[0].count).toBe(1);
});
