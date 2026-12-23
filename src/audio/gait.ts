/**
 * How the feet of people who are not the killer sound. Four steps a second at one level are a rattle, so here
 * one foot carries and the other nearly vanishes, steady walking sinks away until something changes, and
 * whatever hangs on somebody rings now and then and never in time with the feet.
 */
import { clamp } from '../sim/island';

/** How many people's steps are heard at once besides your own. The killer hears one more. */
const HEARD = 2;
/** Seconds without a step after which somebody has stopped. */
const STOPPED = 0.75;

/** What hangs on people, and the seconds between two times it is heard: yours, then a friend's. */
const LOOSE = { lantern: [[5, 11], [2.2, 5]], cloth: [[4, 9], [9, 9]], squish: [[1.1, 3.2], [1.1, 3.2]], clank: [[3.5, 8], [1.6, 3.4]], wade: [[0.7, 1.5], [0.7, 1.5]] } as const;
export type Loose = keyof typeof LOOSE;

const between = (a: number, b: number) => a + (b - a) * Math.random();

export class Gait {
  /** Time of the last step. */
  last = -99;
  /** Whether this pair of feet is among those that are heard. */
  heard = false;
  away = 0;
  private woke = -99;
  private ground = '';
  private fast = false;
  private strong = false;
  /** Steps until the other foot leads. */
  private swap = 9;
  private hops = 0;
  private hopped = -99;
  private due: Partial<Record<Loose, number>> = {};

  /** Something happened to the feet: they are heard afresh. */
  wake(now: number): void {
    this.woke = now;
  }

  /** Somebody who hops along is heard less each time. Returns how loud this jump is. */
  hop(now: number): number {
    this.hops = now - this.hopped < 3 ? Math.min(4, this.hops + 1) : 0;
    this.hopped = now;
    return this.again(now);
  }

  /** How loud whatever belongs to that jump is: the landing as well. */
  again(now: number): number {
    return now - this.hopped < 3 ? 0.8 ** this.hops : 1;
  }

  /** `run` is 0 at a walk and 1 at full speed. Returns how this one step is to be struck. */
  step(now: number, ground: string, run: number, mine: boolean, hunts: boolean): { gain: number; dull: number; fadeIn: number; rate: number; strong: boolean } {
    const fast = run > 0.45;
    const starts = now - this.last > STOPPED;
    if (starts || ground !== this.ground || fast !== this.fast) this.woke = now;
    // The first step after a stop is one you hear.
    this.strong = starts || !this.strong;
    if (--this.swap <= 0) { this.swap = 7 + Math.floor(Math.random() * 9); this.strong = !this.strong; }
    Object.assign(this, { last: now, ground, fast });
    const { strong } = this;
    const hurry = clamp((run - 0.25) / 0.6, 0, 1);
    const vary = 10 ** (between(-2.5, 2.5) / 20);
    const rate = (strong ? 0.95 : 1.04) * between(0.93, 1.07);
    if (!mine) {
      const near = clamp((9 - this.away) / 4, 0, 1);
      const gain = (0.8 + 0.4 * hurry) * (strong ? 1 : hunts ? 0.8 : 0.45) * (hunts ? 1.9 - 0.9 * near : 1 - 0.5 * near);
      return { gain: gain * vary, dull: between(3500, 9000), fadeIn: 0, rate, strong };
    }
    const sunk = clamp((now - this.woke - 3) / 5, 0, 1) * (0.5 - 0.15 * hurry);
    const gain = (strong ? 0.65 + 0.35 * hurry : 0.26 + 0.26 * hurry) * (1 - sunk);
    const dull = (strong ? between(1300, 2500) : between(800, 1500)) * (1 + 1.1 * hurry);
    return { gain: gain * vary, dull, fadeIn: 0.04 - 0.026 * hurry, rate, strong };
  }

  /** Whether something loose is heard with this step. */
  loose(what: Loose, now: number, mine: boolean): boolean {
    const due = this.due[what];
    const [least, most] = LOOSE[what][mine ? 0 : 1];
    if (due !== undefined && now < due && due - now <= most) return false;
    this.due[what] = now + between(least, most);
    // Not at the very first step, or everybody would jingle whenever they set off.
    return due !== undefined && now - due < most;
  }
}

/** Picks whose steps are heard: the nearest few, and whoever is heard already stays a little longer. */
export function choose(gaits: (Gait | undefined)[], now: number, hunts: boolean, more = 0): void {
  const walking = gaits.filter((g): g is Gait => !!g && now - g.last < STOPPED);
  const score = (g: Gait) => g.away - (g.heard ? 2 : 0);
  walking.sort((a, b) => score(a) - score(b)).forEach((g, i) => { g.heard = i < HEARD + (hunts ? 1 : 0) + more; });
}
