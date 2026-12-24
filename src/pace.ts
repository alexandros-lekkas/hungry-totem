import { TICK } from './sim/game';

/** So much is made good at once, in seconds: a few late pictures. */
const AT_ONCE = 0.25;
/** So much faster than the clock a match runs while it makes good a longer stop. */
const FASTER = 0.25;

/**
 * How many steps of the match are due. A host's page that stood still for a moment makes up for up to a second of it, or the match would
 * run slow for all, but bit by bit: in one go everybody would race.
 */
export class Pace {
  /** Seconds that are due and not yet played. */
  owed = 0;
  private missed = 0;

  /** `passed` seconds went by. `crowd`: friends are in the match I run. */
  pass(passed: number, crowd: boolean): void {
    const owed = this.owed + passed;
    this.owed = Math.min(owed, AT_ONCE);
    this.missed = crowd ? Math.min(1, this.missed + owed - this.owed) : 0;
    const back = Math.min(this.missed, passed * FASTER, AT_ONCE - this.owed);
    this.missed -= back;
    this.owed += back;
  }

  /** Is another step due? Then it counts as played. */
  step(): boolean {
    if (this.owed < TICK) return false;
    this.owed -= TICK;
    return true;
  }

  /** Nothing is made good: somebody paused. */
  forget(): void {
    this.owed = this.missed = 0;
  }
}
