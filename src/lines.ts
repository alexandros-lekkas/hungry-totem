/**
 * The totem's lines on the way to the screen. What it says while the picture still loads waits until one can see, and then
 * comes one after another, never over each other. What is no longer true by then is dropped.
 * Only this page knows of it: nothing here is sent, and nobody else can tell that somebody read a line later.
 */
import type { GameEvent } from './sim/game';
import { isOpening } from './story';

export type Tip = Extract<GameEvent, { type: 'tip' }>;

/** Seconds a line about this moment may wait, and one that begins the match. */
const MOMENT = 7;
const LASTS = 90;

export class Lines {
  private waiting: { tip: Tip; until: number }[] = [];
  /** One of the first lines is on the screen: the next one waits for its end. */
  private reading = false;

  begin(): void {
    this.waiting = [];
    this.reading = false;
  }

  /** Nothing waits and none of the first lines is being read: a hint may come. */
  get idle(): boolean {
    return !this.waiting.length && !this.reading;
  }

  /** True when it has to wait. `sees`: the picture is there. `free`: nothing is being read. */
  held(tip: Tip, time: number, sees: boolean, free: boolean): boolean {
    const first = isOpening(tip.text);
    if (free) this.reading = false;
    if (sees && !this.waiting.length && !(this.reading || (first && !free))) {
      this.reading = first;
      return false;
    }
    this.waiting.push({ tip, until: time + (first ? LASTS : MOMENT) });
    return true;
  }

  /** The next one, once nothing else is being read. `over`: the match has moved on, and what it began with is old. */
  next(time: number, over: boolean): Tip | undefined {
    if (over) this.waiting = this.waiting.filter((w) => !isOpening(w.tip.text));
    this.waiting = this.waiting.filter((w) => w.until > time);
    this.reading = false;
    const tip = this.waiting.shift()?.tip;
    this.reading = !!tip && isOpening(tip.text);
    return tip;
  }
}
