/** Computer players and the parrots: the careful ones do not run past under them. */
import type { Player } from '../game';
import { dist } from '../island';
import type { Body } from '../botbody';
import type { Bots } from '../bots';
import { perched } from './parrots';

export class ParrotFan {
  private careful?: boolean;

  constructor(private bots: Bots, private p: Player, private body: Body) {}

  /** There is nothing to fetch here. */
  wants(): boolean {
    return false;
  }
  step(): boolean {
    return false;
  }
  over(): void { /* nothing */ }

  /** After it has made up its mind: how it goes there. */
  mind(): void {
    const { p, bots, body: { orders } } = this;
    const { twist, time } = bots.game.world;
    if (twist?.name !== 'parrots' || orders.panic || !perched(twist, time) || dist(p, twist.trees[twist.on]) > 12.5) return;
    this.careful ??= bots.chance(p.role === 'killer' ? 0.3 : 0.4);
    if (this.careful) orders.run = false;
  }
}
