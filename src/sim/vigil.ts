/**
 * The totem wants a hunt. Here: when it has had enough of a killer who only waits by the boat, and where he comes up.
 * bored.ts is how that goes. Pure logic. It never asks whose side anybody is on: he would learn who the traitor is.
 */
import { lookOut, spotFor } from './arrive';
import type { Player, World } from './game';
import { BOAT, clamp, clearLine, dist } from './island';
import { cos, sin } from './exact';
import { hears } from './prowl';

/** Waiting counts in full this close to the boat, and not at all from there on. */
const CLOSE = 40;
const CLEAR = 65;
/** Seconds of waiting until he is taken, seconds to forget them all, and how many before the end he is warned. */
const PATIENCE = 25;
/** Faster than a walk he is on his way somewhere: that counts half. */
const HASTE = 5.6;
const FORGETS = 50;
export const WARNING = 8;
/** What is left of it when he has just been taken: the next time comes sooner. */
const REMEMBERS = 0.4;
/** A blow keeps it quiet this long. */
const FED = 8;
/** With somebody near it waits, but only for this long without a blow. Alone, that comes back at half the speed. */
const SPORT = 40;
/** A chase is what the totem wants to see: no grumbling and no ground. After this long without a blow it doubts it. */
const CHASE = 60;
/** Out of sight, or turned the wrong way, for this long: still the same chase. */
const LOST = 5;
/** Never in a chase with somebody this close, however long it has gone on. */
const BESIDE = 12;

export class Vigil {
  /** How much it has had of this, 0 to 1. */
  private full = 0;
  private sport = SPORT;
  private chase = CHASE;
  private seen = new Map<number, number>();
  private chased = -LOST;

  /** True: now. */
  step(w: World, k: Player, sinceHit: number, dt: number): boolean {
    if (w.killerWait > 0 || k.status !== 'up' || k.under > 0) return false;
    // Whoever he could not know about must not stop the grumbling, or it would tell him.
    const noticed = w.players.filter((p) => p !== k && p.status === 'up' && p.hiding < 0 && (hears(w, k, p) || (dist(p, k) < 35 && clearLine(k, p))));
    for (const p of noticed) this.seen.set(p.id, w.time);
    if (w.players.some((p) => p !== k && p.status === 'up' && w.time - (this.seen.get(p.id) ?? -LOST) < LOST && runs(k, p))) this.chased = w.time;
    const chasing = w.time - this.chased < LOST;
    const struck = sinceHit < 1;
    this.sport = struck ? SPORT : clamp(this.sport + (noticed.length ? -dt : dt / 2), 0, SPORT);
    this.chase = struck ? CHASE : clamp(this.chase + (chasing ? -dt : dt / 2), 0, CHASE);
    const hunting = sinceHit < FED || (chasing && this.chase > 0) || (noticed.length > 0 && this.sport > 0);
    const busy = k.windup > 0 || k.stun > 0 || k.limp > 0 || k.snared > 0 || k.grip >= 0;
    const near = clamp((CLEAR - dist(k, BOAT)) / (CLEAR - CLOSE), 0, 1);
    // After a hunt he gets the whole warning again.
    if (hunting) this.full = Math.min(this.full, 1 - WARNING / PATIENCE);
    else if (!busy) this.full = clamp(this.full + (near > 0 ? (near * dt * (k.speed > HASTE ? 0.5 : 1)) / PATIENCE : -dt / FORGETS), 0, 1);
    k.bored = hunting || near <= 0 ? 0 : clamp(1 - ((1 - this.full) * PATIENCE) / WARNING, 0, 1);
    if (this.full < 1 || hunting || busy || (chasing && noticed.some((p) => dist(p, k) < BESIDE))) return false;
    this.full = REMEMBERS;
    return true;
  }
}

/** He runs after them, or they run from him. From how they move, so it is the same for people and for the computer. */
function runs(k: Player, p: Player): boolean {
  const d = Math.max(0.5, dist(k, p));
  const [x, z] = [(p.x - k.x) / d, (p.z - k.z) / d];
  const along = (q: Player, fast: number) => { const v = Math.hypot(q.vx, q.vz); return v > fast && (q.vx * x + q.vz * z) / v > 0.5; };
  // Round a house or a rock neither runs straight at the other.
  const both = d < 20 && Math.hypot(k.vx, k.vz) > 2.5 && Math.hypot(p.vx, p.vz) > 2.5;
  return both || (d < 35 && along(k, 2.5)) || (d < 25 && along(p, 3));
}

/** Near somebody who is far from the boat: in earshot, in nobody's sight and beside nobody who is down. */
export function comeUp(w: World, k: Player, rng: () => number): { x: number; y: number; z: number; yaw: number } | undefined {
  const others = w.players.filter((p) => p !== k && (p.status === 'up' || p.status === 'down'));
  const away = (p: Player) => Math.min(90, dist(p, BOAT));
  const up = others.filter((p) => p.status === 'up');
  const furthest = Math.max(...up.map(away));
  const far = up.filter((p) => away(p) === furthest);
  const prey = far[Math.floor(rng() * far.length)];
  if (!prey) return undefined;
  let best: { x: number; y: number; z: number } | undefined;
  let least = Infinity;
  for (let i = 0; i < 60 && least >= 1; i++) {
    const a = rng() * Math.PI * 2;
    const r = 35 + rng() * 15;
    const s = spotFor({ x: prey.x + cos(a) * r, z: prey.z + sin(a) * r }, 3, rng);
    if (!s || dist(s, BOAT) < CLOSE + 20) continue;
    let bad = Math.max(0, Math.abs(dist(s, prey) - 42) - 8);
    for (const p of others) bad += Math.max(0, 33 - dist(p, s)) * 2 + (p.status === 'up' && dist(p, s) < 60 && clearLine(p, s) ? 4 : 0);
    if (bad < least) [least, best] = [bad, s];
  }
  return best && { ...best, yaw: lookOut(best, prey) };
}
