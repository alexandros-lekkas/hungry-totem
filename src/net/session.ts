/** A running match, as seen by one browser. */
import { Bots, turnTo } from '../sim/bots';
import {
  Game, TICK, idleInput, movePlayer,
  type GameEvent, type Input, type Player, type Seat, type World,
} from '../sim/game';
import { buildIsland } from '../sim/island';
import { copyMover, packInput, packWorld, unpackInput, type PackedInput, type Snapshot } from './wire';

export interface Session {
  me: number;
  /** What to draw. Players and items hold display positions after frame(). */
  world: World;
  /** Run one simulation tick with the local player's keys. */
  tick(input: Input): void;
  /** Update display positions. alpha is how far we are between two ticks. */
  frame(alpha: number): void;
  takeEvents(): GameEvent[];
}

const JUMP = 4;
const randomMap = () => crypto.getRandomValues(new Uint32Array(1))[0];

/** Copies positions for drawing, blending between ticks so motion stays smooth. */
class Display {
  private before: { x: number; y: number; z: number; yaw: number }[] = [];

  remember(players: Player[]): void {
    this.before = players.map(({ x, y, z, yaw }) => ({ x, y, z, yaw }));
  }

  blend(from: World, to: World, alpha: number): void {
    from.players.forEach((p, i) => {
      const out = (to.players[i] ??= { ...p });
      Object.assign(out, p);
      const b = this.before[i];
      if (!b || Math.abs(b.x - p.x) + Math.abs(b.z - p.z) > JUMP) return;
      out.x = b.x + (p.x - b.x) * alpha;
      out.y = b.y + (p.y - b.y) * alpha;
      out.z = b.z + (p.z - b.z) * alpha;
      out.yaw = turnTo(b.yaw, p.yaw, alpha);
    });
  }
}

interface Remote {
  seat: number;
  queue: { seq: number; input: Input }[];
  last: number;
}

const SNAP_EVERY = 3;

/** Runs the real match. Used for practice and by whoever hosts. */
export class HostSession implements Session {
  readonly game: Game;
  readonly world: World;
  private bots: Bots;
  private display = new Display();
  private remotes = new Map<string, Remote>();
  private mine: GameEvent[] = [];
  private outbox: GameEvent[] = [];
  private ticks = 0;
  private lastItems = '';

  constructor(seats: Seat[], peers: Map<string, number>, readonly me: number, seed: number,
    private send: (peer: string, message: Snapshot) => void, map = randomMap()) {
    this.game = new Game(seats, seed, map);
    this.bots = new Bots(this.game, seed);
    this.world = structuredClone(this.game.world);
    for (const [peer, seat] of peers) this.remotes.set(peer, { seat, queue: [], last: 0 });
  }

  receive(peer: string, inputs: unknown): void {
    const remote = this.remotes.get(peer);
    if (!remote || !Array.isArray(inputs)) return;
    for (const raw of inputs.slice(0, 12)) {
      const got = unpackInput(raw);
      const newest = remote.queue.at(-1)?.seq ?? remote.last;
      if (got && got.seq > newest && remote.queue.length < 40) remote.queue.push(got);
    }
  }

  drop(peer: string): void {
    const remote = this.remotes.get(peer);
    if (remote) this.game.leave(remote.seat);
    this.remotes.delete(peer);
  }

  tick(input: Input): void {
    const { game } = this;
    this.display.remember(game.world.players);
    for (const p of game.world.players) {
      if (p.id === this.me) game.drive(p, input);
      else if (p.bot) game.drive(p, this.bots.think(p));
    }
    for (const remote of this.remotes.values()) {
      const p = game.world.players[remote.seat];
      // Normally one input per tick. Two when a slow connection delivers a clump.
      for (let n = remote.queue.length > 5 ? 2 : 1; n > 0; n--) {
        const next = remote.queue.shift();
        if (!next) break;
        remote.last = next.seq;
        game.drive(p, next.input);
      }
    }
    game.step();
    for (const e of game.events) if (e.type === 'ping') this.bots.hear(e);
    this.mine.push(...game.events.filter((e) => this.forMe(e)));
    this.outbox.push(...game.events);
    game.events = [];
    if (++this.ticks % SNAP_EVERY === 0) this.broadcast();
  }

  private forMe(e: GameEvent): boolean {
    if (e.type === 'tip') return e.to === this.me;
    return e.type !== 'ping' || e.why !== 'reveal' || this.game.world.players[this.me]?.role === 'killer';
  }

  private broadcast(): void {
    if (this.remotes.size) {
      const items = JSON.stringify(this.game.world.items.map((i) => [i.holder, i.lost > 0, i.x.toFixed(2), i.y.toFixed(2), i.z.toFixed(2)]));
      const changed = items !== this.lastItems || this.ticks % 60 === 0;
      this.lastItems = items;
      for (const [peer, remote] of this.remotes) {
        this.send(peer, packWorld(this.game.world, remote.seat, remote.last, changed, this.outbox));
      }
    }
    this.outbox = [];
  }

  frame(alpha: number): void {
    const real = this.game.world;
    const { players, items, ...rest } = real;
    Object.assign(this.world, rest);
    this.world.items = items;
    this.display.blend(real, this.world, alpha);
    // The host's own screen must not give the traitor away either.
    const mine = players[this.me];
    if (real.phase !== 'over') {
      for (const p of this.world.players) if (p.role === 'traitor' && p.id !== mine?.id) p.role = 'survivor';
    }
  }

  takeEvents(): GameEvent[] {
    return this.mine.splice(0);
  }
}

const DELAY = 110;

/** Follows a match that a friend's browser is running. */
export class GuestSession implements Session {
  readonly world: World;
  /** My own character, moved straight away without waiting for the host. */
  private self: Player;
  private display = new Display();
  private pending: { seq: number; input: Input }[] = [];
  private unsent: PackedInput[] = [];
  private seq = 0;
  private snaps: { at: number; snap: Snapshot }[] = [];
  private events: GameEvent[] = [];

  constructor(first: Snapshot, readonly me: number, private send: (inputs: PackedInput[]) => void) {
    buildIsland(first.world.map);
    this.world = { ...first.world, belly: 0, hunger: 0, players: structuredClone(first.players), items: first.items ?? [] };
    this.self = structuredClone(first.players[me]);
    this.receive(first);
  }

  private get frozen(): boolean {
    const w = this.world;
    return w.phase !== 'play' || (this.self.role === 'killer' && w.killerWait > 0);
  }

  receive(snap: Snapshot): void {
    this.snaps.push({ at: performance.now(), snap });
    if (this.snaps.length > 30) this.snaps.shift();
    this.events.push(...snap.events);
    Object.assign(this.world, snap.world);
    if (snap.items) this.world.items = snap.items;

    // Take the host's word for where I was, then replay the keys it has not seen yet.
    const { x, y, z } = this.self;
    Object.assign(this.self, snap.players[this.me]);
    this.pending = this.pending.filter((p) => p.seq > snap.ack);
    for (const p of this.pending) movePlayer(this.self, p.input, TICK, this.world.bloodMoon, this.frozen);
    // Hide tiny corrections instead of twitching.
    if (Math.hypot(this.self.x - x, this.self.z - z) < 0.25) {
      this.self.x = x + (this.self.x - x) * 0.3;
      this.self.z = z + (this.self.z - z) * 0.3;
      this.self.y = y + (this.self.y - y) * 0.5;
    }
  }

  tick(input: Input): void {
    this.display.remember([this.self]);
    const item = { seq: ++this.seq, input };
    movePlayer(this.self, input, TICK, this.world.bloodMoon, this.frozen);
    this.pending.push(item);
    if (this.pending.length > 120) this.pending.shift();
    this.unsent.push(packInput(item.seq, input));
    if (this.unsent.length >= 2) this.send(this.unsent.splice(0));
  }

  frame(alpha: number): void {
    const when = performance.now() - DELAY;
    let next = this.snaps.findIndex((s) => s.at >= when);
    if (next < 0) next = this.snaps.length - 1;
    const b = this.snaps[next];
    const a = this.snaps[Math.max(0, next - 1)];
    const t = b.at > a.at ? Math.min(1, Math.max(0, (when - a.at) / (b.at - a.at))) : 1;
    b.snap.players.forEach((p, i) => {
      const out = this.world.players[i];
      Object.assign(out, p);
      if (i === this.me) return;
      const from = a.snap.players[i];
      if (Math.abs(from.x - p.x) + Math.abs(from.z - p.z) > JUMP) return;
      out.x = from.x + (p.x - from.x) * t;
      out.y = from.y + (p.y - from.y) * t;
      out.z = from.z + (p.z - from.z) * t;
      out.yaw = turnTo(from.yaw, p.yaw, t);
    });
    const latest = this.snaps.at(-1)!.snap.players[this.me];
    const shown = { players: [] as Player[] } as World;
    this.display.blend({ players: [this.self] } as World, shown, alpha);
    const mine = this.world.players[this.me];
    Object.assign(mine, latest);
    copyMover(shown.players[0], mine);
    for (const item of this.world.items) {
      const holder = this.world.players[item.holder];
      if (holder) Object.assign(item, { x: holder.x, y: holder.y + 1, z: holder.z });
    }
  }

  takeEvents(): GameEvent[] {
    return this.events.splice(0);
  }
}

export { idleInput };
