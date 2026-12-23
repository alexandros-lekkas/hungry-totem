/**
 * When only one part is missing, the moths round a carried lantern know something: now and then they fly off the way it lies.
 * Roughly at first, better the longer nobody finds it, never how far. Only a lantern that is lit draws them, and the killer sees that light too.
 * Works from what everybody is sent, so every browser can keep its own and nothing more is sent.
 */
import { IN_BOAT, ON_GROUND, isPart, type Item, type Player, type World } from './game';
import { dist } from './island';

/** Seconds from one flight to the next, and how long one takes. */
const EVERY = 14;
export const FLIGHT = 4;
/** Seconds the part has to be missing before they begin, and until they know it as well as they ever will. */
const FIRST = 12;
const SURE = 120;
/** How far off they may be, in radians, at first and at last. */
const WILD = 0.9;
const TRUE = 0.22;
/** This close they say nothing: now it is up to your eyes. */
const HERE = 14;

export interface Flight {
  /** The way they go, as `aim`. */
  way: number;
  /** Seconds since they left. */
  t: number;
  /** Which flight of the match this is. */
  n: number;
}

/** Scatter that is the same everywhere. */
const bits = (a: number, b: number) => {
  let h = Math.imul(a + 0x51ed, 0x9e3779b1) ^ Math.imul(b + 77, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35);
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32;
};

export class Moths {
  private since = -1;
  private part?: Item;

  /** A few times a second is enough. */
  step(world: World): void {
    const left = world.items.filter((i) => isPart(i) && i.holder !== IN_BOAT);
    const part = left.length === 1 && !world.lesson && !world.bloodMoon && world.phase === 'play' ? left[0] : undefined;
    if (!part || part.holder !== ON_GROUND || part.lost > 0) this.since = -1;
    else if (this.since < 0 || this.since > world.time) this.since = world.time;
    this.part = part;
  }

  /** What the moths at somebody's lantern do right now. */
  at(world: World, p: Player): Flight | undefined {
    const { part, since } = this;
    if (!part || since < 0 || !p.lantern || p.role === 'killer' || p.status !== 'up' || p.hiding >= 0 || p.carry >= 0 || dist(p, part) < HERE) return undefined;
    const n = Math.floor(world.time / EVERY);
    const t = world.time - n * EVERY;
    const missing = n * EVERY - since;
    if (t > FLIGHT || missing < FIRST) return undefined;
    const off = WILD + (TRUE - WILD) * Math.min(1, missing / SURE);
    return { way: Math.atan2(part.x - p.x, part.z - p.z) + (bits(n, p.id) * 2 - 1) * off, t, n };
  }
}
