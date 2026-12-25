/** A host who is there and slow: single lines to friends break for a while, or everything of theirs comes late. */
import { Lobby, type LobbyEvents, type Member } from '../src/net/lobby';
import { HostSession, type Session } from '../src/net/session';
import { TICK, idleInput } from '../src/sim/game';
import { setMovable } from '../src/sim/island';
import { propSolids } from '../src/sim/props';
import { vi } from 'vitest';
import { FakeNet } from './fakenet';
import { sealed } from './sealing';

const CODE = 'ABCDE';
type Room = Map<string, { left(id: string): void }>;
type Within = { rooms: Map<string, Room>; carry(...a: any[]): void; meet(room: Room, id: string, other: string): void };
const pair = (a: string, b: string) => [a, b].sort().join();
const who = (id: string) => id.replace(/\d+$/, '');

export class Lines extends FakeNet {
  private broken = new Set<string>();
  /** Until when nothing of theirs gets through, in or out. It comes afterwards. */
  stall = new Map<string, number>();
  constructor() {
    super({ delay: 20, jitter: 10 });
    const me = this as unknown as Within;
    const [carry, meet] = [me.carry.bind(this), me.meet.bind(this)];
    me.carry = (from, to, room, message, sure, size, arrive) => {
      if (this.broken.has(pair(who(from), who(to)))) return;
      const late = Math.max(this.stall.get(who(from)) ?? 0, this.stall.get(who(to)) ?? 0) - performance.now();
      if (late > 0) return void setTimeout(() => carry(from, to, room, message, sure, size, arrive), late);
      carry(from, to, room, message, sure, size, arrive);
    };
    me.meet = (room, id, other) => { if (!this.broken.has(pair(who(id), who(other)))) meet(room, id, other); };
  }
  lose(a: string, b: string, seconds: number): void {
    const room = () => (this as unknown as Within).rooms.get(CODE)!;
    const ends = () => [...room().keys()].filter((id) => [a, b].includes(who(id)));
    this.broken.add(pair(a, b));
    const [x, y] = ends();
    room().get(x)?.left(y);
    room().get(y)?.left(x);
    setTimeout(() => {
      this.broken.delete(pair(a, b));
      const [x, y] = ends();
      if (!x || !y) return;
      (this as unknown as Within).meet(room(), x, y);
      (this as unknown as Within).meet(room(), y, x);
    }, seconds * 1000);
  }
}

export class Tab {
  session?: Session;
  lobby: Lobby;
  seen: string[] = [];
  constructor(net: Lines, readonly name: string, hosting = false) {
    let n = 0;
    const on: LobbyEvents = {
      members: (_list: Member[], playing) => { if (!playing && !this.lobby?.hosting) this.session = undefined; },
      start: (s) => { this.session = s; const p = s.world.players[s.me]; this.seen.push(`${s instanceof HostSession ? 'host' : 'guest'} ${p.id} ${p.role}`); },
      closed: () => { this.session = undefined; },
      waiting: () => undefined,
    };
    this.lobby = new Lobby(CODE, hosting, { name, look: 1 }, on, (...a) => net.join(`${name}${++n}`)(...a), `key-${name}`);
  }
  get inside() { return this.lobby as unknown as { host?: HostSession; alone?: HostSession; guests: Map<string, unknown>; term: number; hostPeer: string }; }
  get runs(): boolean { return !!this.inside.host && this.inside.host.world.phase !== 'over'; }
  tick(): void {
    if (!this.session) return;
    if (this.session instanceof HostSession) setMovable(propSolids(this.session.game.world.props));
    if (this.lobby.hosting || !this.lobby.awaited) this.session.tick(idleInput());
    this.session.frame(1);
  }
}
export async function flow(all: Tab[], seconds: number, each?: () => void): Promise<void> {
  for (let t = 0; t < seconds; t += 0.25) {
    for (let u = 0; u < 0.25; u += TICK) { for (const b of all) b.tick(); vi.advanceTimersByTime(TICK * 1000); }
    await sealed();
    each?.();
  }
}
export async function match(guests: number) {
  const net = new Lines(), host = new Tab(net, 'Host', true), all = [host, ...Array.from({ length: guests }, (_, i) => new Tab(net, 'BCDEFGH'[i]))];
  await flow(all, 1);
  host.lobby.start(guests + 1);
  await flow(all, 1);
  const { game } = host.session as HostSession;
  Object.assign(game.world, { phase: 'play', killerWait: 0 });
  game.killer!.stun = 1e5;
  await flow(all, 5);
  return { net, host, all, g: all.slice(1) };
}
