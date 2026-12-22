/** How computer survivors follow clues (clues.ts). They need to see each mark, as people do. survivorbot.ts decides when. */
import { ON_GROUND, type Player } from './game';
import { dist, type Vec2 } from './island';
import { clues, type Mark, type Nest } from './clues';
import type { Body } from './botbody';
import type { Bots } from './bots';

/** How far away a mark on the ground catches the eye, and the sign over a part. */
const MARK_SEEN = 9;
const SIGN_SEEN = 30;

export class Tracker {
  private nest?: Nest;
  private at?: Mark;
  /** Nobody knows at first which way it goes. */
  private wrong = 0;
  private lost = 0;
  private tired = new Map<number, number>();

  constructor(private bots: Bots, private p: Player, private body: Body, private known: Map<number, Vec2>) {}

  /** Looks at the ground. Gives the part whose marks it has seen, if that is worth following. */
  look(): number | undefined {
    const { bots, p, known } = this;
    const { nests, items } = bots.game.world;
    if (this.nest && this.good(this.nest)) return this.nest.item;
    this.nest = undefined;
    for (const nest of nests) {
      if (!this.good(nest) || dist(nest, p) > 75 || (this.tired.get(nest.item) ?? 0) > bots.now || bots.claimed(`trail${nest.item}`, p.id)) continue;
      if (known.has(nest.item) || items[nest.item].holder !== ON_GROUND) continue;
      const near = clues(nest).filter((m) => m.way < 8 && dist(m, p) < MARK_SEEN).sort((a, b) => dist(a, p) - dist(b, p));
      const seen = near.find((m) => bots.sees(p, m, MARK_SEEN, 0.9));
      // The sign stands higher than the bushes, but the mist takes it. It is easy to miss.
      const sign = dist(nest, p) < SIGN_SEEN && bots.sees(p, { ...nest, y: nest.y + 3 }, SIGN_SEEN, 0.8) && bots.chance(0.12);
      if (!seen && !sign) continue;
      this.nest = nest;
      this.at = seen;
      this.wrong = seen && !sign && bots.chance(0.3) ? 1 + Math.floor(bots.rng() * 3) : 0;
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
    if (this.at && dist(p, this.at) < 2) {
      const here = this.at;
      const on = clues(nest).filter((m) => m.way < 8 && dist(m, here) < 9 && (this.wrong ? m.left > here.left + 1 : m.left < here.left - 1));
      this.at = on.sort((a, b) => dist(a, here) - dist(b, here))[0];
      if (this.wrong) {
        this.wrong--;
        this.at ??= here;
      }
    }
    o.to = this.at ?? nest;
    o.stop = 1.2;
    o.run = false;
    return true;
  }
}
