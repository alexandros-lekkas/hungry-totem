/**
 * Decides, from how frames really come, which step of a list to draw at: the best picture first, the cheapest last (quality.ts says
 * what they are). A slow rate alone says nothing: a browser may be held at 30 or 50 frames a second while the card is half asleep. So
 * it looks at how long the card and the page work on a frame. Each step says how heavy it is against the others, so one look is
 * enough to go straight to the step that fits, and nobody watches the picture shrink bit by bit. It climbs again when there is room,
 * and waits longer each time that turns out wrong, so the picture never goes up and down.
 */
export interface Step {
  /** Share of the pixels along one side. */
  size: number;
  /** How many things besides pixels have gone by here. */
  gone?: number;
  /** Seconds a frame may take here, if not as long as elsewhere. */
  slow?: number;
  /** Pictures are left out on purpose, so that the others come evenly. */
  even?: boolean;
}

const middle = (list: number[]) => list.sort((a, b) => a - b)[list.length >> 1];
/** The usual frame, without the longest tenth. Half at 60 and half at 30 a second is 45, which the middle one would hide. */
const usual = (list: number[]) => {
  const n = Math.ceil(list.length * 0.9);
  return [...list].sort((a, b) => a - b).slice(0, n).reduce((a, b) => a + b, 0) / n;
};
/** Slowest rate that browsers hold a page at on purpose. */
const HELD = 1 / 29;
/** Share of a frame's time that work may fill. The rest is for the browser, and for a busier place. */
const FULL = 0.8;
/** Below about 50 pictures a second fewer of them look better. Fewer pixels are no help to a slow processor, so for it this is the line. */
const ROUGH = 1 / 49;
/** What everything besides pixels takes off the page's own work, for each step that leaves something out. */
const LIGHTER = 0.05;

export class Governor {
  /** The step worth starting from next time: only one it stayed on for a while, never one from a dip. */
  settled: number;
  /** Seconds it has been too slow even on the last step, and seconds with much room on the first. */
  hopeless = 0;
  idle = 0;
  /** While nobody sees the picture (behind the card with your role) it looks sooner, and goes up as freely as down. */
  unseen = false;
  private times: number[] = [];
  private pages: number[] = [];
  private cards: number[] = [];
  private rest = 4;
  /** Seconds in which one look is enough: a match has just begun, and the first guess may be wrong. */
  private young = 12;
  private slowly = 0;
  private looks = 0;
  private least = Infinity;
  private roomy = 0;
  private stayed = 0;
  /** How long there has to be room before it tries a better step. */
  private wait = 20;
  /** Seconds left in which a step up has to prove itself, and where it came from. */
  private trial = 0;
  private below = 0;
  /** Where the last steps down began, and what a frame cost there. */
  private from?: { step: number; cost: number };
  /** Seconds to leave everything alone, after steps down did not help. */
  private leave = 0;
  private leaveNext = 60;

  /** `slow`: seconds a frame may take at most. `weight`: what a step costs the card, in any measure. */
  constructor(step: number, private steps: readonly Step[], private slow: number,
    private weight = (step: number): number => (0.2 + 0.8 * steps[step].size ** 2) * (1 - 0.03 * step)) {
    this.step = step;
    this.settled = this.step;
  }

  private at = 0;
  /** Always one there is: with any other number every picture from then on would fail. */
  get step(): number { return this.at; }
  set step(to: number) { this.at = to > 0 ? Math.min(to, this.steps.length - 1) : 0; }

  /** Seconds the card was busy with one frame, where that can be measured. Not every frame. */
  card(seconds: number): void {
    if (this.rest <= 0) this.cards.push(seconds);
  }

  /** What came before does not count, nor do the next few seconds: loading, a hidden tab, another island. `fresh`: a new match. */
  calm(seconds: number, fresh = false): void {
    this.rest = Math.max(this.rest, seconds);
    if (fresh) {
      this.rest = seconds;
      this.young = 12;
      this.looks = 0;
      this.least = Infinity;
    }
    this.slowly = 0;
    this.clear();
  }
  /** The machine itself has changed (plugged in, or not any more): look again soon. */
  renew(): void {
    this.young = 12;
    this.wait = Math.min(this.wait, 10);
    this.leave = 0;
  }
  private clear(): void {
    this.times = [];
    this.pages = [];
    this.cards = [];
  }

  /** Seconds of work that fit into a frame at this step. */
  private limit(step: number): number { return (this.steps[step].slow ?? this.slow) * FULL; }

  /** The same for the page's own work. */
  private pageSlow(step: number): number {
    const slow = this.steps[step].slow ?? this.slow;
    return this.steps[step].even || slow < 1 / 58 ? slow : Math.max(slow, ROUGH);
  }

  /** The best step, from `first` on, for a machine that takes this long over a frame at the step it is on. */
  private fit(first: number, card: number, page: number, share: number): number {
    const { steps, step } = this;
    const heavy = card / this.weight(step);
    const gone = (i: number) => steps[i].gone ?? 0;
    for (let i = first; i < steps.length; i++) {
      if (heavy * this.weight(i) <= this.limit(i) * share && page * (1 - LIGHTER * (gone(i) - gone(step))) <= this.pageSlow(i) * FULL * share) return i;
    }
    return steps.length - 1;
  }

  /** Once for each frame: seconds since the last one, and how many the page itself worked. True if the step changed. */
  frame(dt: number, busy = 0): boolean {
    if (this.rest > 0) {
      this.rest -= dt;
      return false;
    }
    this.young -= dt;
    this.times.push(dt);
    this.pages.push(busy);
    const span = this.times.reduce((a, b) => a + b, 0);
    const soon = this.unseen ? 0.5 : this.young > 0 ? 0.8 : 1.5;
    if (span < soon || this.times.length < 6) return false;
    const rate = usual(this.times);
    const page = middle(this.pages);
    const card = this.cards.length > 1 || (this.cards.length && soon < 1) ? middle(this.cards) : undefined;
    const even = this.times.filter((t) => Math.abs(t - rate) < rate * 0.1).length > this.times.length * 0.85;
    this.clear();
    if (this.unseen) return this.settle(rate, page, card);
    return this.judge(span, rate, page, card, even && rate < HELD);
  }

  /** The step came from measuring, not from a guess. */
  trusted = false;
  /** It has been seen in a match, and fits. */
  sure = false;
  /** Nobody looks: straight to what fits, better or worse. */
  private settle(rate: number, page: number, card: number | undefined): boolean {
    if (card === undefined) return false;
    // The page is busiest in its first moments, so one look at it is not believed.
    this.least = Math.min(this.least, page);
    page = ++this.looks < 3 ? 0 : this.least;
    const { step } = this;
    const best = this.fit(0, card, page, 0.9);
    // Better only when that is clear, so that two looks do not contradict each other. But whatever `judge` would climb to later (0.85 / 1.1)
    // is taken now, where nobody sees the change.
    const next = best < step ? this.fit(0, card, page, 0.8) : best;
    if (next === step || (next > step && Math.max(card, page) <= this.limit(step) && rate <= (this.steps[step].slow ?? this.slow))) {
      // With much room one look will do.
      this.sure ||= this.looks > 2 || Math.max(card, this.least) < this.limit(step) / 2;
      return false;
    }
    this.settled = Math.min(next, step);
    this.go(next);
    this.settled = next;
    this.rest = 0.15;
    return true;
  }

  private judge(span: number, rate: number, page: number, card: number | undefined, held: boolean): boolean {
    const { steps, step } = this;
    const slow = steps[step].slow ?? this.slow;
    const limit = this.limit(step);
    const busy = rate > this.pageSlow(step) && page > this.pageSlow(step) * FULL;
    const poor = busy || (rate > slow && (card !== undefined ? card > limit : !held));
    // One look is enough only where nothing was known before, and when it is far off: other programs use the card as well.
    const hasty = this.young > 0 && !this.sure && !this.trusted && (card ?? 0) > limit * 1.4;
    const cost = Math.max(page, card ?? rate);
    this.trial -= span;
    this.leave -= span;

    if (poor) {
      this.roomy = this.idle = this.stayed = 0;
      if (step === steps.length - 1) this.hopeless += span;
      // One slow moment is not enough, except right at the start, where the guess may be wrong.
      if ((this.slowly += span) < (hasty ? 0 : 2.9) || this.leave > 0) return false;
      // Already on the last step there is nowhere further down, not even from a try that went wrong.
      if (this.trial > 0 && step < steps.length - 1) {
        this.wait = Math.min(600, this.wait * 6);
        return this.go(Math.max(this.below, step + 1));
      }
      const { from } = this;
      if (from && this.weight(step) / this.weight(from.step) < 0.65 && cost > from.cost * 0.93) {
        // Far less to draw changed nothing, so something else is slow. An even rate is still better than what there was.
        this.leave = this.leaveNext;
        this.leaveNext = Math.min(600, this.leaveNext * 3);
        this.from = undefined;
        return this.go(Math.max(from.step, steps.findIndex((s) => s.even)));
      }
      if (step === steps.length - 1) return false;
      if (!from || cost < from.cost * 0.93) this.from = { step, cost };
      return this.go(this.fit(step + 1, card ?? (busy ? 0 : rate), hasty ? 0 : page, 0.97));
    }

    this.slowly = this.hopeless = 0;
    this.stayed += span;
    if (this.stayed > 60) this.settled = step;
    this.from = undefined;
    // Where pictures are left out the rate says nothing about how much more there could be.
    const known = card ?? (steps[step].even ? this.limit(step) * 0.7 : rate < 1 / 54 || held ? 0 : rate);
    const up = step ? this.fit(0, known * 1.1, page * 1.1, 0.85) : 0;
    this.roomy = up < step ? this.roomy + span : 0;
    this.idle = !step && (card === undefined ? rate < 1 / 54 : card < limit * 0.4) && page < limit * 0.6 ? this.idle + span : 0;
    if (!step || this.roomy < this.wait) return false;
    this.trial = 15;
    this.below = step;
    // Once, not one by one: every change is one that somebody may see.
    return this.go(up);
  }

  private go(step: number): boolean {
    this.step = step;
    this.rest = 0.6;
    this.slowly = this.roomy = this.stayed = 0;
    this.clear();
    return true;
  }
}
