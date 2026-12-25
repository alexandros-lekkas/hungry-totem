/** The nights as a player reads of them: on the host's board, in the waiting room, on the card and on the open map. */
import { houseSign } from './acts';
import { CHAOS } from './rules';

/** What it looks like, what it is called, and what it does, in at most eight words. */
export type Words = [look: string, name: string, tell: string];
export const NIGHT: Record<string, Words> = {
  plain: [houseSign('moon'), 'Quiet', 'Nothing extra. Just the boat and the killer.'],
  boar: [houseSign('boar'), 'Boar', 'A boar sleeps near a part.'],
  crate: [houseSign('crate'), 'Crate', 'A plane drops food for hearts.'],
  drums: [houseSign('drums'), 'Drums', 'A locked part. Match the signs.'],
  slides: [houseSign('slide'), 'Slides', 'A locked part. Easier with two.'],
  mill: [houseSign('mill'), 'Mill', 'A locked part. Opens for two.'],
  bells: [houseSign('bell'), 'Bells', 'A locked part. Listen, then ring.'],
  heads: [houseSign('head'), 'Moon', 'A locked part. Lead the light.'],
  // Its sign is a file of its own: the sheet is full.
  balloon: ['<i class="sheeted house balloon"></i>', 'Balloon', 'Another way out. Not for all.'],
  [CHAOS]: [houseSign('bang'), 'Chaos', 'The totem laughs, then something happens.'],
};
