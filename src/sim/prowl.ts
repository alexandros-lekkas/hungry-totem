/**
 * What is special about playing the killer: he wakes by the fire, listens, and pays for a blow that misses.
 * Pure logic. game.ts asks here; render/hunter.ts draws what he hears.
 */
import { IN_BOAT, KILLER_WAIT, REVEAL_TIME, TICK, isPart, type Player, type World } from './game';
import { pestered } from './hive';
import { HIMSELF, masked, posing } from './gimmick';
import { cos, sin } from './exact';
import { clearLine, dist } from './island';
import { Pose, canTouch } from './move';
import { carries } from './noise';
import { barred } from './vaults';
import { made } from './twists/chaos';

/** A miss: this much longer until the next blow, and heavy feet meanwhile. */
export const MISS = 0.6;
/** From one key that strikes to the next. */
export const NEXT_BLOW = 1.1;
/** After a hit he stops to enjoy it, and they get a head start. */
const RELISH = 1.1;
/** His pace meanwhile, and what a blow on the run adds to it. */
const HEAVY_FEET = 0.55;
const LUNGE = 0.25;
/** Knocked over, he lies there at least this long. Jumping gets him up sooner by this much a time. */
const FLOORED = 1;
const SCRAMBLE = 0.2;

/** Up, but not yet himself. A longer wait than usual still holds him (tests, the first night). */
export const waking = (w: World) => w.phase === 'play' && w.killerWait > 0 && w.killerWait <= KILLER_WAIT;
/** The computer sits out its wait. A person never has dead keys. */
export const bound = (w: World, p: { role: string; bot?: boolean; emote?: number }) => made(w, p) || p.role === 'killer' && w.killerWait > 0 && (!!p.bot || w.killerWait > KILLER_WAIT);
/** Until he is awake his feet are free, his hands are not: no blow, trick, grip or search in the others' head start. */
export const unarmed = (w: World, p: { role: string; under?: number; emote?: number }) => made(w, p) || p.role === 'killer' && (w.killerWait > 0 || (p.under ?? 0) > 0);
/** So long after he wakes. */
const SPARED = 10;
/**
 * The match has begun without them, their island is not there yet: he neither sees nor touches them. Until their first picture, or until he
 * has been awake for a while. Every page can tell by itself.
 */
export const absent = (w: Pick<World, 'phase' | 'time' | 'lesson'>, p: Pick<Player, 'here' | 'bot' | 'role'>) =>
  !p.here && !p.bot && p.role !== 'killer' && w.phase === 'play' && !w.lesson && w.time < REVEAL_TIME + KILLER_WAIT + SPARED;
/** How much of the boat is mended, 0 to 1. The nearer they are to leaving, the worse he gets. */
export const anger = (w: World) => {
  const parts = w.items.filter(isPart);
  return Math.min(1, (parts.filter((i) => i.holder === IN_BOAT).length / Math.max(1, parts.length)) * 0.75 + (w.bloodMoon ? 0.25 : 0));
};


/** Somebody stands right before him, in plain sight: then no sign may hang there. Whoever hides does not count, or a sign that goes would tell. */
export const upon = (w: World, k: Player) => k.role === 'killer' && w.players.some((q) => {
  const d = dist(q, k);
  return q !== k && q.status === 'up' && q.hiding < 0 && !absent(w, q) && d < 5 && (q.speed > 1 || d < 3.2) && (q.x - k.x) * sin(k.aim) + (q.z - k.z) * cos(k.aim) > 0.6 * d && clearLine(k, q);
});
/** Seconds from the key to the blow. */
export const STRIKE = 0.3;
/** Whether a strike key would start a blow now, as in game.ts. A guest asks, to see his own without waiting for the host. */
export const mayStrike = (w: World, p: Player) => p.role === 'killer' && w.phase === 'play' && !unarmed(w, p) && !pestered(w, p) && p.status === 'up' && p.limp <= 0 && p.stun <= 0 && p.snared <= 0
  && p.hiding < 0 && p.carry < 0 && p.grip < 0 && p.cooldown <= 0 && p.windup <= 0 && !masked(p) && !posing(p) && p.pose !== Pose.dive && p.pose !== Pose.slide;
/** The same for the Junkman lying there as a part: he bursts out first, and the blow follows by itself so many seconds later (game.ts). */
export const mayLeap = (w: World, p: Player) => posing(p) && mayStrike(w, { ...p, guise: HIMSELF });
export const LEAP = 0.2;
/** Metres from him to them that a blow carries, middle to middle: as far as the head of the weapon is drawn (test/blow.test.ts measures it). */
export const reachOf = (w: World) => (w.killerLook === 'fisherman' ? 2.75 : 3);
/** Metres from him to somebody behind him, middle to middle, at which their bodies are drawn through each other: 0.5 to 0.7 for the four of them. */
const INSIDE = 0.6;
/** Whom his blow lands on if it lands now, the nearest. The drawing asks as well, so that it goes where it hits. `at`: where he sees them. */
export function struckBy(w: World, k: Player, at: (q: Player) => Pick<Player, 'x' | 'y' | 'z'> = (q) => q, far = reachOf(w)): Player | undefined {
  let best: Player | undefined;
  let least = far;
  for (const q of w.players) {
    if (q.role === 'killer' || q.status !== 'up' || q.hiding >= 0 || q.pose === Pose.fly || absent(w, q)) continue;
    const s = at(q);
    const d = dist(s, k);
    // At arm's length he cannot miss, unless you are behind him. Whoever his own body is standing in is hit wherever he looks.
    const facing = sin(k.aim) * (s.x - k.x) + cos(k.aim) * (s.z - k.z);
    if (d < least && Math.abs(s.y - k.y) < 2 && (d < INSIDE || facing > (d < 1.7 ? -0.2 : 0.2) * d) && (q.pose === Pose.barrel || canTouch(k, s)) && !barred(w, k, s)) [least, best] = [d, q];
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
    if (this.slow > 0) return HEAVY_FEET;
    if (p.bot) return 1;
    // A person's blow carries him forward, and late in the match he keeps up with whoever runs.
    return (p.windup > 0 && p.speed > 3 ? 1 + LUNGE : 1) + (masked(p) ? 0 : 0.05 * anger(w));
  }

  landed(p: Player): void {
    if (!p.bot) this.slow = RELISH;
  }

  missed(p: Player): void {
    this.slow = MISS;
    p.cooldown += MISS;
  }

  /** `more`: something holds him down for so much longer. */
  scramble(p: Player, more = 0): void {
    p.limp = Math.min(p.limp, Math.max(p.limp - SCRAMBLE, FLOORED + more - this.floored, 0.06));
  }
}

/**
 * What his own blow does to his pace, for a guest who plays him. The host's word of it comes a round trip late, and until then his own
 * screen would run on as before and be pulled back. It starts again from each word of the host, and only ever touches `load`.
 * Everything is counted in keys, one a tick: seconds are rounded on their way here.
 */
export class Stride {
  /** The keys at which the blow falls, after which he may strike again, from which his feet are light again, and which last asked for a blow. */
  private falls = 0;
  private ready = 0;
  private until = 0;
  private asked = -99;
  private usual = 1;
  private on = false;

  /** The host's word on how he was after the key `at`. */
  told(p: Player, at: number): void {
    const { load = 1, windup, cooldown } = p;
    const slow = Math.abs(load - HEAVY_FEET) < 0.001;
    const rest = NEXT_BLOW - STRIKE;
    // One tick before it falls there is so little left that it arrives as nothing. With a stun it is the hook, which has no weight.
    const due = p.stun <= 0 && (windup > 0 || (windup === 0 && !slow && Math.abs(cooldown - rest) < 0.006));
    this.falls = due ? at + Math.round(windup / TICK) + 1 : 0;
    this.ready = at + Math.round(cooldown / TICK);
    // A blow leaves this much of the wait, and a miss adds to it: so it tells which of the two it was, and how long ago.
    if (!slow) this.until = 0;
    else if (!due && cooldown > 0) this.until = at + (cooldown > rest + 0.01 ? Math.round((cooldown - rest) / TICK) : Math.round((cooldown - rest + RELISH) / TICK) - 1);
    this.on = due || this.until > 0;
    if (!slow && !due) this.usual = load;
  }

  /** One key further, after `movePlayer`, in the order of game.ts. */
  step(w: Pick<World, 'phase' | 'killerWait'>, p: Player, act: boolean, at: number): void {
    if (p.role !== 'killer' || p.bot) return;
    if (act) this.asked = at;
    // Pressed a moment too early, it comes as soon as it can.
    if (at >= this.asked && at - this.asked < 9 && at > this.ready && mayStrike(w as World, { ...p, cooldown: 0, windup: 0 })) {
      this.falls = at + Math.round(STRIKE / TICK);
      this.ready = at + Math.round(NEXT_BLOW / TICK) - 1;
    }
    // Hit or missed, his feet are heavy at least this long. The host says which before it is over.
    if (at === this.falls) this.until = at + Math.round(MISS / TICK) - 1;
    const was = this.on;
    this.on = at < this.falls || at < this.until;
    if (this.on) p.load = at < this.until ? HEAVY_FEET : this.usual + (p.speed > 3 ? LUNGE : 0);
    else if (was) p.load = this.usual;
  }
}

export { carries };
export const hears = (w: World, k: Player, q: Player) => dist(k, q) < carries(w, q);
