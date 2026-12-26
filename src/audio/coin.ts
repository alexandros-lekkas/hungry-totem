import type { Recipe } from './bank';
import { blank, filter, level, line, mix, pluck, shape, strike, tone } from './dsp';
import { higher, jitter, PLATE, puff, whoosh } from './stuff';

export const COINS: Record<string, Recipe> = {
  // A thumb under it, and it sings through the air.
  'coin-flip': { lufs: -24, takes: 2, near: 5, far: 26, make: (rng) => {
    const x = blank(1);
    mix(x, strike(jitter(rng, higher(PLATE, 3.1, 0.7), 0.01), 0.8, 0.0003), 0, 0.8);
    for (let i = 0; i < 7; i++) mix(x, strike(jitter(rng, higher(PLATE, 3.1 + (i % 2) * 0.05, 0.12), 0.01), 0.07, 0.001), 0.07 + i * 0.058, 0.16);
    return x;
  } },
  // It rings backwards, a cork comes out, and air falls into the hole they leave.
  'coin-swap': { lufs: -18, takes: 2, near: 9, far: 70, make: (rng) => {
    const x = blank(0.95);
    mix(x, level(shape(tone(line([0, 420], [0.16, 1700]), 0.18, [1, 0.3, 0.1]), line([0, 0], [0.15, 1], [0.18, 0]))), 0, 0.35);
    mix(x, level(shape(tone((t) => 180 + 520 * Math.exp(-t / 0.018), 0.16, [1, 0.3]), pluck(0.001, 0.15))), 0.16, 1);
    mix(x, level(puff(rng, 300, 3800, 0.004, 0.3)), 0.165, 0.7);
    mix(x, level(filter(whoosh(rng, 0.5, 300, 1500, 1.2, 0.2), 'low', 2600)), 0.2, 0.35);
    mix(x, strike(jitter(rng, higher(PLATE, 2.4, 0.9), 0.01), 0.7, 0.001), 0.19, 0.3);
    return x;
  } },
};
