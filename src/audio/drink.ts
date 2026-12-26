import type { Recipe } from './bank';
import { between, blank, filter, hiss, level, line, mix, pluck, shape, sing, strike } from './dsp';
import { bubble, CAN, CHILD, higher, jitter, puff } from './stuff';

export const DRINKS: Record<string, Recipe> = {
  // The ring, the fizz, three gulps and a sigh.
  'drink-open': { lufs: -23, takes: 1, near: 5, far: 26, make: (rng) => {
    const x = blank(1.5);
    mix(x, strike(jitter(rng, higher(CAN, 2.6, 0.4)), 0.12, 0.0003), 0, 0.8);
    mix(x, level(puff(rng, 1800, 9000, 0.003, 0.35)), 0.02, 0.6);
    for (let i = 0; i < 3; i++) mix(x, level(filter(bubble(210 - i * 14, 0.11), 'low', 900)), 0.32 + i * 0.24, 0.8);
    return mix(x, level(shape(filter(hiss(0.35, rng), 'band', line([0, 1500], [0.35, 700]), 1.2), line([0, 0], [0.06, 1], [0.35, 0]))), 1.1, 0.35);
  } },
  // Quick in, and shut.
  'drink-hic': { lufs: -15, takes: 4, near: 10, far: 85, make: (rng, take) => {
    const x = blank(0.34);
    const high = [430, 500, 390, 560][take % 4] * between(rng, 0.96, 1.04);
    mix(x, level(shape(filter(hiss(0.07, rng), 'band', 1900, 1.4), line([0, 0], [0.05, 1], [0.07, 0]))), 0, 0.22);
    mix(x, level(sing({ pitch: line([0, high * 0.62], [0.05, high], [0.15, high * 1.34]), seconds: 0.17, mouth: [[0, 'i'], [0.15, 'u']], loud: line([0, 0], [0.015, 1], [0.1, 0.9], [0.14, 0]), size: CHILD, breath: 0.12, rough: 0.12, rng })), 0.05);
    // The lid in the throat.
    return mix(x, level(shape(filter(hiss(0.05, rng), 'low', 1400), pluck(0.001, 0.04))), 0.19, 0.5);
  } },
};
