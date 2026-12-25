/**
 * Powder kegs, from the third match somebody plays (nights.ts). One lights the fuse, everybody hears it hiss, and then it throws
 * whoever and whatever stands near in high arcs. It stuns and scatters, and nobody dies of it alone.
 *
 * A keg is a loose thing like a crate, so it is carried, thrown and kicked as one. `world.kegs` says which props they are and
 * when they were lit, as text and in times, so it is sent only when something happens. Only the host runs `Powder`.
 */
import { ON_GROUND, TICK, isLocked, isPart, type Game, type Item, type Player, type World } from './game';
import { CAMP, DOCK, LOCKS, PLACES, SPARE, clamp, dist, gapTo, isBlocked, landHeight, makeRng, solidsAt, type Vec2 } from './island';
import { spotFor } from './arrive';
import { angleBetween, canTouch, heightOf } from './move';
import { UPRIGHT, type Quat } from './props';
import { vaultSolids } from './vaults';
import { perchOf } from './trees';
import { KEGS } from './twists/chaos';

export interface Keg {
  /** Which of `world.props` it is. */
  prop: number;
  /** When the fuse was lit and when it will be through. 0: it is not lit. */
  lit: number;
  end: number;
  /** When it went off, or 0. */
  gone: number;
}

type Spot = Vec2 & { y: number };

/** Long enough to run out of reach, to kick it away or to carry it a little further. */
export const BURN = 2.6;
/** Holding E this long lights it. */
export const SPARK = 0.5;
/** How far a blast reaches, and how near it costs a heart, and opens what is locked. */
export const REACHES = 7;
export const CENTRE = 2.4;
export const OPENS = 4.5;
/** No more than this many things in the air. */
export const MOST = 25;
/** A blow that stops or drives it this hard lights it: a fall of three metres, not a throw across flat ground. */
const HARD = 12;
/** Another keg close by goes off this long afterwards, in the air. */
const CHAIN = 0.55;
/** Metres a second from the middle outwards: things lift off one after another, and no tick has to throw them all. */
const WAVE = 45;
/** Under the ground, where nobody meets it any more. */
const AWAY = -90;

/** A keg that these hands could light: the one in your arms, or the one before you. -1: none. */
export function kegFor(world: Pick<World, 'kegs' | 'props' | 'time'>, p: Player): number {
  if (!world.kegs || p.role === 'killer' || p.carry >= 0 || p.status !== 'up') return -1;
  let best = 1.75;
  let found = -1;
  world.kegs.forEach((k, i) => {
    if (k.lit || k.gone) return;
    if (k.prop === p.grip) return void ([best, found] = [0, i]);
    const o = world.props[k.prop];
    if (!o) return;
    const d = dist(o, p);
    if (p.grip >= 0 || d >= best || Math.abs(o.y - p.y - 0.5) > 1.2 || (d > 0.6 && Math.abs(angleBetween(p.aim, Math.atan2(o.x - p.x, o.z - p.z))) > 0.9) || !canTouch(p, o)) return;
    [best, found] = [d, i];
  });
  return found;
}

/** Hissing right now, with the seconds left. */
export const burning = (world: Pick<World, 'kegs' | 'props' | 'time'>): (Spot & { prop: number; left: number })[] =>
  (world.kegs ?? []).flatMap((k) => (k.lit && !k.gone && k.lit <= world.time && world.props[k.prop] ? [{ ...pick(world.props[k.prop]), prop: k.prop, left: Math.max(0, k.end - world.time) }] : []));
const pick = ({ x, y, z }: Spot): Spot => ({ x, y, z });

export class Powder {
  /** Who lit each one. */
  private by = new Map<number, number>();
  /** How fast each was a tick ago. */
  private was = new Map<number, [number, number, number]>();
  /** Parts and the totem, until they lie where somebody can get at them. */
  private flying = new Map<number, { from: Spot; still: number }>();
  /** What a blast is about to reach. Plain, so that a match saved in the middle of one goes on. */
  private wave: { when: number; kind: 'person' | 'item' | 'prop'; id: number; strong: number; out: Vec2; by: number; at: Spot }[] = [];

  constructor(private readonly game: Game) {}

  /** Puts them down before the match begins. Their places come from the island alone and shift no other luck. */
  lay(): void {
    const { world, physics, parts, totem } = this.game;
    const rng = makeRng((world.map ^ 0x6b656773) >>> 0);
    const spots: Spot[] = [];
    const free = (s: Spot) => world.players.every((p) => dist(p, s) > 12) && LOCKS.every((l) => dist(l, s) > 9) && dist(s, CAMP) > 9 && parts.every((i) => dist(s, i) > (isLocked(i) ? 15 : 5))
      && [...world.items, ...world.props].every((o) => dist(o, s) > 1.6);
    const put = (at: Vec2, far: number, gap = 14): Spot | undefined => {
      for (let i = 0; i < 6; i++) {
        const s = spotFor(at, far, rng);
        if (s && free(s) && spots.every((o) => dist(o, s) > gap)) {
          spots.push(s);
          return s;
        }
      }
      return undefined;
    };
    // By each part, on the way to the boat, and where one looks down on others. Never at the lock itself: carrying it there is the story.
    for (const part of parts) put(part, isLocked(part) ? 26 : 11);
    put(DOCK, 16);
    const views = [...PLACES, ...SPARE].filter((p) => p !== DOCK && p !== CAMP && spots.every((o) => dist(o, p) > 30));
    views.sort((a, b) => landHeight(b.x, b.z) - landHeight(a.x, a.z));
    if (views[0]) put(views[0], 8);
    // One of them is two.
    const twin = spots[Math.floor(rng() * spots.length)];
    if (twin) put(twin, 2.4, 1.1);
    if (spots.length < 3) put(totem, 10);
    world.kegs = spots.map((s) => {
      const prop = world.props.length;
      const keg = { kind: 'powderkeg' as const, x: s.x, y: s.y + 0.5, z: s.z, q: UPRIGHT };
      world.props.push(keg);
      physics.add(keg);
      return { prop, lit: 0, end: 0, gone: 0 };
    });
    // Some that only fall from the sky (twists/chaos.ts).
    if (world.twist?.name === 'chaos') for (let i = 0; i < KEGS; i++) {
      const keg = { kind: 'powderkeg' as const, x: CAMP.x, y: AWAY, z: CAMP.z, q: UPRIGHT };
      world.kegs.push({ prop: world.props.length, lit: 0, end: 0, gone: TICK });
      world.props.push(keg);
      physics.add(keg);
    }
  }

  /** One that is spent, or never was, falls from here with its fuse burning. */
  rain(at: Spot, left: number): void {
    const { world, physics } = this.game;
    const i = world.kegs?.findIndex((k) => k.gone && world.time - k.gone > 2) ?? -1;
    if (i < 0) return;
    const k = world.kegs![i];
    Object.assign(k, { lit: 0, end: 0, gone: 0 });
    Object.assign(world.props[k.prop], at, { q: UPRIGHT });
    physics.bring(k.prop, at);
    this.was.delete(i);
    this.light(i, -1, left);
  }

  /** Lights it, or makes a burning one burn faster. */
  light(i: number, by: number, left = BURN): void {
    const { world } = this.game;
    const k = world.kegs?.[i];
    if (!k || k.gone) return;
    const end = world.time + left;
    if (k.lit && k.end <= end) return;
    if (!k.lit) {
      k.lit = world.time;
      this.by.set(i, by);
      this.game.sound('fuse', world.props[k.prop]);
    }
    k.end = end;
  }

  /** E held down near one. `held` is for how long. True when it is about a keg. */
  hold(p: Player, held: number): boolean {
    const i = kegFor(this.game.world, p);
    if (i < 0) return false;
    if (held < SPARK) return true;
    // One needs a flame for it, and is seen with it.
    p.lantern = true;
    this.light(i, p.id);
    return true;
  }

  /** The killer's blow: it flies, and it burns. */
  struck(prop: number, by: number): void {
    const i = this.of(prop);
    if (i >= 0) this.light(i, by);
  }

  /** A ball that stops here. */
  shot(at: Spot, by: number): void {
    const { kegs, props } = this.game.world;
    kegs?.forEach((k, i) => {
      const o = props[k.prop];
      if (!k.gone && Math.hypot(o.x - at.x, o.y - at.y, o.z - at.z) < 0.85) this.light(i, by);
    });
  }

  private of(prop: number): number {
    return this.game.world.kegs?.findIndex((k) => k.prop === prop) ?? -1;
  }

  step(dt: number): void {
    const { world, physics } = this.game;
    if (!world.kegs) return;
    world.kegs.forEach((k, i) => {
      if (k.gone) return physics.drop(k.prop);
      const o = world.props[k.prop];
      const v = physics.propVelocity(k.prop);
      const old = this.was.get(i);
      this.was.set(i, [v.x, v.y, v.z]);
      const held = world.players.some((p) => p.grip === k.prop);
      if (!k.lit) {
        if (old && !held && Math.hypot(v.x - old[0], v.y - old[1], v.z - old[2]) > HARD) this.light(i, -1);
        if (dist(o, CAMP) < 1.5 && o.y < landHeight(CAMP.x, CAMP.z) + 1.6) this.light(i, -1);
        return;
      }
      // The sea puts it out.
      if (o.y < 0.15 && landHeight(o.x, o.z) < -0.3) {
        k.lit = k.end = 0;
        this.game.sound('splash', o);
        return;
      }
      if (world.time >= k.end) this.blast(i);
    });
    this.roll();
    this.settle(dt);
  }

  /** Is there a wall or a hill between? Whoever stands behind one feels nothing. A stone or a stump is not enough. */
  private shelter(from: Spot, to: Spot): boolean {
    const doors = vaultSolids(this.game.world);
    const blocked = (up: number): boolean => {
      const [dx, dy, dz] = [to.x - from.x, to.y - from.y, to.z - from.z];
      const long = Math.hypot(dx, dy, dz);
      for (let d = 0.5; d < long - 0.5; d += 0.25) {
        const [x, y, z] = [from.x + (dx * d) / long, from.y + up + (dy * d) / long, from.z + (dz * d) / long];
        if (landHeight(x, z) > y) return true;
        for (const list of [solidsAt(x, z), doors]) for (const o of list) if (o.y0 < y && o.y1 > y && gapTo(o, x, z) < 0) return true;
      }
      return false;
    };
    return blocked(0.1) && blocked(1);
  }

  private blast(i: number): void {
    const { game } = this;
    const { world, physics } = game;
    const k = world.kegs![i];
    const o = world.props[k.prop];
    const at = { x: o.x, y: o.y + 0.25, z: o.z };
    const by = this.by.get(i) ?? -1;
    k.gone = world.time;
    game.knockLoose(k.prop);
    Object.assign(o, { x: CAMP.x, y: AWAY, z: CAMP.z });
    physics.drop(k.prop);
    game.events.push({ type: 'blast', ...at });
    game.ping(at, 'blast');
    this.open(at);

    // Nearest first, and no more in the air than a slow machine can bear.
    const near: { d: number; kind: 'person' | 'item' | 'prop'; id: number; o: Spot }[] = [];
    const add = (kind: 'person' | 'item' | 'prop', id: number, thing: Spot, high: number) => {
      const middle = { x: thing.x, y: thing.y + high, z: thing.z };
      const d = Math.hypot(middle.x - at.x, middle.y - at.y, middle.z - at.z);
      if (d < REACHES) near.push({ d, kind, id, o: middle });
    };
    for (const p of world.players) if (p.status === 'up' || p.status === 'down') add('person', p.id, p, heightOf(p) * (p.status === 'down' ? 0.25 : 0.55));
    for (const item of world.items) if (item.holder === ON_GROUND && item.lost <= 0) add('item', item.id, item, 0.3);
    world.props.forEach((q, n) => n !== k.prop && q.y > AWAY + 1 && add('prop', n, q, 0.1));
    near.sort((a, b) => a.d - b.d);
    let left = MOST;
    for (const { d, kind, id, o: to } of near) {
      if (left <= 0) break;
      if (d > 1.6 && this.shelter(at, to)) continue;
      left--;
      const far = Math.hypot(to.x - at.x, to.z - at.z);
      // Right on top of it there is no way out but up, a little to where they were going.
      const way = (left * 2.4) % 6.28;
      const out = far > 0.15 ? { x: (to.x - at.x) / far, z: (to.z - at.z) / far } : { x: Math.sin(way), z: Math.cos(way) };
      this.wave.push({ when: world.time + d / WAVE, kind, id, strong: 1 - d / REACHES, out, by, at });
    }
  }

  /** The wave goes on, and throws what it has come to. Whatever was picked up or is gone by then stays as it is. */
  private roll(): void {
    if (!this.wave.length) return;
    const { game } = this;
    const { world } = game;
    const due = this.wave.filter((h) => h.when <= world.time);
    if (!due.length) return;
    this.wave = this.wave.filter((h) => h.when > world.time);
    for (const { kind, id, strong, out, by, at } of due) {
      if (kind === 'person') {
        const p = world.players[id];
        if (p.status === 'up' || p.status === 'down') this.person(p, strong, out);
      } else if (kind === 'item') {
        const i = world.items[id];
        if (i.holder === ON_GROUND && i.lost <= 0) this.item(i, strong, out, by, at);
      } else {
        if (world.props[id].y <= AWAY + 1) continue;
        const other = this.of(id);
        if (other >= 0) this.light(other, by, CHAIN + 0.5 * (1 - strong));
        game.fling(id, out.x * (3 + 7 * strong), 5.5 + 7 * strong, out.z * (3 + 7 * strong), by);
      }
    }
  }

  private person(p: Player, strong: number, out: Vec2): void {
    const { game } = this;
    // Blown out of the bush, but only from close by.
    if (p.hiding >= 0) {
      if (strong < (perchOf(p.hiding) ? 0.12 : 0.4)) return;
      game.unhide(p);
    }
    const heart = strong > 1 - CENTRE / REACHES && p.role !== 'killer' && p.status === 'up' && p.hp > 1 && p.safe <= 0;
    p.lantern = false;
    const [push, lift] = [3.5 + 7.5 * strong, 5 + 8 * strong];
    if (!game.hurl(p, 1.3 + 0.9 * strong, out.x * push, lift, out.z * push)) return;
    if (!heart) return;
    p.safe = 1.6;
    game.wound(p);
  }

  private item(i: Item, strong: number, out: Vec2, by: number, at: Spot): void {
    const { game } = this;
    const { world, physics } = game;
    if (i.kind === 'snare') return game.putAway(i);
    if (i.stuck > 0) {
      if (strong < 1 - OPENS / REACHES) return;
      i.stuck = 0;
      game.progress();
      game.sound('clang', i);
      game.sound('unlock', i);
    }
    if (world.vaults?.some((v) => v.item === i.id && !v.open && !v.broken)) return;
    if (i.kind === 'totem') game.sound('yell', i);
    const heavy = isPart(i) || i.kind === 'totem' ? 0.8 : 1;
    const [push, lift] = [(3 + 6.5 * strong) * heavy, (5.5 + 7 * strong) * heavy];
    i.hot = 1.6;
    i.thrower = by;
    physics.placeItem(i.id, i.x, i.y + 0.1, i.z, out.x * push, lift, out.z * push);
    if (isPart(i) || i.kind === 'totem') this.flying.set(i.id, { from: at, still: 0 });
  }

  /** Locks, gates and boards. */
  private open(at: Spot): void {
    this.game.vaults.blast(at, OPENS);
  }

  /** What everybody needs must not end on a roof or in a crack. */
  private settle(dt: number): void {
    const { world, physics } = this.game;
    for (const [id, f] of this.flying) {
      const i = world.items[id];
      if (i.holder !== ON_GROUND || i.lost > 0) {
        this.flying.delete(id);
        continue;
      }
      const v = physics.itemVelocity(id);
      f.still = Math.hypot(v.x, v.y, v.z) < 0.5 ? f.still + dt : 0;
      if (f.still < 0.6) continue;
      this.flying.delete(id);
      if (!reachable(i)) this.game.putNear(i, f.from);
    }
  }
}

/** Where the fuse ends on the model (powderkeg in tools/things/goods.ts). */
export const TIP = [0.21, 0.63, -0.04] as const;
/** And where that is now, however it lies. */
export function fuseEnd({ x, y, z, q: [a, b, c, w] }: Spot & { q: Quat }): Spot {
  const [i, j, k] = TIP;
  const [u, v, n] = [2 * (b * k - c * j), 2 * (c * i - a * k), 2 * (a * j - b * i)];
  return { x: x + i + w * u + b * n - c * v, y: y + j + w * v + c * u - a * n, z: z + k + w * n + a * v - b * u };
}

/** Can somebody stand beside it? */
export function reachable(o: Spot): boolean {
  if (o.y > landHeight(o.x, o.z) + 2.3) return false;
  return [0, 1, 2, 3, 4, 5, 6, 7, 8].some((n) => {
    const [x, z] = n ? [o.x + Math.sin(n * 0.785) * 1.3, o.z + Math.cos(n * 0.785) * 1.3] : [o.x, o.z];
    return !isBlocked(x, z) && Math.abs(landHeight(x, z) - o.y) < 2.3;
  });
}

/** How far a hand on the fuse has got. */
export const shareOf = (held: number) => clamp(held / SPARK, 0, 1);
