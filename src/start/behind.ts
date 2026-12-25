/**
 * The island behind the card before a match, which nobody sees. It is drawn until it is known how much this machine can draw, and then stands
 * still: the films, the ring and the button get the whole computer. The match itself goes on (main.ts).
 */
const LEAST = 2;
const MOST = 6;

export class Behind {
  private drawn = 0;

  /** Whether this picture may leave the island as it was. `read`: the card covers it all. `known`: this machine has been measured. */
  still(read: boolean, known: boolean, dt: number): boolean {
    if (!read) this.drawn = 0;
    else if (this.drawn >= (known ? LEAST : MOST)) return true;
    else this.drawn += dt;
    return false;
  }
}
