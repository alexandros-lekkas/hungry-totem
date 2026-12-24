/**
 * The shape of every chapter of How to play. A chapter is a small match by yourself: a real island, the real rules, and friends who act.
 * One file for each in this folder, words and signs included. src/tutorial.ts draws whatever `world.lesson` says and knows no chapter by name.
 * A step ends only when it is done. Nothing here ends by a clock, and after the last step you stay until you leave.
 */
import { idleInput, type Game, type Input, type Player, type Seat } from '../game';
import type { Vec2 } from '../island';
import type { Bots } from '../bots';
import type { Deed } from '../../settings';

export type Spot = Vec2 & { y: number };

/** The picture on the thing it is about, with the key that does it. The key shows only from `reach` metres on. */
export interface Sign {
  at: Spot;
  /** A name from hud-icons.ts, or `walk` and `run`: how this device does it, and how it looks round while the place is not in view. */
  picture: string;
  key?: Deed;
  hold?: boolean;
  badge?: string;
  reach?: number;
  /** No time to look round: the arrow at the edge comes at once. */
  hurry?: boolean;
}

export interface Step {
  id: string;
  /** One line, as few words as it takes. For a second one within the step there is `this.say()`. */
  say?: string;
  /** Said once to whoever is stuck, and what a phone says instead. */
  help?: string;
  finger?: string;
  /** Sets the scene, once. */
  begin?(): void;
  /** Every tick while it lasts. Keeps what the step needs within reach, so that it can always be done. */
  keep?(): void;
  /** Has it been done? True once is enough. */
  done(): boolean;
  sign?(): Sign | undefined;
  /** A lantern that stands there to be taken, and whom the view turns to for a moment. */
  lamp?(): Spot | undefined;
  watch?(): Vec2 | undefined;
  /** The totem's two cards are up. The answer comes through press(): `feed` or `tapUse`. */
  offer?: boolean;
}

/** What the screen is told. */
export interface SchoolLesson {
  chapter: string;
  step: string;
  n: number;
  of: number;
  say?: string;
  /** Counts up with every line, so that the same words can be said again. */
  line: number;
  help?: string;
  finger?: string;
  sign?: Sign;
  lamp?: Spot;
  watch?: Vec2;
  offer?: boolean;
  /** This step is done and its line may still be read. */
  ok: boolean;
  /** Every step is done: try things as long as you like. */
  free: boolean;
}

/** Seconds somebody of ten needs for a line, with a moment to notice it. */
export const readFor = (line = ''): number => (line ? 1.2 + line.length / 13 : 0.8);

export abstract class Chapter {
  over = false;
  abstract readonly id: string;
  /** Asked for once, before the first tick. */
  protected abstract steps(): Step[];
  private list: Step[] = [];
  private n = -1;
  private since = 0;
  private from = 0;
  private words = '';
  private line = 0;
  private ok = false;

  /** `pick`: which of several, such as the killer's face. `end`: called once, when they leave. `done`: whether they had seen every step. */
  constructor(protected game: Game, protected bots: Bots, protected pick: string | undefined, private end: (done: boolean) => void) {}

  /** `from`: the step to begin with, by its name. */
  begin(from?: string): this {
    this.list = this.steps();
    this.next(Math.max(0, this.list.findIndex((s) => s.id === from)));
    this.tell();
    return this;
  }

  // --- For the session (net/session.ts) ---------------------------------------------------------------------------

  /** Your keys, before the rules use them. */
  press(_p: Player, _input: Input): void {}
  /** What everybody else does. */
  think(p: Player): Input {
    return idleInput(p.aim);
  }
  /** Once a tick, after the rules. */
  tick(): void {
    if (this.over) return;
    const { game } = this;
    game.world.hunger = 0;
    // The match's own words would get in the way.
    game.events = game.events.filter((e) => e.type !== 'tip' && e.type !== 'news' && e.type !== 'end');
    this.keep();
    const step = this.list[this.n];
    if (step) {
      step.keep?.();
      this.ok ||= step.done();
      if (this.ok && this.now - this.since >= readFor(this.words)) this.next(this.n + 1);
    }
    this.tell();
  }
  /** The door. The only way a chapter ends. */
  leave(): void {
    if (this.over) return;
    this.over = true;
    // Not in the middle of a tick: what comes next takes this match apart.
    setTimeout(() => this.end(this.free), 0);
  }

  // --- For the chapter ----------------------------------------------------------------------------------------------

  /** Every tick, whatever the step: nobody dies for good, nothing needed is lost, the match is never over. Also when every step is done. */
  protected keep(): void {}
  /** You. Always the first seat. */
  protected get me(): Player {
    return this.game.world.players[0];
  }
  protected get now(): number {
    return this.game.world.time;
  }
  get step(): string {
    return this.list[this.n]?.id ?? 'free';
  }
  /** Has this step been reached, or passed? */
  protected has(id: string): boolean {
    return this.n >= this.list.findIndex((s) => s.id === id);
  }
  get free(): boolean {
    return this.n >= this.list.length;
  }

  /** Seconds since this step began. */
  protected get lasted(): number {
    return this.now - this.from;
  }
  /** One more line, for what has just happened. */
  protected say(words = ''): void {
    this.words = words;
    this.since = this.now;
    if (words) this.line++;
  }

  private next(n: number): void {
    this.n = n;
    this.from = this.now;
    this.ok = false;
    this.say(this.list[n]?.say);
    this.list[n]?.begin?.();
  }
  private tell(): void {
    const { n, ok, free, list, words, line } = this;
    const step = list[n];
    const { help, finger, offer } = step ?? {};
    const [sign, lamp, watch] = [ok ? undefined : step?.sign?.(), step?.lamp?.(), step?.watch?.()];
    this.game.world.lesson = { chapter: this.id, step: this.step, n, of: list.length, ok, free, line, ...(words && { say: words }), ...(help && { help }), ...(finger && { finger }), ...(sign && { sign }), ...(lamp && { lamp }), ...(watch && { watch }), ...(offer && !ok && { offer }) };
  }
}

/** How a chapter is found: one line for each in school/index.ts. */
export interface ChapterCard {
  id: string;
  /** Under its picture. One or two words. */
  title: string;
  map: number;
  size: number;
  /** The faces to choose from, if there are any. */
  picks?: string[];
  /** You first, then whoever else is in it. */
  seats(me: Seat, pick?: string): Seat[];
  open(game: Game, bots: Bots, pick: string | undefined, end: (done: boolean) => void): Chapter;
}
