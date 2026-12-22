/**
 * Decides, from how frames really come, how many steps down from the best picture to draw (quality.ts says what they are).
 * A slow rate alone says nothing: a browser may be held at 30 or 50 frames a second while the card is half asleep. So it
 * looks at how long the card and the page work on a frame, and takes a step back if it changed nothing. It climbs again when
 * there is room, and waits longer each time that turns out wrong, so the picture never goes up and down.
 */
export interface Step {
  /** Share of the pixels along one side. */
  size: number;
  /** Something besides pixels goes, too. */
  more: boolean;
}

const middle = (list: number[]) => list.sort((a, b) => a - b)[list.length >> 1];
/** Slowest rate that browsers hold a page at on purpose. */
const HELD = 1 / 29;

export class Governor {
  /** The step worth starting from next time: only one it stayed on for a while, never one from a dip. */
  settled: number;
  /** Seconds it has been too slow even on the last step, and seconds with much room on the first. */
  hopeless = 0;
  idle = 0;
  private times: number[] = [];
  private pages: number[] = [];
  private cards: number[] = [];
  private rest = 4;
  private slowly = 0;
  private roomy = 0;
  private stayed = 0;
  /** How long there has to be room before it tries a better step. */
  private wait = 20;
  /** Seconds left in which a step up has to prove itself. */
  private trial = 0;
  /** Where the last steps down began, and what a frame cost there. */
  private from?: { step: number; cost: number };
  /** Seconds to leave everything alone, after steps down did not help. */
  private leave = 0;
  private leaveNext = 60;

  /** `slow`: seconds a frame may take at most. */
  constructor(public step: number, private steps: readonly Step[], private slow: number) {
    this.settled = step;
  }

  /** Seconds the card was busy with one frame, where that can be measured. Not every frame. */
  card(seconds: number): void {
    if (this.rest <= 0) this.cards.push(seconds);
  }

  /** What came before does not count, nor do the next few seconds: loading, a hidden tab, another island. */
  calm(seconds: number): void {
    this.rest = Math.max(this.rest, seconds);
    this.slowly = 0;
    this.clear();
  }
  private clear(): void {
    this.times = [];
    this.pages = [];
    this.cards = [];
  }

  /** Once for each frame: seconds since the last one, and how many the page itself worked. True if the step changed. */
  frame(dt: number, busy = 0): boolean {
    if (this.rest > 0) {
      this.rest -= dt;
      return false;
    }
    this.times.push(dt);
    this.pages.push(busy);
    const span = this.times.reduce((a, b) => a + b, 0);
    if (span < 1.5 || this.times.length < 8) return false;
    // The middle one, so a few long frames do not count.
    const rate = middle(this.times);
    const page = middle(this.pages);
    const card = this.cards.length > 1 ? middle(this.cards) : undefined;
    const even = this.times.filter((t) => Math.abs(t - rate) < rate * 0.1).length > this.times.length * 0.85;
    this.clear();
    return this.judge(span, rate, page, card, even && rate < HELD);
  }

  private judge(span: number, rate: number, page: number, card: number | undefined, held: boolean): boolean {
    const { steps, step, slow } = this;
    const limit = slow * 0.8;
    const poor = rate > slow && (page > limit || (card !== undefined ? card > limit : !held));
    const cost = Math.max(page, card ?? rate);
    this.trial -= span;
    this.leave -= span;

    if (poor) {
      this.roomy = this.idle = this.stayed = 0;
      if (step === steps.length - 1) this.hopeless += span;
      // One slow moment is not enough.
      if ((this.slowly += span) < 2.9 || this.leave > 0) return false;
      if (this.trial > 0) {
        this.wait = Math.min(600, this.wait * 3);
        return this.go(step + 1);
      }
      const { from } = this;
      if (from && (steps[step].size / steps[from.step].size) ** 2 < 0.65 && cost > from.cost * 0.93) {
        // Far fewer pixels changed nothing, so something else is slow.
        this.leave = this.leaveNext;
        this.leaveNext = Math.min(600, this.leaveNext * 3);
        this.from = undefined;
        return this.go(from.step);
      }
      if (step === steps.length - 1) return false;
      if (!from || cost < from.cost * 0.93) this.from = { step, cost };
      let next = step + (cost > slow * 1.6 ? 2 : 1);
      // Fewer pixels do not help when the page itself is what takes long.
      while (page > limit && (card ?? 0) <= limit && next < steps.length - 1 && !steps[next].more) next++;
      return this.go(Math.min(next, steps.length - 1));
    }

    this.slowly = this.hopeless = 0;
    this.stayed += span;
    if (this.stayed > 60) this.settled = step;
    this.from = undefined;
    const up = step ? (steps[step - 1].size / steps[step].size) ** 2 * 1.15 : 1;
    const room = card !== undefined ? Math.max(card * up, page * 1.1) < limit * 0.85 : page < limit * 0.7 && (rate < 1 / 54 || held);
    this.roomy = room ? this.roomy + span : 0;
    this.idle = !step && (card === undefined ? rate < 1 / 54 : card < limit * 0.4) && page < limit * 0.6 ? this.idle + span : 0;
    if (!step || this.roomy < this.wait) return false;
    this.trial = 15;
    return this.go(step - 1);
  }

  private go(step: number): boolean {
    this.step = step;
    this.rest = 1;
    this.slowly = this.roomy = this.stayed = 0;
    this.clear();
    return true;
  }
}
