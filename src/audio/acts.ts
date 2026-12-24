/** What people do, and what it does to things: blows, water, loads put down, gestures, hiding, and the totem's bargains. Recipes like those in bank.ts. */
import type { Recipe } from './bank';
import { between, blank, blend, filter, hiss, level, line, mix, pink, pluck, saw, shape, sing, specks, strike, swell, tone, type Rng, type Wave } from './dsp';
import { TUNE } from './tune';
import {
  CAN, CHILD, CRATE, LOG, PLATE, TIN, band, bone, breathe, bubble, choir, cloth, creak, drum, grunt, higher, jitter, leaves, play, puff, room, slosh, thump, voiced, whoosh, xylo,
} from './stuff';


/**
 * A blow in four parts: the edge that says when, the crack that says where, the push you feel, and the air that is still
 * moving afterwards. Whatever hits adds its own ring or rattle.
 */
function blow(rng: Rng, seconds: number, { edge = 0.35, crack = 0.7, push = 1, low = 46, tail = 0.16, back = seconds } = {}): Wave {
  return blend(seconds,
    [level(puff(rng, 2200, 8000, 0.0005, 0.012)), 0, edge],
    [level(puff(rng, 550, 1700, 0.0015, 0.07)), 0, crack],
    [level(puff(rng, 140, 620, 0.003, 0.16)), 0.002, crack * 0.8],
    [thump(150, low, 0.32, 0.03), 0, push],
    // It comes back from the trees, once, and dies away.
    [level(shape(band(pink(back - 0.07, rng), 160, 1100), swell(0.03, back - 0.08, 1.6))), 0.06, tail]);
}

/** Into the water: the slap, the hole that opens and shuts with a gulp, the crown, and the rain of drops afterwards. */
function plunge(rng: Rng, big: number): Wave {
  const x = blank(0.75 + big * 1.15);
  mix(x, level(puff(rng, 500, 5200, 0.0012, 0.05 + big * 0.05)), 0, 0.8);
  mix(x, thump(125 - big * 15, 44, 0.16 + big * 0.14), 0, 0.3 + big * 0.4);
  // The crown goes up bright and comes down dull.
  const up = 0.45 + big * 0.45;
  mix(x, level(shape(filter(band(hiss(up, rng), 420, 7000), 'low', line([0, 6800], [up * 0.4, 3600], [up, 1300])), swell(0.05 + big * 0.05, up, 1.3))), 0.01, 0.8);
  const shut = 0.12 + big * 0.12;
  mix(x, bubble(150 - big * 45, 0.16 + big * 0.12), shut, 0.55 + big * 0.35);
  mix(x, level(shape(filter(pink(0.4, rng), 'band', line([0, 240], [0.4, 520]), 1.4), swell(0.12, 0.4, 1.4))), shut, 0.3);
  // Each drop that falls back is a bubble of its own.
  const drops = Math.round(9 + big * 30);
  for (let i = 0; i < drops; i++) {
    const t = shut + 0.12 + rng() ** 1.5 * (0.35 + big * 1.05);
    mix(x, bubble(between(rng, 420, 1900), between(rng, 0.018, 0.055)), t, between(rng, 0.05, 0.22) * (1 - t / (x.length / 32000)));
  }
  mix(x, shape(band(specks(0.7 + big * 0.6, 420, rng, 2), 1200, 5200), swell(0.2, 0.7 + big * 0.6, 1.3)), 0.15, 0.55);
  return x;
}

/** Two teeth, or a foot and the floor, or a stone and another: something small and dry. */
const tick = (rng: Rng, f: number) => strike(jitter(rng, [[f, 1, 0.03], [f * 2.3, 0.5, 0.018], [f * 4.1, 0.2, 0.01]], 0.05), 0.06, 0.0004);

/** Steel drawn along stone: a rough hiss that climbs, and the blade that goes on singing. */
export function whet(rng: Rng, long: number, high = 1): Wave {
  const x = blank(long + 0.9);
  const grain = shape(filter(hiss(long, rng), 'band', line([0, 1500 * high], [long, 3400 * high]), 1.6), (t) => 0.65 + 0.35 * Math.sin(t * 260));
  mix(x, level(shape(grain, swell(long * 0.7, long, 1.2))), 0, 0.5);
  mix(x, strike(jitter(rng, higher(PLATE, 1.5, 1.3)), 0.85, 0.03), long * 0.8, 0.16);
  return x;
}

export const ACTS: Record<string, Recipe> = {
  // --- Blows ---
  'hit-fisherman': { lufs: -13, takes: 3, near: 5, far: 48, make: (rng) => {
    // A wet iron hook: it bites, it rings, and water comes off it.
    const x = blow(rng, 1.3, { edge: 0.5, crack: 0.55, push: 0.8, back: 0.6 });
    mix(x, thump(135, 45, 0.24), 0, 0.6);
    mix(x, strike(jitter(rng, higher(PLATE, 1.7, 0.75)), 0.6, 0.0004), 0, 0.75);
    mix(x, strike(jitter(rng, [[1100, 1, 0.42], [1850, 0.7, 0.34], [3020, 0.35, 0.2]], 0.01), 0.7, 0.0004), 0.004, 0.32);
    // And it gives: this is somebody, not a tin.
    mix(x, level(shape(filter(pink(0.24, rng), 'band', line([0, 240], [0.05, 390], [0.24, 170]), 1.6), swell(0.035, 0.24, 1.1))), 0.02, 0.4);
    // The point drags on through whatever it caught.
    mix(x, level(shape(filter(hiss(0.5, rng), 'band', line([0, 3700], [0.5, 2100]), 3.5), (t) => swell(0.1, 0.5, 1.1)(t) * (0.6 + 0.4 * Math.sin(t * 190)))), 0.09, 0.2);
    mix(x, strike(jitter(rng, higher(CAN, 0.8, 0.5)), 0.3, 0.0006), 0, 0.2);
    mix(x, level(puff(rng, 700, 3000, 0.004, 0.11)), 0.012, 0.3);
    // Two links of its chain fall after it.
    for (const t of [0.24, 0.33]) mix(x, strike(jitter(rng, higher(TIN, 0.9)), 0.15, 0.0004), t + rng() * 0.03, 0.16);
    return x;
  } },
  'hit-clown': { lufs: -13, takes: 3, near: 5, far: 48, make: (rng, k) => {
    // A big wooden mallet, then the toy inside it, then its bells.
    const x = blow(rng, 1.05, { edge: 0.65, crack: 0.85, low: 50 });
    mix(x, strike(jitter(rng, [[262, 1, 0.2], [668, 0.75, 0.11], [1190, 0.5, 0.06], [2050, 0.2, 0.03]], 0.05), 0.4, 0.0007), 0, 0.75);
    mix(x, level(puff(rng, 1700, 5000, 0.0005, 0.05)), 0, 1.4);
    // Rubber: it comes back off you, once.
    mix(x, shape(tone((t) => 150 + 190 * Math.exp(-t / 0.035), 0.16, [1, 0.5, 0.3, 0.12]), pluck(0.004, 0.16)), 0.125, 0.5);
    mix(x, shape(filter(saw(line([0, 520], [0.04, 980 + k * 60], [0.16, 560]), 0.16), 'band', 1700, 1.5), swell(0.04, 0.16, 1)), 0.05, 0.22);
    for (let i = 0; i < 5; i++) mix(x, strike(jitter(rng, [[3150, 1, 0.16], [4980, 0.5, 0.1]], 0.06), 0.25, 0.0005), 0.13 + i * 0.085 + rng() * 0.03, 0.07 * (1 - i / 7));
    return x;
  } },
  'hit-hermit': { lufs: -13, takes: 3, near: 5, far: 48, make: (rng) => {
    // A club hung with bones. They go on knocking after it has stopped.
    const x = blow(rng, 0.8, { edge: 0.6, crack: 1, low: 43, tail: 0.1, back: 0.4 });
    mix(x, strike(jitter(rng, [[182, 1, 0.3], [311, 0.95, 0.24], [523, 0.85, 0.17], [905, 0.35, 0.07]], 0.03), 0.42, 0.0006), 0, 1.25);
    // The first splinter of a sound: something cracks.
    mix(x, level(puff(rng, 1700, 5200, 0.0004, 0.05)), 0, 1.9); mix(x, level(puff(rng, 1900, 4200, 0.0004, 0.005)), 0.021, 0.2);
    for (let i = 0; i < 4; i++) mix(x, bone(between(rng, 70, 80), rng), 0.16 + i * 0.1 + rng() * 0.03, 0.22 * (1 - i / 5));
    return x;
  } },
  punch: { lufs: -19, takes: 4, near: 3, far: 28, make: (rng) => blend(0.42, [blow(rng, 0.42, { edge: 0.2, crack: 0.85, low: 74, push: 0.8, tail: 0.08 })], [level(puff(rng, 1500, 3200, 0.0006, 0.016)), 0, 0.5], [cloth(rng, 0.2, 1), 0.03, 0.25]) },
  thwack: { lufs: -18, takes: 3, near: 3, far: 30, make: (rng) => blend(0.55, [blow(rng, 0.55, { crack: 0.9, low: 50, tail: 0.1 })], [strike(jitter(rng, [[240, 1, 0.09], [395, 0.5, 0.06], [930, 0.3, 0.03]]), 0.2, 0.001), 0, 0.5], [level(puff(rng, 1500, 3200, 0.0006, 0.016)), 0, 0.5], [cloth(rng, 0.3, 2), 0.05, 0.22]) },
  bonk: { lufs: -17, takes: 3, near: 4, far: 34, make: (rng) => {
    // Hollow, a little funny, and it rolls off afterwards.
    const x = blend(0.8, [strike(jitter(rng, [[430, 1, 0.13], [1010, 0.6, 0.07], [1720, 0.3, 0.035]], 0.08), 0.3, 0.0005), 0, 1], [thump(180, 68, 0.15), 0, 0.8], [level(puff(rng, 500, 2500, 0.001, 0.03)), 0, 0.35]);
    for (let i = 0; i < 4; i++) mix(x, strike(jitter(rng, [[510, 1, 0.05], [1190, 0.4, 0.03]], 0.1), 0.1, 0.001), 0.24 + 0.34 * (1 - 0.62 ** i), 0.2 * 0.62 ** i);
    return x;
  } },
  snap: { lufs: -16, takes: 2, near: 5, far: 50, make: (rng) => {
    // The jaws, then the chain runs taut and swings.
    const x = blend(1.35, [whoosh(rng, 0.12, 900, 3200, 1.5, 0.8), 0, 0.6], [blow(rng, 0.7, { edge: 0.6, low: 58 }), 0.09, 0.8], [strike(jitter(rng, LOG, 0.1), 0.2, 0.0004), 0.09, 0.8], [strike(jitter(rng, higher(CAN, 1.2)), 0.6, 0.0005), 0.09, 0.4], [creak(rng, 0.9, 80, 30, 1.4), 0.24, 0.22]);
    for (let i = 0; i < 7; i++) mix(x, strike(jitter(rng, higher(TIN, 0.55)), 0.2, 0.0004), 0.16 + i * 0.08 + rng() * 0.03, 0.2 * (1 - i / 8));
    return x;
  } },
  // The same iron with nobody in it: a stick, a dull clack, and the chain drops.
  sprung: { lufs: -25, takes: 2, near: 4, far: 26, make: (rng) => {
    const x = blend(0.8, [strike(jitter(rng, higher(CAN, 0.95, 0.5)), 0.3, 0.0008), 0, 0.8], [strike(jitter(rng, LOG, 0.1), 0.15, 0.0006), 0, 0.7], [thump(150, 80, 0.08), 0, 0.4]);
    for (let i = 0; i < 4; i++) mix(x, strike(jitter(rng, higher(TIN, 0.55)), 0.15, 0.0005), 0.16 + i * 0.07 + rng() * 0.03, 0.22 * (1 - i / 5));
    return x;
  } },
  hook: { lufs: -15, takes: 2, near: 6, far: 60, make: (rng) => {
    // The rope runs out through a hand, the hook lands and sings, and the rope falls in the grass.
    const x = blank(1.5);
    mix(x, whoosh(rng, 0.3, 400, 2400, 1.4, 0.35), 0, 1.1);
    mix(x, shape(band(specks(0.5, (t) => 240 - t * 260, rng, 1.2), 500, 3600), swell(0.1, 0.5)), 0, 1.4);
    mix(x, blow(rng, 0.7, { low: 60, push: 0.7 }), 0.22, 0.7);
    mix(x, strike(jitter(rng, higher(PLATE, 1.35)), 0.9, 0.0004), 0.22, 0.28);
    return mix(x, leaves(rng, 0.7, 3), 0.62, 0.45);
  } },

  // --- Water ---
  splash: { lufs: -19, takes: 3, near: 5, far: 46, make: (rng) => plunge(rng, 1) },
  // The water shuts over your ears: a dull roar, bubbles going up past them.
  sunk: { lufs: -22, takes: 2, make: (rng) => {
    const x = shape(filter(pink(0.75, rng), 'low', line([0, 240], [0.4, 380], [0.75, 900]), 0.9), swell(0.12, 0.75, 1.1));
    level(x, 0.8);
    for (let i = 0; i < 22; i++) mix(x, bubble(between(rng, 160, 620), between(rng, 0.03, 0.09)), 0.02 + rng() * 0.6, between(rng, 0.12, 0.45));
    return x;
  } },
  dip: { lufs: -24, takes: 3, near: 4, far: 30, make: (rng) => plunge(rng, 0.25) },
  wade: { lufs: -29, takes: 4, near: 3, far: 26, make: (rng) => {
    // The leg goes in, heavy, shoves a wave ahead of it, and what it lifted falls back.
    const x = blank(0.8);
    mix(x, thump(112, 54, 0.17), 0, 0.8); mix(x, level(puff(rng, 350, 2600, 0.01, 0.07)), 0, 0.4);
    mix(x, level(shape(filter(pink(0.46, rng), 'band', line([0, 170], [0.17, 640], [0.46, 210]), 0.8), swell(0.17, 0.46, 1.3))), 0.02, 0.75);
    // A deep gulp where the leg was.
    for (let i = 0; i < 2; i++) mix(x, bubble(between(rng, 190, 330), between(rng, 0.06, 0.1)), 0.24 + i * 0.11 + rng() * 0.04, between(rng, 0.5, 0.8));
    // The wave closes behind the knee, and drops come down on it, lower and lower.
    mix(x, level(shape(filter(pink(0.3, rng), 'band', line([0, 300], [0.3, 130]), 1.1), swell(0.12, 0.3, 1.3))), 0.38, 0.45);
    for (let i = 0; i < 7; i++) mix(x, bubble(between(rng, 0.85, 1.15) * (1500 - 130 * i), between(rng, 0.015, 0.035)), 0.3 + i * 0.055 + rng() * 0.03, between(rng, 0.12, 0.3));
    return x;
  } },
  stroke: { lufs: -27, takes: 4, near: 3, far: 28, make: (rng) => {
    // A flat hand on the water, a long pull that sinks, and a few drops off the elbow.
    const x = blank(0.72);
    mix(x, level(puff(rng, 700, 4600, 0.0025, 0.045)), 0, 1.2); mix(x, thump(260, 130, 0.05), 0, 0.45);
    mix(x, level(shape(filter(pink(0.44, rng), 'band', line([0, 1250], [0.16, 900], [0.44, 380]), 1.1), swell(0.13, 0.44, 1.3))), 0.03, 0.6);
    // Air goes down with the hand.
    for (let i = 0; i < 3; i++) mix(x, bubble(between(rng, 380, 700), between(rng, 0.03, 0.06)), 0.05 + i * 0.04 + rng() * 0.02, between(rng, 0.25, 0.45));
    for (let i = 0; i < 5; i++) mix(x, bubble(between(rng, 1300, 2400), between(rng, 0.012, 0.025)), 0.4 + rng() * 0.28, between(rng, 0.06, 0.16));
    return x;
  } },
  squish: { lufs: -34, takes: 4, near: 2.2, far: 16, make: (rng) => blend(0.24, [level(shape(filter(pink(0.17, rng), 'band', line([0, 420], [0.06, 300], [0.17, 1050]), 2.6), swell(0.07, 0.17, 1.2))), 0, 1], [bubble(between(rng, 700, 1100), 0.035), 0.12, 0.35], [bubble(between(rng, 900, 1600), 0.03), 0.17, 0.2]) },
  dribble: { lufs: -31, takes: 2, near: 3, far: 18, make: (rng) => {
    // It runs off you as you climb out.
    const x = blank(1.7);
    mix(x, level(shape(band(specks(1.5, (t) => 900 * Math.exp(-t * 2.6) + 20, rng, 2), 1100, 5600), (t) => Math.min(1, t / 0.05))), 0, 0.5);
    for (let i = 0; i < 34; i++) mix(x, bubble(between(rng, 500, 1900), between(rng, 0.015, 0.04)), rng() ** 1.7 * 1.55, between(rng, 0.08, 0.3));
    return x;
  } },

  // --- Loads: they land, settle, and the ground under them gives ---
  'drop-fuel': { lufs: -19, takes: 2, near: 5, far: 40, make: (rng) => blend(1.2, [thump(120, 48, 0.24), 0, 0.9], [strike(jitter(rng, higher(CAN, 0.72, 1.2)), 0.6, 0.0012), 0, 0.9], [level(puff(rng, 350, 1700, 0.002, 0.06)), 0, 0.4], [strike(jitter(rng, higher(CAN, 0.8)), 0.4, 0.002), 0.15, 0.3], [slosh(rng, 0.9), 0.14, 0.9]) },
  'drop-battery': { lufs: -18, takes: 2, near: 5, far: 40, make: (rng) => blend(0.9, [thump(105, 40, 0.34, 0.035), 0, 1.3], [strike(jitter(rng, [[142, 1, 0.13], [236, 0.8, 0.1], [610, 0.8, 0.06], [1240, 0.5, 0.04]]), 0.3, 0.001), 0, 0.9], [level(puff(rng, 300, 1500, 0.002, 0.08)), 0, 0.9], [strike(jitter(rng, higher(TIN, 0.6)), 0.2, 0.0005), 0.03, 0.22], [thump(90, 48, 0.14), 0.16, 0.45]) },
  'drop-propeller': { lufs: -19, takes: 2, near: 5, far: 42, make: (rng) => {
    // Three blades on a round hub: it rocks from one to the next, faster and faster, until it lies.
    const x = blend(1.7, [thump(130, 55, 0.2), 0, 0.8], [level(puff(rng, 500, 2200, 0.001, 0.04)), 0, 0.3]);
    let t = 0;
    for (let i = 0, gap = 0.21; i < 11 && t < 1.2; i++, gap *= 0.84) { mix(x, strike(jitter(rng, higher(PLATE, [0.72, 0.78, 0.75][i % 3], 0.9)), 0.5, 0.0007), t, 0.75 * 0.78 ** i); t += gap; }
    return x;
  } },
  'drop-totem': { lufs: -19, takes: 2, near: 5, far: 36, make: (rng) => blend(1, [thump(110, 46, 0.3), 0, 1.2], [strike(jitter(rng, [[205, 1, 0.1], [470, 0.7, 0.06], [980, 0.35, 0.035]]), 0.25, 0.0009), 0, 0.9], [level(puff(rng, 450, 2200, 0.0015, 0.06)), 0, 0.6],
    // It minds.
    [voiced({ rng, seconds: 0.3, size: 0.72, breath: 0.2, rough: 0.8, pitch: line([0, 128], [0.3, 84]), mouth: [[0, 'u'], [0.3, 'm']], loud: swell(0.05, 0.3, 1) }), 0.13, 0.3], [strike(jitter(rng, higher(CRATE, 1.7)), 0.2, 0.001), 0.2, 0.25]) },
  'drop-earth': { lufs: -26, takes: 3, near: 4, far: 26, make: (rng) => blend(0.4, [thump(95, 45, 0.22), 0, 1], [level(puff(rng, 180, 900, 0.004, 0.1)), 0, 0.7], [shape(band(specks(0.3, 700, rng, 2), 800, 4200), pluck(0.02, 0.3)), 0.02, 1.2]) },

  // --- Parts that wait to be found. You hear them before you see them ---
  'part-fuel': { lufs: -28, takes: 3, near: 5, far: 36, make: (rng) => {
    // A leak: fat drops on tin.
    const x = blank(1.1);
    for (const [t, g] of [[0, 1], [between(rng, 0.5, 0.75), 0.6]]) { mix(x, bubble(between(rng, 230, 300), 0.11), t + 0.012, 0.8 * g); mix(x, strike(jitter(rng, higher(CAN, 1.5, 0.6)), 0.25, 0.0008), t, 0.4 * g); }
    return x;
  } },
  'part-battery': { lufs: -30, takes: 3, near: 5, far: 36, make: (rng) => {
    // A loose wire: it hums up, spits, and falls still.
    const x = shape(tone(100, 1.7, [0.6, 1, 0.5, 0.7, 0.2, 0.3, 0.1, 0.16]), swell(0.9, 1.7, 1.5));
    level(x, 0.45);
    for (const t of [0.9, 0.98, between(rng, 1.05, 1.2)]) mix(x, level(puff(rng, 1500, 7000, 0.0004, between(rng, 0.01, 0.03))), t, between(rng, 0.3, 0.8));
    return x;
  } },
  'part-propeller': { lufs: -29, takes: 3, near: 5, far: 36, make: (rng, k) => {
    // The wind turns it a little. The shaft wants grease.
    const x = blank(1.6);
    mix(x, creak(rng, 0.55, 95, [150, 170, 135][k], 1.9), 0, 0.5);
    mix(x, creak(rng, 0.7, [140, 120, 155][k], 70, 1.7), 0.7, 0.4);
    return mix(x, strike(jitter(rng, higher(PLATE, 0.8)), 0.6, 0.004), 0.62, 0.1);
  } },

  // --- From inside a hiding place, only for whoever is in it ---
  'stir-bush': { lufs: -37, takes: 3, make: (rng) => { const x = leaves(rng, 0.8, 3); mix(x, strike(jitter(rng, [[1150, 1, 0.02], [2600, 0.6, 0.012]]), 0.05, 0.0002), 0.34, 0.9); return mix(x, strike(jitter(rng, [[1500, 1, 0.015], [3100, 0.5, 0.01]]), 0.05, 0.0002), 0.4, 0.5); } },
  'stir-tent': { lufs: -37, takes: 3, make: (rng) => blend(0.8, [cloth(rng, 0.6, 2), 0, 1], [level(shape(filter(pink(0.8, rng), 'band', 260, 1), swell(0.35, 0.8, 1.5))), 0, 0.8]) },
  'stir-locker': { lufs: -37, takes: 3, make: (rng) => blend(0.9, [creak(rng, 0.6, 20, 34, 1.7), 0, 0.5], [filter(strike(jitter(rng, higher(CAN, 0.6)), 0.3, 0.006), 'low', 800), 0.24, 0.13]) },
  'stir-barrel': { lufs: -37, takes: 3, make: (rng) => blend(0.9, [creak(rng, 0.8, 14, 26, 0.7), 0, 1], [strike(jitter(rng, [[128, 1, 0.12], [215, 0.6, 0.09]]), 0.25, 0.003), 0.4, 0.5]) },

  // He has torn your bush or your tent open.
  tear: { lufs: -18, takes: 2, near: 5, far: 46, make: (rng) => {
    const x = blank(0.95);
    mix(x, level(leaves(rng, 0.7, 3)), 0, 0.7);
    mix(x, level(shape(filter(hiss(0.34, rng), 'band', line([0, 900], [0.3, 3600]), 1.4), (t) => swell(0.24, 0.34, 0.8)(t) * (0.55 + 0.45 * Math.sin(t * 330)))), 0, 0.7);
    for (const t of [0.03, 0.11, 0.2]) mix(x, strike(jitter(rng, [[780, 1, 0.03], [1650, 0.8, 0.02], [3000, 0.5, 0.012]], 0.1), 0.08, 0.0002), t, 0.9);
    mix(x, thump(130, 55, 0.18), 0.02, 0.8);
    return mix(x, level(cloth(rng, 0.5, 3)), 0.32, 0.35);
  } },

  // --- He stands there. He has not seen you, or he wants you to think so ---
  'idle-fisherman': { lufs: -28, takes: 3, near: 4, far: 20, make: (rng, k) => {
    // Lungs with water in them.
    // In through the teeth, a gap, and out with a rattle in it. Then his coat drips on whatever he stands on.
    const [into, out] = [0.5 + k * 0.05, 0.75 + k * 0.08];
    const x = blend(1.75, [breathe(rng, into, false, 0.62), 0, 0.75], [breathe(rng, out, true, 0.62), into + 0.13, 1], [voiced({ rng, seconds: out * 0.85, size: 0.62, breath: 0.6, rough: 1, pitch: line([0, 62], [out * 0.85, 46]), mouth: [[0, 'a'], [out * 0.85, 'm']], loud: swell(out * 0.25, out * 0.85, 1.2) }), into + 0.13, 0.7]);
    for (let i = 0; i < 4; i++) mix(x, bubble(between(rng, 180, 330), between(rng, 0.04, 0.07)), into + 0.2 + rng() * out * 0.6, between(rng, 0.25, 0.45));
    for (const [t, g] of [[0.2 + rng() * 0.1, 0.4], [into + out + 0.12, 0.55]]) { mix(x, tick(rng, 1900), t, g * 0.5); mix(x, bubble(between(rng, 1150, 1500), 0.04), t + 0.012, g); }
    return x;
  } },
  'idle-clown': { lufs: -29, takes: 3, near: 4, far: 20, make: (rng, k) => {
    // A blocked nose that whistles, and something he has just thought of.
    const x = blend(1.4, [breathe(rng, 0.8, k % 2 === 0, 0.95), 0, 0.8], [shape(tone((t) => 1560 + 240 * Math.sin(t * 3.4 + k) + 14 * Math.sin(t * 47), 0.75, [1, 0.12]), swell(0.35, 0.75, 1.6)), 0.03, 0.08]);
    // A bell on his collar gives him away, and one shoe.
    for (const [t, g] of [[0.02, 0.5], [0.11, 0.3], [0.17, 0.18]]) mix(x, strike(jitter(rng, [[3150, 1, 0.2], [4980, 0.5, 0.12]], 0.05), 0.3, 0.0005), t, g * 0.5);
    if (k !== 1) mix(x, shape(filter(saw(line([0, 480], [0.05, 830], [0.13, 610]), 0.13), 'band', 1500, 1.6), swell(0.05, 0.13, 1)), 0.62, 0.35);
    for (let i = 0; i < 2 + k; i++) mix(x, voiced({ rng, seconds: 0.11, size: 1.05, breath: 0.5, rough: 0.2, pitch: line([0, 330 - i * 30], [0.11, 270 - i * 30]), mouth: [[0, 'i'], [0.11, 'e']], loud: swell(0.03, 0.11, 1) }), 0.88 + i * 0.15, 0.4);
    return x;
  } },
  'idle-hermit': { lufs: -28, takes: 3, near: 4, far: 20, make: (rng, k) => {
    // Teeth, clicking at a thought, and the bones he wears settling.
    const x = blend(1.4, [voiced({ rng, seconds: 1.1, size: 0.72, breath: 0.25, rough: 0.9, pitch: line([0, 74], [0.6, 82], [1.1, 70]), mouth: [[0, 'm'], [1.1, 'm']], loud: swell(0.5, 1.1, 1.3) }), 0, 0.3]);
    for (let i = 0; i < 5 + k; i++) mix(x, tick(rng, between(rng, 1300, 1700)), 0.1 + i * (0.085 + 0.012 * k) + (i > 2 ? 0.2 : 0), 0.9);
    for (let i = 0; i < 2; i++) mix(x, bone(between(rng, 70, 80), rng), 0.95 + i * 0.13, 0.35);
    return x;
  } },
  // Two short pulls on a bandage, and a breath between the teeth.
  mend: { lufs: -29, takes: 3, near: 3, far: 18, make: (rng, k) => {
    const rub = (up: boolean) => level(shape(band(specks(0.17, 2400, rng, 1.2), 900, up ? 5200 : 3600), swell(0.07, 0.17, 1)));
    return blend(0.66, [rub(true), 0, 1], [rub(false), 0.23, 0.8], [puff(rng, 300, 1400, 0.002, 0.03), 0.4, 0.9], [breathe(rng, 0.24, k % 2 === 0, CHILD), 0.41, 0.6]);
  } },

  // --- He swings, and it is not you. What it hits instead tells you how close it was ---
  'miss-fisherman': { lufs: -18, takes: 2, near: 5, far: 40, make: (rng) => blend(0.8, [level(puff(rng, 1200, 5200, 0.0005, 0.03)), 0, 0.6], [strike(jitter(rng, higher(PLATE, 1.7, 0.7)), 0.6, 0.0004), 0, 0.7], [thump(130, 70, 0.1), 0, 0.5], [level(shape(filter(hiss(0.3, rng), 'band', line([0, 3400], [0.3, 1800]), 3), swell(0.06, 0.3, 1.1))), 0.05, 0.4]) },
  'miss-clown': { lufs: -18, takes: 2, near: 5, far: 40, make: (rng) => blend(0.9, [strike(jitter(rng, [[390, 1, 0.16], [980, 0.8, 0.08], [1720, 0.5, 0.05]]), 0.3, 0.0006), 0, 0.9], [level(puff(rng, 900, 3800, 0.0006, 0.03)), 0, 0.5], [thump(140, 70, 0.12), 0, 0.5],
    // Boing, all the way down the handle.
    [shape(tone((t) => 520 * (1 - 0.5 * t) * (1 + 0.16 * Math.sin(t * (150 - 90 * t))), 0.6, [1, 0.6, 0.4, 0.2]), pluck(0.004, 0.55)), 0.04, 0.4]) },
  'miss-hermit': { lufs: -18, takes: 2, near: 5, far: 40, make: (rng) => {
    const x = blend(0.9, [level(puff(rng, 1300, 4200, 0.0005, 0.02)), 0, 0.7], [strike(jitter(rng, [[240, 1, 0.14], [610, 0.8, 0.09], [1330, 0.5, 0.04]]), 0.3, 0.0006), 0, 0.8], [thump(120, 55, 0.14), 0, 0.6], [level(shape(band(specks(0.3, 900, rng, 2), 900, 4200), swell(0.02, 0.3, 1.2))), 0.03, 0.4]);
    for (let i = 0; i < 4; i++) mix(x, bone(between(rng, 74, 86), rng), 0.12 + i * 0.09 + rng() * 0.03, 0.35 * (1 - i / 5));
    return x;
  } },

  // --- Without words. The same for every survivor ---
  gasp: { lufs: -28, takes: 3, near: 3, far: 18, make: (rng) => blend(0.42, [breathe(rng, 0.34, false, CHILD * 1.05), 0, 1], [grunt(rng, 0.15, 400, 560, 'u', 'a', CHILD, 0.1, 1.1), 0.06, 0.28]) },
  'em-wave': { lufs: -32, takes: 2, near: 3, far: 14, make: (rng) => blend(1.6, [cloth(rng, 1.5, 6), 0, 1], [grunt(rng, 0.26, 330, 430, 'e', 'i', CHILD, 0.05), 0.18, 0.35]) },
  'em-point': { lufs: -31, takes: 2, near: 3, far: 14, make: (rng) => blend(0.6, [cloth(rng, 0.3, 1), 0, 0.8], [grunt(rng, 0.2, 350, 300, 'e', 'e', CHILD, 0.1), 0.16, 0.5]) },
  'em-come': { lufs: -30, takes: 2, near: 3, far: 16, make: (rng) => blend(1, [cloth(rng, 0.9, 4), 0, 0.5], [grunt(rng, 0.17, 310, 330, 'm', 'o', CHILD, 0.05), 0.16, 0.5], [grunt(rng, 0.26, 390, 440, 'o', 'i', CHILD, 0.05), 0.4, 0.55]) },
  'em-hush': { lufs: -31, takes: 2, near: 2.5, far: 10, make: (rng) => shape(blend(1, [filter(hiss(1, rng), 'band', line([0, 2300], [1, 2900]), 1.3)], [filter(hiss(1, rng), 'band', 4600, 1.5), 0, 0.4]), swell(0.16, 1, 1.4)) },
  'em-thumb': { lufs: -30, takes: 2, near: 3, far: 14, make: (rng) => blend(0.6, [cloth(rng, 0.2, 1), 0, 0.5], [grunt(rng, 0.14, 330, 350, 'm', 'm', CHILD, 0.05), 0.12, 0.7], [grunt(rng, 0.2, 440, 460, 'm', 'm', CHILD, 0.05), 0.3, 0.7]) },
  'em-shiver': { lufs: -31, takes: 2, near: 3, far: 14, make: (rng) => {
    const x = blank(2.2);
    for (const [from, n] of [[0.1, 11], [1.05, 9]]) for (let i = 0; i < n; i++) mix(x, tick(rng, 1350), from + i * 0.062 + rng() * 0.008, between(rng, 0.35, 0.8));
    return mix(x, shape(breathe(rng, 1.7, true), (t) => 0.6 + 0.4 * Math.sin(t * 58)), 0.2, 0.6);
  } },
  'em-sit': { lufs: -31, takes: 2, near: 3, far: 14, make: (rng) => blend(1.3, [cloth(rng, 0.45, 3), 0, 0.7], [thump(120, 66, 0.12), 0.38, 0.7], [breathe(rng, 0.75, true), 0.5, 0.6]) },
  'em-tap': { lufs: -29, takes: 3, near: 3, far: 18, make: (rng) => blend(0.2, [thump(170, 95, 0.07), 0, 0.6], [tick(rng, 820), 0, 0.7], [level(puff(rng, 700, 2600, 0.001, 0.03)), 0, 0.4]) },
  // Whoever dances hums the totem's song. Everybody has it in their head by now.
  'em-hum': { lufs: -29, takes: 2, dull: true, near: 4, far: 24, make: (rng, k) => {
    const x = blank(4.2);
    for (const [at, n, long] of TUNE) {
      const seconds = Math.max(0.2, long * 0.26);
      const f = 440 * 2 ** ((n + 12 - (k ? 5 : 0) - 69) / 12);
      if (at * 0.26 + seconds < 4.15) mix(x, sing({ rng, seconds, size: CHILD, breath: 0.12, rough: 0.03, pitch: (t) => f * (1 - 0.05 * Math.exp(-t / 0.03) + 0.007 * Math.sin(t * 34)), mouth: [[0, 'm'], [0.06, k ? 'a' : 'm'], [seconds, 'm']], loud: line([0, 0], [0.04, 1], [seconds * 0.7, 0.7], [seconds, 0]) }), at * 0.26, 1);
    }
    return x;
  } },
  'own-fisherman': { lufs: -20, near: 6, far: 46, make: (rng) => { const x = blank(3.3); mix(x, whet(rng, 0.8), 0.5, 1); mix(x, whet(rng, 0.7, 1.15), 1.7, 1); return x; } },
  'own-clown': { lufs: -21, near: 6, far: 46, make: (rng) => {
    // He bows: bells down, a wait that is too long, bells up.
    const x = blank(3.3);
    for (const [from, n, up] of [[0.35, 9, -1], [1.9, 11, 1]]) for (let i = 0; i < n; i++) mix(x, strike(jitter(rng, [[2400 + up * i * 70, 1, 0.3], [4100, 0.5, 0.18], [6200, 0.2, 0.1]], 0.05), 0.4, 0.0006), from + i * 0.055 + rng() * 0.02, between(rng, 0.2, 0.5));
    return mix(x, voiced({ rng, seconds: 0.5, size: 0.9, breath: 0.3, rough: 0.3, pitch: line([0, 210], [0.25, 300], [0.5, 190]), mouth: [[0, 'u'], [0.5, 'i']], loud: swell(0.2, 0.5, 1) }), 2.5, 0.25);
  } },
  'own-hermit': { lufs: -18, near: 6, far: 50, make: (rng) => {
    const x = blank(3);
    for (const t of [0.95, 1.95]) { mix(x, blow(rng, 0.9, { crack: 0.5, low: 40 }), t, 0.9); for (let i = 0; i < 5; i++) mix(x, bone(between(rng, 72, 86), rng), t + 0.04 + i * 0.06, 0.25); }
    return x;
  } },

  // --- What the totem wants ---
  offer: { lufs: -21, make: (rng) => {
    // Stone leans close to your ear and breathes its four notes in.
    const x = blank(3.6);
    mix(x, creak(rng, 1.3, 11, 17, 0.4), 0, 0.5);
    mix(x, thump(70, 44, 0.4), 0, 0.5);
    [[0.7, 57, 0.28], [0.98, 57, 0.28], [1.26, 62, 0.75], [2.05, 56, 1.3]].forEach(([at, n, long]) => {
      mix(x, choir([n - 12, n], long + 0.35, rng, n === 56 ? 'u' : 'o', { rise: 0.08, fall: 0.3 }), at, 0.55);
      mix(x, level(shape(filter(hiss(long, rng), 'band', 1500, 1.8), swell(long * 0.3, long, 1.3))), at, 0.12);
    });
    return room(x, 0.35, 1.6);
  } },
  // Exactly the same whatever you answered: neither glad nor sorry.
  sworn: { lufs: -21, make: (rng) => room(blend(2, [thump(92, 40, 0.5, 0.05), 0, 1], [strike([[147, 1, 1.1], [220, 0.8, 0.9], [441, 0.3, 0.5]], 1.6, 0.002), 0, 0.5], [level(puff(rng, 300, 1300, 0.002, 0.08)), 0, 0.3], [breathe(rng, 0.9, true, 0.7), 0.35, 0.3]), 0.35, 1.6) },
  debt: { lufs: -22, make: (rng) => {
    // Knuckles on stone, twice, and a stomach.
    const x = blank(2.4);
    for (const [t, g] of [[0, 1], [0.22, 0.75], [0.9, 1], [1.12, 0.75]]) { mix(x, strike(jitter(rng, [[104, 1, 0.22], [208, 0.8, 0.16], [623, 0.3, 0.06]], 0.01), 0.35, 0.001), t, g); mix(x, tick(rng, 900), t, 0.3 * g); }
    return room(mix(x, choir([44], 0.9, rng, 'u', { rise: 0.2, fall: 0.5 }), 1.2, 0.45), 0.35, 1.6);
  } },
  collected: { lufs: -16, make: (rng) => {
    // The mouth shuts on what it was owed.
    const x = blank(3.6);
    mix(x, voiced({ rng, seconds: 0.7, size: 0.6, breath: 0.4, rough: 1, pitch: line([0, 80], [0.6, 150]), mouth: [[0, 'o'], [0.7, 'a']], loud: swell(0.6, 0.7, 1) }), 0, 0.6);
    mix(x, blow(rng, 1, { low: 38 }), 0.7, 1);
    mix(x, strike(jitter(rng, [[210, 1, 0.12], [520, 0.7, 0.06], [1240, 0.4, 0.03]]), 0.3, 0.0004), 0.7, 0.9);
    mix(x, bubble(120, 0.3), 1.25, 0.8);
    mix(x, choir([38, 44, 50], 1.9, rng, 'o', { rise: 0.15, fall: 1.4 }), 1.55, 0.5);
    mix(x, drum(38, rng, 1), 1.55, 0.8);
    return room(x, 0.35, 2);
  } },

  // --- Done, and not now ---
  reach: { lufs: -36, takes: 5, make: (rng) => blend(0.16, [cloth(rng, 0.14, 1), 0, 1], [tick(rng, between(rng, 420, 560)), 0, 0.5]) },
  yes: { lufs: -28, make: (rng) => { const x = blank(0.6); play(x, 0.075, [[0, 74, 4, 0.7], [1, 81, 5]], (n, s) => xylo(n, s, rng), 0.7); return x; } },
  no: { lufs: -27, make: (rng) => blend(0.34, [strike(jitter(rng, [[208, 1, 0.06], [545, 0.9, 0.045], [1090, 0.5, 0.025]], 0.01), 0.14, 0.0015)], [strike(jitter(rng, [[175, 1, 0.07], [458, 0.9, 0.05], [916, 0.5, 0.03]], 0.01), 0.16, 0.0015), 0.11, 0.9]) },
};
