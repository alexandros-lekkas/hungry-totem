/**
 * Nobody is thrown into a match: it begins when everybody has read who they are and said so (`here`). One rule for the host, who decides,
 * and for every page, which draws the rope from what it sees. Alone it waits as long as you like.
 */
import type { Player } from './game';

/** Once half of the people are ready, the others have this long, and then until a rope of so many seconds has burnt down. */
export const LINGER = 20;
export const ROPE = 10;
/** Nobody waits longer than this, however few are ready. */
export const MOST = 75;

/** Plain numbers, so that whoever takes over the match goes on counting where the last host was. Seconds. */
export interface Wait { stood: number; half: number }
export const noWait = (): Wait => ({ stood: 0, half: 0 });

const left = (w: Wait) => Math.min(LINGER + ROPE - w.half, MOST - w.stood);

/** Lets time pass. Whether the match has to wait for somebody. A computer player is always ready. */
export function stillWaits(w: Wait, players: readonly Pick<Player, 'here' | 'bot'>[], dt: number): boolean {
  const people = players.filter((p) => !p.bot);
  const there = people.filter((p) => p.here).length;
  if (there === people.length) return false;
  if (people.length < 2) return true;
  w.stood += dt;
  if (there * 2 >= people.length) w.half += dt;
  return left(w) > 0;
}

/** How much of the rope is left, 1 to 0. Nothing while nobody has to hurry. */
export const rope = (w: Wait): number | undefined => (left(w) < ROPE ? Math.max(0, left(w) / ROPE) : undefined);
