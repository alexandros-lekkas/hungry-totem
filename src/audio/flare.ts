import type { Recipe } from './bank';
import { blank, filter, hiss, level, line, mix, shape, specks } from './dsp';
import { band, puff, thump } from './stuff';

export const FLARE: Record<string, Recipe> = {
  // It shrieks up out of the trees, bursts, rolls along the shore, and fizzes over you until it is burnt.
  'flare-up': { lufs: -19, takes: 1, near: 30, far: 320, make: (rng) => {
    const x = blank(14);
    mix(x, level(puff(rng, 700, 6000, 0.002, 0.18)), 0, 0.8);
    mix(x, level(shape(filter(hiss(1.1, rng), 'band', line([0, 700], [0.95, 2500], [1.1, 2100]), 9), line([0, 0], [0.12, 0.8], [0.9, 1], [1.1, 0]))), 0, 0.9);
    mix(x, level(puff(rng, 260, 2200, 0.004, 0.35)), 1.05, 0.8);
    for (const [t, g] of [[1.05, 0.9], [1.4, 0.4], [1.95, 0.2]]) mix(x, level(filter(thump(120, 55, 0.4), 'low', 420)), t, g);
    mix(x, level(shape(filter(hiss(12.8, rng), 'band', line([0, 2500], [9, 2100], [12.8, 1100]), 0.7), line([0, 0.9], [0.5, 0.3], [9, 0.16], [12.8, 0]))), 1.1, 0.16);
    return mix(x, band(specks(12.6, (t) => 26 * (1 - t / 13), rng, 2), 900, 5200), 1.15, 0.3);
  } },
};
