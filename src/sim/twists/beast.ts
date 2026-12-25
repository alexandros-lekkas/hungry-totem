/**
 * A huge boar sleeps beside one of the parts. One hears it snore. Noise near it makes it stir (the snoring stops), more noise
 * wakes it, and then it charges at whatever is loudest, friend or killer. It runs in a straight line, so one can step aside.
 * Whoever is hit flies, but loses no heart. A thrown coconut keeps it busy. Quiet around it sends it back to sleep.
 */
import { runs } from '../move';
import { GONE, ON_GROUND, isFood, type Game, type Player } from '../game';
import { cos, sin } from '../exact';
import { BOAT, CAMP, DECOR, dist, isBlocked, landHeight, type Solid, type Vec2 } from '../island';
import { roomy } from '../arrive';

export type BeastMode = 'sleep' | 'stir' | 'rise' | 'look' | 'paw' | 'run' | 'daze' | 'walk' | 'eat';
export interface Beast {
  name: 'beast';
  mode: BeastMode;
  /** When this began. */
  since: number;
  /** It goes from here to there in a straight line, so that nobody has to be told where it is all the time. */
  at?: Vec2;
  to: Vec2;
  speed: number;
  yaw: number;
}
/** What the host alone knows. Plain, for save.ts. */
export interface Temper { x: number; z: number; loud: number; when: number; woke: number; deep: number; snore: number; hit: number[]; /** It has let everybody know that it is there. */ hello?: boolean }
export const calmTemper = (): Temper => ({ x: 0, z: 0, loud: 0, when: -99, woke: 0, deep: 0, snore: 0, hit: [] });

export const RISE = 1.5;
export const PAW = 0.85;
const LOOK = 3.6;
/** It gives you a moment after each run. */
const PAUSE = 1.1;
const DAZE = 1.7;
const EAT = 10;
const STIR = 7;
const CHARGE = 11.5;
/** It gets tired, and then sleeps so deeply for a while that nothing wakes it. */
const TIRED = 32;
const DEEP = 20;
export const GIRTH = 1.05;
/** How far each noise carries to its ears when it is awake. Asleep it is half as much. */
const NOISE: Record<string, number> = { punch: 16, hit: 18, clang: 34, bars: 30, gate: 24, gatefall: 32, wreck: 36, crack: 20, thud: 15, splash: 12, yell: 40, engine: 34, rattle: 22, honk: 34, snap: 30, pull: 18, revive: 12, boo: 16, bounce: 14, unlock: 16, squeak: 10, throw: 9, install: 14 };

export function beastAt(t: Beast, time: number): Vec2 | undefined {
  if (!t.at) return undefined;
  const far = dist(t.at, t.to);
  const k = far > 0.01 ? Math.min(1, ((time - t.since) * t.speed) / far) : 1;
  return { x: t.at.x + (t.to.x - t.at.x) * k, z: t.at.z + (t.to.z - t.at.z) * k };
}
export const asleep = (t: Beast) => t.mode === 'sleep' || t.mode === 'stir';

export function beastSolids(t: Beast, time: number): Solid[] {
  const p = t.mode === 'run' || t.mode === 'walk' ? undefined : beastAt(t, time);
  if (!p) return [];
  const y = landHeight(p.x, p.z);
  return [{ x: p.x, z: p.z, y0: y - 0.5, y1: y + (asleep(t) ? 1.15 : 1.7), r: GIRTH, hx: 0, hz: 0, cos: 1, sin: 0, bounce: 0, id: -9 }];
}

/** How many events of each batch have been listened to. */
const listened = new WeakMap<object, number>();
const round = (n: number) => Math.round(n * 10) / 10;

export class Boar {
  constructor(private game: Game, private t: Beast, private dice: () => number, private m: Temper) {}

  private sound(name: 'snore' | 'wake' | 'roar' | 'gallop' | 'chew' | 'hit', at: Vec2): void {
    this.game.events.push({ type: 'sound', name, x: at.x, z: at.z });
  }

  private go(mode: BeastMode, to?: Vec2, speed = 0): void {
    const { t, game } = this;
    const { time } = game.world;
    const at = beastAt(t, time)!;
    t.at = { x: round(at.x), z: round(at.z) };
    t.to = to ? { x: round(to.x), z: round(to.z) } : t.at;
    Object.assign(t, { mode, speed, since: Math.round(time * 100) / 100 });
  }

  private face(o: Vec2): void {
    const at = this.t.at!;
    if (dist(at, o) > 0.3) this.t.yaw = Math.round(Math.atan2(o.x - at.x, o.z - at.z) * 100) / 100;
  }

  step(dt: number): void {
    const { t, game, m } = this;
    const { world } = game;
    const { time } = world;
    if (!t.at) {
      const s = this.den();
      if (!s) return;
      Object.assign(t, { at: s, to: s, since: Math.round(time * 100) / 100, yaw: Math.round(this.dice() * 628) / 100 });
    }
    const at = beastAt(t, time)!;
    this.listen(at);
    const past = time - t.since;
    const fresh = time - m.when < 0.2;
    switch (t.mode) {
      case 'sleep':
        // One roar in its sleep, heard on the whole island: this is a night with a boar.
        if (!m.hello && past > 3) {
          m.hello = true;
          this.sound('roar', at);
          m.snore = 3;
        }
        m.snore -= dt;
        if (m.snore <= 0 && past > 1.5) {
          m.snore = 4.6;
          this.sound('snore', at);
        }
        if (this.smells(at, 5)) return;
        if (fresh && time > m.deep) {
          this.go('stir');
          this.sound('wake', at);
        }
        return;
      case 'stir':
        // The same noise does not count twice.
        if (fresh && past > 1.2) {
          m.woke = time;
          this.go('rise');
          this.sound('roar', at);
        } else if (past > STIR) this.go('sleep');
        return;
      case 'rise':
        if (past > RISE) this.go('look');
        return;
      case 'look':
        if (this.smells(at, 14)) return;
        if (time - m.woke > TIRED || past > LOOK) return this.rest();
        if (time - m.when < 1.2 && past > PAUSE) {
          this.go('paw');
          this.face(m);
        }
        return;
      case 'paw':
        // It goes for where the noise is now.
        if (past < PAW * 0.6 && time - m.when < 0.1) this.face(m);
        if (past > PAW) this.charge();
        return;
      case 'run': {
        if (Math.floor(past / 0.3) !== Math.floor((past - dt) / 0.3)) this.sound('gallop', at);
        this.trample(at);
        if (past * t.speed < dist(t.at!, t.to)) return;
        const [s, c] = [sin(t.yaw), cos(t.yaw)];
        const wall = isBlocked(at.x + s * 1.4, at.z + c * 1.4);
        this.go(wall ? 'daze' : 'look');
        this.makeRoom();
        if (wall) this.sound('hit', at);
        return;
      }
      case 'daze':
        if (past > DAZE) this.go('look');
        return;
      case 'walk':
        if (past * t.speed < dist(t.at!, t.to)) return;
        // It rolled on meanwhile.
        if (!this.food(at, 2.5) && this.smells(at, 9)) return;
        this.go('eat');
        this.eat(at);
        return;
      default:
        if (Math.floor(past / 1.6) !== Math.floor((past - dt) / 1.6)) this.sound('chew', at);
        if (past > EAT) this.rest();
    }
  }

  /** Nobody woke it: the totem did (chaos.ts). It goes for this one first. */
  rouse(o: Vec2): void {
    const { time } = this.game.world;
    Object.assign(this.m, { x: round(o.x), z: round(o.z), loud: 9, when: time + RISE, woke: time, deep: 0 });
    this.go('rise');
    this.sound('roar', this.t.at!);
  }

  private rest(): void {
    this.m.deep = this.game.world.time + DEEP;
    this.go('sleep');
  }

  /** Remembers the loudest thing of the moment. */
  private listen(at: Vec2): void {
    const { game, m, t } = this;
    const { world, events } = game;
    const { time } = world;
    const ears = asleep(t) ? 0.5 : 1;
    let best = time - m.when > 1 ? 0 : m.loud - (time - m.when) * 12;
    const hear = (o: Vec2, far: number) => {
      const loud = far * ears - dist(o, at);
      if (loud <= best) return;
      best = loud;
      Object.assign(m, { x: round(o.x), z: round(o.z), loud, when: time });
    };
    const n = listened.get(events) ?? 0;
    for (let i = Math.min(n, events.length); i < events.length; i++) {
      const e = events[i];
      if (e.type === 'sound' && NOISE[e.name]) hear(e, NOISE[e.name]);
    }
    listened.set(events, events.length);
    // Feet. Whoever walks slowly is not heard at all while it sleeps.
    for (const p of world.players) if (p.status === 'up' && p.hiding < 0 && p.grounded && p.limp <= 0) hear(p, runs(p) ? 15 : p.speed > 1.8 ? (asleep(t) ? 3 : 7) : 0);
  }

  /** Something to eat was thrown here. */
  private smells(at: Vec2, far: number): boolean {
    const food = this.food(at, far);
    if (!food) return false;
    // As near as it gets: it may have rolled against something.
    const way = dist(at, food);
    let short = 0;
    const to = () => ({ x: food.x + ((at.x - food.x) / (way || 1)) * short, z: food.z + ((at.z - food.z) / (way || 1)) * short });
    while (short < 2.1 && short < way && isBlocked(to().x, to().z)) short += 0.3;
    if (isBlocked(to().x, to().z)) return false;
    this.go('walk', to(), 3.2);
    this.face(food);
    return true;
  }

  private food(at: Vec2, far: number) {
    return this.game.world.items.find((i) => isFood(i) && !i.fake && i.holder === ON_GROUND && i.lost <= 0 && i.thrower >= 0 && i.hot <= 0 && dist(i, at) < far && Math.abs(i.y - landHeight(i.x, i.z)) < 0.8);
  }

  private eat(at: Vec2): void {
    const food = this.food(at, 2.5);
    if (food) food.holder = GONE;
    else this.go('look');
  }

  private charge(): void {
    const { t } = this;
    const at = t.at!;
    const [s, c] = [sin(t.yaw), cos(t.yaw)];
    const far = Math.min(26, dist(at, this.m) + 5);
    const d = this.clear(at, s, c, far);
    // Up against something: it turns to where there is room, and thinks again.
    if (d < 1.5) return this.go('look');
    this.go('run', { x: at.x + s * d, z: at.z + c * d }, CHARGE);
  }

  /** Where it stops nobody lies under it. */
  private makeRoom(): void {
    const at = this.t.at!;
    for (const p of this.game.world.players) {
      const d = dist(p, at);
      if (p.status !== 'up' || p.hiding >= 0 || d > GIRTH + 0.6) continue;
      const a = d > 0.05 ? Math.atan2(p.x - at.x, p.z - at.z) : this.t.yaw + Math.PI / 2;
      for (const turn of [0, 1, -1, 2, -2, 3]) {
        const o = { x: at.x + sin(a + turn) * (GIRTH + 0.7), z: at.z + cos(a + turn) * (GIRTH + 0.7) };
        if (isBlocked(o.x, o.z)) continue;
        Object.assign(p, o);
        break;
      }
    }
  }

  private clear(at: Vec2, s: number, c: number, far: number): number {
    let d = 0;
    let high = landHeight(at.x, at.z);
    while (d < far) {
      const o = { x: at.x + s * (d + 0.5), z: at.z + c * (d + 0.5) };
      const y = landHeight(o.x, o.z);
      if (isBlocked(o.x, o.z) || y < 0.15 || Math.abs(y - high) > 0.75 || dist(o, BOAT) < 24) break;
      high = y;
      d += 0.5;
    }
    return d;
  }

  /** Whoever is in the way flies, and so does what lies about. */
  private trample(at: Vec2): void {
    const { game, t, m } = this;
    const { world } = game;
    const [s, c] = [sin(t.yaw), cos(t.yaw)];
    const y = landHeight(at.x, at.z);
    for (const p of world.players) {
      if (p.status !== 'up' || p.hiding >= 0 || p.limp > 0 || Math.abs(p.y - y) > 1.4 || dist(p, at) > 1.55 || world.time - (m.hit[p.id] ?? -9) < 3) continue;
      m.hit[p.id] = world.time;
      const side = (p.x - at.x) * c - (p.z - at.z) * s > 0 ? 3 : -3;
      game.topple(p, p.role === 'killer' ? 1.6 : 1.2, s * 9 + c * side, 5.5, c * 9 - s * side);
      this.sound('hit', p);
    }
    world.props.forEach((o, i) => dist(o, at) < 1.6 && game.physics.shove(i, s * 7, 3.5, c * 7));
  }

  /** Beside a part that is not at the fire or the boat, with room around it. */
  private den(): Vec2 | undefined {
    const parts = this.game.parts.filter((i) => i.holder === ON_GROUND);
    const far = parts.filter((i) => dist(i, CAMP) > 45 && dist(i, BOAT) > 50);
    const from = far.length ? far : parts;
    if (!from.length) return undefined;
    const part = from[Math.floor(this.dice() * from.length)];
    for (let i = 0; i < 160; i++) {
      const a = this.dice() * Math.PI * 2;
      const r = 5 + this.dice() * 3 + i * 0.07;
      const s = { x: round(part.x + cos(a) * r), z: round(part.z + sin(a) * r) };
      const y = landHeight(s.x, s.z);
      if (y < 0.7 || isBlocked(s.x, s.z) || !roomy({ ...s, y }, 0.4) || DECOR.some((o) => dist(o, s) < 2.1)) continue;
      if ([[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]].some(([x, z]) => Math.abs(landHeight(s.x + x, s.z + z) - y) > 0.45)) continue;
      return s;
    }
    return undefined;
  }
}

/** The killer and everybody else alike. */
export const inTheWay = (t: Beast, time: number, p: Player): boolean => {
  const at = t.mode === 'paw' || t.mode === 'run' ? beastAt(t, time) : undefined;
  if (!at) return false;
  const [s, c] = [sin(t.yaw), cos(t.yaw)];
  const [dx, dz] = [p.x - at.x, p.z - at.z];
  const front = dx * s + dz * c;
  return front > -1 && front < 26 && Math.abs(dx * c - dz * s) < 2.1;
};
