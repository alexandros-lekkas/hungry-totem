import type { Recipe } from './bank';
import { blank, filter, hiss, level, mix, pluck, shape, strike } from './dsp';
import { creak, higher, jitter, TIN } from './stuff';

export const MONKEY: Record<string, Recipe> = {
  'monkey-wind': { lufs: -24, takes: 2, near: 4, far: 28, make: (rng) => {
    const x = blank(8);
    for (let turn = 0; turn < 4; turn++) for (let i = 0; i < 7; i++) mix(x, strike(jitter(rng, higher(TIN, 1.5 + turn * 0.12)), 0.05, 0.0003), turn * 0.34 + i * 0.03, 0.4 + turn * 0.12);
    mix(x, creak(rng, 0.3, 520, 700), 1.05, 0.3);
    // Then it ticks until its time has come, quicker at the end.
    for (let t = 1.6; t < 7.9; t += t < 5 ? 0.5 : 0.25) mix(x, strike(jitter(rng, higher(TIN, 2)), 0.04, 0.0003), t, 0.5);
    return x;
  } },
  'monkey-cymbals': { lufs: -15, takes: 4, near: 9, far: 75, make: (rng) => {
    const x = blank(0.72);
    const plate = [[1230, 0.5, 0.2], [1987, 0.8, 0.26], [2741, 1, 0.3], [3533, 0.9, 0.26], [4467, 0.8, 0.2], [5880, 0.6, 0.15], [7310, 0.4, 0.1]] as [number, number, number][];
    mix(x, strike(jitter(rng, plate), 0.6, 0.0003), 0, 0.8);
    mix(x, strike(jitter(rng, higher(plate, 1.037)), 0.6, 0.0003), 0.009, 0.7);
    mix(x, level(shape(filter(hiss(0.5, rng), 'high', 3600), pluck(0.001, 0.34))), 0, 0.5);
    mix(x, strike(jitter(rng, higher(TIN, 0.9)), 0.1, 0.0004), 0.02, 0.5);
    // The clockwork between two claps.
    for (let i = 0; i < 9; i++) mix(x, strike(jitter(rng, higher(TIN, 2.1)), 0.03, 0.0003), 0.14 + i * 0.06, 0.12);
    return x;
  } },
  'monkey-spent': { lufs: -27, takes: 1, near: 4, far: 24, make: (rng) => {
    const x = blank(1.3);
    for (let i = 0, t = 0; i < 8; i++, t += 0.05 + i * 0.024) mix(x, strike(jitter(rng, higher(TIN, 1.6 - i * 0.07)), 0.05, 0.0004), t, 0.8 - i * 0.08);
    return x;
  } },
};
