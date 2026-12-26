/**
 * What somebody did in a match that is worth telling, and that gives them something to wear (src/wardrobe.ts).
 *
 * Every browser looks at its own tape once the match is over, and only for its own player: nothing is counted while people
 * play, nothing is sent, and nobody has to agree. The names stand in people's browsers, so they never change.
 */
import { BOAT } from './sim/island';
import { isPart, ON_GROUND, type KillerLook } from './sim/game';
import type { Moment, Track } from './reel/moments';

export const DEEDS = ['home', 'alone', 'floored', 'hooked', 'rescue', 'dragged', 'bush', 'butter', 'back', 'ghost', 'fisherman', 'clown', 'hermit', 'junkman', 'paid'] as const;
export type Deed = (typeof DEEDS)[number];

/** `won`: by the rules of the match (`didWin`). */
export function deedsOf(t: Track, all: readonly Moment[], me: number, won: boolean, killer: KillerLook): Deed[] {
  const p = t.people[me];
  const k = t.over;
  if (!p || k < 1) return [];
  if (p.role === 'killer') return won ? [killer] : [];
  const mine = all.filter((m) => m.at >= t.time(p.since));
  const as = (kind: Moment['kind'], place: number) => mine.filter((m) => m.kind === kind && m.who[place] === me);
  const found: Deed[] = [];
  const crew = t.people.filter((q) => q.role !== 'killer');
  const away = p.status[k] === 'escaped';
  if (away) found.push(crew.length > 2 && crew.every((q) => q === p || q.status[k] !== 'escaped') ? 'alone' : 'home');
  if (as('floored', 1).length) found.push('floored');
  // On his hook and on their feet again a moment later.
  if (t.hooks.some((h) => h.hit === me && h.k >= p.since && h.k + 80 < t.length && p.status[h.k + 80] === 'up')) found.push('hooked');
  // With him standing right there.
  if (as('rescue', 1).some((m) => m.who.includes(t.killer))) found.push('rescue');
  if (as('carried', 1).length) found.push('dragged');
  if (as('hidden', 0).length) found.push('bush');
  let drops = 0;
  t.items.forEach((item, n) => { if (isPart(item)) for (let j = p.since + 1; j < k; j++) if (t.held[n][j - 1] === me && t.held[n][j] === ON_GROUND && Math.hypot(p.x[j] - BOAT.x, p.z[j] - BOAT.z) > 9) drops++; });
  if (drops > 2) found.push('butter');
  if (as('risen', 0).length) found.push('back');
  // A ghost's hearts are the times they saved somebody from him.
  for (let j = p.since + 1; j < k; j++) if (p.status[j] === 'ghost' && p.status[j - 1] === 'ghost' && p.hp[j] > p.hp[j - 1]) { found.push('ghost'); break; }
  if (p.role === 'traitor' && won) found.push('paid');
  return found;
}
