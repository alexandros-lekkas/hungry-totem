/**
 * The tour company sends a cake. A minute into the night a plane passes and a crate comes down on a parachute where
 * everybody can see it. It opens slowly and beeps. The cake is for the totem: whoever brings it gets the whole crew a heart,
 * or, if it is the killer, hears where everybody is. Or you eat it yourself.
 */
import { GONE, ON_GROUND, REACH, type Game, type Item, type Player } from '../game';
import { cos, sin } from '../exact';
import { BOAT, DECOR, PLACES, SIZE, dist, floorAt, isBlocked, landHeight, type Solid, type Vec2 } from '../island';
import { roomy } from '../arrive';
import { reach } from '../move';

export interface Drop {
  name: 'drop';
  /** Where it comes down, from the moment the plane is there. */
  at?: Vec2 & { y: number };
  /** The time it touches the ground. */
  lands: number;
  /** 0 to 1, in tenths. */
  open: number;
  /** Who ate all of it, and when: they leave crumbs. */
  ate?: number;
  since?: number;
}

/** When the plane comes. The first six seconds are the opening. Early, so that everybody knows what kind of night it is. */
export const PLANE = 66;
/** Until then it circles far out: heard from the first steps on, every so many seconds. */
const CIRCLE = 13;
const OUT = 210;
/** Where it is meanwhile. Once round in a minute, so that it crosses everybody's sky. */
export const circling = (time: number): Vec2 => ({ x: cos(time / CIRCLE * 1.3) * OUT, z: sin(time / CIRCLE * 1.3) * OUT });
export const FALL = 18;
/** So long whoever ate it alone leaves crumbs. */
export const CRUMBS = 50;
/** So near one gets a piece. */
const TABLE = 12;
/** Seconds of work for one person. Two do it in half. */
const WORK = 10;
/** He is strong. */
const STRONG = 1.4;
export const CRATE = { half: 0.62, high: 1.1 };

export const landed = (t: Drop, time: number) => !!t.at && time >= t.lands;
/** The crate in reach that can still be opened. */
export const crateFor = (t: Drop | undefined, time: number, p: Vec2 & { y: number }) =>
  (t?.at && landed(t, time) && t.open < 1 && reach(p, t.at) < REACH ? t.at : undefined);

export class Cake {
  constructor(private game: Game, private t: Drop, private dice: () => number) {}

  static solids(t: Drop, time: number): Solid[] {
    // Open, its walls lie flat.
    if (!t.at || !landed(t, time) || t.open >= 1) return [];
    const { x, y, z } = t.at;
    return [{ x, z, y0: y - 0.3, y1: y + CRATE.high, r: 0, hx: CRATE.half, hz: CRATE.half, cos: 1, sin: 0, bounce: 0, id: -7 }];
  }

  private get item(): Item | undefined {
    return this.game.world.items.find((i) => i.kind === 'cake');
  }

  private sound(name: 'plane' | 'landing' | 'beep' | 'unlock' | 'feast' | 'eat' | 'yell', at: Vec2): void {
    this.game.events.push({ type: 'sound', name, x: at.x, z: at.z });
  }

  step(dt: number): void {
    const { t, game } = this;
    const { world } = game;
    if (!t.at) {
      // Too late in the night for presents.
      if (world.time < PLANE - 8 && Math.floor(world.time / CIRCLE) !== Math.floor((world.time - dt) / CIRCLE)) {
        const { x, z } = circling(world.time);
        this.sound('plane', { x: Math.round(x), z: Math.round(z) });
      }
      if (world.time < PLANE || world.sailing > 0 || game.boatReady()) return;
      t.at = this.where();
      t.lands = Math.round((world.time + FALL) * 10) / 10;
      this.sound('plane', t.at);
      return;
    }
    if (world.time < t.lands || world.time - dt >= t.lands) return;
    this.sound('landing', t.at);
    for (const p of world.players) {
      const d = dist(p, t.at);
      if (p.status !== 'up' || p.hiding >= 0 || d > 1.6 || Math.abs(p.y - t.at.y) > 2) continue;
      const a = d > 0.1 ? Math.atan2(p.x - t.at.x, p.z - t.at.z) : p.id;
      Object.assign(p, { x: t.at.x + Math.sin(a) * 1.2, z: t.at.z + Math.cos(a) * 1.2 });
      game.topple(p, 1, Math.sin(a) * 6, 4, Math.cos(a) * 6);
    }
  }

  /** Open ground somewhere between them all, away from the boat, the totem and the killer. */
  private where(): Vec2 & { y: number } {
    const { world, totem, killer, parts } = this.game;
    const up = world.players.filter((p) => p.status === 'up' && p !== killer);
    let best: (Vec2 & { y: number }) | undefined;
    let bestScore = Infinity;
    for (let i = 0; i < 90; i++) {
      const a = this.dice() * Math.PI * 2;
      const r = Math.sqrt(this.dice()) * SIZE;
      const s = { x: Math.round(cos(a) * r * 10) / 10, z: Math.round(sin(a) * r * 10) / 10 };
      const high = landHeight(s.x, s.z);
      if (high < 0.6 || isBlocked(s.x, s.z) || dist(s, BOAT) < 45) continue;
      const y = floorAt(s.x, s.z, high + 0.5, 0.3).y;
      if (Math.abs(y - high) > 0.1 || !roomy({ ...s, y }, 0.7)) continue;
      const near = (o: Vec2 | undefined, far: number) => (o ? Math.max(0, far - dist(s, o)) * 3 : 0);
      const score = up.reduce((n, p) => n + dist(s, p), 0) / Math.max(1, up.length) + near(killer, 40) + near(totem, 45)
        + parts.reduce((n, o) => n + (o.holder === ON_GROUND ? near(o, 22) : 0), 0);
      // Nothing grows through it.
      if (score < bestScore && DECOR.every((o) => dist(o, s) > 1.9 * Math.max(1, o.scale))) [best, bestScore] = [{ ...s, y: Math.round(y * 100) / 100 }, score];
    }
    const [p] = PLACES;
    return best ?? { x: p.x, z: p.z, y: landHeight(p.x, p.z) };
  }

  /** How far everybody knows it is. */
  get told(): number { return this.t.open; }

  /** How much one tick of holding E does, or nothing when there is no crate in reach. */
  work(p: Player, dt: number): number | undefined {
    const { t, game: { world } } = this;
    if (p.carry >= 0 || p.grip >= 0 || !crateFor(t, world.time, p)) return undefined;
    return (dt / WORK) * (p.role === 'killer' ? STRONG : 1);
  }

  noise(): number {
    this.sound('beep', this.t.at!);
    return 1.1;
  }

  /** True when it springs open. */
  progress(done: number): boolean {
    const { t, game } = this;
    t.open = Math.min(1, Math.floor(done * 10 + 1e-6) / 10);
    const { item } = this;
    if (t.open < 1 || !item || !t.at) return false;
    Object.assign(item, { holder: ON_GROUND, hot: 0, lost: 0, x: t.at.x, y: t.at.y + 0.12, z: t.at.z });
    game.physics.placeItem(item.id, item.x, item.y, item.z);
    this.sound('unlock', t.at);
    return true;
  }

  private carried(p: Player): Item | undefined {
    const { item } = this;
    return item && item.holder === p.id ? item : undefined;
  }

  private away(p: Player, item: Item): void {
    p.carry = -1;
    item.holder = GONE;
  }

  serve(p: Player): boolean {
    const { world, totem } = this.game;
    const item = this.carried(p);
    const holder = world.players[totem.holder];
    if (!item || totem.lost > 0 || (totem.holder !== ON_GROUND && !holder) || reach(p, holder ?? totem) >= REACH) return false;
    this.away(p, item);
    world.belly = 100;
    if (p.role === 'killer') {
      // It tells him where they all are.
      this.sound('yell', totem);
      for (const q of world.players) if (q !== p && q.status === 'up') this.game.events.push({ type: 'ping', x: q.x, z: q.z, why: 'reveal' });
    } else {
      this.sound('feast', totem);
      // A heart for whoever came to the table.
      for (const q of world.players) if (q.role !== 'killer' && q.status === 'up' && dist(q, p) < TABLE) q.hp = Math.min(3, q.hp + 1);
    }
    return true;
  }

  /** All of it, and nobody else gets any. */
  eat(p: Player): boolean {
    const item = p.role === 'killer' ? undefined : this.carried(p);
    if (!item) return false;
    this.away(p, item);
    p.hp = 3;
    Object.assign(this.t, { ate: p.id, since: Math.round(this.game.world.time * 10) / 10 });
    this.sound('eat', p);
    return true;
  }
}
