/** Which twist the next match gets. The host chooses; whoever is new here first learns the game without one. */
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
