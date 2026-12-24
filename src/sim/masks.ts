/**
 * Third riddle, in the house of the slides: the projector shows a mask, and six masks hang in the front room. They have no names, so
 * whoever sees the picture has to say what it looks like. Six fresh ones on every island, by its own number.
 */
import { makeRng } from './island';

/** What can be on the head, the eyes, the mouth, the cheeks and chin: so many kinds of each. */
export const KINDS_OF = 6;
export type Mask = [top: number, eyes: number, mouth: number, chin: number];

/**
 * Each of the four is shared by exactly two masks, and no two masks share more than one. So one word leaves two of them ("the one with the
 * tongue!" "Two have a tongue!"), and any second word settles it. The pairs are the five ways to put six round a table.
 */
export function masksOf(map: number): Mask[] {
  const dice = makeRng(map + 52021);
  const mix = (n: number): number[] => {
    const list = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(dice() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };
  const place = mix(6);
  const masks: Mask[] = Array.from({ length: 6 }, () => [0, 0, 0, 0]);
  mix(5).slice(0, 4).forEach((way, part) => {
    const kinds = mix(KINDS_OF);
    const pairs = [[5, way], [(way + 1) % 5, (way + 4) % 5], [(way + 2) % 5, (way + 3) % 5]];
    pairs.forEach((pair, k) => { for (const who of pair) masks[place[who]][part] = kinds[k]; });
  });
  return masks;
}
