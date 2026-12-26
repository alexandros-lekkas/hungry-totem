/**
 * The night on which everything happens, for a host who asks for it. A boar, a crate, a locked house and powder kegs are there
 * from the start. And every half a minute the totem laughs, so that the whole island hears it, and three seconds later it plays
 * a trick on everybody: coconuts or burning kegs from the sky, all of them hop, change places, or have to dance.
 * It never does so while something else is loud, and it stops when the boat leaves.
 */
import { spotFor } from '../arrive';
import { gripped } from '../bored';
import { Emote } from '../emotes';
import { GONE, ON_GROUND, isFood, isLocked, type Game, type GameEvent, type Player } from '../game';
import { SUNK, UNSEEN, posing } from '../gimmick';
import { BOAT, dist, floorAt, type Vec2 } from '../island';
import { Pose } from '../move';
import type { Twist } from '.';
import { asleep, beastAt, type Beast, type Boar } from './beast';
import { PLANE, landed } from './drop';

export const TRICKS = ['nuts', 'kegs', 'hop', 'swap', 'dance', 'boar'] as const;
export type Trick = (typeof TRICKS)[number];
export interface Chaos {
  name: 'chaos';
  /** What else this night has. */
  all: Exclude<Twist, Chaos>[];
  /** The last trick, and how many there have been. */
  what: Trick | '';
  n: number;
  /** Until then whoever dances cannot stop. */
  dance: number;
}
/** What the host alone knows. Plain, for save.ts. */
export interface Mischief {
  bag: Trick[];
  /** The earliest moment for the next laugh. 0: the night has not begun. */
  next: number;
  /** It has laughed about this one, and when. */
  trick?: Trick;
  laughed: number;
  /** When something loud was last heard. */
  loud: number;
  /** Kegs that are still to fall: when, and beside whom. */
  falls: { at: number; who: number }[];
  /** Who was made to dance. */
  made: number[];
}
export const noMischief = (): Mischief => ({ bag: [], next: 0, laughed: 0, loud: -9, falls: [], made: [] });

/** From the laugh to the trick, and between any two loud things. */
export const QUIET = 3;
/** From a trick to the next laugh, and by how much that varies. */
const REST = 28;
const MORE = 11;
/** The first laugh comes so long after the opening. */
const FIRST = 22;
/** Coconuts and kegs that wait for the night, out of the world. */
export const NUTS = 18;
export const KEGS = 3;
/** A keg falls so long, and burns for a moment on the ground. */
const FUSE = 4.1;
const HIGH = 11;
const DANCE = 3.4;
const LOUD = ['roar', 'landing', 'yell', 'honk', 'moon', 'laugh', 'gatefall', 'wreck'];

/** Nothing else moves them while the totem has them dance. */
export const made = (w: { time: number; twist?: Twist }, p: { emote?: number }): boolean => p.emote === Emote.dance && w.twist?.name === 'chaos' && w.time < w.twist.dance;

/** How many events of each batch have been listened to. */
const listened = new WeakMap<object, number>();

export class Imp {
  constructor(private game: Game, private t: Chaos, private dice: () => number, private m: Mischief, private boar: () => Boar | undefined) {}

  private get<N extends 'beast' | 'drop'>(name: N) {
    return this.t.all.find((o) => o.name === name) as Extract<Twist, { name: N }> | undefined;
  }

  step(): void {
    const { game, m, t } = this;
    const { world } = game;
    const { time } = world;
    this.listen();
    if (m.made.length && time >= t.dance) {
      for (const id of m.made.splice(0)) game.dance(world.players[id], false);
    }
    if (m.falls.length && time >= m.falls[0].at) this.keg(m.falls.shift()!.who);
    // They have earned it.
    if (world.sailing > 0) return void (m.trick = undefined);
    m.next ||= time + FIRST;
    if (!m.trick) {
      const crate = this.get('drop');
      // The crate is a turn of its own.
      if (crate && !crate.at && time > PLANE - 14 && time < PLANE + 1) return;
      if (crate?.at && !landed(crate, time)) return void (m.next = Math.max(m.next, crate.lands + REST));
      if (time < m.next || time - m.loud < QUIET) return;
      m.trick = this.draw();
      m.laughed = time;
      game.sound('laugh', game.totem);
      return;
    }
    if (time - m.laughed < QUIET || time - m.loud < QUIET || !this.can(m.trick)) {
      // Everybody has heard the laugh. Something has to come of it.
      if (time - m.laughed > QUIET * 2 && !this.can(m.trick)) m.trick = 'nuts';
      return;
    }
    const what = m.trick;
    m.trick = undefined;
    m.next = time + REST + this.dice() * MORE;
    Object.assign(t, { what, n: t.n + 1 });
    if (what === 'nuts') this.rain();
    else if (what === 'kegs') this.shuffled(this.up).slice(0, KEGS).forEach((p, i) => m.falls.push({ at: time + i * (QUIET + 0.6), who: p.id }));
    else if (what === 'hop') this.hop();
    else if (what === 'swap') this.swap();
    else if (what === 'dance') this.dance();
    else this.boar()!.rouse(this.near()!);
  }

  /** Also after everything else of a tick: a keg goes off later than this has its turn, and by the next one nobody knows of it. */
  listen(): void {
    const { events, world } = this.game;
    const loud = (e: GameEvent) => e.type === 'blast' || e.type === 'shot' || (e.type === 'sound' && LOUD.includes(e.name));
    for (let i = Math.min(listened.get(events) ?? 0, events.length); i < events.length; i++) if (loud(events[i])) this.m.loud = world.time;
    listened.set(events, events.length);
  }

  private shuffled<T>(list: T[]): T[] {
    return list.map((o) => [this.dice(), o] as const).sort((a, b) => a[0] - b[0]).map(([, o]) => o);
  }

  /** Each once before one comes again, never the same twice running. One that cannot be done now keeps its place for the next round. */
  private draw(): Trick {
    const { m, t } = this;
    const pick = () => m.bag.findIndex((o) => o !== t.what && this.can(o));
    let i = pick();
    if (i < 0) {
      m.bag = [...m.bag, ...this.shuffled(TRICKS.filter((o) => !m.bag.includes(o)))];
      i = pick();
    }
    return i < 0 ? 'nuts' : m.bag.splice(i, 1)[0];
  }

  private can(o: Trick): boolean {
    const { killer } = this.game;
    if (o === 'swap') return this.free.length > 2;
    // Never with him awake among dancers.
    if (o === 'dance') return this.free.some((p) => p.carry < 0 && p !== killer) && (!killer || (killer.carry < 0 && this.free.includes(killer)));
    if (o === 'boar') return !!this.near();
    return this.up.length > 0;
  }

  /** Out in the open. Him under water, among the leaves or in the ground it leaves alone: whatever fell on him there would show where he is. */
  private get up(): Player[] {
    return this.game.world.players.filter((p) => p.status === 'up' && p.hiding < 0 && p.guise !== SUNK && p.guise !== UNSEEN && !posing(p) && p.under <= 0);
  }

  /** On their own two feet, with nobody at the other end of anything. */
  private get free(): Player[] {
    return this.up.filter((p) => p.limp <= 0 && p.stun <= 0 && p.windup <= 0 && p.snared <= 0 && p.heldBy < 0 && p.grip < 0 && p.fuse === 0 && p.under <= 0
      && p.grounded && (p.pose === Pose.stand || p.pose === Pose.low) && !gripped(p) && dist(p, BOAT) > 16);
  }

  /** Somebody the sleeping boar could go for. */
  private near(): Player | undefined {
    const t = this.get('beast') as Beast | undefined;
    const at = t && asleep(t) ? beastAt(t, this.game.world.time) : undefined;
    return at && this.up.filter((p) => dist(p, at) < 45).sort((a, b) => dist(a, at) - dist(b, at))[0];
  }

  /** Two for each. The first right on the head of whoever stands still. */
  private rain(): void {
    const { game, dice } = this;
    const { items, players } = game.world;
    const far = (o: Vec2) => Math.min(...players.map((p) => dist(p, o)));
    const spare = items.filter((i) => i.kind === 'coconut' && !i.fake && (i.holder === GONE || (i.holder === ON_GROUND && i.lost <= 0 && i.hot <= 0 && far(i) > 60)))
      .sort((a, b) => Number(b.holder === GONE) - Number(a.holder === GONE));
    for (const k of [0, 1]) for (const p of this.up) {
      const nut = spare.shift();
      if (!nut) return;
      const [a, r] = [dice() * 6.28, k ? 1.5 + dice() * 2.5 : dice() * 0.7];
      const o = { x: p.x + Math.sin(a) * r, y: p.y + HIGH + k * 5, z: p.z + Math.cos(a) * r };
      Object.assign(nut, o, { holder: ON_GROUND, hot: 2.4, lost: 0, thrower: -1 });
      game.physics.placeItem(nut.id, o.x, o.y, o.z, 0, -4, 0);
    }
  }

  /** Beside them, where there is ground, and hissing all the way down. */
  private keg(who: number): void {
    const { game, dice } = this;
    const p = game.world.players[who];
    // Gone into hiding since the laugh.
    if (!this.up.includes(p)) return;
    const s = spotFor(p, 6, dice) ?? p;
    game.powder.rain({ x: s.x, y: floorAt(s.x, s.z, p.y + 1, 0.3).y + HIGH, z: s.z }, FUSE);
  }

  private hop(): void {
    const { game, dice } = this;
    const { world, physics } = game;
    const some = () => (dice() - 0.5) * 5;
    const { up } = this;
    for (const p of up) {
      game.sound('jolt', p);
      if (p.limp <= 0) game.hurl(p, 1.1, some(), 8.5, some());
    }
    const by = (o: Vec2) => up.some((p) => dist(p, o) < 12);
    let left = 24;
    world.props.forEach((o, i) => o.y > -50 && left > 0 && by(o) && !world.players.some((p) => p.grip === i) && (left--, physics.shove(i, 0, 6, 0)));
    for (const i of world.items) if (left > 0 && isFood(i) && !isLocked(i) && i.holder === ON_GROUND && i.lost <= 0 && by(i)) (left--, physics.placeItem(i.id, i.x, i.y + 0.1, i.z, 0, 6, 0));
  }

  /** Everybody stands where somebody else stood. */
  private swap(): void {
    const { game } = this;
    const all = this.shuffled(this.free);
    const were = all.map(({ x, y, z, yaw, aim, pose }) => ({ x, y, z, yaw, aim, pose }));
    all.forEach((p, i) => {
      Object.assign(p, were[(i + 1) % all.length], { vx: 0, vy: 0, vz: 0, speed: 0, emote: 0 });
      // Whoever finds himself beside somebody else has to look twice first.
      if (p.role === 'killer') p.cooldown = Math.max(p.cooldown, 1.5);
      p.safe = Math.max(p.safe, 1.2);
      game.sound('poof', p);
    });
  }

  private dance(): void {
    const { game, m, t } = this;
    t.dance = Math.round((game.world.time + DANCE) * 10) / 10;
    for (const p of this.free) if (p.carry < 0) {
      game.dance(p, true);
      m.made.push(p.id);
    }
  }
}
