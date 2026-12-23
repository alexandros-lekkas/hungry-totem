/** What computer players do about the night's own business. Both kinds of players use it. */
import type { Player } from '../game';
import type { Body } from '../botbody';
import type { Bots } from '../bots';
import { BeastFan } from './beastbot';
import { CakeFan } from './dropbot';
import { ParrotFan } from './parrotbot';
import { RowFan } from './rowbot';

export type Fan = CakeFan | RowFan | BeastFan | ParrotFan;
export function fanOf(bots: Bots, p: Player, body: Body, greedy: number): Fan | undefined {
  const name = bots.game.world.twist?.name;
  return name === 'drop' ? new CakeFan(bots, p, body, greedy) : name === 'rowboat' ? new RowFan(bots, p, body, greedy) : name === 'beast' ? new BeastFan(bots, p, body) : name === 'parrots' ? new ParrotFan(bots, p, body) : undefined;
}
