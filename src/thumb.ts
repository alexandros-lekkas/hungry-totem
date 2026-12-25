/** What the big thumb button offers. It has one place for what a keyboard has two keys for, so it has to choose. Pure logic. */
import { angleBetween } from './sim/move';
import { handOffer, mainOffer, ownOffer, type Offer } from './sim/offer';
import type { Player, World } from './sim/game';

const off = (p: Player, at: Offer['at']) => Math.abs(angleBetween(p.aim, Math.atan2(at.x - p.x, at.z - p.z)));

/** Same as E, but beside a hiding place a crate wins when you look more at the crate. */
export function thumbOffer(world: World, p: Player): Offer | undefined {
  const main = mainOffer(world, p);
  // Up a tree with him right below: the coconut before the way down.
  if (main?.does === 'door') return ownOffer(world, p) ?? main;
  // Not yet: the sign says what is missing, and there is nothing to press.
  if (main?.ticks) return undefined;
  if (main?.does !== 'hide') return main;
  const hand = handOffer(world, p);
  return hand?.key === 'grab' && off(p, hand.at) < off(p, main.at) ? hand : main;
}
