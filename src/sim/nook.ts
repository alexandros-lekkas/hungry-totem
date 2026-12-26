/**
 * Where the Junkman might lie down: one place at a time, by a road or beside a landmark, where some of the crew are likely to come past. Only his own screen
 * shows it (render/nook.ts), and computer killers go by it as well. It stays where it is while he walks there, and it is only roughly on their way,
 * so that it never tells where somebody is.
 */
import { ON_GROUND, isPart, type Player, type World } from './game';
import { posing } from './gimmick';
import { BOAT, CAMP, PLACES, ROADS, TRAILS, clearLine, dist, landHeight, type Vec2 } from './island';
import { open } from './path';
import { absent } from './prowl';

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
