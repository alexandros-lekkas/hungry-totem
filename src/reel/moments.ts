/** Finds what was worth seeing in a match, and chooses the best of it. The same frames give the same answer in every browser. */
import { IN_BOAT, isPart, type Item, type Player, type World } from '../sim/game';
import { BOAT, clamp } from '../sim/island';
import { HIMSELF, masked } from '../sim/gimmick';
import { Pose, type Role } from '../sim/move';
import { beastAt } from '../sim/twists/beast';
import { spared } from './spared';
import { GAP, type Shot, type Tape } from './tape';

export type Kind =
  | 'rescue' | 'escape' | 'hidden' | 'down' | 'hit' | 'theft' | 'unmasked' | 'sea' | 'floored' | 'part' | 'carried'
  | 'last' | 'left' | 'away' | 'oops' | 'fall' | 'snare' | 'risen' | 'hook' | 'face' | 'boar' | 'gift' | 'greedy';

export interface Moment {
  kind: Kind;
  /** When it happens, and what to show around it, in seconds of the match. */
  at: number;
  from: number;
  to: number;
  /** Who it is about, and who else must be in the picture. */
  who: number[];
  /** How much of a story it is, up to about 10. */
  score: number;
}

/** Ten looks a second are enough to find things. */
export const STEP = 0.1;
const secs = (s: number) => Math.round(s / STEP);

/** One player through the whole match, a number for each look. */
class Line {
  x: number[] = []; y: number[] = []; z: number[] = []; vy: number[] = [];
  status: Player['status'][] = [];
  hp: number[] = []; limp: number[] = []; hiding: number[] = []; carry: number[] = []; heldBy: number[] = []; pose: number[] = []; snared: number[] = []; guise: number[] = [];
  caught: boolean[] = [];
  /** Only for the awards (src/show). */
  food: number[] = []; swings: number[] = []; emote: number[] = []; speed: number[] = [];
  bot = true;
  role: Role = 'survivor';
  /** From this look on it is the person whose name it has. Whoever comes late takes over from a computer player and did nothing before. */
  since = 0;
  private name = '';
  private woke = -99;
  private was = true;
  add(p: Player): void {
    const k = this.x.length;
    if (!p.bot && this.was) this.woke = k;
    this.was = p.bot;
    // The name follows within a second. A name changed later, or somebody back in their own place, is the same person.
    if (this.name && p.name !== this.name && k - this.woke <= secs(1.2)) this.since = this.woke;
    this.name = p.name;
    this.x.push(p.x); this.y.push(p.y); this.z.push(p.z); this.vy.push(p.vy);
    this.status.push(p.status); this.hp.push(p.hp); this.limp.push(p.limp); this.hiding.push(p.hiding); this.carry.push(p.carry);
    this.heldBy.push(p.heldBy); this.pose.push(p.pose); this.snared.push(p.snared); this.caught.push(p.caught); this.guise.push(p.guise ?? HIMSELF);
    this.food.push(p.food); this.swings.push(p.swings); this.emote.push(p.emote); this.speed.push(p.speed);
    this.bot &&= p.bot;
    this.role = p.role;
  }
}

/** The match laid out for looking through. */
export class Track {
  /** The first look, counted from the start of the match, so that every browser looks at the same times. */
  first = 0;
  length = 0;
  people: Line[] = [];
  /** Who has each thing, look by look. */
  held: number[][] = [];
  items: Item[] = [];
  sailing: number[] = [];
  red: boolean[] = [];
  /** What was different that night. */
  twist: World['twist'][] = [];
  /** Looks for which nothing is known. */
  gap: boolean[] = [];
  over = -1;
  hooks: { k: number; hit: number }[] = [];
  /** The end of the match is on the tape, so everybody's part in it is known. */
  told = false;

  static async from(tape: Tape, pause?: () => Promise<void> | void): Promise<Track> {
    const t = new Track();
    let old: Shot | undefined;
    let n = 0;
    for (const shot of tape.read()) {
      if (pause && ++n % 20 === 0) await pause();
      if (!old) t.first = Math.ceil(shot.time / STEP - 1e-6);
      else while ((t.first + t.length) * STEP < shot.time - 1e-6) t.look(old, shot.time - old.time > GAP);
      for (const e of shot.events) if (e.type === 'hook' && e.hit >= 0) t.hooks.push({ k: t.length, hit: e.hit });
      old = shot;
    }
    if (old) t.look(old, false);
    return t;
  }

  private look({ world }: Shot, gap: boolean): void {
    if (world.phase === 'over' && this.over < 0) this.over = this.length;
    this.told = this.over >= 0;
    world.players.forEach((p, i) => (this.people[i] ??= new Line()).add(p));
    world.items.forEach((o, i) => (this.held[i] ??= []).push(o.holder));
    this.items = world.items;
    this.sailing.push(world.sailing);
    this.red.push(world.bloodMoon);
    this.twist.push(world.twist);
    this.gap.push(gap);
    this.length++;
  }

  time = (k: number) => (this.first + k) * STEP;
  /** Metres between two people, a floor apart counting double. */
  far(k: number, a: number, b: number): number {
    const [p, q] = [this.people[a], this.people[b]];
    if (!p || !q) return Infinity;
    return Math.hypot(p.x[k] - q.x[k], (p.y[k] - q.y[k]) * 2, p.z[k] - q.z[k]);
  }
  get killer(): number {
    return this.people.findIndex((p) => p.role === 'killer');
  }
  /** Whoever stands nearest and could have had a hand in it. */
  nearest(k: number, to: number, within: number, not: number[] = []): number {
    let best = -1;
    this.people.forEach((p, i) => {
      const d = i === to || not.includes(i) || p.status[k] !== 'up' ? Infinity : this.far(k, i, to);
      if (d < within) [best, within] = [i, d];
    });
    return best;
  }
  /** Which friend knocked this one over, or -1: `near` is only whoever stands nearest. */
  friend(k: number, i: number, near: number): number {
    // His hook, from further off than one looks here.
    if (this.hooks.some((h) => h.hit === i && Math.abs(h.k - k) < 4)) return -1;
    const swung = this.people.flatMap((p, j) => (j !== i && j !== this.killer && this.far(k, i, j) < 3.4 && p.swings[k] !== p.swings[Math.max(0, k - 3)] ? [j] : []));
    if (swung.length) return swung.includes(near) ? near : swung[0];
    // Diving into somebody takes both down, and whoever dived is up again first: nobody knocked them over. Nor if both fell alike, under a crate.
    const { limp } = this.people[near];
    const fell = [k - 1, k, k + 1].find((j) => limp[j] > 0 && limp[j - 1] <= 0);
    return this.people[i].limp[k] > (fell === undefined ? 0.45 : limp[fell] + (fell - k) * STEP + 0.1) ? near : -1;
  }
  /** Who let go of something just before: what flies through the air has no name on it. */
  threw(k: number, not: number): number {
    for (let j = k; j > Math.max(0, k - secs(1.6)); j--) for (const h of this.held) if (h[j - 1] >= 0 && h[j] < 0 && h[j] !== IN_BOAT && h[j - 1] !== not) return h[j - 1];
    return -1;
  }
  /** The least distance between two people in a stretch of time. */
  close(a: number, b: number, from: number, to: number): number {
    let best = Infinity;
    for (let k = Math.max(0, from); k <= Math.min(this.length - 1, to); k++) best = Math.min(best, this.far(k, a, b));
    return best;
  }
}

/** Seconds shown before and after. */
const SPAN: Partial<Record<Kind, [number, number]>> = {
  escape: [2, 1], hidden: [2, 1.1], away: [0, 3.2], left: [0, 3.2], last: [2, 0.9], part: [2.2, 1.2], carried: [3, 0.8], theft: [1.3, 1.3], fall: [1.5, 1.5], risen: [0.8, 2.2], face: [1.9, 1.7], boar: [1.6, 1.6], gift: [1.8, 1.5],
};
const OTHERS: [number, number] = [1.7, 1.5];

type Tell = (kind: Kind, k: number, who: number[], score: number) => void;
/** Each looks for one kind of thing. More can be added from outside (weight.ts). */
export const FINDERS: ((t: Track, tell: Tell) => void)[] = [falls, blows, escapes, things, nights, boat];

const changes = (list: readonly unknown[], see: (k: number) => void) => {
  for (let k = 1; k < list.length; k++) if (list[k] !== list[k - 1]) see(k);
};

/** Down, up again, back from the dead. */
function blows(t: Track, tell: Tell): void {
  const K = t.killer;
  t.people.forEach((p, i) => {
    if (i === K) return;
    const by = (k: number) => (K >= 0 && t.close(i, K, k - 3, k) < 4.5 ? [K] : []);
    changes(p.status, (k) => {
      const [was, is] = [p.status[k - 1], p.status[k]];
      if (is === 'down') {
        // The killer struck down his own helper.
        const left = t.people.filter((q) => q.role === 'survivor' && q.status[k] === 'up').length;
        tell('down', k, [i, ...by(k)], by(k).length ? (p.role === 'traitor' ? 8 : left ? 5 : 6.5) : 3.5);
      } else if (is === 'up' && was === 'down') {
        const friend = t.nearest(k, i, 3, [K]);
        if (friend < 0) return;
        const danger = K < 0 ? 0 : clamp((18 - t.close(i, K, k - secs(3), k + secs(1.5))) / 14, 0, 1);
        tell('rescue', k, [i, friend, ...(danger > 0.5 ? [K] : [])], 5 + danger * 4.5);
      } else if (is === 'up' && was === 'ghost') tell('risen', k, [i], 5);
    });
    changes(p.hp, (k) => p.hp[k] < p.hp[k - 1] && p.status[k] === 'up' && by(k).length && tell('hit', k, [i, K], 3.6 + (p.hp[k] === 1 ? 0.8 : 0)));
    changes(p.caught, (k) => {
      const friend = t.nearest(k, i, 5, [K]);
      if (p.caught[k]) tell('unmasked', k, friend < 0 ? [i] : [i, friend], 9);
    });
  });
  // The friend beside you was the Clown.
  if (K >= 0) changes(t.people[K].guise, (k) => {
    const { guise, status } = t.people[K];
    if (!masked({ guise: guise[k - 1] }) || masked({ guise: guise[k] }) || status[k] !== 'up') return;
    const friend = t.nearest(k, K, 7);
    if (friend >= 0) tell('face', k, [friend, K], 8.6 - t.far(k, friend, K) * 0.35);
  });
  for (const { k, hit } of t.hooks) if (K >= 0 && hit !== K && k < t.length) tell('hook', k, [hit, K], 6.5);
}

/** Everybody who ends up on the floor or in the sea, and why. */
function falls(t: Track, tell: Tell): void {
  const K = t.killer;
  t.people.forEach((p, i) => {
    for (let k = 1; k < t.length; k++) {
      if (p.snared[k] > 0 && p.snared[k - 1] <= 0) tell('snare', k, [i], 4 + (K >= 0 ? clamp((14 - t.close(i, K, k, k + 30)) / 7, 0, 2) : 0));
      if (!(p.limp[k] > 0 && p.limp[k - 1] <= 0) || p.status[k] === 'ghost') continue;
      const night = t.twist[k];
      const pig = night?.name === 'beast' && (night.mode === 'run' || night.mode === 'daze') ? beastAt(night, t.time(k)) : undefined;
      if (pig && Math.hypot(pig.x - p.x[k], pig.z - p.z[k]) < 3.4) { tell('boar', k, [i], i === K ? 9 : 7.6); continue; }
      const by = t.nearest(k, i, 3.4);
      let wet = -1;
      for (let j = k; j < Math.min(t.length, k + secs(2.6)) && wet < 0; j++) if (p.pose[j] === Pose.swim || p.y[j] < -0.4) wet = j;
      if (wet >= 0 && p.pose[k - 1] !== Pose.swim) tell('sea', k, by < 0 ? [i] : [i, by], (i === K ? 8.5 : 6.5) - (by < 0 ? 1.5 : 0));
      else if (i === K) {
        // Without whoever did it nobody would understand the joke.
        const who = by >= 0 ? by : t.threw(k, K);
        tell('floored', k, who < 0 ? [K] : [K, who], who < 0 ? 2.8 : t.far(k, K, who) < 13 ? 6.7 : 4);
      }
      else if (by >= 0 && by !== K && (K < 0 || t.close(i, K, k - 5, k + 5) > 6)) {
        const who = t.friend(k, i, by);
        if (who >= 0) tell('oops', k, [i, who], 4.8);
      }
      else if (by < 0) {
        const from = Math.max(0, k - secs(1.6));
        const drop = Math.max(...p.y.slice(from, k)) - p.y[k];
        if (drop > 4) tell('fall', k, [i], 3.8 + Math.min(3, drop / 5));
      }
    }
  });
}

/** He was right there. */
function escapes(t: Track, tell: Tell): void {
  const K = t.killer;
  if (K < 0) return;
  const he = t.people[K];
  t.people.forEach((p, i) => {
    if (i === K || p.role === 'traitor') return;
    for (let k = 1; k < t.length - 1; k++) {
      const d = t.far(k, i, K);
      if (d >= 2.6 || p.status[k] !== 'up' || he.limp[k] > 0) continue;
      // The nearest he came, before one of them got away.
      let near = k;
      let j = k;
      for (; j < t.length && t.far(j, i, K) < 7 && j - near < secs(7); j++) if (t.far(j, i, K) < t.far(near, i, K)) near = j;
      const least = t.far(near, i, K);
      const well = j < t.length && t.far(j, i, K) >= 7 && p.status[j] === 'up' && p.hp[j] >= p.hp[Math.max(0, k - secs(2))] && p.limp.slice(k, j).every((v) => v <= 0);
      if (well) {
        let from = k;
        while (from > 0 && k - from < secs(20) && t.far(from, i, K) < 10) from--;
        const hidden = p.hiding[near] >= 0;
        const long = Math.min(20, (k - from) * STEP);
        tell(hidden ? 'hidden' : 'escape', near, [i, K], clamp((2.6 - least) * 5, 0, hidden ? 4.5 : 5) + long * 0.1 + (p.hp[near] === 1 ? 1 : 0));
      }
      k = Math.max(j, k + secs(3));
    }
  });
}

/** Parts and people that were carried a long way, and what was stolen. */
function things(t: Track, tell: Tell): void {
  t.items.forEach((item, n) => {
    if (!isPart(item)) return;
    const held = t.held[n];
    const long = new Map<number, number>();
    let aboard = 0;
    for (let k = 1; k < held.length; k++) {
      const who = held[k];
      if (who >= 0) long.set(who, (long.get(who) ?? 0) + STEP);
      if (who === held[k - 1]) continue;
      if (who === IN_BOAT) {
        // Picked up and fitted between two looks, or while the line was gone: nobody was seen with it, so nobody is named.
        const by = held[k - 1];
        aboard = t.held.filter((h, m) => isPart(t.items[m]) && h[k] === IN_BOAT).length;
        const all = t.items.filter(isPart).length;
        if (by >= 0) tell('part', k, [by], 1.4 + Math.min(1.6, (long.get(by) ?? 0) / 40) + (aboard === all ? 2 : 0));
      } else if (held[k - 1] === IN_BOAT && who >= 0) tell('theft', k, [who], 5.2);
    }
  });
  t.people.forEach((p, i) => {
    let from = -1;
    for (let k = 1; k <= t.length; k++) {
      const by = k < t.length && p.status[k] === 'down' ? p.heldBy[k] : -1;
      if (by >= 0 && from < 0) from = k;
      if (by >= 0 || from < 0) continue;
      const way = Math.hypot(p.x[k - 1] - p.x[from], p.z[k - 1] - p.z[from]);
      if (way > 6) tell('carried', k - 1, [i, p.heldBy[k - 1]], 5 + Math.min(2.5, way / 16));
      from = -1;
    }
  });
}

/** What only some nights bring: the crate comes down beside somebody, or one of them eats all of the cake. */
function nights(t: Track, tell: Tell): void {
  for (let k = 1; k < t.length; k++) {
    const [was, is] = [t.twist[k - 1], t.twist[k]];
    if (is?.name !== 'drop' || was?.name !== 'drop' || !is.at) continue;
    const { x, z } = is.at;
    if (t.time(k) >= is.lands && t.time(k - 1) < is.lands) {
      const near = t.people.flatMap((p, i) => (p.status[k] === 'up' && p.hiding[k] < 0 ? [{ i, d: Math.hypot(p.x[k] - x, p.z[k] - z) }] : [])).sort((a, b) => a.d - b.d || a.i - b.i)[0];
      if (near?.d < 11) tell('gift', k, [near.i], 6 - near.d * 0.12);
    }
    if (is.ate !== undefined && was.ate === undefined) tell('greedy', k, [is.ate], 4.6);
  }
}

/** Who made it, who only just did, and who did not. */
function boat(t: Track, tell: Tell): void {
  const k = t.over;
  if (k < 1) return;
  const away = t.people.flatMap((p, i) => (p.status[k] === 'escaped' ? [i] : []));
  if (!away.length) return;
  const far = (i: number, j: number) => Math.hypot(t.people[i].x[j] - BOAT.x, t.people[i].z[j] - BOAT.z);
  const late = away.map((i) => { let j = k; while (j > 0 && far(i, j) < 9) j--; return { i, j }; }).sort((a, b) => b.j - a.j || a.i - b.i)[0];
  const left = (k - late.j) * STEP;
  // A run is only worth seeing with somebody after you.
  const chased = t.killer >= 0 ? t.close(late.i, t.killer, late.j - secs(2), late.j + secs(1)) : Infinity;
  if (left < 9 && chased < 9) tell('last', late.j, [late.i, t.killer], 8.5 - left * 0.3);
  const ashore = t.people.flatMap((p, i) => (p.role === 'survivor' && (p.status[k] === 'up' || p.status[k] === 'down') ? [{ i, d: far(i, k) }] : [])).sort((a, b) => a.d - b.d || a.i - b.i)[0];
  // From further off there is no boat to look after.
  if (ashore && ashore.d < 32) tell('left', k, [ashore.i, away[0]], 9 - ashore.d / 15);
  else tell('away', k, away, 6.5);
}

export function moments(t: Track): Moment[] {
  const search = searching(t);
  for (;;) { const { done, value } = search.next(); if (done) return value; }
}
/** The same with a breath after each kind, while people look at the game. */
export async function calmly(t: Track, pause?: () => Promise<void>): Promise<Moment[]> {
  const search = searching(t);
  for (;;) { const { done, value } = search.next(); if (done) return value; await pause?.(); }
}
function* searching(t: Track): Generator<void, Moment[]> {
  const found: Moment[] = [];
  if (!t.told) return found;
  for (const find of FINDERS) {
    const tell: Tell = (kind, k, all, score) => {
      const who = all.filter((i) => t.people[i]);
      if (!who.length) return;
      const [before, after] = SPAN[kind] ?? OTHERS;
      // Whoever got away is gone from the picture once the boat has left. That has its own shot.
      const [a, b] = [k - secs(before), LAST.has(kind) ? k + secs(after) : Math.min(k + secs(after), t.over - 1)];
      // Only what is there from beginning to end.
      if (a < 1 || b <= k || b >= t.length || t.gap.slice(a - 1, b + 1).some(Boolean)) return;
      // People first, and a red night looks best.
      // Whoever else is struck down right beside them wants a name too.
      if (!LAST.has(kind)) t.people.forEach((p, i) => {
        if (who.length > 2 || who.includes(i) || t.far(k, i, who[0]) > 6) return;
        for (let j = a + 1; j <= b; j++) if ((p.limp[j] > 0 && p.limp[j - 1] <= 0) || (p.status[j] === 'down' && p.status[j - 1] === 'up')) return void who.push(i);
      });
      // Somebody gets away while another is struck: then the blow is the story.
      if ((kind === 'escape' || kind === 'hidden' || kind === 'last') && who.length > 2) score -= 2;
      const friends = who.slice(0, 2).filter((i) => !t.people[i].bot).length;
      found.push({ kind, at: t.time(k), from: t.time(a), to: t.time(b), who: [...new Set(who)], score: Math.round((score + friends * 0.8 + (t.red[k] ? 0.4 : 0)) * 100) / 100 });
    };
    // One kind that cannot be found does not cost the others.
    spared(`moments, ${find.name}`, () => find(t, tell));
    yield;
  }
  return found.sort((a, b) => a.at - b.at || b.score - a.score);
}

/** What ends the match also ends the reel. */
const LAST = new Set<Kind>(['left', 'away']);

/** The killer is in these. A reel without them does not tell what the game is about. */
const DANGER = new Set<Kind>(['rescue', 'escape', 'hidden', 'down', 'hit', 'floored', 'last', 'face']);

/** The best few, each different from the others, the strongest first. With `only`, those that person was in. */
export function choose(all: Moment[], count: number, only = -1): Moment[] {
  const list = only < 0 ? all : all.filter((m) => m.who.includes(only));
  const chosen: Moment[] = [];
  while (chosen.length < count) {
    let best: Moment | undefined;
    let most = 2.5;
    for (const m of list) {
      if (chosen.some((c) => m.from < c.to && c.from < m.to)) continue;
      // Rather a short film than one in which somebody only walks about.
      if (chosen.length > 1 && (m.score < 4.2 || m.kind === 'part')) continue;
      const same = chosen.filter((c) => c.kind === m.kind).length;
      const seen = only < 0 ? chosen.filter((c) => c.who[0] === m.who[0] && !LAST.has(c.kind)).length : 0;
      const fright = DANGER.has(m.kind) && !chosen.some((c) => DANGER.has(c.kind)) ? 1.8 : 0;
      const worth = m.score + (LAST.has(m.kind) ? 5 : 0) + fright - same * 2.6 - seen * 1.3;
      if (worth > most) [best, most] = [m, worth];
    }
    if (!best) break;
    chosen.push(best);
  }
  // The strongest one opens the film, the boat ends it, and the rest comes as it came.
  chosen.sort((a, b) => a.at - b.at);
  const top = chosen.filter((m) => !LAST.has(m.kind)).sort((a, b) => (DANGER.has(b.kind) ? 2 : 0) + b.score - (DANGER.has(a.kind) ? 2 : 0) - a.score)[0];
  return top ? [top, ...chosen.filter((m) => m !== top)] : chosen;
}

/** What the reel needs to know about the world after the match. */
export const rolesOf = (t: Track): Role[] => t.people.map((p) => p.role);
export type { World };
