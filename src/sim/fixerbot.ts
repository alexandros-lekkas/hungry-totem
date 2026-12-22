/** How computer survivors deal with a part that will not come loose. survivorbot.ts decides when. */
import { ON_GROUND, isJammed, isPart, type Item, type Player } from './game';
import { dist, type Vec2 } from './island';
import { angleBetween, reach } from './move';
import { angleTo, type Body } from './botbody';
import type { Bots } from './bots';

type Known = Map<number, Vec2 & { y: number }>;

export class Fixer {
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
}
