import type { Recipe } from './bank';
import { blank, blend, filter, hiss, level, line, mix, shape, specks, strike, swell, tone } from './dsp';
import { TIN, band, higher, jitter } from './stuff';

export const WALKIE: Record<string, Recipe> = {
  // The key goes down, and the ether breathes.
  'walkie-crackle': { lufs: -29, takes: 3, near: 3, far: 18, make: (rng) => {
    const x = blend(1.1, [strike(jitter(rng, higher(TIN, 1.2)), 0.05, 0.0003), 0, 0.7], [level(shape(filter(hiss(1.05, rng), 'band', 1800, 0.9), swell(0.05, 1.05, 0.7))), 0.02, 0.3]);
    return mix(x, band(specks(1, () => 40, rng, 2.2), 700, 3000), 0, 0.9);
  } },
  // One that lies about by itself: a whistle that drifts, and a burst of noise.
  'walkie-squawk': { lufs: -20, takes: 3, near: 6, far: 45, make: (rng) => {
    const x = blank(1.1);
    mix(x, level(shape(tone(line([0, 1500], [0.18, 2300], [0.34, 1750]), 0.36, [1, 0.5, 0.3]), swell(0.02, 0.36, 0.8))), 0, 0.35);
    mix(x, level(shape(filter(hiss(0.9, rng), 'band', 1700, 1.3), swell(0.02, 0.9, 0.7))), 0.2, 0.7);
    return mix(x, band(specks(1, () => 60, rng, 2.2), 600, 3200), 0.1, 0.8);
  } },
};
