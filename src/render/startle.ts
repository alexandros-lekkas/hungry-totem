/**
 * When something big happens the whole body says so, and the lantern with it: a face is a few points wide from ten metres off.
 * Everybody close by does it, each a moment after the other. No drawing in here, so tests can run it.
 *
 * It goes by what anybody standing there can see or hear: the killer coming into plain sight, a bang, a friend who falls, a part
 * that goes into the boat or out of it. Nobody's role is asked, only the killer's, and he not while he is somebody else or hidden
 * (test/startle.test.ts). Whoever took the part asks like the rest.
 */
import { IN_BOAT, isPart, type GameEvent, type Player, type World } from '../sim/game';
import { HIMSELF } from '../sim/gimmick';
import { BOAT, clearLine } from '../sim/island';
import { Pose, angleBetween } from '../sim/move';

/** Only for the show: rubs what hurts, stiff with fright, hangs by one hand, a hand behind the neck, both hands up, dusts off the hands. */
export type Stance = 'rub' | 'stiff' | 'hang' | 'sorry' | 'up' | 'dust';
export type Jolt = 'jump' | 'no' | 'cheer' | 'who';
/** The greater one breaks in. Seconds each takes, and until the same one may come again. */
export const JOLTS: Record<Jolt, { rank: number; lasts: number; rest: number }> = {
  jump: { rank: 4, lasts: 0.95, rest: 5 },
  no: { rank: 3, lasts: 1.7, rest: 2 },
  who: { rank: 2, lasts: 1.9, rest: 6 },
  cheer: { rank: 1, lasts: 1.6, rest: 3 },
};
const ofJolt = (what: Jolt | Stance) => JOLTS[what as Jolt] as (typeof JOLTS)[Jolt] | undefined;
/** The killer comes into sight this close, after nothing of him for so many seconds. */
const [CLOSE, FRESH] = [12, 6];
const [FALL, BOATSIDE] = [14, 20];

/** Bangs and how far off people jump. */
const bangs: { x: number; z: number; far: number; at: number }[] = [];
export function banged(e: GameEvent): void {
  const far = e.type === 'blast' ? 24 : e.type === 'shot' ? 12 : e.type === 'sound' && e.name === 'boo' ? 6 : e.type === 'sound' && e.name === 'cymbals' ? 7 : 0;
  if (!far) return;
  const { x, z } = e as { x: number; z: number };
  bangs.push({ x, z, far, at: performance.now() });
  if (bangs.length > 6) bangs.shift();
}

/** Free to be startled: on their feet, with nothing else going on that takes the whole body. */
const free = (p: Player) => p.status === 'up' && p.limp <= 0 && !(p.stun > 0.2) && !(p.snared > 0) && p.heldBy < 0 && !(p.hold > 0) && p.grip < 0 && !p.emote && !(p.hiding >= 0) && (p.pose === Pose.stand || p.pose === Pose.low);

export class Startle {
  now?: Jolt | Stance;
  /** Seconds since it began, and how much of it shows. */
  t = 0;
  much = 0;
  private screamed = false;
  private next?: { what: Jolt; wait: number };
  private last: Partial<Record<Jolt, number>> = {};
  private clock = 0;
  /** How many parts were in the boat a picture ago, and who lay on the ground, a bit for each. */
  private fitted = -1;
  private lying = 0;
  private unseen = FRESH;
  private asked = 0;
  private clear = false;
  private heard = performance.now();

  /** On a stage: now. */
  play(what: Jolt | Stance, hold = false): void { this.now = what; this.t = 0; this.hold = hold; }
  /** It goes on until something else begins. */
  hold = false;

  /** Every picture. Says what begins right now. `screams`: a replay has them scream now. */
  update(p: Player, world: World | undefined, dt: number, screams = false): Jolt | undefined {
    this.clock += dt;
    if (screams && !this.screamed) this.play('jump');
    this.screamed = screams;
    this.t += dt;
    if (this.now && !this.hold && this.t > (ofJolt(this.now)?.lasts ?? 0)) this.now = undefined;
    const what = world?.phase === 'play' && p.role !== 'killer' ? this.happened(p, world, dt) : undefined;
    if (!world || world.phase !== 'play') [this.fitted, this.next] = [-1, undefined];
    const can = free(p);
    this.much += ((this.now && can ? 1 : 0) - this.much) * (1 - Math.exp(-(can ? 30 : 18) * dt));
    if (!can) {
      this.next = undefined;
      return undefined;
    }
    if (what && this.may(what)) this.next = { what, wait: what === 'jump' ? 0.05 * (p.id % 3) : 0.1 + 0.11 * ((p.id * 3) % 4) };
    if (!this.next || (this.next.wait -= dt) > 0) return undefined;
    this.now = this.next.what;
    this.hold = false;
    this.next = undefined;
    this.t = 0;
    this.last[this.now] = this.clock;
    return this.now;
  }

  private may(what: Jolt): boolean {
    const rank = (j?: Jolt | Stance) => (j && ofJolt(j)?.rank) || 0;
    return this.clock - (this.last[what] ?? -99) >= JOLTS[what].rest && rank(what) > Math.max(rank(this.next?.what), rank(this.now));
  }

  private happened(p: Player, world: World, dt: number): Jolt | undefined {
    const far = (q: { x: number; z: number }) => Math.hypot(q.x - p.x, q.z - p.z);
    const [had, lay] = [this.fitted, this.lying];
    let fitted = 0;
    for (const i of world.items) if (i.holder === IN_BOAT && isPart(i)) fitted++;
    let lying = 0;
    let what: Jolt | undefined;
    for (const q of world.players) {
      if (q.status !== 'down') continue;
      lying |= 1 << q.id;
      if (had >= 0 && !(lay & (1 << q.id)) && q.id !== p.id && far(q) < FALL && clearLine(p, q)) what = 'no';
    }
    this.fitted = fitted;
    this.lying = lying;
    if (had >= 0 && !what && fitted !== had && far(BOAT) < BOATSIDE) what = fitted > had ? 'cheer' : 'who';

    const k = world.players.find((q) => q.role === 'killer');
    const near = !!k && k.status === 'up' && world.killerWait <= 0 && (k.guise ?? HIMSELF) === HIMSELF && Math.abs(k.y - p.y) < 4 && far(k) < CLOSE + 4;
    this.asked -= dt;
    if (!near) this.clear = false;
    else if (this.asked <= 0) {
      this.asked = 0.15;
      this.clear = clearLine(p, k!);
    }
    // Whoever has him behind them does not know yet, and nobody learns it from them.
    const seen = this.clear && Math.abs(angleBetween(p.aim, Math.atan2(k!.x - p.x, k!.z - p.z))) < 1.5;
    if (seen && this.unseen >= FRESH && far(k!) < CLOSE) what = 'jump';
    this.unseen = seen ? 0 : this.unseen + dt;

    for (const b of bangs) if (b.at > this.heard) {
      const d = far(b);
      if (d < b.far && d > 1.2) what = 'jump';
    }
    this.heard = performance.now();
    return what;
  }
}
