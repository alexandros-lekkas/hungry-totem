/**
 * Where the Junkman might lie down: one place at a time, by a road or beside a landmark, where some of the crew are likely to come past. No screen
 * shows it: a person's button calls him (`Call`), and computer killers go by it. It stays where it is while he walks there, and it is only roughly on their way,
 * so that it never tells where somebody is.
 */
import { ON_GROUND, isPart, type Player, type World } from './game';
import { posing, watched } from './gimmick';
import { BOAT, CAMP, PLACES, ROADS, TRAILS, clearLine, dist, landHeight, type Vec2 } from './island';
import { open } from './path';
import { absent, unarmed } from './prowl';

/** So far off it may be, so far from every real part, and so far from their way. */
const [NEAR, FAR, APART, ASIDE] = [12, 42, 15, 14];
/** So long it stays if he does not go there. */
const STAYS = 40;

/** How far `p` lies from the way between the two, or nothing if it lies before or behind it. */
function beside(p: Vec2, a: Vec2, b: Vec2): number {
  const [x, z] = [b.x - a.x, b.z - a.z];
  const t = ((p.x - a.x) * x + (p.z - a.z) * z) / (x * x + z * z || 1);
  return t < 0.1 || t > 0.95 ? Infinity : Math.hypot(a.x + x * t - p.x, a.z + z * t - p.z);
}

export class Nook {
  at?: Vec2;
  private since = 0;
  private next = 0;
  private map = NaN;
  private all: Vec2[] = [];

  /** A few times a second is enough. `k` is the killer. */
  update(w: World, k: Player): Vec2 | undefined {
    if (w.killerLook !== 'junkman' || w.phase !== 'play' || w.lesson || k.status !== 'up' || w.killerWait > 0 || k.trick > 0 || posing(k) || k.carry >= 0) return (this.at = undefined);
    if (w.time < this.next) return this.at;
    this.next = w.time + 0.5;
    if (this.at && dist(this.at, k) < FAR + 14 && (w.time - this.since < STAYS || dist(this.at, k) < NEAR)) return this.at;
    this.at = this.pick(w, k);
    this.since = w.time;
    return this.at;
  }

  /** By the ways, every so many steps, and round the landmarks. */
  private places(w: World): Vec2[] {
    if (this.map === w.map) return this.all;
    this.map = w.map;
    this.all = [...ROADS, ...TRAILS].flatMap((line) => line.filter((_, i) => i % 5 === 2));
    for (const p of PLACES) for (let i = 0; i < 6; i++) this.all.push({ x: p.x + Math.sin(i * 1.05) * 7, z: p.z + Math.cos(i * 1.05) * 7 });
    return (this.all = this.all.filter((p) => open(p) && landHeight(p.x, p.z) > 0.3 && dist(p, CAMP) > 12 && dist(p, BOAT) > 12));
  }

  private pick(w: World, k: Player): Vec2 | undefined {
    const parts = w.items.filter((i) => isPart(i) && i.holder === ON_GROUND && i.lost <= 0);
    // Only who walks comes past anywhere. Whoever is hidden is not counted: nothing here may tell of them.
    const crew = w.players.filter((q) => q !== k && q.status === 'up' && q.hiding < 0 && q.speed > 0.6 && !absent(w, q));
    let best: Vec2 | undefined;
    let most = 0;
    for (const p of this.places(w)) {
      const far = dist(p, k);
      if (far < NEAR || far > FAR || parts.some((i) => dist(i, p) < APART)) continue;
      let much = 0;
      for (const q of crew) {
        const d = dist(q, p);
        if (d < 12 || d > 70) continue;
        // They carry it to the boat, or go for what still lies about.
        const goals: Vec2[] = q.carry >= 0 && isPart(w.items[q.carry]) ? [BOAT] : parts;
        for (const g of goals) if (beside(p, q, g) < ASIDE) much += 1 / goals.length;
        if (d < 24 && clearLine(q, p)) much -= 0.6;
      }
      much *= 1 - far / 90;
      if (much > most) [best, most] = [p, much];
    }
    return best;
  }
}

/** He saw nobody for so long: then his button calls for so long, and not again before so long after it began. */
export const [ALONE, CALLS, AGAIN] = [8, 2.5, 20];
/** Somebody is there to be seen by him: before him, in plain view, close by or with a light. Whoever hides is not. */
const sees = (w: World, k: Player): boolean => w.players.some((q) => q !== k && (q.status === 'up' || q.status === 'down') && q.hiding < 0 && !absent(w, q) && dist(q, k) < (q.lantern ? 45 : 20)
  && Math.sin(k.aim) * (q.x - k.x) + Math.cos(k.aim) * (q.z - k.z) > 0.5 * dist(q, k) && clearLine(k, q));

/**
 * When his own button calls him to lie down: there is a place for it, the key would work, nobody would see him fold up, and he has seen nobody for a
 * while. His screen alone. Whoever hides changes nothing here, neither by a call nor by one that does not come.
 */
export class Call {
  private map = NaN;
  private last = 0;
  private seen = 0;
  private from = -AGAIN;
  private on = false;

  /** Each picture. `at`: where the place is, if there is one (`Nook`). */
  update(w: World, k: Player, at: Vec2 | undefined): boolean {
    const t = w.time;
    if (w.map !== this.map || t < this.last - 5) Object.assign(this, { map: w.map, seen: t, from: -AGAIN, on: false });
    this.last = t;
    if (sees(w, k)) this.seen = t;
    if (!at || t - this.seen < ALONE || unarmed(w, k) || k.grip >= 0 || k.hiding >= 0 || k.limp > 0 || k.stun > 0 || k.cooldown > 0 || watched(w, k)) return (this.on = false);
    if (this.on) return (this.on = t - this.from < CALLS);
    if (t - this.from < AGAIN) return false;
    this.from = t;
    return (this.on = true);
  }
}
