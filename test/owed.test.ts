/** Whoever was let down is remembered from one match to the next. */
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

const owed = (b: Tab) => (b.host.game.weight as unknown as { owed: number[] }).owed.map((i) => b.host.game.world.players[i].name);
const grudges = (b: Tab) => { const { weight, world } = b.host.game; return [...weight.grudges].map(([to, { by, what }]) => [world.players[to].name, world.players[by].name, what]); };
function sold() {
  const all = match(2);
  const { w, host } = all;
  const [one, by] = w.players.filter((p) => !p.bot && p.name !== 'Host');
  host.host.game.weight.acts.push({ what: 'told', by: by.id, to: one.id, at: 5 });
  by.role = 'traitor';
  w.engine = 1;
  w.phase = 'over';
  return { ...all, one: one.name, by: by.name };
}
it('when the host goes back to the room and starts again', () => {
  const { host, all, one, by } = sold();
  run(all, 1);
  host.lobby.finish();
  host.session = undefined;
  run(all, 1);
  host.lobby.start(5);
  run(all, 0.5);
  expect(owed(host)).toEqual([one]);
  expect(grudges(host)).toEqual([[one, by, 'told']]);
  // Only for one match.
  host.host.game.world.phase = 'over';
  host.lobby.finish();
  host.lobby.start(5);
  expect(owed(host)).toEqual([]);
  expect(grudges(host)).toEqual([]);
});
it('and when a friend goes on as the host', async () => {
  const { host, all, g, one, by } = sold();
  await flow(all, 3);
  await leave(host, g);
  await flow(g, 5);
  const heir = g.find((b) => b.lobby.hosting)!;
  heir.lobby.finish();
  heir.lobby.start(5);
  expect(owed(heir)).toEqual([one]);
  expect(grudges(heir)).toEqual([[one, by, 'told']]);
});
it('a computer player who did it is found again by name', () => {
  const { host, all, w } = match(1);
  const [me, bot] = [w.players.find((p) => p.name === 'G1')!, w.players.findLast((p) => p.bot)!];
  host.host.game.weight.acts.push({ what: 'left', by: bot.id, to: me.id, at: 5 });
  Object.assign(w, { phase: 'over', engine: 1 });
  run(all, 0.5);
  host.lobby.finish();
  host.lobby.start(5);
  expect(grudges(host)).toEqual([['G1', bot.name, 'left']]);
});
