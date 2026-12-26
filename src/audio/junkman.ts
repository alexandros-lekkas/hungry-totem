/**
 * The Junkman: scrap that has grown together round a motor that never starts. One foot is a boot, the other a pail.
 * Made only on the nights he is out, as the names say (`only` in bank.ts). When he folds and bursts is in foley.ts.
 */
import { blow } from './acts';
import type { Recipe } from './bank';
import { between, blank, blend, drive, filter, hiss, level, line, mix, pink, shape, specks, strike, swell, type Rng, type Wave } from './dsp';
import { CAN, PLATE, TIN, band, cloth, creak, firing, higher, iron, jitter, play, puff, rattle, room, thump, voiced } from './stuff';

/** A big thin sheet: it is bent, and goes on wobbling. */
function sheet(rng: Rng, seconds: number, size = 1): Wave {
  const x = strike(jitter(rng, higher(PLATE, 0.34 / size, 0.8)), seconds, 0.0006);
  mix(x, level(shape(band(pink(seconds, rng), 260, 2600), swell(0.012, seconds, 2.4))), 0, 0.35);
  const wobble = between(rng, 17, 23);
  return level(shape(x, (t) => 0.62 + 0.38 * Math.sin(t * 6.283 * (wobble - 9 * t))));
}
/** Pieces that knock against each other, thick and thin by turns. */
function pieces(rng: Rng, seconds: number, n: number, when: (u: number) => number, loud: (u: number) => number): Wave {
  const x = blank(seconds + 0.4);
  for (let i = 0; i < n; i++) mix(x, strike(jitter(rng, i % 3 ? higher(CAN, between(rng, 0.8, 1.7), 0.45) : higher(TIN, between(rng, 0.5, 0.8)), 0.12), 0.35, 0.0005), seconds * when((i + 0.6 * rng()) / n), loud(i / n) * between(rng, 0.5, 1));
  return x;
}
/** The cold motor is turned over: so many times a second at first and at the end. Every turn draws a little air through a tin throat. */
function turns(rng: Rng, seconds: number, from: number, to: number): Wave {
  const x = blank(seconds + 0.25);
  for (let t = 0; t < seconds; ) {
    const long = 1 / (from + (to - from) * (t / seconds)) * between(rng, 0.92, 1.08);
    mix(x, level(firing(rng, Math.min(0.14, long))), t, 0.45);
    mix(x, level(shape(filter(hiss(long, rng), 'band', line([0, 460], [long * 0.5, 980], [long, 520]), 2.2), swell(long * 0.45, long, 1.2))), t, 0.55);
    t += long;
  }
  return x;
}
/** It catches once, chokes, and that was that. */
function choke(rng: Rng): Wave {
  const x = blank(0.55);
  for (const [t, g] of [[0, 1], [0.075, 0.8], [0.2, 0.55]]) { mix(x, level(firing(rng, 0.13)), t, g); mix(x, level(puff(rng, 500, 2600, 0.0015, 0.07)), t, 0.6 * g); }
  return mix(x, level(shape(filter(hiss(0.28, rng), 'band', line([0, 1500], [0.28, 420]), 1), swell(0.04, 0.28, 1.2))), 0.24, 0.35);
}

export const JUNKMAN: Record<string, Recipe> = {
  // --- His feet. The boot itself is the one all killers have ---
  'boot-pail-junkman': { lufs: -20.5, takes: 6, near: 8, far: 44, make: (rng) => blend(0.36,
    [strike(jitter(rng, higher(CAN, 1.25, 0.42)), 0.3, 0.0004)], [level(puff(rng, 900, 4200, 0.0006, 0.022)), 0, 0.55], [thump(190, 105, 0.07), 0, 0.5],
    // The handle falls back.
    [strike(jitter(rng, higher(TIN, 0.8)), 0.12, 0.0003), between(rng, 0.07, 0.1), 0.13]) },
  // The can on his back is thrown up and drops onto his shoulder.
  'boot-can-junkman': { lufs: -24, takes: 5, near: 8, far: 44, make: (rng) => blend(0.45, [strike(jitter(rng, higher(CAN, 0.68, 0.7)), 0.4, 0.001)], [strike(jitter(rng, higher(CAN, 0.74, 0.5)), 0.25, 0.001), between(rng, 0.09, 0.12), 0.4], [rattle(rng, 2, 0.24), 0.02, 0.2]) },

  // --- His breath ---
  'idle-junkman': { lufs: -28, takes: 4, near: 4, far: 20, make: (rng, k) => {
    // Turned over, slower and slower. Now and then it nearly starts.
    const long = 0.85 + 0.12 * k;
    const x = blend(1.9, [turns(rng, long, 8.5 - 0.6 * k, 4)], [creak(rng, 0.4, 24, 15, 0.7), long + 0.05, 0.16]);
    if (k === 3) mix(x, choke(rng), long + 0.12, 1);
    return x;
  } },
  'wind-junkman': { lufs: -20, takes: 2, near: 5, far: 36, make: (rng, k) => blend(0.6, [turns(rng, 0.27, 13, 24 + 3 * k), 0, 0.8], [choke(rng), 0.24, 0.9], [creak(rng, 0.3, 40, 95, 0.9), 0, 0.25]) },

  // --- His claw ---
  'hit-junkman': { lufs: -13, takes: 3, near: 5, far: 48, make: (rng) => {
    // Three iron fingers, one after the other, and all that hangs on him comes after.
    const x = blow(rng, 1, { edge: 0.55, crack: 0.9, low: 46, tail: 0.1, back: 0.5 });
    for (const [t, by] of [[0, 1], [0.016, 1.16], [0.036, 0.9]]) mix(x, strike(jitter(rng, higher(PLATE, 0.62 * by, 0.3)), 0.4, 0.0005), t, 0.5);
    mix(x, level(puff(rng, 1500, 4800, 0.0004, 0.04)), 0, 1.1);
    return mix(x, pieces(rng, 0.42, 6, (u) => u ** 0.8, (u) => 1 - u), 0.13, 0.16);
  } },
  'miss-junkman': { lufs: -18, takes: 2, near: 5, far: 40, make: (rng) => blend(0.9, [level(puff(rng, 700, 3200, 0.0006, 0.04)), 0, 0.7], [strike(jitter(rng, higher(PLATE, 0.8, 0.35)), 0.4, 0.0005), 0, 0.7], [thump(125, 58, 0.15), 0, 0.7],
    // It has to be pulled out of the ground again.
    [level(shape(band(specks(0.32, 900, rng, 2), 700, 3600), swell(0.12, 0.32, 1.2))), 0.12, 0.4], [pieces(rng, 0.3, 4, (u) => u, (u) => 1 - u), 0.2, 0.2]) },
  // The claw comes down twice before him, as it is drawn (render/emotes.ts). Then he would like to start.
  'own-junkman': { lufs: -17, near: 6, far: 46, make: (rng) => {
    const x = blank(3.3);
    for (const t of [0.95, 1.95]) { mix(x, blow(rng, 0.8, { crack: 0.5, low: 42 }), t, 0.8); mix(x, strike(jitter(rng, higher(PLATE, 0.6, 0.4)), 0.5, 0.0006), t, 0.5); mix(x, pieces(rng, 0.3, 5, (u) => u, (u) => 1 - u), t + 0.06, 0.2); }
    return mix(mix(x, turns(rng, 0.5, 9, 14), 2.3, 0.4), choke(rng), 2.78, 0.5);
  } },

  // --- A thing, and out of it again. While he lies there he makes no sound of his own: what rattles then is what rattles on every part ---
  // Cable and tin are drawn in, closer and closer together, and the glove last. As far as leaves are heard when somebody goes into a bush.
  'scrap-fold-junkman': { lufs: -26, takes: 3, near: 3, far: 26, make: (rng) => blend(0.85, [level(shape(filter(pink(0.66, rng), 'band', line([0, 1900], [0.66, 520]), 1.1), swell(0.3, 0.66, 1.1))), 0, 0.45], [level(band(specks(0.62, (t) => 60 + 420 * t, rng, 1.6), 700, 4200)), 0.02, 0.4],
    [level(pieces(rng, 0.56, 8, (u) => u ** 0.65, (u) => 1 - 0.55 * u)), 0.03, 0.6], [cloth(rng, 0.2, 1), 0.63, 0.5], [thump(120, 62, 0.12), 0.7, 0.5]) },
  'scrap-rise-junkman': { lufs: -25, takes: 2, near: 4, far: 30, make: (rng) => blend(0.8, [level(pieces(rng, 0.42, 7, (u) => u ** 1.3, (u) => 0.4 + 0.6 * u)), 0, 0.7], [creak(rng, 0.45, 20, 46, 0.8), 0.02, 0.4], [thump(115, 58, 0.14), 0.4, 0.6]) },
  // The claw first, then all of him, and most of it is over before the blow half a second later.
  'scrap-burst-junkman': { lufs: -21, takes: 3, near: 5, far: 48, make: (rng) => {
    const x = blank(1.15);
    mix(x, level(puff(rng, 900, 6500, 0.0005, 0.05)), 0, 0.8);
    mix(x, thump(150, 48, 0.26), 0.02, 0.9);
    mix(x, sheet(rng, 0.45), 0.01, 0.8); mix(x, sheet(rng, 0.32, 0.7), 0.13, 0.55);
    mix(x, level(pieces(rng, 0.3, 11, (u) => u ** 0.8, () => 1)), 0.02, 0.9);
    mix(x, voiced({ rng, seconds: 0.4, size: 0.62, breath: 0.4, rough: 1, pitch: line([0, 92], [0.16, 168], [0.4, 84]), mouth: [[0, 'o'], [0.12, 'a'], [0.4, 'o']], loud: swell(0.1, 0.4, 1) }), 0.03, 0.5);
    // What did not hold falls off.
    return mix(drive(level(x), 1.2), pieces(rng, 0.5, 6, (u) => u, (u) => 1 - u), 0.45, 0.12);
  } },

  // --- What he hums ---
  'song-junkman': { lufs: -19, takes: 2, near: 14, far: 75, make: (rng, k) => {
    // Work song on a pipe. The motor turns over under it, and gives up on the wrong note.
    const x = blank(4.6);
    play(x, 0.21, k ? [[0, 57, 2], [1, 57, 2], [2, 62, 4], [5, 57, 1, 0.6], [6, 57, 2], [7, 62, 1], [8, 63, 2], [10, 56, 5]] : [[0, 57, 2], [1, 57, 2], [2, 62, 3], [4, 56, 4], [7, 50, 1, 0.8], [8, 50, 1, 0.8], [9, 53, 2], [11, 56, 5]], (n, s) => iron(n, s + 0.5, rng), 0.8);
    const end = k ? 10 : 11;
    mix(x, turns(rng, (end - 2) * 0.21, 4.76, 4.76), 0.42, 0.3);
    mix(x, choke(rng), end * 0.21 + 0.42, 0.5);
    return room(x, 0.3);
  } },
};
