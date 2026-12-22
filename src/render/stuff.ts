/** What people and killers are made of. mould.ts writes it into the fourth number of a point's colour, skin.ts reads it back. */
import type { Outfit, Part } from './dress';
import { GLOW, HAIR as STRANDS, IRON } from './patterns';

/** 0 is a plain matt thing such as wood, with its shade already in its colour. 5 is what GLOW (10) comes to. */
const KINDS = { plain: 0, skin: 1, cloth: 2, leather: 3, metal: 4, glow: 5, hair: 6, gloss: 7 } as const;
export type Stuff = keyof typeof KINDS;

/** Outfits may say it with `stuff`. Another part of exactly the same colour is the same stuff, so saying it once is enough. The rest is cloth on a body and plain in a hand. */
export function stuffOf(part: Part, o?: Outfit): Stuff {
  if (part.stuff) return part.stuff;
  const worn = part.worn ?? 0;
  if (worn === GLOW) return 'glow';
  if (worn === STRANDS) return 'hair';
  if (worn === IRON) return 'metal';
  return o?.parts.find((p) => p.stuff && p.color === part.color)?.stuff ?? (o ? 'cloth' : 'plain');
}

/** Colour and what goes with it for one point. `open` is how much light gets to it, 0 to 1. Roots keep dark colours smooth in a byte. */
export function coat(kind: Stuff, c: { r: number; g: number; b: number }, open: number): [number, number, number, number] {
  if (kind === 'glow') return [c.r, c.g, c.b, GLOW];
  if (kind === 'plain') { const k = 0.4 + 0.6 * open; return [c.r * k, c.g * k, c.b * k, 0]; }
  return [Math.sqrt(c.r), Math.sqrt(c.g), Math.sqrt(c.b), KINDS[kind] * 2 + 1.875 * Math.min(1, Math.max(0, open))];
}
