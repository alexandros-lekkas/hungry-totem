/** How computer survivors deal with a part that will not come loose. survivorbot.ts decides when. */
import { ON_GROUND, isJammed, isPart, type Item, type Player } from './game';
import { dist, type Vec2 } from './island';
import { angleBetween, reach } from './move';
import { angleTo, type Body } from './botbody';
import { isKnot, knotFor, nextOf, sidesOf } from './knots';
import type { Bots } from './bots';

/** A person at a knot thinks for themselves. So long a computer friend only watches. */
const PATIENT = 45;
type Known = Map<number, Vec2 & { y: number }>;

export class Fixer {
  private from = 0;
  private thinks = 0;
  private at = -1;

  constructor(private bots: Bots, private p: Player, private body: Body, private known: Known) {}

  /** The nearest stuck part worth walking to. Two are quicker than one, but three are too many. */
  find(): Item | undefined {
    const { bots, p, known } = this;
    const { items } = bots.game.world;
    let best: Item | undefined;
    let far = 260;
    for (const [id, at] of known) {
      const i = items[id];
      if (!isPart(i) || i.stuck <= 0 || i.holder !== ON_GROUND) continue;
      const d = dist(at, p);
      if (d > far || (bots.claimed(`free${id}`, p.id) && !(d < 45 && !bots.claimed(`help${id}`, p.id)))) continue;
      far = d;
      best = i;
    }
    return best;
  }

  /** One thought spent on it. False when there is nothing more to do here. */
  step(item: Item, worried: boolean): boolean {
    const { bots, p, body, known } = this;
    const o = body.orders;
    const at = known.get(item.id);
    if (!at || item.stuck <= 0 || item.holder !== ON_GROUND) return false;
    bots.claim(bots.claimed(`free${item.id}`, p.id) ? `help${item.id}` : `free${item.id}`, p.id, 3);
    // Pulling and hitting are both heard far away.
    if (worried && dist(p, at) < 3) return false;
    if (p.carry >= 0) o.press.push('drop');
    o.to = at;
    if (isKnot(item) && dist(p, at) < 5) return this.untie(item);
    o.stop = 1.1;
    o.run = dist(p, at) > 15 && p.stamina > 45;
    if (reach(p, item) >= (isJammed(item) ? 1.75 : 1.6)) return true;
    body.halt();
    o.look = angleTo(p, item);
    if (Math.abs(angleBetween(p.aim, o.look)) > 0.5) return true;
    if (isJammed(item)) o.use = true;
    else o.press.push('act');
    return true;
  }

  /** Round to the right side, a moment to look, and one press. */
  private untie(item: Item): boolean {
    const { bots, p, body } = this;
    const { world } = bots.game;
    const o = body.orders;
    const { time } = world;
    if (this.at !== item.id) [this.at, this.from, this.thinks] = [item.id, time, time + bots.range(1.5, 3.5)];
    const person = world.players.some((q) => q !== p && !q.bot && q.role !== 'killer' && q.status === 'up' && dist(q, item) < 4);
    if (person && time < this.from + PATIENT) {
      o.stop = 2.4;
      o.look = angleTo(p, item);
      return true;
    }
    const k = nextOf(world, item);
    const a = sidesOf(item)[k];
    // Round it, not through it.
    const mine = Math.atan2(p.x - item.x, p.z - item.z);
    const way = angleBetween(mine, a);
    const to = Math.abs(way) > 0.9 ? mine + Math.sign(way) * 0.9 : a;
    const wide = to === a ? 1.2 : 1.45;
    o.to = { x: item.x + Math.sin(to) * wide, z: item.z + Math.cos(to) * wide, y: item.y };
    o.stop = 0.35;
    o.run = false;
    const here = knotFor(world, p);
    if (here?.item !== item || here.k !== k) return true;
    body.halt();
    o.look = angleTo(p, item);
    if (time < this.thinks) return true;
    o.press.push('tapUse');
    this.thinks = time + bots.range(0.9, 2.2);
    return true;
  }
}
