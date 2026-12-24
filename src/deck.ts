/**
 * The deck of nights: what is special about the next match. Whoever hosts draws, and everybody gets it with the match itself.
 * A room begins with the plain game. Then every kind comes once before one comes again, and never the same twice running.
 * Nothing here knows who anybody will be, and no match seed comes near it.
 */
import type { World } from './sim/game';
import { lockOf } from './sim/island';
import type { TwistName } from './sim/twists';

interface Card {
  /** Turns up by itself. False takes it out of the deck; `?night=` still finds it. */
  on: boolean;
  /** What comes to the island (sim/twists). */
  twist?: TwistName;
  /** A part stands in a locked house with this riddle (sim/vaults.ts). */
  house?: 'wheels' | 'slides';
}
export const CARDS = {
  plain: { on: true },
  boar: { on: true, twist: 'beast' },
  crate: { on: true, twist: 'drop' },
  // Off until somebody who was not told has read them right.
  parrots: { on: false, twist: 'parrots' },
  drums: { on: true, house: 'wheels' },
  slides: { on: true, house: 'slides' },
  // Nothing reads this one yet.
  balloon: { on: false },
  rowboat: { on: false, twist: 'rowboat' },
} satisfies Record<string, Card>;
export type Night = keyof typeof CARDS;
export const NIGHTS = Object.keys(CARDS) as Night[];
export const card = (night: Night): Card => CARDS[night];
const isNight = (name: unknown): name is Night => NIGHTS.includes(name as Night);
const inDeck = () => NIGHTS.filter((n) => card(n).on);

/** `?night=slides` always gives that one, for tests and pictures. The older `?twist=` and `?escape` do the same. */
export function askedNight(search = typeof location === 'undefined' ? '' : location.search): Night | undefined {
  const all = new URLSearchParams(search);
  const [night, twist, house] = ['night', 'twist', 'escape'].map((k) => all.get(k));
  if (isNight(night)) return night;
  const same = twist !== null && NIGHTS.find((n) => card(n).twist === twist);
  if (same) return same;
  return house === null ? undefined : house === 'slides' ? 'slides' : 'drums';
}

/** What a match was, for somebody who only saw it. */
export const nightOf = ({ twist, map }: Pick<World, 'twist' | 'map'>): Night =>
  NIGHTS.find((n) => card(n).twist && card(n).twist === twist?.name) ?? (lockOf(map) === 'slides' ? 'slides' : lockOf(map) ? 'drums' : 'plain');

const roll = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

export class Deck {
  /** Since everything was last seen. */
  private had: Night[] = [];
  private last?: Night;
  /** Drawn, but not played yet: its island is being built while people wait. */
  private coming?: Night;

  /** `known`: whoever plays has no need of a plain match to begin with. `from`: only tests choose. */
  constructor(saved?: string | null, known = false, private from: () => Night[] = inDeck) {
    if (known) this.took('plain');
    try {
      const kept = JSON.parse(saved ?? 'null') as { had?: unknown; last?: unknown; coming?: unknown } | null;
      if (!kept || !Array.isArray(kept.had)) return;
      this.had = kept.had.filter(isNight);
      this.last = isNight(kept.last) ? kept.last : undefined;
      // Taken out of the deck since: then another one.
      if (isNight(kept.coming) && from().includes(kept.coming)) this.coming = kept.coming;
    } catch {
      // Nothing worth keeping.
    }
  }

  /** The next one, for people who know the game. It stays the same until it is played. */
  get next(): Night {
    return askedNight() ?? (this.coming ??= this.draw());
  }

  /** `fresh`: somebody plays their first match. That is always the plain game, and what was drawn waits. */
  tonight(fresh: boolean): Night {
    return askedNight() ?? (fresh ? 'plain' : this.next);
  }

  private draw(): Night {
    if (!this.last) return 'plain';
    const all = this.from().filter((n) => n !== this.last);
    let left = all.filter((n) => !this.had.includes(n));
    if (!left.length) {
      this.had = [];
      left = all;
    }
    return left[Math.floor(roll() * left.length)] ?? 'plain';
  }

  took(night: Night): void {
    if (night === this.coming) this.coming = undefined;
    this.had = [...this.had.filter((n) => n !== night), night];
    this.last = night;
  }

  get saved(): string {
    return JSON.stringify({ had: this.had, last: this.last, coming: this.coming });
  }
}
