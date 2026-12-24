/** Runs before every test file: nobody has to remember that a match needs its physics loaded, or that luck must be the same every time. */
import { beforeEach, expect } from 'vitest';
import { physicsReady } from '../src/sim/physics';

/**
 * Whatever the game draws from `Math.random` and `crypto` is the same in every run. Each test has luck of its own, made
 * from its name, so it does not matter which tests ran before it or how much they used up. Set for good and not as a
 * spy, so `restoreAllMocks` gives back this and not real luck. `VITE_LUCK=2` tries other numbers.
 */
let [chance, bits] = [1, 1];
function luck(name: string): void {
  let h = 2166136261;
  for (const c of `${import.meta.env.VITE_LUCK ?? ''} ${name}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  [chance, bits] = [h, h ^ 0x5bd1e995];
}
const mix = (n: number) => {
  let t = Math.imul(n ^ (n >>> 15), n | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
};
Math.random = () => mix((chance = (chance + 0x6d2b79f5) | 0)) / 2 ** 32;
Object.defineProperty(crypto, 'getRandomValues', {
  configurable: true, writable: true,
  value: <T extends ArrayBufferView>(list: T): T => {
    const all = new Uint8Array(list.buffer, list.byteOffset, list.byteLength);
    for (let i = 0; i < all.length; i++) all[i] = mix((bits = (bits + 0x6d2b79f5) | 0)) >>> 24;
    return list;
  },
});
luck('');
beforeEach(() => luck(expect.getState().currentTestName ?? ''));

await physicsReady;
