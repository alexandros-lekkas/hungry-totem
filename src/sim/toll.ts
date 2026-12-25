/**
 * Work on something stuck adds up. Whoever hits a chain, pulls at a propeller or tries a riddle makes noise that carries a little way (noise.ts).
 * After twenty seconds of it, or once the thing gives way, it groans so that half the island knows: a sound and rust-red dust over the trees.
 * Everybody gets the same sign, so whoever works knows that they gave themselves away, and whoever makes noise on purpose can draw him off.
 * It says where, never who. Pure logic, on the host, without dice.
 */
import type { SoundName, World } from './game';
import { dist, type Vec2 } from './island';

/** Seconds of work until it groans. One pull or turn at a puzzle (knots.ts) counts as so much: there are few of them, and each is heavy. */
export const LONG = 20;
/** Seconds from one groan to the next, and until the same thing groans again. */
export const APART = 15;
export const AGAIN = 60;
/** Work that is left alone for so long starts anew. */
const LEFT = 30;
/** One blow or turn stands for no more than this many seconds. */
const EACH = 3;
/** Noises this near to each other are the same work. */
const SAME = 12;
const WORK = new Set<SoundName>(['clang', 'pull', 'drum', 'chime', 'bell', 'tug', 'latch', 'newslide']);
const GIVES = new Set<SoundName>(['unlock', 'gate']);

interface Work extends Vec2 { done: number; at: number; told: number }

export class Toll {
  private works: Work[] = [];
  private last = -99;

  /** Something was heard there. Where it groans, if it does now. */
  heard(w: World, name: SoundName, e: Vec2, effort = 0): Vec2 | undefined {
    const gives = GIVES.has(name);
    if (!gives && !effort && !WORK.has(name)) return undefined;
    if (w.phase !== 'play' || w.lesson || w.duel || w.killerWait > 0 || w.sailing > 0) return undefined;
    let one = this.works.find((o) => dist(o, e) < SAME);
    if (!one) this.works.push((one = { x: e.x, z: e.z, done: 0, at: w.time, told: -99 }));
    const gap = w.time - one.at;
    one.done = gap > LEFT ? effort : one.done + Math.max(effort, Math.min(EACH, gap));
    one.at = w.time;
    // What opens at a touch was no work.
    if (one.done < (gives ? 3 : LONG) || w.time - one.told < AGAIN || w.time - this.last < APART) return undefined;
    one.done = 0;
    one.told = this.last = w.time;
    return { x: e.x, z: e.z };
  }
}
