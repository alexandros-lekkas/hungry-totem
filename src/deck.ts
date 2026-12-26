/**
 * The deck of nights: what is special about the next match. Whoever hosts draws, and everybody gets it with the match itself.
 * Whoever plays for the first time gets the plain game. A room where nobody does begins with something else. Then every kind comes once
 * before one comes again, never the same twice running, and of three nights in a row at least one has a riddle.
 * Nothing here knows who anybody will be, and no match seed comes near it.
 */
import type { World } from './sim/game';
import { regularRadio, seatsFor } from './sim/balloon';
import { lockOf } from './sim/island';
import type { MatchNight, NightName } from './sim/twists';
import type { LockKind } from './sim/vaulthouse';

interface Card {
  /** Turns up by itself. False takes it out of the deck; `?night=` still finds it. */
  on: boolean;
  /** Never turns up by itself, but the host of a room may ask for it (rules.ts). */
  host?: true;
  /** What comes to the island (sim/twists). */
  twist?: NightName;
  /** A part stands in a locked house with this riddle (sim/vaults.ts). */
  house?: LockKind;
}
export const CARDS = {
  plain: { on: true },
  boar: { on: true, twist: 'beast' },
  crate: { on: true, twist: 'drop' },
  // Off until somebody who was not told has read them right.
  parrots: { on: false, twist: 'parrots' },
  drums: { on: true, house: 'wheels' },
  slides: { on: true, house: 'slides' },
  // Each is put in by its own land script.
  mill: { on: true, house: 'plates' },
  bells: { on: true, house: 'bells' },
  heads: { on: true, house: 'heads' },
  balloon: { on: true, twist: 'balloon' },
  rowboat: { on: false, twist: 'rowboat' },
  // Everything at once, for a host who asks for it.
  chaos: { on: false, host: true, twist: 'chaos', house: 'wheels' },
} satisfies Record<string, Card>;
export type Night = keyof typeof CARDS;
export const NIGHTS = Object.keys(CARDS) as Night[];
export const card = (night: Night): Card => CARDS[night];
const isNight = (name: unknown): name is Night => NIGHTS.includes(name as Night);
/** Whether that night can come with so many players: a small room has no second way out. */
export const comes = (night: Night, seats: number): boolean => card(night).twist !== 'balloon' || seatsFor(seats) > 0;
export const inDeck = (seats = 8): Night[] => NIGHTS.filter((n) => card(n).on && comes(n, seats) && (n !== 'plain' || !regularRadio(seats)));

/** With a radio, the otherwise plain draw is Balloon. Quiet remains available to the host and to newcomers. */
export function matchNight(night: Night, seats: number): MatchNight {
  const { twist } = card(night);
  return { twist: twist === 'balloon' ? undefined : twist, radio: night === 'balloon' || (regularRadio(seats) && night !== 'plain' && night !== 'chaos' && night !== 'rowboat') };
}

/** `?night=slides` always gives that one, for tests and pictures. The older `?twist=` and `?escape` do the same. */
export function askedNight(search = typeof location === 'undefined' ? '' : location.search): Night | undefined {
  const all = new URLSearchParams(search);
  const [night, twist, house] = ['night', 'twist', 'escape'].map((k) => all.get(k));
  if (isNight(night)) return night;
  const same = twist !== null && NIGHTS.find((n) => card(n).twist === twist);
  if (same) return same;
  return house === null ? undefined : NIGHTS.find((n) => card(n).house === house) ?? 'drums';
}

/** What a match was, for somebody who only saw it. */
export const nightOf = ({ twist, map, out }: Pick<World, 'twist' | 'map' | 'out'>): Night =>
  NIGHTS.find((n) => card(n).twist && card(n).twist === twist?.name) ?? NIGHTS.find((n) => card(n).house && card(n).house === lockOf(map)) ?? (out ? 'balloon' : 'plain');

const hasRiddle = (n: Night) => !!card(n).house;
/** So many nights without a riddle there may be in a row. */
const DRY = 2;

const roll = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

export class Deck {
  /** Since everything was last seen. */
  private had: Night[] = ['plain'];
  private last: Night = 'plain';
  /** Nights without a riddle since the last one that had one. */
  private dry = 0;
  /** Drawn, but not played yet: its island is being built while people wait. */
  private coming?: Night;

  /** `from`: what there is to draw. It may change with the number of players. */
  constructor(saved?: string | null, private from: () => Night[] = inDeck) {
    try {
      const kept = JSON.parse(saved ?? 'null') as { had?: unknown; last?: unknown; coming?: unknown; dry?: unknown } | null;
      // Nothing played yet is as good as nothing kept.
      if (!kept || !Array.isArray(kept.had) || !isNight(kept.last)) return;
      this.had = kept.had.filter(isNight);
      this.last = kept.last;
      this.dry = Number.isInteger(kept.dry) ? (kept.dry as number) : hasRiddle(this.last) ? 0 : 1;
      // Taken out of the deck since: then another one.
      if (isNight(kept.coming) && from().includes(kept.coming)) this.coming = kept.coming;
    } catch {
      // Nothing worth keeping.
    }
  }

  /** The next one, for people who know the game. It stays the same until it is played, or until too few are left for it. */
  get next(): Night {
    if (this.coming && !this.from().includes(this.coming)) this.coming = undefined;
    return askedNight() ?? (this.coming ??= this.draw());
  }

  /** `fresh`: somebody plays their first match. That is always the plain game, and what was drawn waits. */
  tonight(fresh: boolean): Night {
    return askedNight() ?? (fresh ? 'plain' : this.next);
  }

  private draw(): Night {
    const all = this.from().filter((n) => n !== this.last);
    let left = all.filter((n) => !this.had.includes(n));
    if (!left.length) {
      this.had = [];
      left = all;
    }
    const fine = left.filter((n) => this.leavesRoom(n, left));
    // Plain matches for somebody new can come between. Then a riddle comes a second time before the rest.
    const riddles = this.dry < DRY ? [] : all.filter(hasRiddle);
    const from = [fine, riddles.filter((n) => left.includes(n)), riddles].find((o) => o.length) ?? left;
    return from[Math.floor(roll() * from.length)] ?? 'plain';
  }

  /** Whether, after this one, all that is left can still come once without too many in a row that have no riddle, now and in the next round. */
  private leavesRoom(night: Night, left: Night[]): boolean {
    const count = (list: Night[]) => [list.filter(hasRiddle).length, list.filter((n) => !hasRiddle(n)).length];
    const [riddles, others] = count(left.filter((n) => n !== night));
    const [allRiddles, allOthers] = count(this.from());
    const dry = hasRiddle(night) ? 0 : this.dry + 1;
    /** How many may stand at the end of this round. */
    const end = Math.min(DRY, DRY * (allRiddles + 1) - allOthers);
    return dry <= DRY && (riddles ? others <= DRY - dry + DRY * (riddles - 1) + end : dry + others <= end);
  }

  took(night: Night): void {
    this.dry = hasRiddle(night) ? 0 : this.dry + 1;
    // What was drawn waits, unless it is time for a riddle by now.
    if (night === this.coming || (this.coming && this.dry >= DRY && !hasRiddle(this.coming))) this.coming = undefined;
    this.had = [...this.had.filter((n) => n !== night), night];
    this.last = night;
  }

  get saved(): string {
    return JSON.stringify({ had: this.had, last: this.last, coming: this.coming, dry: this.dry });
  }
}
