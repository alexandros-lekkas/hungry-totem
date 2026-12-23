/**
 * What is special about playing the killer: he wakes by the fire, listens, and pays for a blow that misses.
 * Pure logic. game.ts asks here; render/hunter.ts draws what he hears.
 */
import { IN_BOAT, KILLER_WAIT, isPart, type Player, type World } from './game';
import { dist } from './island';
import { Pose } from './move';

/** A miss: this much longer until the next blow, and heavy feet meanwhile. */
export const MISS = 0.6;
/** After a hit he stops to enjoy it, and they get a head start. */
const RELISH = 1.1;
/** Knocked over, he lies there at least this long. Jumping gets him up sooner by this much a time. */
const FLOORED = 1;
const SCRAMBLE = 0.2;

/** Up, but not yet himself. A longer wait than usual still holds him (tests, the first night). */
export const waking = (w: World) => w.phase === 'play' && w.killerWait > 0 && w.killerWait <= KILLER_WAIT;
/** The computer sits out its wait. A person never has dead keys. */
export const bound = (w: World, p: { role: string; bot?: boolean }) => p.role === 'killer' && w.killerWait > 0 && (!!p.bot || w.killerWait > KILLER_WAIT);
/** Until he is awake his feet are free, his hands are not: no blow, trick, grip or search in the others' head start. */
export const unarmed = (w: World, p: { role: string; under?: number }) => p.role === 'killer' && (w.killerWait > 0 || (p.under ?? 0) > 0);
/** How much of the boat is mended, 0 to 1. The nearer they are to leaving, the worse he gets. */
export const anger = (w: World) => {
  const parts = w.items.filter(isPart);
  return Math.min(1, (parts.filter((i) => i.holder === IN_BOAT).length / Math.max(1, parts.length)) * 0.75 + (w.bloodMoon ? 0.25 : 0));
};


const LUNGE = 1.5;
/** Somebody in front of him whom a blow would only just miss. */
const ahead = (w: World, p: Player) => w.players.some((q) => {
  const d = dist(p, q);
  return q !== p && q.status === 'up' && q.hiding < 0 && d > 1.6 && d < 4.2 && Math.sin(p.aim) * (q.x - p.x) + Math.cos(p.aim) * (q.z - p.z) > 0.7 * d;
});
export class Prowl {
  private slow = 0;
  private floored = 0;

  step(w: World, p: Player, dt: number): void {
    this.slow = Math.max(0, this.slow - dt);
    this.floored = p.limp > 0 ? this.floored + dt : 0;
    p.load = this.pace(w, p);
  }

  /** His speed against what is usual. */
  private pace(w: World, p: Player): number {
    if (waking(w) && !p.bot) return 0.3 + 0.4 * (1 - w.killerWait / KILLER_WAIT);
    if (this.slow > 0) return 0.55;
    if (p.bot) return 1;
    // A person's blow carries him forward, and late in the match he keeps up with whoever runs.
    // With somebody just out of reach before him he lunges further.
    return (p.windup > 0 && p.speed > 3 ? (ahead(w, p) ? LUNGE : 1.25) : 1) + 0.05 * anger(w);
  }

  landed(p: Player): void {
    if (!p.bot) this.slow = RELISH;
  }

  missed(p: Player): void {
    this.slow = MISS;
    p.cooldown += MISS;
  }

  scramble(p: Player): void {
    p.limp = Math.min(p.limp, Math.max(p.limp - SCRAMBLE, FLOORED - this.floored, 0.06));
  }
}

/** How far off he hears each of them when he stands still. Whoever stays quiet, low or hidden is only heard close by. */
export function carries(w: World, q: Player): number {
  if (q.role === 'killer' || q.status !== 'up') return 0;
  const far = q.hiding >= 0 ? 7 : q.pose === Pose.low || q.speed < 0.5 ? 12 : q.pose === Pose.swim ? 24 : q.speed > 4.6 ? 44 : 28;
  return far * (1 + 0.35 * anger(w));
}
export const hears = (w: World, k: Player, q: Player) => dist(k, q) < carries(w, q);
