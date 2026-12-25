/** What computer players do about the night's own business. Both kinds of players use it. */
import type { Player } from '../game';
import type { Body } from '../botbody';
import type { Bots } from '../bots';
import { BeastFan } from './beastbot';
import { CakeFan } from './dropbot';
import { ParrotFan } from './parrotbot';
import { RowFan } from './rowbot';

/** Everything at once: the crate is worth a walk, and the boar worth a step aside. */
class ChaosFan extends CakeFan {
  private pig: BeastFan;
  constructor(bots: Bots, p: Player, body: Body, greedy: number) {
    super(bots, p, body, greedy);
    this.pig = new BeastFan(bots, p, body);
  }
  mind(): void {
    this.pig.mind();
  }
}

export type Fan = CakeFan | RowFan | BeastFan | ParrotFan | ChaosFan;
export function fanOf(bots: Bots, p: Player, body: Body, greedy: number): Fan | undefined {
  const name = bots.game.world.twist?.name;
  return name === 'chaos' ? new ChaosFan(bots, p, body, greedy) : name === 'drop' ? new CakeFan(bots, p, body, greedy) : name === 'rowboat' ? new RowFan(bots, p, body, greedy) : name === 'beast' ? new BeastFan(bots, p, body) : name === 'parrots' ? new ParrotFan(bots, p, body) : undefined;
}
