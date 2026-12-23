/**
 * A room of friends with the worst luck: pages reload, crash, sleep and leave at any moment, the host's too, also while the match
 * starts, while the totem asks, while the boat goes and on the results. Then it goes quiet, and everything must be in order.
 * The same number gives the same storm: `VITE_ROOMS=17 VITE_ROOM_COUNT=1 npx vitest run test/roomstorm.test.ts`.
 */
import { vi } from 'vitest';
import { Lobby, type LobbyEvents, type Member } from '../src/net/lobby';
import { GuestSession, HostSession, type Session } from '../src/net/session';
import { IN_BOAT, TICK, idleInput, type Input } from '../src/sim/game';
import { HELM, PIER_SIZE, makeRng, setMovable } from '../src/sim/island';
import { propSolids } from '../src/sim/props';
import { FakeNet } from './fakenet';
import { sameLuck } from './play';

const CODE = 'ABCDE';
const real = setTimeout;
/** Sealing takes real time, whatever the pretend clock says. */
const breathe = () => new Promise<void>((done) => void real(done, 3));

/** A page as main.ts runs it. */
class Page {
  session?: Session;
  lobby!: Lobby;
  pack?: string;
  /** The page has said that this room is its own to host. */
  owner: boolean;
  reason = '';
  open = false;
  asleep = 0;
  count = 0;
  finished = false;
  members: Member[] = [];
  keys: (tick: number) => Partial<Input> = () => ({});
  ticks = 0;
  writtenAt = 0;
  constructor(readonly net: FakeNet, readonly name: string, owner: boolean) {
    this.owner = owner;
    this.enter();
  }
  enter(): void {
    this.open = true;
    this.reason = '';
    this.session = undefined;
    const hosting = this.owner && !(this.pack && performance.now() - this.writtenAt > 12000);
    const pack = this.owner ? this.pack : undefined;
    const on: LobbyEvents = {
      members: (list, playing) => {
        this.members = list;
        if (!playing && !this.lobby?.hosting) this.session = undefined;
      },
      start: (s) => { this.session = s; },
      closed: (why) => { this.reason = why || 'closed'; this.session = undefined; },
      waiting: () => undefined,
      keep: (p) => { this.pack = p; this.owner = true; this.writtenAt = performance.now(); },
      moved: (mine) => { this.owner = mine; if (!mine) this.pack = undefined; },
    };
    this.lobby = new Lobby(CODE, hosting, { name: this.name, look: 1 }, on, this.net.join(`${this.name}${++this.count}`), `key-${this.name}`, pack);
  }
  get id() { return `${this.name}${this.count}`; }
  close(): void { this.open = false; this.lobby.close('', true); this.session = undefined; }
  crash(): void {
    const { pack, owner, writtenAt } = this;
    this.net.kill(CODE, this.id);
    this.open = false;
    this.lobby.close('', true);
    Object.assign(this, { pack, owner, writtenAt, session: undefined });
  }
  async leave(): Promise<void> {
    this.open = false;
    const { lobby } = this;
    this.session = undefined;
    if (!(await lobby.handOver())) lobby.close('', true);
  }
  tick(): void {
    if (!this.session || !this.open || this.asleep > 0) return;
    if (this.session instanceof HostSession) setMovable(propSolids(this.session.game.world.props));
    if (this.lobby.hosting || !this.lobby.awaited) this.session.tick({ ...idleInput(), ...this.keys(this.ticks++), here: true });
    this.session.frame(1);
  }
}

export async function roomStorm(number: number, seconds = 45): Promise<{ faults: string[]; log: string[] }> {
  sameLuck(number + 1);
  const rng = makeRng(number * 131 + 5);
  const net = new FakeNet({ delay: 15 + rng() * 80, jitter: rng() * 50, loss: rng() * 0.06 }, number + 1);
  const pages = [new Page(net, 'A', true)];
  const friends = 1 + (number % 4);
  const names = 'BCDEFGH';
  const log: string[] = [];
  const faults: string[] = [];
  let clock = 0;
  const note = (what: string) => log.push(`${clock.toFixed(1)} ${what}`);
  const flow = async (s: number) => {
    for (let t = 0; t < s; t += 0.25) {
      for (let k = 0; k < 15; k++) {
        for (const p of pages) p.tick();
        vi.advanceTimersByTime(TICK * 1000);
      }
      await breathe();
      clock += 0.25;
      for (const p of pages) if (p.asleep > 0 && (p.asleep -= 0.25) <= 0) { note(`${p.name} wakes`); if (p.open) p.lobby.wake(); }
    }
  };
  const walk = (p: Page) => {
    const o = rng() * 6;
    const often = 20 + Math.floor(rng() * 90);
    p.keys = (k) => ({ yaw: o + k / 90, mx: Math.sin(o + k / 90), mz: Math.cos(o + k / 90), sprint: k % 200 < 50, jump: k % 130 < 3, act: k % often === 0, tapUse: k % often === 3, feed: k % often === 9, grab: k % 300 < 60 });
  };
  const hosts = () => pages.filter((p) => p.open && p.lobby.hosting);
  const running = () => hosts().find((p) => p.session instanceof HostSession);
  await flow(1);
  for (let i = 0; i < friends; i++) pages.push(new Page(net, names[i], false));
  pages.forEach(walk);
  await flow(1.5);
  pages[0].lobby.start(5);
  let next = clock + rng() * 5;
  while (clock < seconds) {
    await flow(0.25);
    if (clock < next) continue;
    next = clock + 0.5 + rng() * 6;
    const p = pages[Math.floor(rng() * pages.length)];
    const what = rng();
    const host = running();
    if (!p.open) { note(`${p.name} is back`); p.enter(); continue; }
    if (what < 0.16) { note(`${p.name} reloads`); p.close(); await flow(rng() * 1.5); p.enter(); }
    else if (what < 0.28) { note(`${p.name} crashes`); p.crash(); }
    else if (what < 0.38) { note(`${p.name} leaves`); void p.leave(); }
    else if (what < 0.5) { p.asleep = 1 + rng() * 40; note(`${p.name} sleeps ${p.asleep.toFixed()} s`); }
    else if (what < 0.58 && pages.length < 8) { const q = new Page(net, names[pages.length - 1], false); pages.push(q); walk(q); note(`${q.name} comes`); }
    else if (what < 0.7 && host) {
      const { game } = host.session as HostSession;
      const { world } = game;
      if (world.phase !== 'play') continue;
      const moment = Math.floor(rng() * 4);
      note(['the totem asks', 'the boat goes', 'the match ends', 'everybody down'][moment]);
      if (moment === 0) { const q = world.players.find((o) => o.role === 'survivor' && o.status === 'up'); if (q) Object.assign(q, { deal: 1, dealTime: 10 }); }
      if (moment === 1) {
        for (const i of game.parts) { game.physics.takeItem(i.id); if (i.holder >= 0) world.players[i.holder].carry = -1; i.holder = IN_BOAT; }
        world.engine = 1;
        world.sailing = 1 + rng() * 6;
        const q = world.players.find((o) => o.role === 'survivor' && o.status === 'up');
        if (q) Object.assign(q, { x: HELM.x, z: HELM.z, y: PIER_SIZE.top + 0.3 });
      }
      if (moment === 2) world.phase = 'over';
      if (moment === 3) for (const q of world.players) if (q.role !== 'killer') Object.assign(q, { status: 'down', hp: 0, bleed: 3, carry: q.carry });
    } else if (what < 0.85) {
      const h = hosts()[0];
      if (!h || h.asleep > 0) continue;
      const over = h.session?.world.phase === 'over';
      if (h.session && !over) continue;
      note(`${h.name} starts the next`);
      h.lobby.finish();
      h.session = undefined;
      await flow(rng() < 0.5 ? 0.25 : 0.5);
      if (h.open && h.lobby.hosting) h.lobby.start(5);
    }
  }
  // Now it goes quiet.
  note('quiet');
  for (const p of pages) { p.asleep = 0; if (p.open) p.lobby.wake(); }
  await flow(2);
  for (const p of pages) if (!p.open || p.reason) p.enter();
  net.weather = { delay: 30 };
  await flow(45);
  const say = (what: string) => faults.push(`${what}`);
  const h = hosts();
  if (h.length !== 1) say(`${h.length} hosts: ${h.map((p) => p.name)}`);
  const host = h[0];
  if (host) {
    // Whatever became of it, the next round is for everybody.
    host.lobby.finish();
    host.session = undefined;
    await flow(1);
    host.lobby.start(5);
    await flow(8);
    const w = (host.session as unknown as HostSession).game.world;
    const seats = new Map<number, string>();
    for (const p of pages) {
      p.keys = () => ({});
      if (p === host) continue;
      if (p.reason) { say(`${p.name} is out: ${p.reason}`); continue; }
      if (!p.session) { say(`${p.name} has no match`); continue; }
      if (!(p.session instanceof GuestSession)) { say(`${p.name} plays alone`); continue; }
      if (p.session.match !== (host.session as unknown as HostSession).match) { say(`${p.name} is in an old match`); continue; }
      if (seats.has(p.session.me)) say(`${p.name} and ${seats.get(p.session.me)} in one body`);
      seats.set(p.session.me, p.name);
    }
    await flow(3);
    for (const p of pages) {
      if (p === host || !(p.session instanceof GuestSession)) continue;
      const [mine, theirs] = [w.players[p.session.me], p.session.world.players[p.session.me]];
      if (mine.bot) say(`${p.name}'s body is a bot`);
      if (mine.limp <= 0 && mine.status === 'up' && Math.hypot(mine.x - theirs.x, mine.z - theirs.z) > 0.1) say(`${p.name} is off by ${Math.hypot(mine.x - theirs.x, mine.z - theirs.z).toFixed(2)}`);
      if (p.session.silence > 1) say(`${p.name} hears nothing`);
      if (p.lobby.awaited) say(`${p.name} still waits for ${p.lobby.awaited}`);
      if (JSON.stringify(p.members) !== JSON.stringify(host.members)) say(`${p.name} sees another list`);
    }
    w.players.forEach((q) => { if (q.id && !q.bot && !seats.has(q.id)) say(`${q.name}'s body is nobody's`); });
  }
  for (const p of pages) p.lobby.close();
  vi.clearAllTimers();
  return { faults, log };
}
