/** Every kind for the pocket, and the file that says what it does. */
import type { GadgetKind, Use } from './gadgets';
// One import a kind.
import { HIVE } from './hive';
import { COIN } from './coin';
import { DRINK } from './drink';
import { CRACKERS } from './crackers';
import { UMBRELLA } from './umbrella';
import { WALKIE } from './walkie';
import { MONKEY } from './monkey';
import { FLARE } from './flare';

/** Asked for late: these files know the game, and the game knows them. */
const all = (): Record<GadgetKind, Use> => ({
  // One line a kind.
  hive: HIVE,
  coin: COIN,
  drink: DRINK,
  crackers: CRACKERS,
  umbrella: UMBRELLA,
  walkie: WALKIE,
  monkey: MONKEY,
  flare: FLARE,
});
let known: Record<string, Use> | undefined;
export const useOf = (kind: string): Use | undefined => (known ??= all() as Record<string, Use>)[kind];
