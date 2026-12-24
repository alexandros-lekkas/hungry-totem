/**
 * A random player of whole rooms. A story is a list of what happens to whom and when, made from one number, so a story that ends badly
 * can be cut down to the few things that matter. The internet here is a pretend one with lines that break at one end first, and what must
 * arrive waits while somebody is offline. Sealing is pretended as well (roomwalk.test.ts), so the same story always ends the same way.
 */
// @ts-expect-error There are no types for Node here.
import { AsyncLocalStorage } from 'node:async_hooks';
import { vi } from 'vitest';
import type { Connect, LinkEvents } from '../src/net/link';
import { Lobby, type LobbyEvents, type Member } from '../src/net/lobby';
import { GuestSession, HostSession, type Session } from '../src/net/session';
import { mended } from '../src/mended';
import { TICK, idleInput } from '../src/sim/game';
import { makeRng, setMovable } from '../src/sim/island';
import { propSolids } from '../src/sim/props';
import { Bots } from '../src/sim/bots';
import { Turns } from '../src/sim/turns';
import { sameLuck } from './play';

const CODE = 'ABCDE';
/** Node tells of a promise nobody caught only once real time has passed. */
const real = setTimeout;

/** Whose page the code that runs belongs to. The timers of a locked phone stand still, and nobody else's. */
const whose: { run(page: Page | undefined, what: () => void): void; getStore(): Page | undefined } = new AsyncLocalStorage();

interface End { id: string; on: LinkEvents; hosting: boolean; page?: Page }
interface Line { a: End; b: End; seen: Set<End>; last: Map<End, number>; up: boolean; stuck: Map<End, (() => void)[]> }

/** Browsers and the lines between them. A line is dead at once when one end is gone, but each end sees that in its own time. */
class Net {
  ends = new Map<string, End>();
  lines = new Set<Line>();
  offline = new Map<string, number>();
  /** The names of those in the other home, while the two homes cannot reach each other. */
  home = '';
  private apart(a: End, b: End) { return this.home.includes(a.id[0]) !== this.home.includes(b.id[0]); }
  constructor(private rng: () => number, public delay: number, public jitter: number, public loss: number) {}
  /** The internet's own timers belong to nobody. */
  private later(ms: number, what: () => void) { whose.run(undefined, () => setTimeout(what, ms)); }
  /** A page that sleeps hears everything when it wakes, in order. */
  private say(to: End, what: () => void): void {
    if (to.page?.asleep) to.page.held.push(() => { if (this.ends.get(to.id) === to) what(); });
    else whose.run(to.page, what);
  }
  private line(id: string, other: string) { return [...this.lines].find((l) => l.up && ((l.a.id === id && l.b.id === other) || (l.b.id === id && l.a.id === other))); }

  join = (id: string): Connect => (_code, hosting, on) => {
    const me: End = { id, on, hosting, page: whose.getStore() };
    this.ends.set(id, me);
    for (const other of this.ends.values()) if (other !== me) this.later(150 + this.rng() * 1200, () => this.connect(me, other));
    const relays = () => { if (this.ends.get(id) === me && this.offline.has(id)) this.say(me, () => on.failed('relays')); };
    this.later(7000, relays);
    return {
      tell: (to, message) => this.send(me, to, JSON.stringify(message), true),
      toss: (to, message) => this.send(me, to, message.slice(), false),
      lead: () => {
        me.hosting = true;
        for (const l of this.lines) if (l.up && (l.a === me || l.b === me)) this.prove(l, me);
      },
      close: () => {
        if (this.ends.get(id) === me) this.ends.delete(id);
        for (const l of [...this.lines]) if (l.a === me || l.b === me) { l.seen.delete(me); this.breaks(l, this.offline.has(id) ? 5000 : this.delay + 5); }
      },
    };
  };
  private far = (l: Line, me: End) => (l.a === me ? l.b : l.a);
  private prove(l: Line, who: End): void {
    const to = this.far(l, who);
    this.later(2 * this.delay + 5, () => { if (l.up && l.seen.has(to) && this.ends.get(to.id) === to && !this.offline.has(to.id) && !this.offline.has(who.id)) this.say(to, () => to.on.host(who.id)); });
  }
  connect(a: End, b: End): void {
    if (this.ends.get(a.id) !== a || this.ends.get(b.id) !== b || this.offline.has(a.id) || this.offline.has(b.id) || a.page?.asleep || b.page?.asleep || this.line(a.id, b.id) || this.apart(a, b)) return;
    // Whoever still believes in the old line hears first that it is gone.
    for (const l of [...this.lines]) if ([l.a, l.b].every((e) => e.id === a.id || e.id === b.id)) this.gone(l);
    const l: Line = { a, b, seen: new Set([a, b]), last: new Map(), up: true, stuck: new Map() };
    this.lines.add(l);
    this.say(a, () => a.on.joined(b.id));
    this.say(b, () => b.on.joined(a.id));
    for (const e of [a, b]) if (e.hosting) this.prove(l, e);
  }
  private gone(l: Line): void {
    this.lines.delete(l);
    l.up = false;
    for (const e of [...l.seen]) { l.seen.delete(e); if (this.ends.get(e.id) === e) this.say(e, () => e.on.left(this.far(l, e).id)); }
  }
  private breaks(l: Line, ms: number): void {
    l.up = false;
    this.later(ms, () => { if (this.lines.has(l)) this.gone(l); });
  }
  private send(me: End, to: string, message: string | Uint8Array, sure: boolean): void {
    const l = [...this.lines].find((o) => o.seen.has(me) && this.far(o, me).id === to);
    if (!l) return;
    const him = this.far(l, me);
    let wait = this.delay + this.rng() * this.jitter;
    while (this.rng() < this.loss) { if (!sure) return; wait += 2 * this.delay + 200; }
    const now = performance.now();
    if (sure) {
      wait = Math.max(wait, (l.last.get(me) ?? 0) - now + 0.01);
      l.last.set(me, now + wait);
    }
    const arrive = () => {
      if (!l.up || !l.seen.has(him) || this.ends.get(him.id) !== him) return;
      const waiting = l.stuck.get(me);
      const here = () => { if (typeof message === 'string') him.on.told(me.id, JSON.parse(message)); else him.on.tossed(me.id, message); };
      if (!this.offline.has(me.id) && !this.offline.has(him.id) && !waiting) { if (sure || !him.page?.asleep) this.say(him, here); return; }
      if (!sure) return;
      if (waiting) return void waiting.push(here);
      l.stuck.set(me, [here]);
      this.unstick(l, me, him);
    };
    this.later(wait, arrive);
  }
  /** What must arrive is sent again, in order, once both are back. */
  private unstick(l: Line, me: End, him: End): void {
    this.later(100, () => {
      if (!l.up || !l.seen.has(him) || this.ends.get(him.id) !== him) return;
      if (this.offline.has(me.id) || this.offline.has(him.id)) return this.unstick(l, me, him);
      const list = l.stuck.get(me) ?? [];
      l.stuck.delete(me);
      for (const what of list) this.say(him, what);
    });
  }
  /** A phone is locked. After a while its lines are dead for the others. */
  lock(page: Page): void {
    const me = this.ends.get(page.id);
    const nap = page.nap;
    for (const l of [...this.lines]) if (l.a === me || l.b === me) this.later(8000 + this.rng() * 25000, () => {
      if (page.asleep && page.nap === nap && l.up && this.lines.has(l)) this.gone(l);
    });
  }
  /** It finds whoever it has no line to. */
  seek(page: Page): void {
    const me = this.ends.get(page.id);
    if (me) for (const other of this.ends.values()) if (other !== me) this.later(300 + this.rng() * 1500, () => this.connect(me, other));
  }
  /** Their computer dies without a word. */
  kill(id: string): void {
    const me = this.ends.get(id);
    this.ends.delete(id);
    for (const l of [...this.lines]) if (l.a === me || l.b === me) { l.seen.delete(me!); this.breaks(l, 5000 + this.rng() * 1000); }
  }
  /** Two homes, each with its own wifi, and nothing between them for a while. */
  split(home: string, seconds: number): void {
    this.home = home;
    for (const l of [...this.lines]) if (this.apart(l.a, l.b)) this.breaks(l, 5000 + this.rng() * 2500);
    this.later(seconds * 1000, () => {
      this.home = '';
      const all = [...this.ends.values()];
      for (const a of all) for (const b of all) if (a.id < b.id && home.includes(a.id[0]) !== home.includes(b.id[0])) this.later(300 + this.rng() * 1500, () => this.connect(a, b));
    });
  }
  cut(id: string, seconds: number): void {
    const token = performance.now();
    this.offline.set(id, token);
    const me = this.ends.get(id);
    for (const l of [...this.lines]) if (l.a === me || l.b === me) {
      for (const e of [l.a, l.b]) this.later(5000 + this.rng() * 2500, () => {
        if (this.offline.get(id) !== token || !l.seen.has(e)) return;
        l.up = false;
        l.seen.delete(e);
        if (!l.seen.size) this.lines.delete(l);
        this.say(e, () => e.on.left(this.far(l, e).id));
      });
    }
    this.later(seconds * 1000, () => {
      if (this.offline.get(id) !== token) return;
      this.offline.delete(id);
      const now = this.ends.get(id);
      if (now?.page?.id === id && !now.page.asleep) whose.run(now.page, () => now.page!.lobby?.online());
      const back = this.ends.get(id);
      if (back) for (const other of this.ends.values()) if (other !== back) this.later(300 + this.rng() * 1500, () => this.connect(back, other));
    });
  }
}

/** A page as main.ts runs it, and what its browser keeps. */
export class Page {
  session?: Session;
  lobby?: Lobby;
  /** Its browser remembers that the room is its own (keepRoom). */
  own = false;
  /** The button that makes a room was pressed. */
  made: boolean;
  pack?: string;
  writtenAt = 0;
  finished = false;
  out = '';
  open = false;
  asleep = 0;
  /** How often it slept, and what waits until it wakes. */
  nap = 0;
  /** What its tab and its browser remember. */
  tab = new Map<string, string>();
  browser = new Map<string, string>();
  held: (() => void)[] = [];
  sleptFor = 0;
  count = 0;
  key: string;
  look: number;
  called: string;
  /** Every name they have had. */
  names: Set<string>;
  members: Member[] = [];
  /** Since when: online and here, without a match that others have. */
  bad = 0;
  why = '';
  steady = 0;
  frozen = 0;
  constructor(readonly room: Room, readonly name: string, owner: boolean) {
    this.made = owner;
    this.called = name;
    this.names = new Set([name]);
    this.look = name.charCodeAt(0) % 8;
    this.key = `key-${name}`;
  }
  get id() { return `${this.name}${this.count}`; }
  get inner(): any { return this.lobby; }
  enter(): void { whose.run(this, () => this.enters()); }
  private enters(): void {
    this.open = true;
    this.out = '';
    this.finished = false;
    this.session = undefined;
    this.count++;
    const old = this.own ? this.pack : undefined;
    const mine: { lobby?: Lobby } = {};
    const now = () => !mine.lobby || mine.lobby === this.lobby;
    const on: LobbyEvents = {
      moved: (hosts) => { if (!hosts) { this.own = false; this.pack = undefined; } },
      members: (list, running) => {
        if (!now()) return;
        this.members = list;
        if (this.lobby && !this.lobby.hosting && !running) { this.session = undefined; this.finished = false; }
      },
      start: (next) => {
        if (!now()) return;
        const goesOn = !!this.session && mended(this.session, next, this.finished);
        this.session = next;
        if (!goesOn) this.finished = false;
      },
      keep: (pack) => { this.own = true; this.pack = pack; this.writtenAt = performance.now(); },
      waiting: () => { if (now() && this.session && !this.finished && !this.lobby?.awaited) this.session = undefined; },
      closed: (why) => { if (!now()) return; this.out = why; this.room.note(`${this.name} is told: ${why}`); if (!this.finished) this.session = undefined; this.lobby = undefined; },
    };
    const hosting = (this.made || this.own) && !(old && performance.now() - this.writtenAt > 12000);
    this.made = false;
    this.lobby = mine.lobby = new Lobby(CODE, hosting, { name: this.called, look: this.look }, on, this.room.net.join(this.id), this.key, old);
  }
  crash(): void {
    const { own, pack, writtenAt } = this;
    this.room.net.kill(this.id);
    this.away();
    this.lobby?.close('', true);
    Object.assign(this, { own, pack, writtenAt, lobby: undefined });
  }
  close(): void { this.away(); this.lobby?.close('', true); this.lobby = undefined; }
  sleep(seconds: number): void {
    this.asleep = this.sleptFor = seconds;
    this.nap++;
    this.room.net.lock(this);
  }
  wake(): void {
    this.asleep = 0;
    const { held } = this;
    this.held = [];
    for (const what of held) whose.run(this, what);
    // The ticker sees that the clock has jumped (main.ts).
    if (this.sleptFor > 12) whose.run(this, () => this.lobby?.wake());
    this.room.net.seek(this);
  }
  leave(): void {
    const left = this.lobby;
    const on = !!this.session && !this.finished;
    this.away();
    this.lobby = undefined;
    if (left) whose.run(this, () => void left.handOver().then((taken) => { if (!taken) left.close('', on); }));
  }
  private away() { this.open = false; this.session = undefined; this.finished = false; this.asleep = 0; this.held = []; }
  get running(): HostSession | undefined { return this.lobby?.hosting && this.session instanceof HostSession ? this.session : undefined; }
  get awake() { return this.open && !!this.lobby && this.asleep <= 0; }
  get online() { return this.awake && !this.room.net.offline.has(this.id); }
  tick(): void {
    if (!this.session || !this.open || this.asleep > 0) return;
    if (this.session instanceof HostSession) setMovable(propSolids(this.session.game.world.props));
    if (!this.lobby || this.lobby.hosting || !this.lobby.awaited) this.session.tick({ ...idleInput(), here: true });
    // Pictures are only looked at a few times a second.
    if (this.room.ticks % 5) return;
    this.session.frame(1);
    if (this.session.world.phase === 'over' && !this.session.world.lesson) this.finished = true;
  }
}

export type Deed = 'comes' | 'reloads' | 'crashes' | 'leaves' | 'cut' | 'sleeps' | 'renames' | 'start' | 'play' | 'over' | 'show' | 'next' | 'wait' | 'split';
/** `who`: a letter, or H for whoever hosts then, or everybody in the home that is split off. `n`: how long, in seconds. */
export interface Turn { at: number; who: string; what: Deed; n: number }
export interface Story { number: number; delay: number; jitter: number; loss: number; night: boolean; turns: Turn[] }

/** A story from a number. */
export function storyOf(number: number): Story {
  const rng = makeRng(number * 7919 + 13);
  const pick = <T,>(list: readonly T[]) => list[Math.floor(rng() * list.length)];
  const people = 'ABCDEFGH'.slice(0, 2 + Math.floor(rng() ** 1.4 * 7));
  const turns: Turn[] = [];
  let at = 0;
  for (const who of people.slice(1)) if (rng() < 0.85) turns.push({ at: (at += rng() * 0.6), who, what: 'comes', n: 0 });
  at += 2;
  const trouble = () => {
    const who = rng() < 0.4 ? 'H' : pick([...people]);
    const what = pick(['reloads', 'reloads', 'crashes', 'crashes', 'leaves', 'cut', 'cut', 'sleeps', 'renames', 'comes', 'comes'] as const);
    turns.push({ at, who, what, n: +(pick([0.3, 2, 7, 14, 22, 40, 60]) * (0.6 + rng() * 0.8)).toFixed(1) });
    // Now and then long enough for somebody else to take over.
    at += rng() < 0.3 ? 16 + rng() * 22 : pick([0.1, 0.5, 2, 6, 12]) * rng();
  };
  const some = (most: number) => { for (let n = Math.floor(rng() * (most + 1)); n > 0; n--) trouble(); };
  const rounds = 1 + Math.floor(rng() * 3);
  for (let r = 0; r < rounds; r++) {
    some(2);
    turns.push({ at, who: 'H', what: 'start', n: +(rng() * 2).toFixed(1) });
    at += 0.2 + rng() * 3;
    some(1);
    turns.push({ at, who: 'H', what: 'play', n: 0 });
    at += rng() * 5;
    some(3);
    turns.push({ at, who: 'H', what: 'over', n: 0 });
    at += rng() * 4;
    some(2);
    if (rng() < 0.4) turns.push({ at, who: 'H', what: 'show', n: 0 });
    at += rng() * 3;
    turns.push({ at, who: 'H', what: 'next', n: 0 });
    at += 0.3 + rng() * 2;
  }
  turns.forEach((t) => (t.at = +t.at.toFixed(1)));
  return { number, delay: Math.round(15 + rng() * 100), jitter: Math.round(rng() * 50), loss: +(rng() * 0.05).toFixed(3), night: rng() < 0.15, turns };
}

export const tell = (s: Story) => [`story ${s.number}: ${s.delay} ms + ${s.jitter}, ${s.loss} lost${s.night ? ', first night' : ''}`, ...s.turns.map((t) => `${t.at.toFixed(1)} ${t.who} ${t.what} ${t.n || ''}`)].join('\n');

/** A host is here and well for this long, and a friend who is online still has no part in it. The texts promise at most 25 to 30 seconds. */
const PROMISE = 30;
/** Two hosts who can hear each other settle it long before this. */
const SETTLED = 12;

export class Room {
  net: Net;
  pages = new Map<string, Page>();
  faults: string[] = [];
  log: string[] = [];
  clock = 0;
  ticks = 0;
  private two = 0;
  private noHost = 0;
  /** By match: who sat where, and as what. */
  private seats = new Map<number, Map<string, string>>();
  private turnsKept = new Turns();
  private parted = false;
  /** The longest anybody waited, by reason. */
  longest: Record<string, number> = {};
  constructor(readonly story: Story, private coarse = 3) {
    sameLuck(story.number + 1);
    const luck = makeRng(story.number + 99);
    vi.spyOn(Math, 'random').mockImplementation(luck);
    // Rooms are looked at here, not how computer players fare.
    vi.spyOn(Bots.prototype, 'think').mockImplementation((p) => idleInput(p.aim));
    const shelf = (name: 'tab' | 'browser') => ({
      getItem: (key: string) => whose.getStore()?.[name].get(key) ?? null,
      setItem: (key: string, what: string) => void whose.getStore()?.[name].set(key, what),
      removeItem: (key: string) => void whose.getStore()?.[name].delete(key),
    });
    vi.stubGlobal('sessionStorage', shelf('tab'));
    vi.stubGlobal('localStorage', shelf('browser'));
    const plain = globalThis.setTimeout;
    this.restore = () => { globalThis.setTimeout = plain; };
    globalThis.setTimeout = ((what: () => void, ms?: number) => {
      const page = whose.getStore();
      if (!page) return plain(what, ms);
      const { count } = page;
      const ring = () => { if (page.asleep && page.count === count) page.held.push(() => { if (!gone.has(id)) ring(); }); else whose.run(page, what); };
      const id = plain(ring, ms) as unknown as number;
      return id;
    }) as unknown as typeof setTimeout;
    const stop = globalThis.clearTimeout;
    const gone = new Set<unknown>();
    globalThis.clearTimeout = ((id: number) => { gone.add(id); stop(id); }) as typeof clearTimeout;
    const back = this.restore;
    this.restore = () => { back(); globalThis.clearTimeout = stop; };
    this.net = new Net(makeRng(story.number + 7), story.delay, story.jitter, story.loss);
    for (const name of 'ABCDEFGH') this.pages.set(name, new Page(this, name, name === 'A'));
  }
  note(what: string) { this.log.push(`${this.clock.toFixed(1)} ${what}`); }
  say(what: string) { if (!this.faults.includes(what)) { this.faults.push(what); this.note(`FAULT ${what}`); } }
  get here() { return [...this.pages.values()].filter((p) => p.open); }
  get hosts() { return this.here.filter((p) => p.lobby?.hosting); }

  async flow(seconds: number, until?: () => boolean): Promise<void> {
    const step = TICK * 1000 * this.coarse;
    for (let t = 0; t < seconds; t += 0.25) {
      if (until?.()) return;
      for (let ms = 0; ms < 249; ms += step) {
        this.ticks++;
        for (const p of this.here) {
          try { whose.run(p, () => p.tick()); } catch (e) { this.say(`error in ${p.name}'s match: ${(e as Error).message}`); }
        }
        try { vi.advanceTimersByTime(step); } catch (e) { this.say(`error: ${(e as Error).stack?.split('\n').slice(0, 3).join(' | ')}`); }
        for (let i = 0; i < 8; i++) await Promise.resolve();
      }
      this.clock += 0.25;
      for (const p of this.here) if (p.asleep > 0) { if (p.asleep > 0.25) p.asleep -= 0.25; else { this.note(`${p.name} wakes`); p.wake(); } }
      this.watch();
    }
  }

  /** Matches that friends are in, whose page ran them, and since when nobody does. */
  private on = new Map<number, { page: Page; count: number; gone: number }>();
  private goesOn(): void {
    const runs = this.here.filter((p) => p.running && p.running.world.phase === 'play');
    for (const p of runs) if (this.here.some((o) => o !== p && o.session instanceof GuestSession && o.session.match === p.running!.match && o.inner?.hostPeer === p.id)) this.on.set(p.running!.match, { page: p, count: p.count, gone: 0 });
    for (const [match, was] of this.on) {
      if (runs.some((p) => p.running!.match === match)) was.gone = 0;
      else if (this.here.some((p) => p.running?.match === match) || was.page.count !== was.count || !was.page.online || (runs.length && !this.net.home)) this.on.delete(match);
      else if ((was.gone += 0.25) > 15) { this.on.delete(match); this.say(`${was.page.name}'s match with friends was given up, and nobody runs another`); }
    }
  }

  private watch(): void {
    const hosts = this.hosts.filter((p) => p.online);
    this.goesOn();
    this.two = hosts.length > 1 ? this.two + 0.25 : 0;
    this.longest.two = Math.max(this.longest.two ?? 0, this.two);
    if (this.two > SETTLED) this.say(`two hosts for ${SETTLED} s: ${hosts.map((p) => p.name)}`);
    // Each home may have a host of its own as long as they cannot reach each other.
    if (this.net.home) return void (this.two = 0);
    const steady = hosts.length === 1 ? hosts[0] : undefined;
    for (const p of this.pages.values()) p.steady = p === steady ? p.steady + 0.25 : 0;
    this.noHost = hosts.length ? 0 : this.noHost + 0.25;
    for (const p of this.here) {
      const why = !p.online || p.lobby!.hosting ? '' : this.wrong(p, steady);
      p.bad = why ? p.bad + 0.25 : 0;
      p.why = why;
      if (!why) continue;
      const waited = Math.min(p.bad, steady ? steady.steady : p.bad);
      const kind = `${why}${steady ? '' : ' (no host)'}`;
      this.longest[kind] = Math.max(this.longest[kind] ?? 0, waited);
      if (steady && waited > PROMISE) this.say(`${p.name}: ${why} for ${PROMISE} s`);
    }
    // Frozen in a match with nobody to go on with.
    for (const p of this.here) {
      p.frozen = p.online && p.session && !p.finished && p.lobby!.awaited ? p.frozen + 0.25 : 0;
      this.longest.frozen = Math.max(this.longest.frozen ?? 0, p.frozen);
      if (p.frozen > 60) this.say(`${p.name} stands still for a minute, waiting for ${p.lobby!.awaited}`);
    }
    for (const h of hosts) {
      const w = h.running?.game.world;
      if (!w || w.lesson) continue;
      const known = this.seats.get(h.running!.match) ?? new Map<string, string>();
      this.seats.set(h.running!.match, known);
      for (const p of this.here) {
        const seat = p === h ? h.running!.me : p.session instanceof GuestSession && p.inner?.hostPeer === h.id && p.session.match === h.running!.match ? p.session.me : -1;
        if (seat < 0) continue;
        const is = `${seat} ${w.players[seat].role === 'traitor' ? 'survivor' : w.players[seat].role}`;
        const was = known.get(p.key);
        if (was && was !== is) this.say(`${p.name} was ${was} and is now ${is} in the same match`);
        known.set(p.key, is);
      }
    }
  }

  /** What is not as it should be for a guest. */
  private wrong(p: Page, host?: Page): string {
    const { inner } = p;
    if (!host) return p.finished ? '' : 'no host';
    if (inner.hostPeer !== host.id) return 'not with the host';
    const run = host.running;
    if (!run) return host.finished && host.inner.reading ? '' : p.session ? 'in a match that is no more' : '';
    if (!(p.session instanceof GuestSession)) {
      // With no body free they read how their own match ended.
      if (p.session && !p.finished) return 'plays alone';
      if (run.world.phase === 'over' || run.freeSeat(new Set(inner && host.inner.places.values())) < 0) return '';
      return 'not let into the match';
    }
    // With no body free they read the old results until the next one.
    if (p.session.match !== run.match) return p.finished && run.freeSeat(new Set(host.inner.places.values())) < 0 ? '' : 'in another match';
    if (p.session.silence > 2.5) return 'hears nothing';
    return '';
  }

  async begin(host: Page, delay: number): Promise<void> {
    host.lobby!.finish();
    host.session = undefined;
    host.finished = false;
    await this.flow(delay);
    if (!host.lobby?.hosting || !host.awake) return;
    const keys = [host.key, ...[...host.inner.guests.values()].map((g: any) => g.key)] as string[];
    whose.run(host, () => host.lobby!.start(5, this.story.night));
    this.judge(host, keys);
  }
  private judge(host: Page, keys: string[]): void {
    const w = host.running!.game.world;
    if (w.lesson) return;
    const killer = keys[host.running!.game.killer!.id];
    // Two homes know nothing of each other's turns.
    if (this.parted) this.turnsKept = new Turns(host.inner.turns.saved);
    const waiting = this.turnsKept.waiting(keys);
    this.note(`killer ${killer ?? 'a bot'} of ${keys}, had ${host.inner.turns.saved}, may not: ${waiting}`);
    if (killer) this.turnsKept.took(killer);
    // Playing alone begins the round of turns anew, and that may be forgotten.
    const [mine, theirs] = [this.turnsKept.saved, host.inner.turns.saved].map((had) => JSON.parse(had) as string[]);
    const lost = mine.filter((k) => !theirs.includes(k));
    if (lost.length) this.say(`turns are forgotten: ${lost}`);
  }

  async act(t: Turn): Promise<void> {
    if (t.what === 'split') return this.parted = true, this.note(`${t.who} are split off for ${t.n}`), this.net.split(t.who, t.n);
    const h = this.hosts.find((p) => p.awake && p.name === t.who) ?? this.hosts.find((p) => p.awake);
    const p = t.who === 'H' ? h : this.pages.get(t.who);
    if (!p) return;
    const note = () => this.note(`${p.name} ${t.what}${t.n ? ` ${t.n}` : ''}`);
    const back = (s: number) => setTimeout(() => { if (!p.open) { this.note(`${p.name} is back`); p.enter(); } }, s * 1000);
    if (t.what === 'comes') { if (!p.open || !p.lobby) { note(); if (p.open) p.close(); p.enter(); } return; }
    if (['start', 'play', 'over', 'show', 'next'].includes(t.what)) {
      if (!h) return;
      const w = h.running?.game.world;
      if (t.what === 'start') { if (!h.session || w?.phase === 'over' || h.finished) { note(); await this.begin(h, t.n); } }
      else if (t.what === 'next') { if (h.finished) { note(); h.lobby!.finish(); h.session = undefined; h.finished = false; } }
      else if (!w || w.lesson) return;
      else if (t.what === 'play' && w.phase === 'reveal') { note(); w.time = Math.max(w.time, 3.4); }
      else if (t.what === 'over' && w.phase !== 'over') { note(); w.phase = 'play'; h.running!.game.calledOff = h.running!.me; }
      else if (t.what === 'show' && w.phase === 'over') { note(); w.show = { start: w.time, awards: [] }; }
      return;
    }
    if (!p.awake) return;
    note();
    if (t.what === 'reloads') { p.close(); back(Math.min(t.n, 3)); }
    if (t.what === 'crashes') { p.crash(); back(t.n); }
    if (t.what === 'leaves') { p.leave(); back(t.n); }
    if (t.what === 'cut') this.net.cut(p.id, t.n);
    if (t.what === 'sleeps') p.sleep(t.n);
    if (t.what === 'renames') { p.called = `${p.name}${Math.round(t.n * 10)}`; p.names.add(p.called); p.look = Math.round(t.n * 10) % 8; whose.run(p, () => p.lobby?.change({ name: p.called, look: p.look })); }
  }

  async play(): Promise<void> {
    const start = performance.now();
    this.pages.get('A')!.enter();
    for (const t of this.story.turns) {
      while (this.clock < t.at) await this.flow(0.25);
      await this.act(t);
    }
    // Everybody who is away comes back or stays away for good, and the lines are good again.
    this.note('quiet');
    await this.flow(3);
    const open = [...this.pages.values()].filter((p) => p.count);
    this.net.delay = 30;
    this.net.jitter = this.net.loss = 0;
    for (const p of open) if (this.net.offline.has(p.id)) this.net.cut(p.id, 0.2);
    for (const p of open) { if (p.asleep > 0) p.asleep = 0.1; }
    // A friend gives up on nobody: told that the room is closed, they press the link again.
    const again = () => { for (const p of open) if (!p.lobby || !p.open) { this.note(`${p.name} is back`); p.enter(); } };
    again();
    for (let k = 0; k < 4 && !this.together(); k++) { await this.flow(15, () => this.together()); if (open.some((p) => !p.lobby)) again(); }
    if (!this.hosts.length && open.every((p) => !p.own)) { this.note('the room is gone for good'); this.dead = true; return; }
    await this.flow(3);
    this.check('after the storm');
    const [host] = this.hosts;
    if (this.faults.length || !host) return;
    if (host.running && host.running.game.world.phase !== 'over' && !host.running.game.world.lesson) { host.running.game.world.phase = 'play'; host.running.game.calledOff = host.running.me; }
    await this.flow(2);
    this.story.night = false;
    await this.begin(host, 0.5);
    await this.flow(4);
    this.check('in the next match', true);
    void start;
  }
  dead = false;

  private together(): boolean {
    return this.hosts.length === 1 && this.here.every((p) => p.lobby && (p.lobby.hosting || !this.wrong(p, this.hosts[0])) && !p.lobby.awaited);
  }

  private check(when: string, all = false): void {
    const { hosts } = this;
    if (hosts.length !== 1) return this.say(`${when}: ${hosts.length} hosts ${hosts.map((p) => p.name)}`);
    const [host] = hosts;
    const taken = new Map<number, string>();
    const seen = host.members.map((m) => `${m.name}/${m.look}`);
    for (const p of this.here) {
      if (!p.lobby) { this.say(`${when}: ${p.name} is out: ${p.out}`); continue; }
      if (p !== host) {
        const why = this.wrong(p, host) || (all && !p.session ? 'has no match' : '');
        if (why) this.say(`${when}: ${p.name}: ${why}`);
        if (JSON.stringify(p.members.map((m) => [m.name, m.look])) !== JSON.stringify(host.members.map((m) => [m.name, m.look]))) this.say(`${when}: ${p.name} sees another list`);
      }
      if (p.lobby.awaited) this.say(`${when}: ${p.name} still waits for ${p.lobby.awaited}`);
      const me = p.members[p.lobby.me];
      if (!me || me.name !== p.called || me.look !== p.look) this.say(`${when}: ${p.name} is ${me?.name}/${me?.look} in the list, not ${p.called}/${p.look}`);
      const run = host.running;
      if (!run || !p.session || run.game.world.lesson) continue;
      if (p.finished && (p.session as HostSession | GuestSession).match !== run.match) continue;
      const seat = p.session.me;
      if (taken.has(seat)) this.say(`${when}: ${p.name} and ${taken.get(seat)} in one body`);
      taken.set(seat, p.name);
      const body = run.game.world.players[seat];
      if (body.bot && run.world.phase !== 'over') this.say(`${when}: ${p.name}'s body is a bot`);
      // A new name waits for the next match.
      if (!p.names.has(body.name)) this.say(`${when}: ${p.name}'s body is called ${body.name}`);
    }
    if (seen.length !== this.here.length) this.say(`${when}: ${seen.length} in the list, ${this.here.length} here: ${host.inner.who.map((w: any) => `${w.name}=${w.peer}`)} ${[...host.inner.guests.values()].map((g: any) => g.key)}`);
  }
  private restore: () => void;
  end(): void {
    for (const p of this.pages.values()) p.lobby?.close();
    this.restore();
    vi.unstubAllGlobals();
    vi.clearAllTimers();
  }
}

export async function live(story: Story, coarse = 3): Promise<Room> {
  const errors: string[] = [];
  const bad = (e: unknown) => void errors.push(`unhandled: ${(e as Error)?.stack?.split('\n').slice(0, 3).join(' | ') ?? e}`);
  const warn = vi.spyOn(console, 'warn').mockImplementation((...a) => void errors.push(`warning: ${a.map(String).join(' ')}`));
  (globalThis as any).process.on('unhandledRejection', bad);
  const room = new Room(structuredClone(story), coarse);
  try {
    await room.play();
  } catch (e) {
    room.say(`thrown: ${(e as Error).stack?.split('\n').slice(0, 4).join(' | ')}`);
  }
  await new Promise((done) => real(done, 5));
  for (const e of errors) room.say(e);
  room.end();
  (globalThis as any).process.off('unhandledRejection', bad);
  warn.mockRestore();
  return room;
}

/** The kind of a fault: without names and numbers. */
export const kind = (fault: string) => fault.replace(/\b[A-H]\d*\b/g, '?').replace(/\d+/g, '#');

/** The smallest story that still ends in the same kind of fault. */
export async function shrink(story: Story, what: string, most = 60): Promise<Story> {
  let best = story;
  let tries = 0;
  const fails = async (s: Story) => ++tries <= most && (await live(s)).faults.some((f) => kind(f) === what);
  for (const plain of [{ ...best, jitter: 0, loss: 0, delay: 30 }, { ...best, night: false }]) if (await fails(plain)) best = plain;
  for (let size = Math.ceil(best.turns.length / 2); size >= 1 && tries < most; size = size === 1 ? 0 : Math.ceil(size / 2)) {
    for (let i = 0; i < best.turns.length && tries < most;) {
      const s = { ...best, turns: best.turns.filter((_, k) => k < i || k >= i + size) };
      if (await fails(s)) best = s; else i += size;
    }
  }
  return best;
}
