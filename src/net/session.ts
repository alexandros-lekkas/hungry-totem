/** A running match, as seen by one browser. */
import { Bots, turnTo } from '../sim/bots';
import type { Duel } from '../sim/duel';
import { Game, KILLER_WAIT, TICK, idleInput, movePlayer, type GameEvent, type Input, type KillerLook, type Player, type Seat, type World } from '../sim/game';
import { mix } from '../sim/exact';
import { buildIsland, setMovable, landHeight } from '../sim/island';
import { HIMSELF, masked, posing, reins } from '../sim/gimmick';
import { canTouch, dragged, jostle } from '../sim/move';
import { Stride, absent, mayLeap, mayStrike, LEAP, STRIKE } from '../sim/prowl';
import { looseSolids, type MatchNight } from '../sim/twists';
import { made } from '../sim/twists/chaos';
import { light, raise } from '../sim/musket';
import type { Chapter, ChapterCard } from '../sim/school/chapter';
import { ride } from '../sim/shoulder';
import type { Tape } from '../reel/tape';
import { skip } from '../sim/show';
import { saveGame, type Saved } from '../sim/save';
import {
  MOST_INPUTS, cleanInfo, hideSecrets, isLoose, isWhole, mayHear, packCommon, packFrame, packInfo, packInput, readKeys, readSnap, unpackFrame, unpackInput, visibleLeft, visibleMark, writeKeys, writeSnap,
  type Frame, type Info, type Numbered, type PackedInput, type Shared,
} from './wire';
import { isLeft } from './shapes';

export interface Session {
  me: number;
  /** What to draw. Players and items hold display positions after frame(). */
  world: World;
  /** Run one simulation tick with the local player's keys. */
  tick(input: Input): void;
  /** Update display positions. alpha is how far we are between two ticks. */
  /** `now`: the moment the picture is for. */
  frame(alpha: number, now?: number): void;
  takeEvents(): GameEvent[];
  /** Seconds since the host was last heard. Always 0 for the host. */
  readonly silence: number;
  /** Is given all that this browser is told, for the best moments after the match (src/reel). */
  tape?: Tape;
}

/** Nobody is told how tired somebody else is, so nobody sees it: whoever has just signed never tires. */
const rested = (p: Player) => Object.assign(p, { stamina: 100, tired: false });

/** Further than this in one go is a jump to another place, not a movement. */
const JUMP = 4;
const TICK_MS = TICK * 1000;
/** Sounds nobody was there to hear, because the tab was hidden, are not all played on return. */
const EVENTS_KEPT = 40;
/** A page that still loads takes nothing for a while. The oldest go, but words last: they are still read. */
function trim<T>(list: T[], event: (one: T) => GameEvent): void {
  while (list.length > EVENTS_KEPT) list.splice(Math.max(0, list.findIndex((e) => event(e).type !== 'tip')), 1);
}
const random = () => crypto.getRandomValues(new Uint32Array(1))[0];

type Place = { x: number; y: number; z: number };
const far = (a: Place, b: Place) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z) > JUMP;

/** Puts `out` part of the way from one moment to the next. */
export function between(out: Player, a: Player, b: Player, t: number): void {
  Object.assign(out, b);
  if (far(a, b)) return;
  for (const key of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'speed'] as const) out[key] = mix(a[key], b[key], t);
  out.yaw = turnTo(a.yaw, b.yaw, t);
  out.aim = turnTo(a.aim, b.aim, t);
  if (a.pose === b.pose && b.poseTime >= a.poseTime) out.poseTime = mix(a.poseTime, b.poseTime, t);
  if (a.stun > b.stun && b.stun > 0) out.stun = mix(a.stun, b.stun, t);
  if (a.windup > 0 && b.windup > 0) out.windup = mix(a.windup, b.windup, t);
  // Its last moment is sent as nothing left, before the blow is: the arm would drop and begin anew.
  else if (a.windup > 0 && a.windup < 0.07 && b.swings === a.swings && b.stun <= 0 && b.limp <= 0) out.windup = Math.max(0.001, mix(a.windup, 0, t));
  if (a.limp > 0 && b.limp > 0) out.q = turned(a.q, b.q, t);
}

/**
 * Whoever is hunted sees the killer where he was a moment ago, and would be hit by somebody who is still metres off. So close to them
 * he is drawn as far on as he has run since: straight at them, never into them. Only a picture, and only on their own screen.
 */
class Closer {
  private by = 0;
  /** Where they were lately, and how long ago each was. */
  private trail: (Place & { ago: number })[] = [];
  /** Seconds since the Junkman leapt up out of a part, and since that blow came down. */
  private leapt = 9;
  private struck = 9;
  private blows = 0;
  /** `late`: seconds. */
  draw(world: World, me: number, late: number, dt: number): void {
    const p = world.players[me];
    const k = world.players.find((q) => q.role === 'killer');
    if (p && k && k !== p) this.leap(p, k, late, dt);
    if (!p || !k || k === p || p.status !== 'up' || p.hiding >= 0 || k.status !== 'up' || k.limp > 0 || k.under > 0 || !k.grounded || masked(k)) return void (this.by = 0);
    if (this.struck < 0.6 && this.leapt < 2) return void (this.by = 0);
    const [x, z] = [p.x - k.x, p.z - k.z];
    const d = Math.hypot(x, z);
    const on = ((k.vx * x + k.vz * z) / (d || 1)) * Math.min(late, 0.4) * Math.min(1, Math.max(0, (11 - d) / 4));
    this.by += ((on > 0 && Math.abs(p.y - k.y) < 2 && canTouch(k, p) ? on : 0) - this.by) * (1 - Math.exp(-9 * dt));
    const go = Math.min(this.by, d - 1.25) / (d || 1);
    if (go <= 0) return;
    const y = landHeight(k.x, k.z);
    k.x += x * go;
    k.z += z * go;
    // On open ground he goes up and down with it.
    if (Math.abs(k.y - y) < 0.3) k.y += landHeight(k.x, k.z) - y;
  }

  /**
   * He leaps from where he lay, so he has not run at all, and they are the ones who are further on. By the time the blow lands he is drawn as he was to
   * them when it counted: moved on by as much as they have moved since.
   */
  private leap(p: Player, k: Player, late: number, dt: number): void {
    for (const o of this.trail) o.ago += dt;
    this.trail.push({ x: p.x, y: p.y, z: p.z, ago: 0 });
    while (this.trail.length > 1 && this.trail[1].ago > 0.6) this.trail.shift();
    if (posing(k)) [this.leapt, this.struck, this.blows] = [0, 0, k.swings];
    else {
      this.leapt += dt;
      if (k.swings !== this.blows) this.struck += dt;
    }
    if (posing(k) || this.leapt > 2 || this.struck > 0.6 || k.limp > 0 || k.stun > 0 || (k.windup <= 0 && this.struck <= 0 && this.leapt > 0.35)) return;
    const then = this.trail.find((o) => o.ago <= Math.min(late, 0.4)) ?? p;
    const much = smooth(this.leapt / 0.4) * (1 - smooth((this.struck - 0.16) / 0.44));
    const to = { x: k.x + (p.x - then.x) * much, y: k.y, z: k.z + (p.z - then.z) * much };
    if (far(then, p) || !canTouch(k, to)) return;
    const y = landHeight(k.x, k.z);
    [k.x, k.z] = [to.x, to.z];
    if (Math.abs(k.y - y) < 0.3) k.y += landHeight(k.x, k.z) - y;
  }
}

const smooth = (t: number): number => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };

function turned(a: Player['q'], b: Player['q'], t: number): Player['q'] {
  const sign = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  const q = a.map((v, i) => mix(v, b[i] * sign, t));
  const size = Math.hypot(...q) || 1;
  return [q[0] / size, q[1] / size, q[2] / size, q[3] / size];
}

// --- Hosting -------------------------------------------------------------------------------------------------

interface Remote {
  seat: number;
  queue: PackedInput[];
  /** The last of their keys that was used. */
  last: number;
  /** Ticks since any arrived. */
  quiet: number;
  /** Their place is theirs, but they do not see the island yet. */
  coming: boolean;
  /** How many of their keys may still be used, so nobody moves faster by sending more. It grows with real time. */
  credit: number;
  paid: number;
  /** The shortest the queue has been lately: what is left over even then only adds delay. */
  spare: number;
  /** How many moments he was taken to stand still while his keys were on their way. He may have them back. */
  owed: number;
  sent: Map<number, Frame>;
  got: number;
  n: number;
  /** What happened that they have not said they know. Numbered for each guest: a gap would tell of something kept from them. */
  unheard: Numbered[];
  events: number;
}

const SNAP_EVERY = 3;
const FRAMES_KEPT = 64;
/** Without keys for this long a body stops where it is, and after a while a bot takes over until they are back. */
const STILL_AFTER = 12;
const BOT_AFTER = 8 / TICK;
/** So long somebody may take to arrive, in ticks. Then they count as gone. */
const ARRIVING = 90 / TICK;
/** So near to the killer, in metres, somebody is no company for whoever has just come. */
const CHASED = 18;
/** In a duel nobody looks after a body. Without keys for this long everything stands still. */
const ALONE_AFTER = 2.5 / TICK;
/** A guest sees the others a little late. A blow counts where he saw them, but no longer ago than this many ticks: a third of a second. */
const LATE_MOST = 20;
/** He names the news his picture has got to, and is on his way to the next one, so it is a little newer than that. The reach of a blow was tried out with this number. */
const LATE = -3;
const QUEUE_MOST = 60;
/** My own page stood still for so many steps, or more: then it takes them faster than the clock until it has caught up (pace.ts, which makes good 1.25 s at most). */
const STOOD = 6;
const MISSED_MOST = 75;
/** It has caught up by then, or it never will: somebody paused, or the island was still being built. Then the keys left over only add delay. */
const CATCH_UP = 5000;
const OWED_MOST = 60;

/** Runs the real match. Used for practice and by whoever hosts. */
export class HostSession implements Session {
  tape?: Tape;
  readonly silence = 0;
  readonly game: Game;
  readonly world: World;
  /** Tells this match's messages from those of the one before. */
  readonly match = 1 + (random() % 16000);
  private bots: Bots;
  private before: Place[] = [];
  private turns: number[] = [];
  private remotes = new Map<string, Remote>();
  private mine: GameEvent[] = [];
  private ticks = 0;
  private info: string;
  private ended = false;
  private closer = new Closer();
  private drawn = 0;
  /** Where everybody was, the newest last. */
  private past: Place[][] = [];

  /** `send` may lose a message. `tell` may not. With friends `chance` deals the roles: see Game. */
  constructor(seats: Seat[] | Game, peers: Map<string, number>, readonly me: number, seed: number,
    private send: (peer: string, message: Uint8Array) => void, map = random(), private tell: (info: Info) => void = () => undefined, chance?: () => number, size?: number, match?: number, night?: MatchNight, duel?: Duel, killer?: KillerLook) {
    if (match) this.match = match;
    this.game = seats instanceof Game ? seats : new Game(seats, seed, map, chance, size, night, false, duel, killer);
    this.bots = new Bots(this.game, chance ? Math.floor(chance() * 2 ** 32) : seed);
    this.game.musket.late.clear();
    this.world = structuredClone(this.game.world);
    this.info = JSON.stringify(packInfo(this.game.world));
    this.game.seenBy = (id) => this.seenBy(id);
    for (const [peer, seat] of peers) this.connect(peer, seat);
  }

  get about(): Info {
    return packInfo(this.game.world);
  }

  /** A chapter of How to play. It stands in for the bots and watches the keys. */
  night?: Chapter;
  /** `end`: once, when they leave, and whether they had seen every step. `from`: a step to begin with. */
  teach(card: ChapterCard, end: (done: boolean) => void, pick?: string, from?: string): this {
    this.night = card.open(this.game, this.bots, pick, end).begin(from);
    return this;
  }

  /** Rope loops lie on the roads (sim/noose.ts). Asked as the kegs are. */
  nooses(on: boolean): this {
    if (!on) return this;
    this.game.nooses.lay();
    this.world.nooses = structuredClone(this.game.world.nooses);
    this.info = JSON.stringify(packInfo(this.game.world));
    return this;
  }

  /** Powder kegs stand about (sim/powder.ts). Asked before anybody is told of the match. */
  kegs(on: boolean): this {
    if (!on && this.world.twist?.name !== 'chaos') return this;
    this.game.powder.lay();
    Object.assign(this.world, structuredClone(this.game.world));
    this.info = JSON.stringify(packInfo(this.game.world));
    return this;
  }

  private connect(peer: string, seat: number, coming = false): void {
    // No credit to begin with: asking for the place again and again would be a way to run faster.
    // Somebody is there in a duel once their first keys are.
    this.remotes.set(peer, { seat, queue: [], last: 0, quiet: this.game.world.duel ? ALONE_AFTER + 1 : 0, coming, credit: 0, paid: performance.now(), spare: 0, owed: 0, sent: new Map(), got: 0, n: 0, unheard: [], events: 0 });
  }

  /**
   * Someone who came late takes over from a bot: the one nearest to a friend, so that they wake up beside somebody. Who has been
   * sold makes no difference. The killer stays as it is: that would be no surprise to anyone.
   */
  freeSeat(kept: Set<number>, left?: Set<number>): number {
    if (this.game.world.phase === 'over' || this.game.world.duel) return -1;
    if (this.night) return -1;
    const { players } = this.game.world;
    const free = players.filter((p) => p.bot && p.status === 'up' && (p.role !== 'killer' || left?.has(p.id)) && !kept.has(p.id));
    const friends = players.filter((p) => !p.bot && p.role !== 'killer' && (p.status === 'up' || p.status === 'down'));
    if (!free.length) return -1;
    if (!friends.length) return free[random() % free.length].id;
    const gap = (a: Player, b: Player) => Math.hypot(a.x - b.x, a.z - b.z);
    // Nobody wakes up in the middle of a chase, unless everybody is in one.
    const { killer } = this.game;
    const calm = friends.filter((f) => !killer || gap(f, killer) > CHASED);
    const far = (p: Player) => Math.min(...(calm.length ? calm : friends).map((f) => gap(f, p)));
    return free.reduce((a, b) => (far(b) < far(a) ? b : a)).id;
  }

  /** `own`: they were in it before, so they may also see how it ended, and they are called what they were. */
  take(peer: string, seat: number, name: string, own = false): boolean {
    const p = this.game.world.players[seat];
    if (!p || this.ended || (this.game.world.phase === 'over' && !own)) return false;
    p.bot = false;
    if (!own || this.game.world.phase === 'reveal') p.name = name;
    // Whoever comes while the others still read holds up nobody, and goes straight in.
    if (!own && !this.game.world.duel && this.game.world.phase === 'reveal') p.here = true;
    // Until they see the island the body walks on by itself. Standing still it would be caught before they see anything.
    const coming = !this.night && !this.game.world.duel;
    if (!coming) this.bots.minded.delete(seat);
    else if (!this.bots.minded.has(seat)) this.bots.minded.set(seat, this.game.world.time);
    this.connect(peer, seat, coming);
    return true;
  }

  /** Only until the role card is over, for a name still on its way when the host pressed Start. Whoever plays keeps theirs until the next match. */
  rename(seat: number, name: string): void {
    const p = this.game.world.players[seat];
    if (p && !this.ended && this.game.world.phase === 'reveal') p.name = name;
  }

  // --- People who are away, and matches that change hands (docs/hill-climb/rejoin.md) ---

  /** Nobody and nothing moves: somebody who runs the match has just come, and the others are not back yet. */
  paused = false;

  /** A round of a duel is on, and the other one is not there. */
  get lonely(): boolean {
    const { duel, phase } = this.game.world;
    return !!duel && phase !== 'over' && ![...this.remotes.values()].some((r) => r.quiet <= ALONE_AFTER);
  }
  /** On it goes. What was pressed while everything stood still counts for nothing. */
  goAhead(): void {
    for (const r of this.remotes.values()) {
      r.last = r.queue.at(-1)?.[0] ?? r.last;
      r.queue.length = r.quiet = r.credit = r.owed = r.spare = 0;
      r.paid = performance.now();
    }
    this.missed = 0;
    this.paused = false;
  }

  /** Whose bodies are only being looked after. */
  get away(): number[] {
    // Whoever is only just arriving is not away.
    const coming = [...this.remotes.values()].filter((r) => r.coming).map((r) => r.seat);
    return [...this.bots.minded.keys()].filter((seat) => !coming.includes(seat));
  }

  /** Their body stays theirs. A computer player looks after it (minder.ts). */
  mind(seat: number): void {
    if (this.ended || !this.game.world.players[seat] || this.game.world.duel) return;
    this.game.leave(seat);
    this.game.musket.late.delete(seat);
    if (!this.bots.minded.has(seat)) this.bots.minded.set(seat, this.game.world.time);
  }

  /** Everything, secrets too. Never for a guest's eyes. */
  save(): Saved | undefined {
    return this.ended || this.night ? undefined : saveGame(this.game);
  }

  /** Whether I may end it for everybody: whoever plays the killer would win that way, and with the engine running there is an ending already. */
  get mayCallOff(): boolean {
    return !this.night && !this.game.world.duel && this.game.world.phase !== 'over' && this.game.world.engine < 1 && this.game.world.players[this.me]?.role !== 'killer';
  }
  /** Other people are in it. */
  get crowd(): boolean {
    return this.remotes.size > 0;
  }
  /** Straight to the ending, with everything that belongs to it. */
  callOff(): void {
    if (this.mayCallOff) this.game.calledOff = this.me;
  }

  /** It has ended already with whoever ran it before me: nobody wins or loses. */
  endHere(): void {
    if (!this.night && this.game.world.phase === 'play') this.game.calledOff = this.me;
  }

  /** Gentler bots, 0 to 1, for someone's first rounds alone. */
  soften(ease: number): void {
    this.bots.ease = ease;
  }

  receive(peer: string, message: Uint8Array): void {
    const remote = this.remotes.get(peer);
    const keys = remote && readKeys(message);
    if (!keys || keys.match !== this.match) return;
    if (keys.got > remote.got && remote.sent.has(keys.got)) {
      remote.got = keys.got;
      for (const n of remote.sent.keys()) if (n < keys.got) remote.sent.delete(n);
    }
    remote.unheard = remote.unheard.filter((e) => e.n > keys.heard);
    let newest = remote.queue.at(-1)?.[0] ?? remote.last;
    for (const input of keys.inputs) {
      if (input[0] <= newest) continue;
      newest = input[0];
      remote.queue.push(input);
      remote.quiet = 0;
    }
    // After a long gap the oldest keys are out of date.
    if (remote.queue.length > QUEUE_MOST) remote.last = remote.queue.splice(0, remote.queue.length - QUEUE_MOST).at(-1)![0];
  }

  /** Not heard for two seconds: the phone is locked, or the line is gone. */
  silent(peer: string): boolean {
    return (this.remotes.get(peer)?.quiet ?? 0) > 2 / TICK;
  }

  drop(peer: string): void {
    const remote = this.remotes.get(peer);
    this.remotes.delete(peer);
    if (remote) this.mind(remote.seat);
  }

  /** The match is over and nobody looks at it any more. */
  end(): void {
    if (this.ended) return;
    this.ended = true;
    this.game.physics.free();
  }

  tick(input: Input): void {
    if (this.ended) return;
    const { game } = this;
    const passed = (performance.now() - this.ticked) / TICK_MS;
    this.ticked += passed * TICK_MS;
    if (passed > STOOD) this.stood = this.ticked;
    this.missed = passed > STOOD ? Math.min(MISSED_MOST, this.missed + passed - 1) : this.ticked - this.stood > CATCH_UP ? 0 : Math.max(0, this.missed - Math.max(0, 1 - passed));
    this.before = game.world.players.map(({ x, y, z }) => ({ x, y, z }));
    this.turns = game.world.players.map((p) => p.yaw);
    if (this.lonely) this.paused = true;
    if (this.paused && this.game.calledOff < 0) {
      if (++this.ticks % SNAP_EVERY === 0) this.broadcast();
      return;
    }
    // Whose turn it is to be a bot is settled before anybody moves, so nobody moves twice.
    for (const remote of this.remotes.values()) {
      const p = game.world.players[remote.seat];
      // A slow phone says nothing while it builds the island. The match waits for it, then spares it, and has an end to both itself.
      if (++remote.quiet > (remote.coming ? ARRIVING : BOT_AFTER)) { if (game.world.phase !== 'reveal' && !absent(game.world, p)) { remote.coming = false; this.mind(remote.seat); } }
      else if (p.bot) {
        p.bot = false;
        this.bots.minded.delete(p.id);
      }
    }
    this.night?.press(game.world.players[this.me], input);
    if (game.world.show) this.goOn(input);
    for (const p of game.world.players) {
      if (p.id === this.me) game.drive(p, input);
      else if (p.bot) game.drive(p, (this.night ?? this.bots).think(p));
    }
    for (const remote of this.remotes.values()) {
      const p = game.world.players[remote.seat];
      if (remote.coming) this.arrive(remote);
      if (!remote.coming) this.drive(remote);
      // Before the match has begun nobody walks, and it waits for them.
      else if (game.world.phase !== 'reveal') game.drive(p, this.bots.think(p));
    }
    game.step();
    // The other page sees only the world, so how a round went goes into it.
    const { run, world: { duel } } = game;
    if (run && duel && duel.runs.length === duel.round) game.world.duel = { ...duel, runs: [...duel.runs, run] };
    this.night?.tick();
    this.ticks++;
    this.past.push(game.world.players.map(({ x, y, z }) => ({ x, y, z })));
    if (this.past.length > LATE_MOST + 1) this.past.shift();
    for (const e of game.events) {
      this.bots.hear(e);
      if (mayHear(e, game.world.players[this.me], game.world)) { this.mine.push(e); this.tape?.hear(e); }
      for (const remote of this.remotes.values()) {
        if (mayHear(e, game.world.players[remote.seat], game.world)) remote.unheard.push({ n: ++remote.events, tick: this.ticks, e });
      }
    }
    trim(this.mine, (e) => e);
    game.events = [];
    if (this.ticks % SNAP_EVERY === 0) this.broadcast();
  }

  /** Everybody who has seen enough of this part of the show. The host alone moves it on, and so do all the others together. */
  private enough = new Set<number>();
  private told = 0;
  private goOn(input: Input): void {
    const { world } = this.game;
    const show = world.show!;
    if (show.start !== this.told) {
      this.told = show.start;
      this.enough.clear();
    }
    const guests = [...this.remotes.values()].map((r) => r.seat);
    if (!input.act && !(guests.length > 1 && guests.every((s) => this.enough.has(s)))) return;
    this.enough.clear();
    world.show = skip(show, world.time);
    this.told = world.show.start;
  }

  private ticked = performance.now();
  /** When my page last stood still. */
  private stood = 0;
  /** Steps I still have to catch up on. The keys for them lie in the queues: one each, or friends would run twice as fast and then stand. */
  private missed = 0;

  /** A page sends keys before its loading picture is gone. They count from the first one that says "I am here", or that does something. */
  private arrive(remote: Remote): void {
    const { queue } = remote;
    const n = queue.findIndex((next) => { const { here, mx, mz, jump, act, use } = unpackInput(next); return here || mx || mz || jump || act || use; });
    const old = queue.splice(0, n < 0 ? queue.length : n);
    if (old.length) remote.last = old.at(-1)![0];
    if (n < 0) return;
    remote.coming = false;
    // Time in which nobody drove is no credit: they would run at double speed for a second.
    remote.paid = performance.now();
    this.bots.minded.delete(remote.seat);
  }

  private drive(remote: Remote): void {
    const p = this.game.world.players[remote.seat];
    const { queue } = remote;
    // How old the picture is they aim at.
    this.game.musket.late.set(remote.seat, (remote.n - remote.got) * SNAP_EVERY + (this.ticks % SNAP_EVERY) + LATE + 2);
    const now = performance.now();
    remote.credit = Math.min(remote.credit + (now - remote.paid) / TICK_MS, QUEUE_MOST);
    remote.paid = now;
    // Normally one input per tick. More when a slow connection delivered a clump, or to work off a delay.
    // Keys that came after he had been taken to stand still find their moments gone, and would keep him late for the rest of the match. He gets
    // back the moments he stood, a few at a time. For more than that a key is left out, never one that presses something, and while he runs
    // only if he is far behind: his own screen has taken that step already, and would jump back.
    const late = this.missed < 1 && remote.spare > 1 && remote.credit < 2 && queue.length > 2;
    const back = late && remote.owed > 0 && this.ticks % 4 === 0;
    if (back) {
      remote.owed--;
      remote.credit++;
      remote.spare--;
    } else if (late && !remote.owed && this.ticks % 5 === 0 && queue[0][5] === queue[1][5] && ((!queue[0][1] && !queue[0][2]) || (remote.spare > 7 && this.ticks % 20 === 0))) {
      remote.last = queue.shift()![0];
      remote.spare--;
    }
    const spare = this.missed < 1 && this.ticks % 20 === 0 && remote.spare > 1;
    for (let n = queue.length - this.missed > 10 || spare || back ? 2 : 1; n > 0 && remote.credit >= 1 && queue.length; n--) {
      const next = queue.shift()!;
      remote.last = next[0];
      remote.credit--;
      const input = unpackInput(next);
      this.night?.press(p, input);
      if (input.act && this.game.world.show) this.enough.add(remote.seat);
      this.game.drive(p, input);
    }
    remote.spare = this.ticks % 20 === 0 ? queue.length : Math.min(remote.spare, queue.length);
    if (remote.quiet > (this.missed < 1 ? STILL_AFTER : MISSED_MOST) && !queue.length && !p.bot) {
      if (remote.credit >= 1) remote.owed = Math.min(remote.owed + 1, OWED_MOST);
      remote.credit = Math.max(0, remote.credit - 1);
      this.game.drive(p, idleInput(p.aim));
    }
  }

  /** How many ticks ago a guest saw what he sees now, judged by the last news he said he had. */
  private lateOf(id: number): number {
    const remote = [...this.remotes.values()].find((r) => r.seat === id && r.got);
    return remote ? Math.min(LATE_MOST, Math.max(0, (remote.n - remote.got) * SNAP_EVERY + (this.ticks % SNAP_EVERY) + remote.queue.length + LATE)) : 0;
  }

  /** Where this guest saw the others when he struck. */
  private seenBy(id: number): ((p: Player) => Place) | undefined {
    const ago = this.lateOf(id);
    if (!ago) return undefined;
    const then = this.past.at(-1 - ago);
    // Whoever was somewhere else altogether is where they are now.
    return then && ((p) => (then[p.id] && !far(then[p.id], p) ? then[p.id] : p));
  }

  private broadcast(): void {
    if (!this.remotes.size && !this.tape) return;
    const { world } = this.game;
    const info = this.about;
    const common = packCommon(world);
    this.tape?.take(packFrame(world, this.me, common), info, this.ticks, this.me);
    if (!this.remotes.size) return;
    const text = JSON.stringify(info);
    if (text !== this.info) {
      this.info = text;
      this.tell(info);
    }
    for (const [peer, remote] of this.remotes) {
      const n = ++remote.n;
      const frame = packFrame(world, remote.seat, common);
      remote.unheard.splice(0, remote.unheard.length - EVENTS_KEPT);
      const snap = { match: this.match, n, base: remote.got, tick: this.ticks, ack: remote.last, events: remote.unheard };
      const message = writeSnap(snap, frame, remote.sent.get(remote.got));
      remote.sent.set(n, frame);
      if (remote.sent.size > FRAMES_KEPT) remote.sent.delete(remote.sent.keys().next().value!);
      this.send(peer, message);
    }
  }

  frame(alpha: number): void {
    const real = this.game.world;
    const { players, items, props, ...rest } = real;
    Object.assign(this.world, rest, { items, props });
    hideSecrets(this.world);
    players.forEach((p, i) => {
      const out = Object.assign((this.world.players[i] ??= { ...p }), p);
      const b = this.before[i];
      // The host's own screen must not give the traitor away either.
      if (p.role === 'traitor' && i !== this.me && real.phase !== 'over') out.role = 'survivor';
      if (i !== this.me && real.phase !== 'over') out.mark = visibleMark(p.mark);
      // Nor whom the totem is talking to.
      if (i !== this.me) out.deal = out.dealTime = out.grace = 0;
      if (i !== this.me) out.bleed = visibleLeft(p, players[this.me]);
      if (!b || far(b, p)) return;
      Object.assign(out, { x: mix(b.x, p.x, alpha), y: mix(b.y, p.y, alpha), z: mix(b.z, p.z, alpha), yaw: turnTo(this.turns[i], p.yaw, alpha) });
    });
    this.world.players.forEach((p, i) => i !== this.me && rested(p));
    const now = performance.now();
    const killer = this.game.killer;
    if (killer) this.closer.draw(this.world, this.me, this.lateOf(killer.id) * TICK, Math.min(0.1, (now - this.drawn) / 1000));
    this.drawn = now;
    ride(this.world, now / 1000);
  }

  takeEvents(): GameEvent[] {
    return this.mine.splice(0);
  }
}

// --- Joining ----------------------------------------------------------------------------------------------------

/** About how many snapshots are looked back on to judge the connection. */
const WINDOW = 100;
const SNAP_MS = SNAP_EVERY * TICK_MS;
/** With this many keys unanswered the host is gone for now, so walking on would only end in a jump back. */
const PENDING_MOST = 75;

/** When nothing newer has come, everybody carries on for this many milliseconds in the same direction. */
const ONWARD = 80;

/**
 * Decides which moment of the match to show. A little in the past, so the next snapshot has usually
 * arrived, and further in the past on a shaky connection.
 */
class Playback {
  /** Milliseconds between a moment on the host's clock and showing it here. */
  shift = 0;
  private late: number[] = [];
  private needed: { now: number; ms: number }[] = [];
  private last = 0;
  private at = 0;

  arrived(tick: number, now: number): void {
    const time = tick * TICK_MS;
    this.late.push(now - time);
    // Until this one came, the one before had to do.
    // What a stop held up comes in one clump, and is one delay, not ten.
    if (this.last && !(now - (this.needed.at(-1)?.now ?? -Infinity) < 5)) this.needed.push({ now, ms: now - this.last });
    this.last = time;
    if (this.late.length > WINDOW) this.late.shift();
    while (this.needed.length && now - this.needed[0].now > WINDOW * SNAP_MS) this.needed.shift();
  }

  /** The host's time to show, in milliseconds. */
  show(now: number): number {
    const best = this.best;
    const sorted = this.needed.map((n) => n.ms).sort((a, b) => a - b);
    const want = best + Math.min(400, Math.max(SNAP_MS, (sorted[Math.floor(sorted.length * 0.97)] ?? best + 2 * SNAP_MS) - best) + 12);
    const passed = Math.min(100, now - this.at);
    this.at = now;
    const off = want - this.shift;
    // Speeding up or slowing down a little is not seen, and far behind a little more is not either. Jumping is.
    if (Math.abs(off) > 1200) this.shift = want;
    else this.shift += Math.sign(off) * Math.min(Math.abs(off), passed * (off > 0 ? 0.12 : Math.min(0.3, Math.max(0.08, -off / 1000))));
    // The host has stopped for a moment: the picture waits where it is and goes on from there, and does not leave out what it missed.
    if (now - this.shift > this.last + ONWARD) this.shift = now - this.last - ONWARD;
    return now - this.shift;
  }

  /** The quickest arrival of the last second: how a message fares when nothing holds it up. */
  private get best(): number {
    return Math.min(...this.late.slice(-20));
  }

  get delay(): number {
    return this.shift - this.best;
  }
}

interface Moment { n: number; time: number; world: Shared }

/** Follows a match that a friend's browser is running. */
export class GuestSession implements Session {
  /** What a host says somebody has left counts for nothing when nobody can have that. */
  private static read(...what: Parameters<typeof unpackFrame>): Shared {
    const world = unpackFrame(...what);
    for (const p of world.players) if (!isLeft(p.bleed)) p.bleed = 0;
    return world;
  }
  tape?: Tape;
  readonly world: World;
  /** For measuring the connection: how far off my own guesses were, in metres, and bytes received. */
  readonly stats = { fixes: [] as number[], bytes: 0, snaps: 0, broken: 0, far: 0 };
  /** My own character, moved straight away without waiting for the host. */
  private self: Player;
  private before: Place & { yaw: number };
  /** What a correction still has to make up for on screen. It fades out. */
  private error = { x: 0, y: 0, z: 0 };
  private shown: Place = { x: 0, y: 0, z: 0 };
  private wasLoose = false;
  /** Where the host says that I began to tumble. */
  private fell?: Moment;
  private pending: PackedInput[] = [];
  private stride = new Stride();
  private ticks = 0;
  private frames = new Map<number, Frame>();
  /** The newest news as it was sent, and what was made of it. */
  private latest?: { frame: Frame; info: Info; world: Shared };
  /** What each thing was drawn as, if it lies still. */
  private lying: { items: unknown[]; props: unknown[] } = { items: [], props: [] };
  private got = 0;
  private heard = 0;
  private moments: Moment[] = [];
  private playback = new Playback();
  private events: Numbered[] = [];
  private lastHeard: number;
  private lastFrame = 0;
  private showing = 0;
  private closer = new Closer();
  /** My own blow, seen at once and not when the host says so: the key it came from, how many ticks ago, and how many blows there were before. */
  private blow?: { seq: number; ticks: number; swings: number; /** Out of a part: so long before he swings. */ wait: number };

  /** What a match looks like that has just begun. Nothing until a whole snapshot has arrived. */
  static look(first: Uint8Array, match: number, told: Info, me: number): { world: Shared; info: Info } | undefined {
    const snap = readSnap(first, match, new Map());
    const info = cleanInfo(told);
    if (!snap || snap.base || !info || !isWhole(snap.frame, info)) return undefined;
    const world = GuestSession.read(snap.frame, info);
    return world.players[me] && { world, info };
  }
  static begin(first: Uint8Array, match: number, told: Info, me: number, send: (message: Uint8Array) => void, now = () => performance.now(), count = { seq: 0 }): GuestSession | undefined {
    const seen = GuestSession.look(first, match, told, me);
    return seen && new GuestSession(first, seen.world, match, seen.info, me, send, now, count);
  }

  private constructor(first: Uint8Array, world: Shared, readonly match: number, private info: Info, readonly me: number,
    private send: (message: Uint8Array) => void, private now: () => number, private count: { seq: number }) {
    buildIsland(world.map, world.size);
    this.world = { ...structuredClone(world), hunger: 0 };
    this.self = structuredClone(world.players[me]);
    this.before = { ...this.self };
    this.lastHeard = now();
    this.receive(first);
    // Nothing that happened before I came is news to me.
    this.events = [];
  }

  get silence(): number {
    return (this.now() - this.lastHeard) / 1000;
  }

  private get newest(): Shared {
    return this.moments[this.moments.length - 1].world;
  }

  private move(keys: PackedInput): void {
    const { phase, killerWait, bloodMoon } = this.newest;
    const { self } = this;
    // Caught in a snare, as in game.ts.
    if (self.snared > 0) self.stun = Math.max(self.stun, Math.min(self.snared, 0.15));
    const input = unpackInput(keys);
    movePlayer(self, input, TICK, bloodMoon, phase !== 'play' || made(this.newest, self) || (self.role === 'killer' && killerWait > KILLER_WAIT));
    reins(this.newest, self, input.act);
    raise(this.newest, self, input);
    light(this.newest, self, input);
    this.stride.step(this.newest, self, input.act, keys[0]);
    // What others do to me, as far as I can see them: pulling me along, or being in the way. They themselves stay where they are.
    const { players } = this.newest;
    if (self.heldBy >= 0 && self.status === 'up' && players[self.heldBy]) dragged(self, players[self.heldBy], TICK);
    const near = players.filter((p) => p.id !== this.me && Math.abs(p.x - self.x) < 3 && Math.abs(p.z - self.z) < 3);
    if (near.length) jostle([self, ...near.map((p) => ({ ...p }))], TICK);
  }

  /** How far each loose thing near me goes in one tick, when any does. */
  private rolling?: (Place | undefined)[];
  private roll(): GuestSession['rolling'] {
    const [a, b] = this.moments.slice(-2);
    if (!b || b.time <= a.time) return undefined;
    const by = TICK_MS / (b.time - a.time);
    let any = false;
    const list = b.world.props.map((p, i) => {
      const was = a.world.props[i];
      if (!was || Math.abs(p.x - this.self.x) > 4 || Math.abs(p.z - this.self.z) > 4 || far(was, p)) return undefined;
      const step = { x: (p.x - was.x) * by, y: 0, z: (p.z - was.z) * by };
      if (Math.hypot(step.x, step.z) < 0.01) return undefined;
      any = true;
      return step;
    });
    return any ? list : undefined;
  }

  /** The newest news, `ticks` later: a log I push is not where I was told it lay. */
  private rolled(ticks: number): Shared {
    const { newest, rolling } = this;
    if (!rolling || !ticks) return newest;
    const n = Math.min(ticks, 20);
    return { ...newest, props: newest.props.map((p, i) => { const by = rolling[i]; return by ? { ...p, x: p.x + by.x * n, z: p.z + by.z * n } : p; }) };
  }

  /** The news my picture has got to, not the newest: a blow counts where I saw them, and the host reckons that from this number. */
  private get seen(): number {
    return (this.moments.findLast((m) => m.time <= this.showing) ?? this.moments[0]).n;
  }

  /** Names and such have changed. */
  learn(info: Info): void {
    const next = cleanInfo(info);
    // Nobody and nothing comes or goes in the middle of a match.
    if (next && (['players', 'items', 'props'] as const).every((kind) => next[kind].length === this.info[kind].length)) this.info = next;
  }

  receive(message: Uint8Array): void {
    this.stats.bytes += message.length;
    this.stats.snaps++;
    const snap = readSnap(message, this.match, this.frames);
    if (!snap || !isWhole(snap.frame, this.info)) {
      this.stats.broken++;
      return;
    }
    // An older one that was overtaken has nothing to add.
    if (snap.n <= this.got) return;
    const world = GuestSession.read(snap.frame, this.info, this.latest);
    this.latest = { frame: snap.frame, info: this.info, world };
    if (!world.players[this.me]) return;
    this.got = snap.n;
    this.frames.set(snap.n, snap.frame);
    if (this.frames.size > FRAMES_KEPT) this.frames.delete(this.frames.keys().next().value!);
    this.lastHeard = this.now();
    this.playback.arrived(snap.tick, this.lastHeard);
    this.moments.push({ n: snap.n, time: snap.tick * TICK_MS, world });
    if (this.moments.length > 40) this.moments.shift();
    for (const e of snap.events) {
      if (e.n <= this.heard) continue;
      this.heard = e.n;
      this.events.push(e);
      this.tape?.hear(e.e);
    }
    trim(this.events, (e) => e.e);
    this.tape?.take(snap.frame, this.info, snap.tick, this.me);

    // Take the host's word for where I was, then replay the keys it has not seen yet.
    const { x, y, z } = this.self;
    Object.assign(this.self, structuredClone(world.players[this.me]));
    this.pending = this.pending.filter(([seq]) => seq > snap.ack);
    this.stride.told(this.self, snap.ack);
    this.rolling = this.roll();
    setMovable(looseSolids(world));
    this.pending.forEach((keys, i) => {
      if (this.rolling) setMovable(looseSolids(this.rolled(i)));
      this.move(keys);
    });
    if (this.wasLoose || isLoose(this.self)) return;
    const [dx, dy, dz] = [this.self.x - x, this.self.y - y, this.self.z - z];
    this.stats.fixes.push(Math.hypot(dx, dy, dz));
    // A put-back that can be seen.
    if (Math.hypot(dx, dy, dz) > 0.25) this.stats.far++;
    if (this.stats.fixes.length > 2000) this.stats.fixes.shift();
    this.before = { ...this.before, x: this.before.x + dx, y: this.before.y + dy, z: this.before.z + dz };
    this.error = { x: this.error.x - dx, y: this.error.y - dy, z: this.error.z - dz };
  }

  tick(input: Input): void {
    const { x, y, z, yaw } = this.self;
    this.before = { x, y, z, yaw };
    if (this.pending.length < PENDING_MOST) {
      const keys = packInput(++this.count.seq, input);
      setMovable(looseSolids(this.rolled(this.pending.length)));
      this.move(keys);
      this.pending.push(keys);
      const leaps = mayLeap(this.world, this.self);
      if (input.act && !this.blow && (leaps || mayStrike(this.world, this.self))) this.blow = { seq: this.count.seq, ticks: 0, swings: this.self.swings, wait: leaps ? LEAP : 0 };
      else if (this.blow) this.blow.ticks++;
    }
    if (++this.ticks % 2) return;
    // Everything unanswered goes again, so a lost message costs nothing.
    this.send(writeKeys({ match: this.match, got: this.seen, heard: this.heard, inputs: this.pending.slice(-MOST_INPUTS) }));
  }

  frame(alpha: number, now = this.now()): void {
    const dt = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    const time = (this.showing = this.playback.show(now));
    let next = this.moments.findIndex((m) => m.time >= time);
    if (next < 0) next = this.moments.length - 1;
    const b = this.moments[next];
    const a = this.moments[Math.max(0, next - 1)];
    const t = b.time > a.time ? Math.max(0, (time - a.time) / (b.time - a.time)) : 1;
    const past = Math.min(1 + ONWARD / (b.time - a.time || 1), t);
    const { world } = this;
    const { players, items, props, ...rest } = b.world;
    Object.assign(world, rest);
    players.forEach((p, i) => between((world.players[i] ??= { ...p }), a.world.players[i] ?? p, p, past));
    world.players.forEach((p, i) => i !== this.me && rested(p));
    const { lying } = this;
    items.forEach((item, i) => {
      const holder = world.players[item.holder];
      const from = a.world.items[i];
      const still = from === item && !holder;
      if (still && lying.items[i] === item) return;
      lying.items[i] = still ? item : undefined;
      const out = Object.assign((world.items[i] ??= { ...item }), item);
      if (holder) Object.assign(out, { x: holder.x, y: holder.y + 0.8, z: holder.z });
      else if (from && from.holder === item.holder) drift(out, from, item, Math.min(1, t));
      // What was sent is rounded: made whole once, or it would never come to rest.
      if (still) out.q = turned(item.q, item.q, 0);
    });
    props.forEach((prop, i) => {
      const from = a.world.props[i] ?? prop;
      if (from === prop && lying.props[i] === prop) return;
      lying.props[i] = from === prop ? prop : undefined;
      const out = (world.props[i] ??= { ...prop });
      drift(out, from, prop, Math.min(1, t));
      if (from === prop) out.q = turned(prop.q, prop.q, 0);
    });
    this.showMe(alpha, dt);
    // My own body is as far ahead of the host's as there are keys he has not answered.
    this.closer.draw(world, this.me, this.pending.length * TICK + Math.max(0, this.moments.at(-1)!.time - time) / 1000, dt);
    // Let go of, my body starts from where it was drawn.
    if (!ride(world, performance.now() / 1000, this.me)) return;
    const { x, y, z } = world.players[this.me];
    this.shown = { x, y, z };
  }

  /** My own body: where my keys have taken it, unless something else is throwing it about. */
  private showMe(alpha: number, dt: number): void {
    const { self, before, error } = this;
    const out = this.world.players[this.me];
    const loose = isLoose(self);
    if (!loose) {
      const jump = far(before, self);
      Object.assign(out, self);
      if (!jump) Object.assign(out, { x: mix(before.x, self.x, alpha), y: mix(before.y, self.y, alpha), z: mix(before.z, self.z, alpha), yaw: turnTo(before.yaw, self.yaw, alpha) });
    } else {
      // My own health and such need not wait.
      const { x, y, z, yaw, q } = out;
      Object.assign(out, self, { x, y, z, yaw, q });
      if (!this.wasLoose) this.fell = this.moments.reduceRight<Moment | undefined>((first, m, i) => (isLoose(m.world.players[this.me]) && (!first || this.moments[i + 1] === first) ? m : first), undefined);
      // The picture is a little late: in it I am still falling, or running. Until it gets there I stay where it happened.
      if (this.fell && this.showing < this.fell.time) {
        const at = this.fell.world.players[this.me];
        Object.assign(out, { x: at.x, y: at.y, z: at.z });
      }
    }
    if (loose !== this.wasLoose) Object.assign(error, { x: this.shown.x - out.x, y: this.shown.y - out.y, z: this.shown.z - out.z });
    this.wasLoose = loose;
    this.showBlow(out);
    const size = Math.hypot(error.x, error.y, error.z);
    const keep = size > JUMP || size < 0.001 ? 0 : Math.exp(-dt * 11);
    error.x *= keep;
    error.y *= keep;
    error.z *= keep;
    out.x += error.x;
    out.y += error.y;
    out.z += error.z;
    this.shown = { x: out.x, y: out.y, z: out.z };
  }

  private showBlow(out: Player): void {
    const { blow, self } = this;
    if (!blow) return;
    const left = STRIKE + blow.wait - blow.ticks * TICK;
    // The host has struck too, or has had the key and did not.
    const heard = (this.pending[0]?.[0] ?? this.count.seq + 1) > blow.seq + 1;
    // What the host last said is as old as the keys he has not answered.
    const refused = blow.wait ? posing(self) || (self.windup <= 0 && left + this.pending.length * TICK < STRIKE - 0.05) : self.windup <= 0;
    // His last moment before it comes down reads the same as no blow at all: taken for a no, it would be drawn a second time.
    const lands = Math.abs(left + this.pending.length * TICK + 0.03) < 0.07;
    if (self.swings !== blow.swings ? left <= 0 : (heard && refused && !lands) || left < -1.5) this.blow = undefined;
    else if (self.status === 'up' && self.limp <= 0) Object.assign(out, { ...(posing(out) ? { guise: HIMSELF } : {}), windup: left > STRIKE ? 0 : Math.max(0, left), swings: blow.swings + (left > 0 ? 0 : 1) });
  }

  /** What the totem says to me comes at once. Everything else when the picture gets there. */
  takeEvents(): GameEvent[] {
    const ready = (e: Numbered) => e.e.type === 'tip' || e.tick * TICK_MS <= this.showing;
    const now = this.events.filter(ready);
    this.events = this.events.filter((e) => !ready(e));
    return now.map((e) => e.e);
  }

  /** Milliseconds until the host has answered a key, about. */
  get trip(): number {
    return this.pending.length * TICK_MS;
  }

  get delay(): number {
    return this.playback.delay;
  }
}

export function drift<T extends Place & { q: Player['q'] }>(out: T, a: T, b: T, t: number): void {
  Object.assign(out, b);
  if (far(a, b)) return;
  Object.assign(out, { x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), z: mix(a.z, b.z, t) });
  if (a.q !== b.q) out.q = turned(a.q, b.q, t);
}

export { idleInput };
