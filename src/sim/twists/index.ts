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
import { balloonSolids } from '../balloon';
import { Boar, beastSolids, calmTemper, type Beast } from './beast';
import { Imp, NUTS, noMischief, type Chaos } from './chaos';
import { Cake, type Drop } from './drop';
import { Flock, noMemory, parrotSolids, type Parrots } from './parrots';
import { Rowing, rowboatSolids, type Rowboat } from './rowboat';

export const TWISTS = ['drop', 'rowboat', 'beast', 'parrots', 'chaos'] as const;
export type TwistName = (typeof TWISTS)[number];
/** What a night can be called. The radio and the balloon are no twist: they have a place of their own in the world (balloon.ts). */
export type NightName = TwistName | 'balloon';
/** A single attraction for a rehearsal, or the host's whole choice for a new match. */
export type MatchNight = NightName | { twist?: TwistName; radio: boolean };
export type Twist = Drop | Rowboat | Beast | Parrots | Chaos;
/** What tonight has of this kind. One night has several things at once (chaos.ts). */
export const twistOf = <N extends TwistName>({ twist }: Pick<World, 'twist'>, name: N): Extract<Twist, { name: N }> | undefined =>
  (twist?.name === name ? twist : twist?.name === 'chaos' ? twist.all.find((o) => o.name === name) : undefined) as Extract<Twist, { name: N }> | undefined;

export const isTwist = (name: unknown): name is TwistName => TWISTS.includes(name as TwistName);
/** The match begins with this twist. What it brings is there from the start, up somebody's sleeve. */
export function firstTwist(name: TwistName, items: Item[]): Twist {
  if (name === 'rowboat') return { name, yaw: 0, run: 0, comes: 0, push: 0, floats: 0, left: 0, rower: -1 };
  if (name === 'beast') return { name, mode: 'sleep', since: 0, to: { x: 0, z: 0 }, speed: 0, yaw: 0 };
  if (name === 'parrots') return { name, trees: [], on: 0, from: 0, since: 0 };
  const push = (kind: 'cake' | 'coconut') => items.push({ id: items.length, kind, x: 0, y: 0, z: 0, q: UPRIGHT, holder: GONE, thrower: -1, hot: 0, lost: 0, fake: false, stuck: 0, loaded: false });
  if (name === 'chaos') {
    for (let i = 0; i < NUTS; i++) push('coconut');
    return { name, all: [firstTwist('beast', items) as Beast, firstTwist('drop', items) as Drop], what: '', n: 0, dance: 0 };
  }
  push('cake');
  return { name, lands: 0, open: 0 };
}

/** Everything you bump into that moves or comes later: crates, and what the night has brought. */
export const looseSolids = (world: Pick<World, 'props' | 'twist' | 'time' | 'vaults' | 'out'>): Solid[] => {
  const list = [...propSolids(world.props), ...vaultSolids(world).map(even), ...balloonSolids(world.out, world.time)];
  const { twist, time } = world;
  for (const t of twist?.name === 'chaos' ? twist.all : twist ? [twist] : [])
    list.push(...(t.name === 'drop' ? Cake.solids(t, time) : t.name === 'rowboat' ? rowboatSolids(t, time) : t.name === 'beast' ? beastSolids(t, time) : parrotSolids(t)).map(even));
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
  private mischief = noMischief();

  constructor(private readonly game: Game, private readonly dice: () => number) {}

  private get cake(): Cake | undefined {
    const t = twistOf(this.game.world, 'drop');
    return t && new Cake(this.game, t, this.dice);
  }

  private get boar(): Boar | undefined {
    const t = twistOf(this.game.world, 'beast');
    return t && new Boar(this.game, t, this.dice, this.temper);
  }

  private get thing(): Cake | Rowing | undefined {
    const { twist } = this.game.world;
    return twist?.name === 'rowboat' ? new Rowing(this.game, twist, this.dice) : this.cake;
  }

  private get imp(): Imp | undefined {
    const { twist } = this.game.world;
    return twist?.name === 'chaos' ? new Imp(this.game, twist, this.dice, this.mischief, () => this.boar) : undefined;
  }

  /** When everything of this moment has happened. */
  listen(): void {
    this.imp?.listen();
  }

  step(dt: number): void {
    const { twist } = this.game.world;
    this.imp?.step();
    const { boar } = this;
    boar?.step(dt);
    if (twist?.name === 'beast') return;
    if (twist?.name === 'parrots') return new Flock(this.game, twist, this.dice, this.memory).step();
    this.thing?.step(dt);
    this.beep = Math.max(0, this.beep - dt);
  }

  /** E held down. True when it did something. */
  hold(p: Player, dt: number): boolean {
    const { thing } = this;
    const share = thing?.work(p, dt);
    if (!thing || share === undefined) return false;
    // Whoever plays on alone was only told how far it was (guessGame).
    this.done = Math.max(this.done, thing.told) + share;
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
