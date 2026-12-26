/** The host leaves and gives the room to one friend, whose line changes at that very moment. The next one takes it, and there is one host. */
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


/** A match is on, but the friends are not in it yet: their pages still load. There the host presses Leave. */
async function goes(friends: number, yours: (heir: Tab) => void): Promise<{ g: Tab[]; heir: Tab }> {
  const { host, all, g } = match(friends);
  await flow(all, 6);
  for (const b of g) {
    (b.lobby as unknown as { guest: unknown }).guest = undefined;
    b.session = undefined;
  }
  const lobby = host.lobby as unknown as { closed: boolean; tell(peer: string, message: { t: string }): void };
  const tell = lobby.tell.bind(host.lobby);
  let heir: Tab | undefined;
  lobby.tell = (peer, message) => {
    if (message.t === 'yours' && !heir) yours(heir = g.find((b) => peer.startsWith(b.name))!);
    tell(peer, message);
  };
  void host.lobby.handOver().then((taken) => { if (!taken) host.lobby.close(); });
  for (let i = 0; i < 20 && !heir; i++) await breathe();
  await flow(g, 2);
  expect(lobby.closed).toBe(true);
  return { g, heir: heir! };
}
type Inside = { become(pack: string, more: number): void };
const hosts = (g: Tab[]) => g.filter((b) => b.lobby.hosting).length;
const one = (g: Tab[]) => {
  expect(g.map((b) => b.reason)).toEqual(g.map(() => ''));
  expect(hosts(g)).toBe(1);
  expect((g.find((b) => b.lobby.hosting)!.lobby as unknown as { guests: Map<string, unknown> }).guests.size).toBe(g.length - 1);
};

it('the chosen friend takes the room, and nobody else', async () => {
  const { g, heir } = await goes(3, () => undefined);
  await flow(g, 16);
  one(g);
  expect(heir.lobby.hosting).toBe(true);
});
it.each([2, 3])('of %i friends the next one takes it when the chosen one dials anew at that moment', async (friends) => {
  const { g } = await goes(friends, (heir) => heir.lobby.wake());
  const took = await flow(g, 30, () => hosts(g));
  expect(took).toBeLessThan(16);
  await flow(g, 3);
  one(g);
});
it('of 5 friends the next one takes it when the chosen one never does', async () => {
  const { g, heir } = await goes(5, (h) => { (h.lobby as unknown as Inside).become = () => undefined; });
  expect(await flow(g, 30, () => hosts(g))).toBeLessThan(16);
  await flow(g, 12);
  one(g);
  expect(heir.lobby.hosting).toBe(false);
});
it.each([13])('and there is one host in the end when the chosen one takes it only after %i s', async (late) => {
  const { g } = await goes(3, (heir) => {
    const to = heir.lobby as unknown as Inside, take = to.become.bind(heir.lobby);
    to.become = (pack, more) => void setTimeout(() => { if (!heir.lobby.hosting && !(heir.lobby as unknown as { hostPeer: string }).hostPeer) take(pack, more); }, late * 1000);
  });
  await flow(g, 24);
  one(g);
});

it('a host who presses Leave can type the code half a minute later and get the same body', async () => {
  const { host, g } = match(3);
  const seat = host.session!.me;
  const gone = host.lobby.handOver();
  await flow(g, 2);
  expect(await gone).toBe(true);
  const heir = g.find((b) => b.lobby.hosting)!;
  for (const b of g) if (b !== heir) {
    await b.lobby.handOver();
    b.lobby.close('', true);
  }
  run([heir], 28);
  host.open(false);
  run([heir, host], 1);
  expect(host.session?.me).toBe(seat);
  expect(heir.host.game.world.players[seat].bot).toBe(false);
});
