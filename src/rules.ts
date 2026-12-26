/**
 * What the host of a room may change for its matches. Nothing in it is the game as it always is. Everybody in the room hears of it,
 * so nothing that must stay secret may ever stand here. It comes from a browser's memory or from another browser: only `cleanRules` reads it.
 */
import { NIGHTS, card, comes, type Night } from './deck';
import type { KillerLook } from './sim/game';
import { sizeFor } from './sim/island';
import { isKillerLook } from './sim/rounds';

export interface Rules {
  /** So many computer players come along, however many people there are. */
  bots?: number;
  /** They play as gently as against somebody new. */
  gentle?: true;
  night?: Night;
  island?: 'small' | 'large';
  /** Which killer comes. Who plays him is no rule: that stays with the host (`Lobby.pick`). */
  killer?: KillerLook;
}
const MOST = 8;
/** One hunts and one flees. */
const LEAST = 2;
/** What `Bots.ease` is then. */
export const GENTLE = 0.65;

/** Everything a night can bring, all at once. Only a host can ask for it (`Card.host`). */
export const CHAOS: string = 'chaos';
/** What there is to choose. Of those that never turn up by themselves only the ones meant for the host. */
export const nightsToChoose = (seats = MOST): Night[] => NIGHTS.filter((n) => (card(n).on || card(n).host) && comes(n, seats));
/** The night asked for. With too few players for it there is none, until enough are there again. */
export const nightIn = ({ night }: Rules, seats: number): Night | undefined => (night && comes(night, seats) ? night : undefined);

/** Only what the board could have made of it. */
export function cleanRules(from: unknown): Rules {
  if (!from || typeof from !== 'object') return {};
  const { bots, gentle, night, island, killer } = from as Record<string, unknown>;
  return {
    ...(Number.isInteger(bots) && (bots as number) >= 0 && (bots as number) < MOST ? { bots: bots as number } : {}),
    ...(gentle === true ? { gentle } : {}),
    ...(nightsToChoose().includes(night as Night) ? { night: night as Night } : {}),
    ...(island === 'small' || island === 'large' ? { island } : {}),
    ...(isKillerLook(killer) ? { killer } : {}),
  };
}
export const isPlain = (rules: Rules): boolean => !Object.keys(rules).length;

/** How many will play. `usual`: a small room is filled up to so many. */
export const seatsFor = ({ bots }: Rules, people: number, usual: number): number =>
  bots === undefined ? Math.max(usual, people) : Math.min(MOST, Math.max(LEAST, people + bots));

/** Friends found the old islands (`sizeFor(seats)`, now the large one) a long walk. Every size is one that some number of players has (`isIsland`). */
export const islandFor = ({ island }: Rules, seats: number): number =>
  sizeFor(Math.max(1, seats - (island === 'small' ? 5 : island === 'large' ? 0 : seats > 5 ? 1 : 2)));

const PLACE = 'house';
/** What this browser's host chose last. */
export function keptRules(): Rules {
  try {
    return cleanRules(JSON.parse(localStorage.getItem(PLACE) ?? 'null'));
  } catch {
    return {};
  }
}
export function keepRules(rules: Rules): void {
  try {
    if (isPlain(rules)) localStorage.removeItem(PLACE);
    else localStorage.setItem(PLACE, JSON.stringify(rules));
  } catch {
    // Then it is for this room only.
  }
}

export const sameRules = (a: Rules, b: Rules): boolean => (['bots', 'gentle', 'night', 'island', 'killer'] as const).every((k) => a[k] === b[k]);
