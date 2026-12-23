/** Which twist the next match gets. The host chooses; whoever is new here first learns the game without one. */
import { withLock } from './sim/island';
import { planOf } from './sim/vaults';
import type { World } from './sim/game';
import { LIVE, drawTwist, isTwist, type TwistName } from './sim/twists';

/** Matches without a twist for somebody new. */
const PLAIN = 2;

/** Matches this browser has seen the end of. */
const seen = (): number => {
  try {
    return Number(localStorage.getItem('nights')) || 0;
  } catch {
    // Nothing can be kept here, so nobody can tell: the plain game is always right.
    return 0;
  }
};
/** How many plain matches somebody here still needs. */
export const toLearn = (): number => Math.max(0, PLAIN - seen());
export function nightOver(): void {
  try {
    localStorage.setItem('nights', String(seen() + 1));
  } catch {
    // Then the next match is plain as well.
  }
}

/** `?escape` in the host's address: the fuel can stands in a locked house. Guests learn it from the island's number. */
export const escaping = (): boolean => typeof location !== 'undefined' && new URLSearchParams(location.search).has('escape');

/** Where the signs were hidden and what they said: in the match last begun here, and in the last island chosen for one. */
type Secret = { under: number; answer: string };
const secretOf = (v: { under: number; answer: number[] }): Secret => ({ under: v.under, answer: v.answer.join() });
let chosen: Secret | undefined;
let played: Secret | undefined;
export function begun(world: Pick<World, 'vaults'>): void {
  const [v] = world.vaults ?? [];
  if (!v) return;
  played = secretOf(v);
  try {
    localStorage.setItem('lock', JSON.stringify(played));
  } catch {
    // Then this page alone remembers it.
  }
}
/** A number for the next island. With a lock it is one whose hiding place and answer are not those of last time. */
export function nextIsland(): number {
  const any = () => crypto.getRandomValues(new Uint32Array(1))[0];
  if (!escaping()) return any();
  try {
    played ??= JSON.parse(localStorage.getItem('lock') ?? 'null') ?? undefined;
  } catch {
    // Unreadable is as good as none.
  }
  let map = withLock(any());
  for (let tries = 0; tries < 80; tries++) {
    const now = secretOf(planOf(map));
    if (![played, chosen].some((o) => o && (o.under === now.under || o.answer === now.answer))) break;
    map = withLock(any());
  }
  chosen = secretOf(planOf(map));
  return map;
}

/** `?twist=drop` asks for one, for tests and pictures. */
const asked = (): TwistName | undefined => {
  const name = typeof location === 'undefined' ? undefined : new URLSearchParams(location.search).get('twist');
  return isTwist(name) ? name : undefined;
};

/** How often a match has a twist, once everybody knows the game. */
const CHANCE = 0.5;

/** `plain`: a room's first match, or somebody in it is new. `last`: the last twist this room had, however many plain matches ago. */
export function tonight(plain: boolean, last?: TwistName): TwistName | undefined {
  const dice = crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
  return asked() ?? (plain || dice >= CHANCE ? undefined : drawTwist(dice / CHANCE, last, LIVE));
}
