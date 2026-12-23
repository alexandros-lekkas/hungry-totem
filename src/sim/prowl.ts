/**
 * What is special about playing the killer: he wakes by the fire, listens, and pays for a blow that misses.
 * Pure logic. game.ts asks here; render/hunter.ts draws what he hears.
 */
import { IN_BOAT, KILLER_WAIT, isPart, type Player, type World } from './game';
import { masked } from './gimmick';
import { cos, sin } from './exact';
import { dist } from './island';
import { Pose, canTouch, runs } from './move';
import { barred } from './vaults';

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


/** Seconds from the key to the blow. */
export const STRIKE = 0.3;
/** Whether a strike key would start a blow now, as in game.ts. A guest asks, to see his own without waiting for the host. */
export const mayStrike = (w: World, p: Player) => p.role === 'killer' && w.phase === 'play' && !unarmed(w, p) && p.status === 'up' && p.limp <= 0 && p.stun <= 0 && p.snared <= 0
  && p.hiding < 0 && p.carry < 0 && p.grip < 0 && p.cooldown <= 0 && p.windup <= 0 && !masked(p) && p.pose !== Pose.dive && p.pose !== Pose.slide;
/** Metres from him to them that a blow carries, middle to middle: as far as the head of the weapon is drawn (test/blow.test.ts measures it). */
export const reachOf = (w: World) => (w.killerLook === 'fisherman' ? 2.75 : 3);
/** Whom his blow lands on if it lands now, the nearest. The drawing asks as well, so that it goes where it hits. `at`: where he sees them. */
export function struckBy(w: World, k: Player, at: (q: Player) => Pick<Player, 'x' | 'y' | 'z'> = (q) => q, far = reachOf(w)): Player | undefined {
  let best: Player | undefined;
  let least = far;
  for (const q of w.players) {
    if (q.role === 'killer' || q.status !== 'up' || q.hiding >= 0) continue;
    const s = at(q);
    const d = dist(s, k);
    // At arm's length he cannot miss, unless you are behind him.
    const facing = sin(k.aim) * (s.x - k.x) + cos(k.aim) * (s.z - k.z);
    if (d < least && Math.abs(s.y - k.y) < 2 && facing > (d < 1.7 ? -0.2 : 0.2) * d && canTouch(k, s) && !barred(w, k, s)) [least, best] = [d, q];
  }
  return best;
}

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
    return (p.windup > 0 && p.speed > 3 ? 1.25 : 1) + (masked(p) ? 0 : 0.05 * anger(w));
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
  const far = q.hiding >= 0 ? 7 : q.pose === Pose.low || q.speed < 0.5 ? 12 : q.pose === Pose.swim ? 24 : runs(q) ? 44 : 28;
  return far * (1 + 0.35 * anger(w));
}
export const hears = (w: World, k: Player, q: Player) => dist(k, q) < carries(w, q);
