/** The host leaves while the first friend has locked their phone. */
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
/** Sealing takes real time, whatever the pretend clock says. */
const breathe = sealed;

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

/** As the button does it (main.ts, leaveRoom). */
async function leave(b: Tab, rest: Tab[]): Promise<void> {
  const taken = b.lobby.handOver();
  for (let i = 0; i < 20; i++) await breathe();
  await flow(rest, 0.5);
  // A bigger match goes in more parts, and the line closes later.
  let over = false;
  void taken.then(() => { over = true; });
  await breathe();
  while (!over) await flow(rest, 0.25);
  if (!(await taken)) b.lobby.close();
  b.session = undefined;
}

it('the match goes to the friend who is awake, and not to a locked phone', async () => {
  const { net, host, all, g, w } = match(2);
  await flow(all, 3);
  // Whoever is first in the line, which is not always who came first.
  const line = (host.lobby as unknown as { next: string[] }).next;
  const first = g.find((b) => `${b.name}1` === line[0])!;
  const awake = g.find((b) => b !== first)!;
  const roles = w.players.map((p) => p.role);
  // The page stands still, and nothing that is sent to it is read.
  net.cut.add(line[0]);
  await flow([host, awake], 4);
  await leave(host, [awake]);
  const took = await flow([awake], 10, () => awake.session instanceof HostSession);
  expect([awake.lobby.hosting, awake.host.game.world.players.map((p) => p.role)]).toEqual([true, roles]);
  expect(took).toBeLessThan(5);
  expect(first.lobby.hosting).toBe(false);
});
