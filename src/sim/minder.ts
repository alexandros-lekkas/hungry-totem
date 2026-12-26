/**
 * Looking after somebody's body while they are away. A computer player walks it about as usual, but does nothing its
 * owner would be sorry for: it keeps what they carry, throws nothing, and never does a traitor's work.
 */
import { isPart, type Input, type Player, type World } from './game';
import { isAsked } from './weight';

/** For so long a killer whose person is gone only walks about. After that the night goes on, or it would be no match. */
const SPARED = 25;

/** `since`: when they left, in match time. */
export function calm(world: World, p: Player, since: number, input: Input): Input {
  const held = world.items[p.carry];
  if (p.role === 'killer') {
    if (world.time - since < SPARED) input.act = input.feed = input.grab = input.use = false;
    return input;
  }
  // The totem asks its owner. Eating and picking up are the same keys as yes and no.
  if (isAsked(p.deal)) input.feed = input.tapUse = false;
  // So is what they have in the pocket.
  input.gadget = false;
  // Letting go of a part, or throwing it, is for its owner to decide.
  if (held && (isPart(held) || held.kind === 'totem' || held.kind === 'musket')) input.drop = input.act = false;
  // A blow or a throw at a friend, a whisper, a part torn out of the boat.
  if (p.role === 'traitor') input.act = input.feed = input.grab = false;
  return input;
}
