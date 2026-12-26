/** How computer survivors find the light over a boat part (render/clues.ts). They need to see it, as people do. survivorbot.ts decides when. */
import { ON_GROUND, type Player } from './game';
import { dist, type Vec2 } from './island';
import type { Nest } from './clues';
import type { Body } from './botbody';
import type { Bots } from './bots';

/** How far away the light over a part catches the eye between trees. */
export const SIGN_SEEN = 45;

export class Tracker {
  private nest?: Nest;
  private lost = 0;
  private tired = new Map<number, number>();

  constructor(private bots: Bots, private p: Player, private body: Body, private known: Map<number, Vec2>) {}

  /** Looks about. Gives the part whose light it has seen, if that is worth following. */
  look(): number | undefined {
    const { bots, p, known } = this;
    const { nests, items } = bots.game.world;
    if (this.nest && this.good(this.nest)) return this.nest.item;
    this.nest = undefined;
    for (const nest of nests) {
      if (!this.good(nest) || dist(nest, p) > SIGN_SEEN || (this.tired.get(nest.item) ?? 0) > bots.now || bots.claimed(`trail${nest.item}`, p.id)) continue;
      if (known.has(nest.item) || items[nest.item].holder !== ON_GROUND) continue;
      // It stands higher than the bushes, but the mist takes it. It is easy to miss.
      if (!bots.sees(p, { ...nest, y: nest.y + 5 }, SIGN_SEEN, 0.8) || !bots.chance(0.12)) continue;
      this.nest = nest;
      this.lost = bots.now + 45;
      return nest.item;
    }
    return undefined;
  }

  private good(nest: Nest): boolean {
    return nest.went === undefined && this.bots.game.world.nests.includes(nest) && !this.known.has(nest.item);
  }

  /** One thought spent on following. False when there is nothing more to follow. */
  step(): boolean {
    const { bots, p, body, nest } = this;
    if (!nest || !this.good(nest)) return false;
    bots.claim(`trail${nest.item}`, p.id, 3);
    const { orders: o } = body;
    if (bots.now > this.lost || dist(p, nest) < 2.5) {
      this.tired.set(nest.item, bots.now + 60);
      this.nest = undefined;
      return false;
    }
    o.to = nest;
    o.stop = 1.2;
    o.run = false;
    return true;
  }
}
