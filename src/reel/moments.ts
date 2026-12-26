/** Finds what was worth seeing in a match, and chooses the best of it. The same frames give the same answer in every browser. */
import { IN_BOAT, isPart, type World } from '../sim/game';
import { BOAT, clamp } from '../sim/island';
import { masked } from '../sim/gimmick';
import { Pose, type Role } from '../sim/move';
import { twistOf } from '../sim/twists';
import { beastAt } from '../sim/twists/beast';
import { spared } from './spared';
import { STEP, Track, secs } from './track';

export { STEP, Track };

export type Kind =
  | 'rescue' | 'escape' | 'hidden' | 'down' | 'hit' | 'theft' | 'unmasked' | 'sea' | 'floored' | 'part' | 'carried'
  | 'last' | 'left' | 'away' | 'oops' | 'fall' | 'snare' | 'risen' | 'hook' | 'face' | 'boar' | 'gift' | 'greedy'
  | 'dodge' | 'bump' | 'blast' | 'panic' | 'scream';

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

/** Seconds shown before and after. */
const SPAN: Partial<Record<Kind, [number, number]>> = {
  escape: [2, 1], hidden: [2, 1.1], away: [0, 3.2], left: [0, 3.2], last: [2, 0.9], part: [2.2, 1.2], carried: [3, 0.8], theft: [1.3, 1.3], fall: [1.5, 1.5], risen: [0.8, 2.2], face: [1.9, 1.7], boar: [1.6, 1.6], gift: [1.8, 1.5],
  dodge: [2, 1.4], bump: [1.9, 1.5], blast: [1.8, 1.9], panic: [1.8, 1.8], scream: [1.6, 1.8],
};
const OTHERS: [number, number] = [1.7, 1.5];

type Tell = (kind: Kind, k: number, who: number[], score: number) => void;
/** Each looks for one kind of thing. More can be added from outside (weight.ts). */
export const FINDERS: ((t: Track, tell: Tell) => void)[] = [falls, blows, escapes, dodges, hooks, crowds, things, nights, boat];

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
      const night = twistOf({ twist: t.twist[k] }, 'beast');
      const pig = night && (night.mode === 'run' || night.mode === 'daze') ? beastAt(night, t.time(k)) : undefined;
      if (pig && Math.hypot(pig.x - p.x[k], pig.z - p.z[k]) < 3.4) { tell('boar', k, [i], i === K ? 9 : 7.6); continue; }
      const by = t.nearest(k, i, 3.4);
      let wet = -1;
      for (let j = k; j < Math.min(t.length, k + secs(2.6)) && wet < 0; j++) if (p.pose[j] === Pose.swim || p.y[j] < -0.4) wet = j;
      if (wet >= 0 && p.pose[k - 1] !== Pose.swim) tell('sea', k, by < 0 ? [i] : [i, by], (i === K ? 8.5 : 6.5) - (by < 0 ? 1.5 : 0));
      else if (i === K) {
        // Without whoever did it nobody would understand the joke.
        const who = t.knocks.find((h) => h.k === k)?.by ?? (by >= 0 ? by : t.threw(k, K));
        tell('floored', k, who < 0 ? [K] : [K, who], who < 0 ? 4 : t.far(k, K, who) > 13 ? 5 : t.threw(k, K) === who ? 7.6 : 6.6);
      }
      else if (by >= 0 && by !== K && (K < 0 || t.close(i, K, k - 5, k + 5) > 6)) {
        const who = t.friend(k, i, by);
        if (who >= 0) tell('oops', k, [i, who], 7.8);
      }
      else if (by < 0) {
        const from = Math.max(0, k - secs(1.6));
        const drop = Math.max(...p.y.slice(from, k)) - p.y[k];
        if (drop > 4) tell('fall', k, [i], 5.4 + Math.min(3, drop / 4));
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
        tell(hidden ? 'hidden' : 'escape', near, [i, K], (hidden ? 3.2 : 1.6) + clamp((2.6 - least) * 4, 0, 4) + long * 0.1 + (p.hp[near] === 1 ? 0.8 : 0));
      }
      k = Math.max(j, k + secs(3));
    }
  });
}

/** His blow goes past you, by a hair. */
function dodges(t: Track, tell: Tell): void {
  const K = t.killer;
  if (K < 0) return;
  const he = t.people[K];
  for (let k = secs(1); k < t.length - secs(1.5); k++) {
    if (he.swings[k] === he.swings[k - 1] || he.status[k] !== 'up' || he.limp[k] > 0) continue;
    let [best, least] = [-1, 4.1];
    let struck = false;
    t.people.forEach((p, i) => {
      if (i === K) return;
      // Somebody was hit after all, or a moment later, or is hit no second time so soon.
      for (let j = Math.max(1, k - secs(2.8)); j <= k + secs(1.5); j++) if (p.hp[j] < p.hp[j - 1] && (j >= k - 2 ? t.close(i, K, j - 2, j) < 5 : t.far(k, i, K) < 4.1)) struck = true;
      if (p.status[k] !== 'up' || p.hiding[k] >= 0 || p.limp[k] > 0) return;
      const d = t.far(k, i, K);
      const ahead = ((p.x[k] - he.x[k]) * Math.sin(he.aim[k]) + (p.z[k] - he.z[k]) * Math.cos(he.aim[k])) / (d || 1);
      if (d < least && ahead > 0.6) [best, least] = [i, d];
    });
    if (best < 0 || struck) continue;
    const p = t.people[best];
    const leap = p.pose[k] === Pose.dive || p.pose[k] === Pose.slide || p.pose[k - 3] === Pose.dive || p.pose[k - 3] === Pose.slide;
    tell('dodge', k, [best, K], 6.4 + clamp((4.1 - least) * 1.2, 0, 1.8) + (leap ? 0.9 : 0) + (p.hp[k] === 1 ? 0.6 : 0));
  }
}

/** The hook flies past somebody's ear. */
function hooks(t: Track, tell: Tell): void {
  const K = t.killer;
  for (const h of t.missed) {
    if (K < 0 || h.k >= t.length - secs(1.5)) continue;
    const [dx, dz] = [h.tx - h.x, h.tz - h.z];
    let [best, least] = [-1, 1.7];
    t.people.forEach((p, i) => {
      // Further off he would not be in the picture, and nobody would see what it was about.
      if (i === K || p.status[h.k] !== 'up' || p.hiding[h.k] >= 0 || p.limp[h.k] > 0 || t.far(h.k, i, K) > 12.5) return;
      const s = clamp(((p.x[h.k] - h.x) * dx + (p.z[h.k] - h.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const d = Math.hypot(h.x + dx * s - p.x[h.k], h.z + dz * s - p.z[h.k]);
      if (d < least) [best, least] = [i, d];
    });
    if (best >= 0 && t.people[best].hp[h.k + secs(1.5)] >= t.people[best].hp[h.k]) tell('dodge', h.k, [best, K], 7 + (1.7 - least));
  }
}

/** More than one of them at once: into each other, up into the air, or all away from him. */
function crowds(t: Track, tell: Tell): void {
  const K = t.killer;
  const fell = (i: number, k: number) => t.people[i].limp[k] > 0 && t.people[i].limp[k - 1] <= 0 && t.people[i].status[k] === 'up';
  const crew = t.people.map((_, i) => i).filter((i) => i !== K);
  const banged = (k: number) => t.blasts.some((b) => k >= b.k - 1 && k < b.k + secs(1));
  // Both on the floor, and nobody meant it. With a third one it was something else that threw them.
  for (let k = 3; k < t.length; k++) for (const i of crew) for (const j of crew) {
    if (j <= i || !(fell(i, k) || fell(j, k)) || banged(k) || t.far(k, i, j) > 2.4 || (K >= 0 && Math.min(t.close(i, K, k - 3, k), t.close(j, K, k - 3, k)) < 4.5)) continue;
    const down = crew.filter((n) => t.far(k, n, i) < 6 && [k - 2, k - 1, k].some((l) => fell(n, l)));
    if (down.length === 2 && down.includes(i) && down.includes(j)) tell('bump', k, t.people[i].limp[k] >= t.people[j].limp[k] ? [i, j] : [j, i], 8);
  }
  for (const b of t.blasts) {
    const near = t.people.flatMap((p, i) => {
      for (let k = Math.max(1, b.k - 1); k < Math.min(t.length, b.k + secs(0.8)); k++) if (p.limp[k] > 0 && p.limp[k - 1] <= 0 && Math.hypot(p.x[k] - b.x, p.z[k] - b.z) < 9) return [{ i, d: Math.hypot(p.x[k] - b.x, p.z[k] - b.z) }];
      return [];
    }).sort((x, y) => x.d - y.d || x.i - y.i).map((o) => o.i);
    if (near.length && b.k > 0 && b.k < t.length) tell('blast', b.k, near.slice(0, 3), 7.6 + Math.min(1.2, (near.length - 1) * 0.6) + (near.includes(K) ? 0.6 : 0));
  }
  if (K < 0) return;
  // Everybody runs, and he is right behind them.
  for (let k = secs(1); k < t.over; k++) {
    const runs = crew.filter((i) => { const p = t.people[i]; return p.status[k] === 'up' && p.hiding[k] < 0 && p.limp[k] <= 0 && p.speed[k] > 4 && t.far(k, i, K) < 13; }).sort((a, b) => t.far(k, a, K) - t.far(k, b, K) || a - b);
    if (runs.length < 3 || t.people[K].limp[k] > 0) continue;
    // Away from him, not past him.
    // And still running half a second later.
    const away = runs.filter((i) => t.far(k, i, K) > t.far(k - 5, i, K) - 0.6 && t.people[i].speed[k + 5] > 3 && t.people[i].status[k + 5] === 'up');
    if (away.length < 3) continue;
    tell('panic', k, [away[0], K, away[1]], 6.6 + Math.min(1.5, (away.length - 3) * 0.7) + clamp((9 - t.far(k, away[0], K)) / 6, 0, 1));
    k += secs(4);
  }
  // It screams in your arms, and he hears it.
  let last = -99;
  for (const s of t.screams) {
    if (s.k - last < secs(6) || s.k >= t.length) continue;
    const who = crew.filter((i) => t.people[i].status[s.k] === 'up' && Math.hypot(t.people[i].x[s.k] - s.x, t.people[i].z[s.k] - s.z) < 1.5)[0];
    if (who === undefined || t.far(s.k, who, K) > 16) continue;
    last = s.k;
    tell('scream', s.k, [who, K], 6.8 + clamp((16 - t.far(s.k, who, K)) / 6, 0, 2));
  }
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
      } else if (held[k - 1] === IN_BOAT && who >= 0) tell('theft', k, [who], 7.2);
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
    const [was, is] = [t.twist[k - 1], t.twist[k]].map((twist) => twistOf({ twist }, 'drop'));
    if (!is?.at || !was) continue;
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
  const far = (i: number, j: number) => Math.hypot(t.people[i].x[j] - BOAT.x, t.people[i].z[j] - BOAT.z);
  // Who left by air hangs high over the sea.
  const away = t.people.flatMap((p, i) => (p.status[k] === 'escaped' && p.y[k] < 8 ? [i] : []));
  if (!away.length) return;
  const late = away.map((i) => { let j = k; while (j > 0 && far(i, j) < 9) j--; return { i, j }; }).sort((a, b) => b.j - a.j || a.i - b.i)[0];
  const left = (k - late.j) * STEP;
  // A run is only worth seeing with somebody after you.
  const chased = t.killer >= 0 ? t.close(late.i, t.killer, late.j - secs(2), late.j + secs(1)) : Infinity;
  if (left < 9 && chased < 9) tell('last', late.j, [late.i, t.killer], 8.5 - left * 0.3);
  const ashore = t.people.flatMap((p, i) => (p.role === 'survivor' && (p.status[k] === 'up' || p.status[k] === 'down') ? [{ i, d: far(i, k) }] : [])).sort((a, b) => a.d - b.d || a.i - b.i)[0];
  // From further off there is no boat to look after.
  if (ashore && ashore.d < 32) tell('left', k, [ashore.i, away[0]], ashore.d < 12 && t.people[ashore.i].status[k] === 'up' ? 7.6 : 3.4);
  else tell('away', k, away, 2.9);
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

/** At least so many seconds before and after, when there is time to watch it to its end. */
const ROOM: Partial<Record<Kind, [number, number]>> = {
  away: [0, 4.2], left: [0, 4.2], theft: [2.5, 3], part: [3, 2], carried: [3.5, 1.5], risen: [1, 3], gift: [2.5, 2.5], last: [3, 2], hidden: [3, 2.2],
};
const USUAL: [number, number] = [2.6, 2.2];
/** No scene starts earlier or goes on longer than this. */
const [EARLY, LATE] = [4.2, 4.9];
/** To see that it is over. */
const BREATH = 0.8;

/**
 * The same moments as scenes one can follow: they begin when he comes, and go on until it is clear how it ended.
 * The show has its own time for each, and takes them as they are.
 */
export function whole(t: Track, all: Moment[]): Moment[] {
  const K = t.killer;
  return all.map((m) => {
    const k = Math.round(m.at / STEP) - t.first;
    const [before, after] = (ROOM[m.kind] ?? USUAL).map(secs);
    if (LAST.has(m.kind)) {
      let b = Math.round(m.to / STEP) - t.first;
      while (b < k + after && b + 1 < t.length && !t.gap[b + 1]) b++;
      return { ...m, to: t.time(b) };
    }
    const [i] = m.who;
    const crew = m.who.filter((n) => n !== K);
    const fell = (n: number, j: number) => t.people[n].limp[j] > 0 && t.people[n].limp[j - 1] <= 0;
    const struck = (j: number) => crew.some((n) => t.people[n].hp[j] < t.people[n].hp[j - 1] || (t.people[n].status[j] === 'down' && t.people[n].status[j - 1] === 'up')) || fell(i, j);
    const his = K >= 0 && m.who.includes(K);
    // From when he comes near.
    let a = k - before;
    if (his && i !== K) while (a > k - secs(EARLY) && t.far(a, i, K) < 9) a--;
    // Not while they still fall from something else: with that, or after it.
    for (let j = Math.min(a + secs(0.6), k - 1), low = a - secs(0.8); j > Math.max(1, low); j--) if (struck(j)) { a = j - secs(0.8) >= k - secs(EARLY + 0.6) ? j - secs(0.8) : Math.min(k - secs(1.7), j + secs(1.2)); break; }
    // Everybody on their feet again, or lying still, and he is gone or done.
    const calm = (j: number) => {
      const p = t.people[i];
      if (p.limp[j] > 0 || p.limp[j - secs(0.4)] > 0) return false;
      if (p.status[j] !== 'up') return true;
      return !his || i === K || t.people[K].limp[j] > 0 || t.far(j, i, K) > (p.hiding[j] >= 0 ? 5 : 8);
    };
    const end = Math.min(t.over - 1, t.length - 1);
    const most = Math.min(end, k + secs(LATE));
    let b = Math.min(end, k + after);
    while (b < most && !calm(b - secs(BREATH))) b++;
    // Never just before a blow, nor right on it.
    const blow = (from: number, to: number) => { for (let j = Math.min(to, t.over - 1); j >= from; j--) if (struck(j)) return j; return -1; };
    const next = blow(Math.max(k + 1, b - secs(1.2)), b + secs(1));
    if (next >= 0) b = next + secs(1.4) <= Math.min(end, k + secs(LATE + 1)) ? Math.max(next + secs(1.4), k + after) : next - secs(1.1) > k + secs(1.5) ? next - secs(1.1) : b;
    [a, b] = [Math.max(1, a), Math.max(b, Math.round(m.to / STEP) - t.first)];
    for (let j = k; j >= a; j--) if (t.gap[j]) a = j + 1;
    for (let j = k; j <= b; j++) if (t.gap[j]) b = j - 1;
    a = Math.min(a, Math.round(m.from / STEP) - t.first);
    // The match was over before anybody saw what came of it.
    const short = Math.max(0, k + secs(2) - b) * STEP;
    return { ...m, from: t.time(a), to: t.time(b), score: Math.round((m.score - short * 2) * 100) / 100 };
  });
}

/** Nice, and dull to watch: only when there is nothing better, and never two of them. */
const MILD = new Set<Kind>(['rescue', 'risen', 'part', 'carried', 'away']);
const mild = (m: Moment) => MILD.has(m.kind) || (m.kind === 'left' && m.score < 6);

/** The killer is in these. A reel without them does not tell what the game is about. */
const DANGER = new Set<Kind>(['rescue', 'escape', 'hidden', 'down', 'hit', 'floored', 'last', 'face', 'dodge', 'panic', 'scream']);
const SURPRISE = new Set<Kind>(['dodge', 'scream', 'panic', 'bump', 'boar', 'oops']);

/**
 * The best few, each different from the others, the strongest first. With `only`, those that person was in.
 * `seen`: the kinds of the last films this evening, so that not every match ends with the same thing.
 */
export function choose(all: Moment[], count: number, only = -1, seen: readonly Kind[] = []): Moment[] {
  const list = only < 0 ? all : all.filter((m) => m.who.includes(only));
  const chosen: Moment[] = [];
  // First without the mild ones. They only fill up what would be no film at all.
  let tight = true;
  while (chosen.length < count) {
    let best: Moment | undefined;
    let most = 2.5;
    for (const m of list) {
      if (chosen.some((c) => m.from < c.to && c.from < m.to)) continue;
      // Rather a short film than one in which somebody only walks about.
      if (chosen.length > 1 && m.score < 4.2) continue;
      if (mild(m) && (tight || chosen.some(mild))) continue;
      const same = chosen.filter((c) => c.kind === m.kind).length;
      const again = only < 0 ? chosen.filter((c) => c.who[0] === m.who[0] && !LAST.has(c.kind)).length : 0;
      const fright = DANGER.has(m.kind) && !chosen.some((c) => DANGER.has(c.kind)) ? 1.2 : 0;
      // Leave space for one physical gag or near miss among the big story beats.
      const firstLaugh = SURPRISE.has(m.kind) && !chosen.some((c) => SURPRISE.has(c.kind)) ? 2.4 : 0;
      const worth = m.score + firstLaugh + fright - same * 3 - again * 1.3 - (seen.includes(m.kind) ? 3.2 : 0);
      if (worth > most) [best, most] = [m, worth];
    }
    if (best) chosen.push(best);
    else if (tight && chosen.length < 2) tight = false;
    else break;
  }
  // The strongest one opens the film, the boat ends it, and the rest comes as it came.
  chosen.sort((a, b) => a.at - b.at);
  const openers = chosen.filter((m) => !LAST.has(m.kind));
  const visible = openers.filter((m) => m.kind !== 'hidden');
  const top = (visible.length ? visible : openers).sort((a, b) => (DANGER.has(b.kind) ? 2 : 0) + b.score - (DANGER.has(a.kind) ? 2 : 0) - a.score)[0];
  return top ? [top, ...chosen.filter((m) => m !== top)] : chosen;
}

/** What the reel needs to know about the world after the match. */
export const rolesOf = (t: Track): Role[] => t.people.map((p) => p.role);
export type { World };
