/**
 * One small thing in everybody's one pocket, beside whatever the arms hold: the prizes of the big places (prizes.ts).
 * Taking another swaps them. One key, R, uses it. The killer has no pocket.
 * What each kind does is in its own file, and uses.ts knows them all. Pure logic.
 */
import type { Game, Item, ItemKind, Player, World } from './game';
import type { Vec2 } from './island';
import { ON_GROUND } from './game';
import { angleBetween, reach, type Input } from './move';

export const GADGETS = {
  // One line a kind, and its number, which never changes: 1 flare, 2 monkey, 3 walkie, 4 umbrella, 5 rod, 6 suit.
  hive: 10,
  coin: 8,
  drink: 9,
  crackers: 7,
  umbrella: 4,
  walkie: 3,
  monkey: 2,
  flare: 1,
} as const;
export type GadgetKind = keyof typeof GADGETS;
export const isGadget = (i: { kind: ItemKind } | undefined): boolean => !!i && Object.hasOwn(GADGETS, i.kind);
export const numberOf = (kind: string): number => (GADGETS as Record<string, number>)[kind] ?? 0;

/** What one kind does. All of it runs in the host's browser. */
export interface Use {
  /** After "Take the". */
  name: string;
  /** The word on the button of a phone. */
  deed: string;
  /** It goes where you look: the phone lets you aim with the same thumb. */
  aims?: boolean;
  /** R was pressed, and hands and head are free. `game.gadgets.toss`, `spend` and `turn` do the usual. */
  press?(game: Game, p: Player, item: Item, input: Input): void;
  /** Every tick in the pocket. `down`: R is held. `able`: hands and head are free. */
  held?(game: Game, p: Player, item: Item, input: Input, down: boolean, able: boolean): void;
  /** Every tick while it runs on the ground, which it does as long as `item.stuck` is above zero. */
  step?(game: Game, item: Item, dt: number): void;
  /** His blow breaks it while it runs, and a computer killer who comes to look does so. */
  breaks?: boolean;
  /**
   * A computer player has it: true presses R. Asked some ten times a second. A kind without this they leave where it lies.
   * `near`: how loud the heart beats, 0 to 1. `unseen`: seconds since they saw him. `chance`: the bots' own luck.
   */
  bot?(world: World, p: Player, how: { near: number; unseen: number; chance(p: number): boolean }): boolean;
}

export const pocketOf = (w: Pick<World, 'items'>, p: Pick<Player, 'gadget'>): Item | undefined => w.items[p.gadget];
/** It has been set off and does its work. */
export const running = (i: Item): boolean => isGadget(i) && i.stuck > 0;
/** Somebody has it switched on: an open umbrella, a walkie-talkie one speaks into. `movePlayer` may ask too. */
export const uses = (p: { using?: number }, kind: string): boolean => !!p.using && p.using === numberOf(kind);
/** Whether E would put it in the pocket. With a full one only what you look at. */
export const mayPocket = (p: Player, i: Item): boolean => p.role !== 'killer' && i.stuck <= 0
  && (p.gadget < 0 || Math.abs(angleBetween(p.aim, Math.atan2(i.x - p.x, i.z - p.z))) < 0.6);

/** The host's side. */
export class Gadgets {
  /** Whose key was down a moment ago. */
  private held = new Set<number>();
  /** What a kind remembers of a thing that runs, by its number. Here, and not in the kind's own file, so that a save has it. */
  readonly after = new Map<number, object>();

  constructor(private readonly game: Game, private readonly use: (kind: string) => Use | undefined) {}

  /** The one key. `able`: hands and head are free. */
  drive(p: Player, input: Input, able: boolean): void {
    const { game } = this;
    const pressed = input.gadget && !this.held.has(p.id);
    if (input.gadget) this.held.add(p.id);
    else this.held.delete(p.id);
    const item = pocketOf(game.world, p);
    const use = item && this.use(item.kind);
    if (!item || !use) return;
    use.held?.(game, p, item, input, input.gadget, able);
    // It may just have been spent.
    if (pressed && able && p.gadget === item.id) use.press?.(game, p, item, input);
  }

  /** Into the pocket, and what was in it takes its place. */
  take(p: Player, item: Item): void {
    const at = { x: item.x, y: item.y, z: item.z };
    this.game.putAway(item);
    this.empty(p, at);
    p.gadget = item.id;
  }

  /** What was in the pocket lies on the ground. */
  empty(p: Player, at: Vec2 & { y: number } = p): void {
    const old = pocketOf(this.game.world, p);
    p.gadget = -1;
    p.using = 0;
    if (old) this.game.putDown(old, at);
  }

  /** Out of the pocket and away, and it runs for so many seconds. */
  toss(p: Player, push: number, lift: number, runs = 0): void {
    const item = pocketOf(this.game.world, p);
    if (!item) return;
    p.gadget = -1;
    p.using = 0;
    this.game.launch(item, p, push, lift);
    item.stuck = runs;
  }

  /** Used up. */
  spend(p: Player): void {
    const item = pocketOf(this.game.world, p);
    p.gadget = -1;
    p.using = 0;
    if (item) this.end(item);
  }

  /** On or off, for a kind one switches on. */
  turn(p: Player, on: boolean): void {
    p.using = on ? numberOf(pocketOf(this.game.world, p)?.kind ?? '') : 0;
  }

  /** It is gone for this night. */
  end(item: Item): void {
    this.after.delete(item.id);
    this.game.putAway(item);
    item.stuck = 0;
  }

  /** His blow goes through a toy that stands in its way. */
  smash(k: Player): void {
    const i = this.game.world.items.find((o) => running(o) && o.holder === ON_GROUND && !!this.use(o.kind)?.breaks
      && reach(k, o) < 2.7 && Math.abs(angleBetween(k.aim, Math.atan2(o.x - k.x, o.z - k.z))) < 1);
    if (!i) return;
    this.game.sound('snap', i);
    this.end(i);
  }

  step(dt: number): void {
    for (const i of this.game.world.items) {
      if (!running(i)) continue;
      // The sea puts it out.
      if (i.holder !== ON_GROUND || i.lost > 0) this.end(i);
      else this.use(i.kind)?.step?.(this.game, i, dt);
    }
  }
}
