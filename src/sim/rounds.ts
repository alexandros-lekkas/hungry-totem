/**
 * An evening: everybody in the room is the killer once. Whoever has been him wears his small face on their name in the
 * room, and a bare name asks for one more match. The host keeps this beside whose turn it is (turns.ts). No rule of a
 * match knows of it. docs/hill-climb/missing/evening.md
 */
import type { KillerLook } from './game';

const LOOKS: readonly string[] = ['fisherman', 'clown', 'hermit', 'junkman'] satisfies KillerLook[];
export const isKillerLook = (v: unknown): v is KillerLook => typeof v === 'string' && LOOKS.includes(v);

export class Rounds {
  /** Who has been him this evening, and which one. */
  private was = new Map<string, KillerLook>();

  constructor(saved?: string | null) {
    try {
      const { was } = JSON.parse(saved ?? '{}') ?? {};
      if (Array.isArray(was)) for (const [key, look] of was) if (typeof key === 'string' && isKillerLook(look)) this.was.set(key, look);
    } catch {
      // Then a new evening begins.
    }
  }
  get saved(): string {
    return JSON.stringify({ was: [...this.was] });
  }

  took(key: string, look: KillerLook): void { this.was.set(key, look); }
  /** Which killer each has been, for the small face on their name. With none left to come there are none, nor for somebody alone. */
  faces(here: readonly string[]): (KillerLook | 0)[] {
    const all = here.length < 2 || this.over(here);
    return here.map((key) => (!all && this.was.get(key)) || 0);
  }
  private over(here: readonly string[]): boolean { return here.every((key) => this.was.has(key)); }
  /** A match is over. Has everybody here been him, the next evening begins. */
  turn(here: readonly string[]): void {
    if (here.length > 1 && this.over(here)) this.was.clear();
  }
}
