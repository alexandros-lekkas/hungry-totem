/** What the red moon changes tonight, for these eyes: a picture and a few words each. Only what is true in this match. */
import { MAUL_FROM, ON_GROUND, isPart, type Player, type World } from './sim/game';

export interface Omen { sign: 'swift' | 'harder' | 'parts'; words: string; /** The parts that lie somewhere, for their pictures. */ parts?: string[] }

export function omens(world: World, p: Player): Omen[] {
  if (!world.bloodMoon) return [];
  const his = p.role === 'killer';
  const list: Omen[] = [{ sign: 'swift', words: his ? 'You are faster' : 'He is faster' }];
  if (world.players.length >= MAUL_FROM) list.push({ sign: 'harder', words: his ? 'You hit harder' : 'He hits harder' });
  // The map shows them to both (hud-map.ts). None lies about once the boat has them all.
  const parts = world.items.filter((i) => isPart(i) && i.holder === ON_GROUND && i.lost <= 0).map((i) => i.kind);
  if (parts.length) list.push({ sign: 'parts', words: `${parts.length > 1 ? 'Parts' : 'Part'} on your map`, parts });
  return list;
}
