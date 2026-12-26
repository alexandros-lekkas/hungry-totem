import type { Recipe } from './bank';
import { blank, filter, hiss, level, mix, pluck, shape, strike } from './dsp';
import { TIN, creak, higher, jitter } from './stuff';

/** Cloth that snaps tight, and the ribs behind it. */
export const UMBRELLA: Record<string, Recipe> = {
  'umbrella-open': { lufs: -20, takes: 3, near: 5, far: 40, make: (rng) => {
    const x = blank(0.5);
    mix(x, level(shape(filter(hiss(0.12, rng), 'high', 1500), pluck(0.05, 0.05))), 0, 0.25);
    mix(x, level(shape(filter(hiss(0.3, rng), 'low', 620), pluck(0.002, 0.1))), 0.09, 1);
    mix(x, level(shape(filter(hiss(0.2, rng), 'high', 2200), pluck(0.001, 0.035))), 0.09, 0.4);
    for (let i = 0; i < 4; i++) mix(x, strike(jitter(rng, higher(TIN, 1.7)), 0.05, 0.0004), 0.1 + i * 0.014, 0.16);
    return x;
  } },
  'umbrella-close': { lufs: -27, takes: 2, near: 4, far: 20, make: (rng) => {
    const x = blank(0.4);
    mix(x, level(shape(filter(hiss(0.3, rng), 'low', 1500), pluck(0.06, 0.09))), 0, 0.8);
    mix(x, strike(jitter(rng, higher(TIN, 2)), 0.05, 0.0004), 0.2, 0.4);
    return x;
  } },
  'umbrella-break': { lufs: -15, takes: 2, near: 8, far: 60, make: (rng) => {
    const x = blank(1);
    mix(x, level(shape(filter(hiss(0.35, rng), 'low', 480), pluck(0.001, 0.12))), 0, 1);
    mix(x, level(shape(filter(hiss(0.4, rng), 'high', 1800), pluck(0.002, 0.13))), 0.02, 0.5);
    for (let i = 0; i < 7; i++) mix(x, strike(jitter(rng, higher(TIN, 1.1 + rng() * 0.9)), 0.12, 0.0004), 0.02 + rng() * 0.22, 0.4 - i * 0.03);
    mix(x, creak(rng, 0.35, 480, 260), 0.4, 0.2);
    return x;
  } },
};
