/**
 * Maths that gives exactly the same answer in every browser. Math.sin, cos, atan2, exp, pow and hypot do not:
 * each engine rounds them its own way. The island is built with these instead. `makeRng` stays here: every map number depends on it.
 */
export { atan2, clamp, cos, hypot, mix, noise, sin, smooth } from 'three-speedrun/exact';

export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
