/**
 * The match as a short story for the log (note.ts): who picked up what and where, who went down, where it got dull, when somebody left.
 *
 * It only looks, ten times a second, and changes nothing. A guest writes about themselves. The host writes about everybody, by seat and
 * without a name, because computer players and people whose page is gone cannot. Nobody's hidden role is in it before the end; `whole`
 * says it, once the match is over or its host has left.
 */
import { didWin, isFood, isPart, IN_BOAT, ON_GROUND, REACH, type Item, type Player, type World } from './sim/game';
import { masked } from './sim/gimmick';
import { BOAT, EDGE, LOCKS, PLACES, clearLine, dist, landHeight, type Vec2 } from './sim/island';
import { REACHES } from './sim/powder';
import { shut } from './sim/vaults';
import { forNothing, inVain, note } from './note';

const EVERY = 0.1;
/** Seconds between two lines that say where everybody is, and between two that count. */
const WHERE = 10;
const COUNTS = 60;
/** This long without a person, a killer or a thing near: from then on it is time with nothing to do. */
const DULL = 20;
const NEAR = 25;
const THING = 8;
/** The killer waits by the boat. */
export const CAMP = 30;
/** The map in the log: so many squares a side, one bit each. */
export const SQUARES = 64;

/** What a player can do with a key, in the order of `first` in the log. tools/giveups.mjs has the same words. */
export const USES = ['sprint', 'jump', 'act', 'feed', 'grab', 'drop', 'lantern', 'emote', 'map', 'move'] as const;
type Uses = Partial<Record<(typeof USES)[number], boolean | number>>;

const ROLES = ['survivor', 'traitor', 'killer'];
export const STATES = ['up', 'down', 'ghost', 'escaped'];
const one = (v: number) => Math.round(v * 10) / 10;

interface Seen {
  status: string; hp: number; hiding: number; carry: number; snared: boolean; under: boolean; trick: number; swings: number; masked: boolean; bot: boolean; role: string; deal: number;
  since: number; idle: number; turned: number;
  up: number; hid: number; dull: number; camp: number; near: number; blows: number; hits: number;
}
interface Thing { loaded: boolean; holder: number; stuck: number; hot: number; since: number; found: boolean; hits: number; tried: boolean }

export interface About {
  /** Tells this match from others: a number the host drew and everybody has. Not the room's code, not the seed. */
  match: number;
  /** People who are in it, me too. */
  people: number;
  host: boolean;
}

/** Land and water around the island, as 0 and 1, four to a letter. */
export function landMap(): string {
  let out = '';
  for (let row = 0; row < SQUARES; row++) {
    for (let col = 0; col < SQUARES; col += 4) {
      let four = 0;
      for (let k = 0; k < 4; k++) four = four * 2 + (landHeight(((col + k + 0.5) / SQUARES) * 2 * EDGE - EDGE, ((row + 0.5) / SQUARES) * 2 * EDGE - EDGE) > 0 ? 1 : 0);
      out += four.toString(16);
    }
  }
  return out;
}

export class Diary {
  private on = false;
  private host = false;
  private me = 0;
  private world?: World;
  private last = 0;
  private where = 0;
  private counts = 0;
  private people: Seen[] = [];
  private things: Thing[] = [];
  private locks: { since: number; seen: number; rung: number; done: boolean }[] = [];
  private kegs: { lit: number; gone: number; x: number; z: number }[] = [];
  /** The last blast, for what somebody was hurt by. */
  private bang = { m: -9, x: 0, z: 0 };
  private moon = false;
  private sailing = false;
  private round = 0;
  /** The second in which I used each of USES for the first time, -1 for never. */
  private first: number[] = [];
  /** Everybody stands still, because somebody is awaited. */
  waits = false;

  begin(world: World, me: number, { match, people, host }: About): void {
    this.leave('next');
    const mine = world.players[me];
    if (!mine || world.phase === 'over') return;
    Object.assign(this, { on: true, host, me, world, last: world.time, where: world.time, counts: world.time + COUNTS, moon: world.bloodMoon, sailing: world.sailing > 0, waits: false });
    forNothing.E = forNothing.F = forNothing.G = 0;
    inVain.clear();
    this.people = world.players.map((p) => ({ ...now(p), since: world.time, turned: world.time, idle: 0, up: 0, hid: 0, dull: 0, camp: 0, near: 0, blows: 0, hits: 0 }));
    this.kegs = (world.kegs ?? []).map((k) => ({ lit: k.lit, gone: k.gone, x: 0, z: 0 }));
    this.bang.m = -9;
    this.things = world.items.map((i) => ({ loaded: i.loaded, holder: i.holder, stuck: i.stuck, hot: i.hot, since: -1, found: false, hits: 0, tried: false }));
    this.locks = (world.vaults ?? []).map((v) => ({ since: -1, seen: v.hit, rung: 0, done: !shut(v) }));
    this.first = USES.map(() => -1);
    if (!world.lesson) this.round++;
    note('match', {
      id: this.id(match), map: world.map, me, host, players: world.players.length, people, role: mine.role, look: mine.look, killer: world.killerLook,
      lesson: !!world.lesson, round: this.round, twist: world.twist?.name ?? '', m: one(world.time),
      parts: world.items.filter(isPart).length, boat: [Math.round(BOAT.x), Math.round(BOAT.z)], half: EDGE, land: landMap(),
      places: PLACES.map((p) => `${p.name}:${Math.round(p.x)}:${Math.round(p.z)}`).join('|'),
      locks: LOCKS.map((l) => `${Math.round(l.x)}:${Math.round(l.z)}`).join('|'),
    });
  }
  private id(match: number): string {
    return (this.world!.map * 16384 + match).toString(36);
  }

  private tell(what: string, who: number, at: Vec2 | undefined, more: Record<string, unknown> = {}): void {
    note('ev', { m: one(this.world!.time), what, who, ...(at && { x: Math.round(at.x), z: Math.round(at.z) }), ...more });
  }

  /** Every step of the match: the keys that are down. */
  uses(input: Uses & { mx?: number; mz?: number }): void {
    if (!this.on || this.world!.phase !== 'play' || this.people[this.me]?.status !== 'up') return;
    for (let i = 0; i < USES.length; i++) if (this.first[i] < 0 && (USES[i] === 'move' ? input.mx || input.mz : input[USES[i]])) this.first[i] = Math.round(this.world!.time);
  }

  /** `host`: runs the match, and `world` is the real one. */
  look(world: World, me: number, host: boolean): void {
    if (!this.on || (world.time - this.last < EVERY && world.time >= this.last && world.phase !== 'over')) return;
    const dt = Math.min(1, Math.max(0, world.time - this.last));
    Object.assign(this, { world, last: world.time, me });
    if (host !== this.host) {
      this.host = host;
      this.tell(host ? 'runs it now' : 'runs it no more', me, undefined);
    }
    const all = world.players;
    // Before the people: a blast is what hurt them.
    this.powder(world);
    all.forEach((p, i) => { if ((host || i === me) && this.people[i]) this.person(world, p, i, this.people[i], dt); });
    world.items.forEach((item, n) => this.thing(world, item, n));
    this.vaults(world);
    if (world.bloodMoon !== this.moon) { this.moon = world.bloodMoon; if (this.moon) this.tell('moon', -1, undefined); }
    if (world.sailing > 0 !== this.sailing) { this.sailing = world.sailing > 0; if (this.sailing) this.tell('engine', -1, BOAT); }
    if (world.time >= this.where) {
      this.where = world.time + WHERE;
      note('at', { m: Math.round(world.time), p: all.flatMap((p, i) => (host || i === me ? [i, Math.round(p.x), Math.round(p.z), STATES.indexOf(p.status)] : [])) });
    }
    if (world.time >= this.counts) {
      this.counts = world.time + COUNTS;
      this.sum(me);
    }
    if (world.phase === 'over') this.over(world);
  }

  private person(w: World, p: Player, i: number, s: Seen, dt: number): void {
    const was = { ...s };
    Object.assign(s, now(p));
    const killer = w.players.find((q) => q.role === 'killer');
    if (s.status !== was.status) {
      s.turned = w.time;
      const friend = w.players.filter((q) => q !== p && q.role !== 'killer' && q.status === 'up' && dist(p, q) < REACH + 1).sort((a, b) => dist(a, p) - dist(b, p))[0];
      if (s.status === 'down') this.tell('down', i, p, this.cause(w, p));
      else if (s.status === 'ghost') this.tell('ghost', i, p);
      else if (s.status === 'escaped') this.tell('away', i, p, { n: Math.round(dist(p, BOAT)) });
      else this.tell(was.status === 'ghost' ? 'back' : 'helped', i, p, was.status === 'down' ? { by: friend?.id ?? -1 } : {});
    }
    // A ghost's hearts count something else.
    if (p.role !== 'killer' && was.status === 'up' && s.hp < was.hp) {
      const by = this.cause(w, p);
      if (s.status === 'up') this.tell('hurt', i, p, { n: s.hp, ...by });
      if (!by.item && killer && this.people[killer.id]) this.people[killer.id].hits++;
    }
    if (s.hiding >= 0 !== was.hiding >= 0) {
      if (s.hiding >= 0) this.tell('hides', i, p);
      else this.tell('comes out', i, p, { s: Math.round(w.time - was.since) });
      s.since = w.time;
    }
    if (s.snared && !was.snared) this.tell('snared', i, p);
    if (s.under && !was.under) this.tell('taken', i, p);
    if (s.masked !== was.masked) this.tell(s.masked ? 'disguised' : 'shows himself', i, p);
    // What somebody does in secret is written by nobody but themselves.
    if (s.trick > was.trick + 1 && (i === this.me || p.role === 'killer' || p.status === 'ghost')) this.tell('trick', i, p, { item: p.role === 'killer' ? w.killerLook : p.status === 'ghost' ? 'boo' : 'whisper' });
    if (i === this.me && s.role !== was.role && w.phase !== 'over') this.tell('signed', i, p);
    if (i === this.me && s.deal > 0 && was.deal === 0) this.tell('asked', i, p);
    // No said, or nothing said for ten seconds.
    if (i === this.me && s.deal === 0 && was.deal > 0 && s.role === 'survivor' && s.status === 'up') this.tell('refuses', i, p);
    if (s.bot !== was.bot) this.tell(s.bot ? 'lost' : 'returned', i, p);
    if (s.carry !== was.carry) this.carried(w, p, i, was.carry);
    s.blows += Math.max(0, s.swings - was.swings);

    if (w.phase !== 'play' || s.status !== 'up') return void (s.idle = 0);
    s.up += dt;
    if (s.hiding >= 0) s.hid += dt;
    if (p.role === 'killer' && w.killerWait <= 0 && dist(p, BOAT) < CAMP) s.camp += dt;
    const company = w.players.some((q) => q !== p && q.status !== 'ghost' && q.status !== 'escaped' && dist(p, q) < NEAR);
    if (company) s.near += dt;
    const thing = p.carry >= 0 || s.hiding >= 0 || dist(p, BOAT) < THING || LOCKS.some((l) => dist(p, l) < THING) || w.items.some((o) => o.holder === ON_GROUND && (isPart(o) || isFood(o)) && dist(p, o) < THING);
    if (company || thing) s.idle = 0;
    else {
      const before = s.idle;
      s.idle += dt;
      if (s.idle >= DULL) s.dull += before < DULL ? s.idle : dt;
    }
  }

  private carried(w: World, p: Player, i: number, before: number): void {
    const [put, got] = [w.items[before], w.items[p.carry]];
    if (put && put.holder !== i) this.tell(put.holder === IN_BOAT ? 'fits' : put.hot >= 1 ? 'throws' : 'drops', i, p, { item: put.kind });
    if (!got) return;
    // Everybody hears that the boat was robbed, but not by whom.
    if (this.things[got.id]?.holder === IN_BOAT) this.tell('robbed', i === this.me ? i : -1, BOAT, { item: got.kind });
    else this.tell('takes', i, p, { item: got.kind });
  }

  private thing(w: World, item: Item, n: number): void {
    const t = (this.things[n] ??= { loaded: item.loaded, holder: item.holder, stuck: item.stuck, hot: item.hot, since: -1, found: false, hits: 0, tried: false });
    if (isPart(item)) {
      if (!t.found && item.holder === ON_GROUND) {
        const who = w.players.find((p) => (this.host || p.id === this.me) && p.role !== 'killer' && p.status === 'up' && dist(p, item) < 12 && clearLine(p, item));
        if (who) { t.found = true; this.tell('finds', who.id, item, { item: item.kind }); }
      }
      if (item.stuck < t.stuck) {
        const who = this.nearest(w, item);
        if (who >= 0) {
          if (!t.tried) { t.tried = true; t.since = w.time; this.tell('tries', who, item, { item: item.kind }); }
          if (item.stuck <= 0) this.tell('frees', who, item, { item: item.kind, s: Math.round(w.time - t.since) });
        }
      }
    }
    if (item.loaded !== t.loaded && item.holder >= 0 && (this.host || item.holder === this.me)) this.tell(item.loaded ? 'loads' : 'fires', item.holder, w.players[item.holder]);
    // Only the host knows who threw it.
    if (this.host && isFood(item) && !item.fake) {
      if (item.hot > 0 && t.hot <= 0 && item.thrower >= 0 && item.holder === ON_GROUND) this.tell('throws', item.thrower, item, { item: item.kind });
      else if (t.hot > 0.25 && item.hot <= 0 && item.thrower >= 0) {
        const hit = w.players.find((p) => p.id !== item.thrower && dist(p, item) < 2.5 && (p.limp > 0 || p.stun > 0));
        if (hit) this.tell('lands', item.thrower, item, { item: item.kind, by: hit.id });
      }
    }
    Object.assign(t, { loaded: item.loaded, holder: item.holder, stuck: item.stuck, hot: item.hot });
  }
  private powder(w: World): void {
    w.kegs?.forEach((k, i) => {
      const was = this.kegs[i], at = w.props[k.prop];
      if (!was || !at) return;
      if (!k.gone) Object.assign(was, { x: at.x, z: at.z });
      if (k.lit && !was.lit) {
        const who = this.nearest(w, was);
        if (this.host || who >= 0) this.tell('lights', who, was);
      }
      if (k.gone && !was.gone) {
        this.bang = { m: w.time, x: was.x, z: was.z };
        if (this.host) this.tell('blast', -1, was);
      }
      Object.assign(was, { lit: k.lit, gone: k.gone });
    });
  }
  /** What costs a heart when it is not the killer. */
  private cause(w: World, p: Player): { item?: string } {
    return w.time - this.bang.m < 0.3 && dist(p, this.bang) < REACHES ? { item: 'blast' } : {};
  }
  /** Whoever stands there, if I write about them. */
  private nearest(w: World, at: Vec2): number {
    const p = w.players.filter((q) => q.status === 'up' && dist(q, at) < 4).sort((a, b) => dist(a, at) - dist(b, at))[0];
    return p && (this.host || p.id === this.me) ? p.id : -1;
  }

  private vaults(w: World): void {
    w.vaults?.forEach((v, i) => {
      const l = this.locks[i];
      if (!l || !LOCKS[i] || l.done) return;
      const item = w.items[v.item]?.kind;
      const touched = v.off?.some(Boolean) || v.turned?.some((t) => t > 0) || v.hit > l.seen;
      const who = touched ? this.nearest(w, LOCKS[i]) : -1;
      if (touched && l.since < 0 && who >= 0) { l.since = w.time; this.tell('tries', who, LOCKS[i], { item, lock: i, way: LOCKS[i].kind }); }
      // Before the lock helps, a blow at the gate only rings.
      if (v.hit > l.seen) { if (!v.helps && who === this.me) l.rung++; l.seen = v.hit; }
      if (shut(v)) return;
      l.done = true;
      if (who >= 0 || this.host) this.tell(v.broken ? 'breaks' : 'solves', who, LOCKS[i], { item, lock: i, way: LOCKS[i].kind, s: l.since < 0 ? 0 : Math.round(w.time - l.since) });
    });
  }

  private sum(i: number): void {
    const s = this.people[i];
    if (!s || !this.world) return;
    note('sum', {
      m: Math.round(this.world.time), who: i, up: Math.round(s.up), hid: Math.round(s.hid), dull: Math.round(s.dull), camp: Math.round(s.camp), near: Math.round(s.near), blows: s.blows, hits: s.hits,
      ...(i === this.me && { e: forNothing.E, f: forNothing.F, g: forNothing.G, gate: this.locks.reduce((a, l) => a + l.rung, 0), first: [...this.first], vain: [...inVain].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([what, n]) => `${what}:${n}`).join('|') }),
    });
  }
  private sums(): void {
    this.people.forEach((_, i) => { if (this.host || i === this.me) this.sum(i); });
  }

  private over(world: World): void {
    if (!this.on) return;
    this.on = false;
    const mine = world.players[this.me];
    const called = (world as { calledOff?: number }).calledOff;
    this.sums();
    note('end', { m: one(world.time), won: didWin(mine, world.players), state: mine.status, away: world.players.filter((p) => p.role !== 'killer' && p.status === 'escaped').length, ...(called !== undefined && { by: called }) });
    this.whole(world);
  }
  /** Who everybody was. Only from the host, and only when nobody is left to hide it from. */
  private whole(world: World): void {
    if (!this.host) return;
    note('whole', {
      m: one(world.time), roles: world.players.map((p) => ROLES.indexOf(p.role)), states: world.players.map((p) => STATES.indexOf(p.status)),
      bots: world.players.map((p) => +p.bot), won: world.players.map((p) => (world.phase === 'over' ? +didWin(p, world.players) : -1)),
    });
  }

  /** Before the end. `how`: by the menu, by closing the page, or straight into another match. */
  leave(how: 'menu' | 'closed' | 'next'): void {
    const { world } = this;
    if (!this.on || !world) return;
    this.on = false;
    const p = world.players[this.me], s = this.people[this.me];
    // The first night ends by itself and goes on as the real match.
    if (world.lesson && how === 'next') return note('ev', { m: one(world.time), what: 'lesson over', who: this.me, n: world.lesson.n });
    const state = this.waits ? 'waiting' : world.phase === 'reveal' ? 'beginning' : p.status === 'down' ? 'down' : p.status === 'ghost' ? 'dead' : p.status === 'escaped' ? 'away'
      : p.hiding >= 0 ? 'hiding' : p.role === 'killer' ? 'hunting' : s.idle >= DULL ? 'searching' : 'playing';
    // How long that has gone on, and how many friends could still have come.
    const long = p.status !== 'up' ? world.time - s.turned : p.hiding >= 0 ? world.time - s.since : s.idle;
    const n = world.players.filter((q) => q !== p && !q.bot && q.role !== 'killer' && q.status === 'up').length;
    note('leave', { m: one(world.time), state, how, s: Math.round(long), n, lesson: !!world.lesson });
    this.sums();
    this.whole(world);
  }
}

const now = (p: Player) => ({
  status: p.status as string, hp: p.hp, hiding: p.hiding, carry: p.carry, snared: p.snared > 0, under: p.under > 0, trick: p.trick ?? 0, swings: p.swings, masked: p.role === 'killer' && masked(p), bot: p.bot, role: p.role as string, deal: p.deal ?? 0,
});
