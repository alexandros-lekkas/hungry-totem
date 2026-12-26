/** Browsers and the internet between them, in one process and on a pretend clock. */
import { vi } from 'vitest';
import type { Connect, LinkEvents } from '../src/net/link';
import { Lobby, type LobbyEvents, type Member } from '../src/net/lobby';
import { GuestSession, HostSession, type Session } from '../src/net/session';
import { TICK, idleInput, type Input } from '../src/sim/game';
import { makeRng, movable, setMovable } from '../src/sim/island';
import { propSolids } from '../src/sim/props';

export interface Weather {
  /** One way, in milliseconds. */
  delay?: number;
  jitter?: number;
  loss?: number;
}
export type Heard = { from: string; to: string; message: unknown; sure: boolean };

const crates = new WeakMap<Session, typeof movable>();
/** All browsers of a test share one island, but each has its own crates: a host finds them as its last tick left them. */
export function tickAlone(session: Session, input: Input): void {
  if (session instanceof HostSession) setMovable(crates.get(session) ?? propSolids(session.game.world.props));
  session.tick(input);
  if (session instanceof HostSession) crates.set(session, movable);
}

/** Every WebRTC message carries about this much more: IP, UDP, DTLS and SCTP. */
const OVERHEAD = 28 + 29 + 28;

const delayOf = (net: FakeNet) => net.weather.delay ?? 1;

export class FakeNet {
  weather: Weather;
  /** Everything ever sent, so a test can look for things that should not be there. */
  log: Heard[] = [];
  keep = false;
  bytes = new Map<string, { up: number; down: number }>();
  private rooms = new Map<string, Map<string, LinkEvents>>();
  private rng: () => number;
  private count = 0;
  private last = new Map<string, number>();
  cut = new Set<string>();
  /** Nobody hears of anybody new. */
  deaf = false;
  /** As with real relays: whoever leaves the room and enters it again under the same name is not found by those they had met, for so many ms. */
  stale = 0;
  private met = new Map<string, number>();
  /** Pairs whose networks do not let them connect, as `a>b`. The first one is told. */
  refused = new Set<string>();

  constructor(weather: Weather = {}, seed = 1) {
    this.weather = weather;
    this.rng = makeRng(seed);
  }

  private carry(from: string, to: string, room: Map<string, LinkEvents>, message: unknown, sure: boolean, size: number, arrive: (on: LinkEvents) => void): void {
    if (this.keep) this.log.push({ from, to, message, sure });
    const add = (who: string, way: 'up' | 'down') => {
      const b = this.bytes.get(who) ?? { up: 0, down: 0 };
      b[way] += size + OVERHEAD;
      this.bytes.set(who, b);
    };
    add(from, 'up');
    const { delay = 1, jitter = 0, loss = 0 } = this.weather;
    let wait = delay + this.rng() * jitter;
    // What must arrive is sent again when it is lost, and holds up what follows it.
    while (this.rng() < loss) {
      if (!sure) return;
      wait += 2 * delay + 200;
    }
    const line = `${from}>${to}${sure}`;
    const now = performance.now();
    if (sure) {
      wait = Math.max(wait, (this.last.get(line) ?? 0) - now + 0.01);
      this.last.set(line, now + wait);
    }
    setTimeout(() => {
      const on = room.get(to);
      if (!on || !room.has(from) && !sure || this.cut.has(from) || this.cut.has(to)) return;
      add(to, 'down');
      arrive(on);
    }, wait);
  }

  /** Whoever really made the room. `link.ts` proves it with `proof.ts`; here it is simply known. */
  private hosts = new Set<LinkEvents>();

  join = (id = `peer${++this.count}`): Connect => (code, hosting, on) => {
    if (hosting) this.hosts.add(on);
    const room = this.rooms.get(code) ?? new Map<string, LinkEvents>();
    this.rooms.set(code, room);
    for (const [other, theirs] of this.deaf ? [] : room) {
      setTimeout(() => {
        if (room.get(other) !== theirs || room.get(id) !== on) return;
        const pair = [id, other].sort().join();
        if (this.stale && this.met.has(pair) && performance.now() - this.met.get(pair)! < this.stale) return;
        this.met.set(pair, performance.now());
        if (this.refused.has(`${id}>${other}`)) return on.failed('peer');
        this.meet(room, id, other);
        this.meet(room, other, id);
      }, 20);
    }
    room.set(id, on);
    return {
      tell: (peer, message) => {
        const text = JSON.stringify(message);
        // link.ts takes nothing longer than this, and says nothing about it.
        if (text.length > 32768) return;
        this.carry(id, peer, room, JSON.parse(text), true, text.length, (to) => to.told(id, JSON.parse(text)));
      },
      toss: (peer, message) => {
        const copy = message.slice();
        this.carry(id, peer, room, copy, false, copy.length, (to) => to.tossed(id, copy));
      },
      drop: (other) => {
        room.get(id)?.left(other);
        setTimeout(() => room.get(other)?.left(id), delayOf(this));
        if (!this.stale) setTimeout(() => { if (room.get(id) === on && room.has(other)) { this.meet(room, id, other); this.meet(room, other, id); } }, 1000);
      },
      ask: (other) => {
        const theirs = room.get(other);
        if (theirs && this.hosts.has(theirs)) setTimeout(() => { if (room.get(id) === on && room.get(other) === theirs) on.host(other); }, 2 * delayOf(this));
      },
      lead: () => {
        this.hosts.add(on);
        for (const [other, theirs] of room) if (other !== id) setTimeout(() => { if (room.get(id) === on && room.get(other) === theirs && !this.cut.has(id) && !this.cut.has(other)) theirs.host(id); }, this.weather.delay ?? 1);
      },
      close: () => {
        room.delete(id);
        setTimeout(() => { if (!room.has(id)) for (const other of room.values()) other.left(id); }, (this.weather.delay ?? 1) + 5);
      },
    };
  };

  /** `id` finds `other`, and hears a moment later whether that is the host. */
  private meet(room: Map<string, LinkEvents>, id: string, other: string): void {
    const [on, theirs] = [room.get(id)!, room.get(other)!];
    on.joined(other);
    if (this.hosts.has(theirs)) setTimeout(() => { if (room.get(id) === on && room.get(other) === theirs) on.host(other); }, 2 * (this.weather.delay ?? 1));
  }

  /** Only `id` sees the line to `other` break. A moment later it is there again. */
  flap(code: string, id: string, other: string, ms = 1000): void {
    const room = this.rooms.get(code)!;
    room.get(id)?.left(other);
    setTimeout(() => { if (room.has(id) && room.has(other)) this.meet(room, id, other); }, ms);
  }

  /** Their computer dies without a word. The others notice after a while. */
  kill(code: string, id: string): void {
    const room = this.rooms.get(code)!;
    room.delete(id);
    setTimeout(() => { for (const other of room.values()) other.left(id); }, 5000);
  }
}

export class Browser {
  session?: Session;
  lobby: Lobby;
  members: Member[] = [];
  running = false;
  reason = '';
  waits = 0;
  starts = 0;
  press: (tick: number) => Partial<Input> = () => ({});
  ticks = 0;
  asleep = false;

  constructor(net: FakeNet, code: string, hosting: boolean, readonly name: string, readonly id = name, key = `key-${name}`) {
    const on: LobbyEvents = {
      members: (list, playing) => {
        this.members = list;
        this.running = playing;
        if (!hosting && !playing) this.session = undefined;
      },
      start: (s) => {
        this.session = s;
        this.starts++;
      },
      closed: (reason) => {
        this.reason = reason;
        this.session = undefined;
      },
      waiting: () => {
        this.waits++;
        this.session = undefined;
      },
    };
    this.lobby = new Lobby(code, hosting, { name, look: 1 }, on, net.join(id), key);
  }

  get host(): HostSession {
    return this.session as HostSession;
  }
  get guest(): GuestSession {
    return this.session as GuestSession;
  }

  tick(): void {
    if (!this.session || this.asleep) return;
    tickAlone(this.session, { ...idleInput(), ...this.press(this.ticks++) });
  }

  frame(): void {
    if (this.asleep) return;
    this.session?.frame(1);
  }
}

/** Lets time pass for everybody. */
export function run(browsers: Browser[], seconds: number, each?: (ms: number) => void): void {
  const step = TICK * 1000;
  for (let t = 0; t < seconds * 1000; t += step) {
    for (const b of browsers) b.tick();
    vi.advanceTimersByTime(step);
    for (const b of browsers) b.frame();
    each?.(t);
  }
}

/** Runs about, jumps and looks around, the same way for the same seed. */
export function wander(seed: number): (tick: number) => Partial<Input> {
  const rng = makeRng(seed);
  let way = rng() * 6.28;
  let sprint = false;
  return (tick) => {
    if (tick % 45 === 0) {
      way += (rng() - 0.5) * 2;
      sprint = rng() < 0.5;
    }
    return { mx: Math.sin(way), mz: Math.cos(way), yaw: way, sprint, jump: tick % 90 < 4 };
  };
}
