/**
 * One complication each night (docs/hill-climb/twists.md). The basic game never changes: without a twist nothing here runs
 * and no random number is drawn. Each twist has a file of its own, and everything anybody may know about it is `world.twist`.
 *
 * `world.twist` is sent as text whenever something in it changes, so nothing in it may change all the time.
 */
import { GONE, type Game, type Item, type Player, type World } from '../game';
import { even, type Solid } from '../island';
import { UPRIGHT, propSolids } from '../props';
import { vaultSolids } from '../vaults';
import { Boar, beastSolids, calmTemper, type Beast } from './beast';
import { Cake, type Drop } from './drop';
import { Flock, noMemory, parrotSolids, type Parrots } from './parrots';
import { Rowing, rowboatSolids, type Rowboat } from './rowboat';

export const TWISTS = ['drop', 'rowboat', 'beast', 'parrots'] as const;
export type TwistName = (typeof TWISTS)[number];
export type Twist = Drop | Rowboat | Beast | Parrots;

export const isTwist = (name: unknown): name is TwistName => TWISTS.includes(name as TwistName);
/** Those that have been judged and turn up by themselves. The rest only come when asked for (`?twist=`). */
export const LIVE: readonly TwistName[] = ['beast', 'drop'];
/** One that this room did not have last, or none. `dice` is 0 to 1. */
export const drawTwist = (dice: number, last?: TwistName, from: readonly TwistName[] = LIVE): TwistName | undefined => {
  // With a single one, every other night is plain.
  const list = from.filter((t) => t !== last);
  return list[Math.floor(dice * list.length)];
};

/** The match begins with this twist. What it brings is there from the start, up somebody's sleeve. */
export function firstTwist(name: TwistName, items: Item[]): Twist {
  if (name === 'rowboat') return { name, yaw: 0, run: 0, comes: 0, push: 0, floats: 0, left: 0, rower: -1 };
  if (name === 'beast') return { name, mode: 'sleep', since: 0, to: { x: 0, z: 0 }, speed: 0, yaw: 0 };
  if (name === 'parrots') return { name, trees: [], on: 0, from: 0, since: 0 };
  items.push({ id: items.length, kind: 'cake', x: 0, y: 0, z: 0, q: UPRIGHT, holder: GONE, thrower: -1, hot: 0, lost: 0, fake: false, stuck: 0, loaded: false });
  return { name, lands: 0, open: 0 };
}

/** Everything you bump into that moves or comes later: crates, and what the night has brought. */
export const looseSolids = (world: Pick<World, 'props' | 'twist' | 'time' | 'vaults'>): Solid[] => {
  const list = [...propSolids(world.props), ...vaultSolids(world).map(even)];
  const { twist, time } = world;
  if (twist) list.push(...(twist.name === 'drop' ? Cake.solids(twist, time) : twist.name === 'rowboat' ? rowboatSolids(twist, time) : twist.name === 'beast' ? beastSolids(twist, time) : parrotSolids(twist)).map(even));
  return list;
};

/** Rowed off alone: away, but no win for the crew. */
export const rowedOff = (world: Pick<World, 'twist'>): number => (world.twist?.name === 'rowboat' ? world.twist.rower : -1);

/** The host's side. `save.ts` keeps its fields, so they must stay plain. */
export class Twists {
  /** Work done so far, finer than anybody is told. */
  private done = 0;
  private beep = 0;
  private temper = calmTemper();
  private memory = noMemory();

  constructor(private readonly game: Game, private readonly dice: () => number) {}

  private get cake(): Cake | undefined {
    const { twist } = this.game.world;
    return twist?.name === 'drop' ? new Cake(this.game, twist, this.dice) : undefined;
  }

  private get thing(): Cake | Rowing | undefined {
    const { twist } = this.game.world;
    return twist?.name === 'rowboat' ? new Rowing(this.game, twist, this.dice) : this.cake;
  }

  step(dt: number): void {
    const { twist } = this.game.world;
    if (twist?.name === 'beast') return new Boar(this.game, twist, this.dice, this.temper).step(dt);
    if (twist?.name === 'parrots') return new Flock(this.game, twist, this.dice, this.memory).step();
    this.thing?.step(dt);
    this.beep = Math.max(0, this.beep - dt);
  }

  /** E held down. True when it did something. */
  hold(p: Player, dt: number): boolean {
    const { thing } = this;
    const share = thing?.work(p, dt);
    if (!thing || share === undefined) return false;
    this.done += share;
    if (this.beep <= 0) this.beep = thing.noise();
    if (thing.progress(this.done, p)) this.done = 0;
    return true;
  }

  /** E pressed. */
  tap(p: Player): boolean {
    return this.cake?.serve(p) ?? false;
  }

  /** F pressed. */
  own(p: Player): boolean {
    return this.cake?.eat(p) ?? false;
  }
}
