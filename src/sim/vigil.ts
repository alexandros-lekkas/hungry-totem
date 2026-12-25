/**
 * The totem wants a hunt. Here: when it has had enough of a killer who only waits by the boat or by the last part, and where he comes up.
 * bored.ts is how that goes. Pure logic. It never asks whose side anybody is on: he would learn who the traitor is.
 */
import { lookOut, spotFor } from './arrive';
import { IN_BOAT, ON_GROUND, isPart, type Player, type World } from './game';
import { BOAT, PLACES, clamp, clearLine, dist, type Vec2 } from './island';
import { cos, sin } from './exact';
import { DUEL_VIGIL, awayFrom, findPart, PART_NEAR } from './duel';
import { absent, hears } from './prowl';

/** Time by the boat costs in full this close to it, and nothing from there on. */
const CLOSE = 40;
const CLEAR = 65;
/** Seconds by the boat that he has to spend. A hunt that ends at the dock is well inside it. */
const PURSE = 30;
/** Then the sign lights, and so long after it the ground opens: real seconds, the same every time, or it means nothing. */
const WARNING = 15;
/** If he still hunts so long after that, the sign goes out: he does what the totem wants. After the hunt it is there again for these seconds. */
const PATIENT = 3;
const AGAIN = 5;
/** Walking away puts the sign out here already, so he sees that this is what helps. */
const ENOUGH = 50;
/** What a second away from it brings back: with somebody to hunt, and without. And what a heart brings that he takes out there. */
const HUNTS = 1;
const STROLLS = 0.3;
const BLOOD = 10;
/** When they come here in the middle of a chase, it costs only this much of the time, for so many seconds. */
const FREE = 0.25;
/** In a duel: where he was just told they are, in metres and seconds. Going about there is a hunt, so it costs him nothing. */
const THERE = 25;
const TOLD = 16;
/** Only who stands still hears breathing: so many seconds of that are free as well, for each time he is told. */
const LISTENS = 5;
/** But not right beside the part or the boat: there it is waiting. */
const BESIDE = 12;
const TRAIL = 15;
/** Once the boat is whole everybody must go there, and so may he, for this much of the time. */
const LAST = 0.3;
/** So much he has again when it has taken him: every time the same, so that he can learn it. */
const LEFT = 5;
const USUAL = { purse: PURSE, warning: WARNING, left: LEFT };
/** After the warning the ground still waits for the end of a blow, and for as long as he hunts or holds somebody. */
const AFTER = 1.2;
/** Out of sight, or turned the wrong way, for this long: still the same chase. */
const LOST = 5;
/** But the ground waits only this much longer than the running: a few steps after somebody now and then are no hunt. */
const BREATH = 1.5;

/** Where everybody has to come, so that he need only wait: how near costs in full, from where on nothing, and where the sign goes out. */
interface Post { at: Vec2; close: number; clear: number; enough: number; kind: string }
const BY_BOAT = (): Post => ({ at: BOAT, close: CLOSE, clear: CLEAR, enough: ENOUGH, kind: 'boat' });
/**
 * The boat. And the last part, while it lies somewhere under the red moon: from then on his map shows it as well (hud-map.ts), so
 * the sign tells him nothing. Closer than at the boat, for it may lie on anybody's way.
 */
export function postOf(w: Pick<World, 'items' | 'bloodMoon' | 'duel'>, k: Vec2): Post {
  const boat = BY_BOAT();
  if (w.duel) {
    // There it is the only one, from the beginning. Whether he knows of it `Vigil` asks first; the sign that hangs says he does.
    const one = w.items.find(isPart);
    return one?.holder === ON_GROUND && dist(k, one) * PART_NEAR < dist(k, BOAT)
      ? { at: one, close: CLOSE / PART_NEAR, clear: CLEAR / PART_NEAR, enough: ENOUGH / PART_NEAR, kind: one.kind } : boat;
  }
  const loose = w.bloodMoon ? w.items.filter((i) => isPart(i) && i.holder !== IN_BOAT) : [];
  const [part] = loose;
  if (loose.length !== 1 || part.holder !== ON_GROUND || part.lost > 0 || dist(k, BOAT) < CLEAR) return boat;
  return { at: part, close: 18, clear: 34, enough: 24, kind: part.kind };
}

export class Vigil {
  /** Seconds he may still spend by the boat. Nothing he does here brings any back. */
  private left = PURSE;
  private warned = 0;
  private hunts = false;
  private trail = 0;
  private struck = 0;
  private seen = new Map<number, number>();
  private chased = -LOST;
  /** In a duel: where he knows the part to lie. */
  found: Vec2 | undefined = undefined;
  /** In a duel: where and when he was last told that they are, by a hint or by a cough. */
  private clue: { x: number; z: number; at: number } | undefined = undefined;
  private listens = 0;

  told({ x, z }: Vec2, at: number): void {
    this.clue = { x, z, at };
    this.listens = LISTENS;
  }

  /** True: now. */
  step(w: World, k: Player, sinceHit: number, dt: number): boolean {
    if (w.killerWait > 0 || k.status !== 'up' || k.under > 0) return false;
    const { purse, warning, left } = w.duel ? DUEL_VIGIL : USUAL;
    if (w.duel) this.left = Math.min(this.left, purse);
    // The last stand, with the engine running, is everybody's. In a duel nobody could draw him away, so there only once the boat casts off.
    if ((!w.duel && w.engine > 0) || w.sailing > 0) { k.bored = 0; return false; }
    // Only whom he could know about: it must not tell him that somebody is near.
    const noticed = w.players.filter((p) => p !== k && p.status === 'up' && p.hiding < 0 && !absent(w, p) && (hears(w, k, p) || (dist(p, k) < 35 && clearLine(k, p))));
    for (const p of noticed) this.seen.set(p.id, w.time);
    if (w.players.some((p) => p !== k && p.status === 'up' && w.time - (this.seen.get(p.id) ?? -LOST) < LOST && runs(k, p))) this.chased = w.time;
    const chasing = w.time - this.chased < LOST;
    // The clock is also turned back to 20 when nothing happens for long (game.ts): that is no blow.
    const blow = sinceHit < 1 && sinceHit < this.struck;
    this.struck = sinceHit;
    if (w.duel) this.found = findPart(w, k, this.found);
    const post = w.duel && !this.found ? BY_BOAT() : postOf(w, k);
    const far = dist(k, post.at);
    const near = clamp((post.clear - far) / (post.clear - post.close), 0, 1);
    if (near <= 0) {
      // First what the warning took, then the rest. Out for a moment and back again, the sign goes on where it was.
      const back = (noticed.length ? HUNTS : STROLLS) * dt + (blow ? BLOOD : 0) - this.warned;
      this.warned = Math.max(0, -back);
      this.left = Math.min(purse, this.left + Math.max(0, back));
      this.trail = chasing ? TRAIL : 0;
      k.bored = 0;
      return false;
    }
    // Somebody hides here and he looks for them where he is pointed: he would be sent off for what the totem itself told him to do.
    const stands = Math.hypot(k.vx, k.vz) <= 1;
    if (this.clue && w.time - this.clue.at < TOLD && dist(k, this.clue) < THERE && (!stands || (this.listens > 0 && far > BESIDE))) {
      if (stands) this.listens -= dt;
      this.warned = Math.min(this.warned, warning - AGAIN);
      k.bored = 0;
      return false;
    }
    this.trail = chasing ? Math.max(0, this.trail - dt) : 0;
    this.left = Math.max(0, this.left - near * dt * (this.trail > 0 ? FREE : whole(w) ? LAST : 1));
    if (this.left > 0 || far > post.enough) { k.bored = 0; return false; }
    const hunting = w.time - this.chased < BREATH || k.grip >= 0;
    if (hunting && this.warned > warning + PATIENT) [this.hunts, this.warned] = [true, warning - AGAIN];
    this.hunts &&= hunting;
    if (this.hunts) { k.bored = 0; return false; }
    this.warned += dt;
    k.bored = clamp(this.warned / warning, 0.05, 1);
    if (this.warned < warning || hunting || k.windup > 0 || k.stun > 0 || k.limp > 0 || k.snared > 0 || sinceHit < AFTER) return false;
    this.warned = 0;
    this.left = left;
    return true;
  }
}

const whole = (w: World) => w.items.every((i) => !isPart(i) || i.holder === IN_BOAT);

/** He runs after them, or they run from him. From how they move, so it is the same for people and for the computer. */
function runs(k: Player, p: Player): boolean {
  const d = Math.max(0.5, dist(k, p));
  const [x, z] = [(p.x - k.x) / d, (p.z - k.z) / d];
  const along = (q: Player, fast: number) => { const v = Math.hypot(q.vx, q.vz); return v > fast && (q.vx * x + q.vz * z) / v > 0.5; };
  // Round a house or a rock neither runs straight at the other.
  const both = d < 20 && Math.hypot(k.vx, k.vz) > 2.5 && Math.hypot(p.vx, p.vz) > 2.5;
  return both || (d < 35 && along(k, 2.5)) || (d < 25 && along(p, 3));
}

/**
 * Near somebody who is far from the boat, or from the part he sat by: in earshot, in nobody's sight and beside nobody who is down. Whoever hides is not given away.
 * With nobody out there it is some place at the other end of the island, and they have the boat to themselves for a while.
 */
export function comeUp(w: World, k: Player, rng: () => number, found?: Vec2): { x: number; y: number; z: number; yaw: number } | undefined {
  const others = w.players.filter((p) => p !== k && (p.status === 'up' || p.status === 'down'));
  const { at: post, clear } = postOf(w, k);
  const away = (p: Player) => Math.min(90, dist(p, post));
  // In a duel he comes up far from everything there is to wait by.
  const out = w.duel ? [] : others.filter((p) => p.status === 'up' && p.hiding < 0 && away(p) > clear);
  const furthest = Math.max(...out.map(away));
  const far = out.length ? out.filter((p) => away(p) === furthest) : [...PLACES].sort((a, b) => (w.duel ? awayFrom(b, found) - awayFrom(a, found) : dist(b, post) - dist(a, post))).slice(0, 3);
  const goal = far[Math.floor(rng() * far.length)];
  let best: { x: number; y: number; z: number } | undefined;
  let least = Infinity;
  for (let i = 0; i < 60 && least >= 1; i++) {
    const a = rng() * Math.PI * 2;
    const r = 35 + rng() * 15;
    const s = spotFor({ x: goal.x + cos(a) * r, z: goal.z + sin(a) * r }, 3, rng);
    if (!s || dist(s, BOAT) < CLEAR + 5 || dist(s, post) < clear + 5) continue;
    let bad = Math.max(0, Math.abs(dist(s, goal) - 42) - 8);
    for (const p of others) bad += Math.max(0, 33 - dist(p, s)) * 2 + (p.status === 'up' && dist(p, s) < 60 && clearLine(p, s) ? 4 : 0);
    if (bad < least) [least, best] = [bad, s];
  }
  return best && { ...best, yaw: lookOut(best, goal) };
}
