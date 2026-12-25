/**
 * A garland of flowers that moves on. Whoever the last card of the show is about gets it, and wears it in the room and
 * through the next match, until somebody takes it over. Only looks: no rule knows of it, and nothing is sent, because
 * everybody has seen the same show.
 */
import type { Show } from './sim/show';
import { thingOf } from './wardrobe';

interface Somebody { name: string; bot?: boolean; role?: string; look?: number }
const worn = (p?: Somebody): string => thingOf(p?.look ?? 0) ?? '';
const STORE = 'garland';

/** Pale flowers show further in the dark than their wearer does. So in a match they are seen only while that wearer's own lantern burns, which shows them anyway. */
export const gives = (p: { lantern: boolean; status: string; hiding: number }, phase: string): boolean => phase !== 'play' || (p.lantern && p.status === 'up' && p.hiding < 0);

/** Which card of the show hands it over, or -1: the last one about a friend. Alone there is nobody to take it from, and it is the very last or none. */
export function handsOver(show: Pick<Show, 'awards'>, players: readonly Somebody[]): number {
  const friends = players.filter((p) => !p.bot).length > 1;
  for (let i = show.awards.length - 1; i >= 0; i--) {
    const p = players[show.awards[i].who];
    // Flowers are for people, not for what comes out of the mist.
    if (p && !p.bot && p.role !== 'killer') return i;
    if (!friends) return -1;
  }
  return -1;
}

/** The same show with that card at its end: the big one comes last. For whoever writes the show. */
export function crownedLast<S extends Pick<Show, 'awards'>>(show: S, players: readonly Somebody[]): S {
  const card = handsOver(show, players);
  return card < 0 ? show : { ...show, awards: [...show.awards.filter((_, i) => i !== card), show.awards[card]] };
}

export class Garland {
  /** The room of friends this is about. Alone it is ''. */
  private room = '';
  private name = '';
  /** What they had on when the last show ended. What is new since then goes on top, and the flowers come after the next match. */
  private had = '';

  constructor(private store?: Pick<Storage, 'getItem' | 'setItem'>) {}

  /** Another room has a garland of its own. After a reload it is where it was. */
  enter(room: string): void {
    this.room = room;
    this.name = this.had = '';
    try {
      const [where, name, had]: unknown[] = JSON.parse(this.store?.getItem(STORE) ?? '[]');
      if (where === room && typeof name === 'string') [this.name, this.had] = [name.slice(0, 40), typeof had === 'string' ? had.slice(0, 40) : ''];
    } catch { /* Then nobody has it yet. */ }
  }

  /** After a show. Returns which card hands it over. */
  settle(show: Pick<Show, 'awards'>, players: readonly Somebody[]): number {
    const card = handsOver(show, players);
    const name = card < 0 ? '' : players[show.awards[card].who].name;
    // With friends it stays where it is until one of them takes it over.
    if (card >= 0 || !this.room) this.name = name;
    const them = players.find((p) => !p.bot && p.name === this.name);
    if (them) this.had = worn(them);
    try { this.store?.setItem(STORE, JSON.stringify([this.room, this.name, this.had])); } catch { /* Then it is gone after a reload. */ }
    return card;
  }

  /** Who of these wears it, or -1: also while they have something new on their head. */
  wearer(list: readonly Somebody[]): number {
    const who = this.name ? list.findIndex((p) => !p.bot && p.name === this.name) : -1;
    return worn(list[who]) && worn(list[who]) !== this.had ? -1 : who;
  }
}

const storage = () => { try { return sessionStorage; } catch { return undefined; } };
export const garland = new Garland(storage());
