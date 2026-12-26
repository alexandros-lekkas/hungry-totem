/**
 * How far everything is heard. One place for the rules, for both killers. Pure logic.
 */
import type { Player, SoundName, World } from './game';
import { Pose, runs } from './move';
import { drowned } from './crackers';
import { hums } from './hive';
import { landHeight } from './island';
import { absent, anger } from './prowl';

/** Metres that a noise carries. What is not here is too soft to give anybody away. */
export const LOUD: Partial<Record<SoundName, number>> = {
  // For the pocket: one line a kind.
  hivebreak: 30,
  coinflip: 12, coinswap: 26,
  gulp: 14, hiccup: 45,
  umbrellaopens: 14, umbrellabreaks: 40,
  crackle: 14, squawk: 45,
  cymbals: 75, windsup: 9,
  burner: 45, rip: 30, lift: 60, radio: 45,
  splash: 24, thud: 16, punch: 18, throw: 14, eat: 12, revive: 20, engine: 45, hide: 8, rustle: 8, pickup: 8, bounce: 20, rattle: 32, cough: 12, honk: 40, snap: 40, clang: 45, pull: 25,
  drum: 9, chime: 14, bell: 45, latch: 9, newslide: 12, gate: 45, gatefall: 45, wreck: 50, tug: 7, bars: 45, crack: 30, crackers: 70, beep: 45, creak: 20, shake: 22, shove: 50, launch: 50, roar: 60, burst: 55, whip: 40,
};
/** What the ground does to a step: sand swallows it. So the way along the coast is the quiet one. */
export const ringing = (q: Player): number => {
  const land = landHeight(q.x, q.z);
  // On a pier or a floor it is no sand.
  return land > 0.05 && land < 1.35 && q.y <= land + 0.3 ? 0.6 : 1;
};
/** How far somebody's feet and breath are heard by a killer who stands still. Whoever stays quiet, low or hidden is only heard close by. */
export function carries(w: World, q: Player): number {
  if (q.role === 'killer' || q.status !== 'up' || absent(w, q) || drowned(w, q)) return 0;
  const far = q.hiding >= 0 ? 7 : q.pose === Pose.low || q.speed < 0.5 ? 12 : q.pose === Pose.swim ? 24 : (runs(q) ? 44 : 28) * (q.grounded ? ringing(q) : 1);
  // A nest in the pocket buzzes, however still they are.
  return Math.max(hums(w, q), far * (1 + 0.35 * anger(w)));
}

/** Whoever stands, creeps or hides makes no steps to hear from afar, so nothing shows of them (render/hunter.ts). */
export const treads = (q: Player): boolean => q.status === 'up' && q.hiding < 0 && q.pose !== Pose.low && q.speed >= 0.5;
