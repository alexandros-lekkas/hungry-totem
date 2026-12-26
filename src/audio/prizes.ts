/** The sounds of what fits in the pocket (sim/gadgets.ts). A name before the first dash is the kind: made only on nights when it lies about. */
import type { Recipe } from './bank';
// One import a kind.
import { HIVES } from './hive';
import { COINS } from './coin';
import { DRINKS } from './drink';
import { UMBRELLA } from './umbrella';
import { WALKIE } from './walkie';
import { MONKEY } from './monkey';
import { FLARE } from './flare';

export const PRIZES: Record<string, Recipe> = {
  // One line a kind: `...FLARE,`
  ...HIVES,
  ...COINS,
  ...DRINKS,
  ...UMBRELLA,
  ...WALKIE,
  ...MONKEY,
  ...FLARE,
};

/** What the rules call them, and what they are here. */
export const SAYS: Record<string, string> = {
  // One line a kind: `ignite: 'flare-burst',`
  hivebreak: 'hive-break',
  coinswap: 'coin-swap',
  coinflip: 'coin-flip',
  hiccup: 'drink-hic',
  gulp: 'drink-open',
  umbrellaopens: 'umbrella-open', umbrellacloses: 'umbrella-close', umbrellabreaks: 'umbrella-break',
  squawk: 'walkie-squawk',
  crackle: 'walkie-crackle',
  rundown: 'monkey-spent',
  cymbals: 'monkey-cymbals',
  windsup: 'monkey-wind',
  ignite: 'flare-up',
};
