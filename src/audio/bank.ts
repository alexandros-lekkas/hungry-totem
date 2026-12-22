/**
 * Every sound in the game, as a recipe. Each is made once, when the page loads, by worker.ts.
 * `lufs` is how loud it is when it is `near` metres away or closer. Nothing has to be balanced by ear later.
 */
import {
  RATE, between, blank, blend, drive, filter, finish, hiss, level, line, looped, midi, mix, pink, pluck,
  saw, shape, sing, specks, strike, string, swell, tone, type Curve, type Rng, type Throat, type Vowel, type Wave,
} from './dsp';

export interface Recipe {
  lufs: number;
  /** How many different takes, so nothing repeats exactly. */
  takes?: number;
  /** Heard at full strength up to here, in metres. */
  near?: number;
  /** Silent from here. */
  far?: number;
  loop?: boolean;
  /** Nothing in it above 7 kHz, so it is kept at half the speed and takes half the memory. */
  dull?: boolean;
  /** Each take is a different note or stage, so a phone needs all of them. */
  all?: boolean;
  make(rng: Rng, take: number): Wave;
}

type Mode = [number, number, number];
const jitter = (rng: Rng, modes: Mode[], pitch = 0.04, fade = 0.2): Mode[] => {
  const all = 1 + (rng() - 0.5) * 2 * pitch;
  return modes.map(([f, g, t]) => [f * all * (1 + (rng() - 0.5) * 0.02), g * between(rng, 0.7, 1.25), t * (1 + (rng() - 0.5) * fade)]);
};
const band = (x: Wave, lo: Curve, hi: Curve) => filter(filter(x, 'high', lo), 'low', hi);
/** A soft low push of air: the body of most knocks. */
const thump = (from: number, to: number, seconds: number, drop = 0.03) => shape(tone((t) => to + (from - to) * Math.exp(-t / drop), seconds, [1, 0.25, 0.08]), pluck(0.003, seconds));
const puff = (rng: Rng, lo: number, hi: number, rise: number, fall: number) => shape(band(hiss(rise + fall, rng), lo, hi), pluck(rise, fall));

/** A voice at full strength. A bare throat is as quiet as real vocal cords and would vanish in a mix. */
const voiced = (t: Throat): Wave => level(sing(t));

// --- Feet -------------------------------------------------------------------------------------------

type Ground = 'sand' | 'dirt' | 'grass' | 'planks' | 'stone' | 'water' | 'mud';
export const GROUNDS: Ground[] = ['sand', 'dirt', 'grass', 'planks', 'stone', 'water', 'mud'];

/** One contact of a foot with the ground. A step is a heel and then a softer ball of the foot. */
function contact(ground: Ground, rng: Rng, heavy: boolean): Wave {
  const x = blank(heavy ? 0.6 : 0.36);
  const slow = heavy ? 1.7 : 1;
  switch (ground) {
    case 'sand':
      mix(x, shape(band(pink(0.26, rng), 260, heavy ? 1700 : 2600), swell(0.03 * slow, 0.17 * slow, 1.4)), 0, 0.9);
      mix(x, shape(band(specks(0.24, 1500, rng, 2), 900, 4200), swell(0.045, 0.2, 1.2)), 0, 1.5);
      mix(x, thump(heavy ? 92 : 135, heavy ? 50 : 80, 0.08 * slow), 0, 0.35);
      mix(x, puff(rng, 500, 1600, 0.002, 0.03), 0, 0.8);
      break;
    case 'dirt':
      mix(x, thump(heavy ? 96 : 150, heavy ? 48 : 82, 0.11 * slow), 0, 0.75);
      mix(x, puff(rng, 220, 1500, 0.004, 0.075 * slow), 0, 0.85);
      mix(x, puff(rng, 500, 1600, 0.002, 0.05), 0, 2);
      mix(x, shape(band(specks(0.16, 520, rng), 1200, 4800), pluck(0.012, 0.16)), 0.006, 1.6);
      mix(x, shape(band(hiss(0.1, rng), 2000, 5000), swell(0.025, 0.1, 1.3)), 0.012, 0.16);
      break;
    case 'grass':
      mix(x, shape(band(pink(0.2, rng), 300, 1200), swell(0.03 * slow, 0.15 * slow, 1.4)), 0, 0.9);
      mix(x, shape(filter(hiss(0.3, rng), 'band', line([0, 2600], [0.09, 4300], [0.25, 3000]), 0.8), swell(0.05, 0.19 * slow, 1.6)), 0, 0.5);
      mix(x, shape(band(specks(0.24, 700, rng), 1800, 7000), swell(0.05, 0.22, 1.2)), 0, 1.3);
      mix(x, thump(heavy ? 88 : 130, heavy ? 46 : 78, 0.1 * slow), 0.004, 0.45);
      break;
    case 'planks': {
      // Boards over a hollow: a few low woody modes that die fast, and a click from the shoe.
      const b = heavy ? 0.62 : 1;
      mix(x, strike(jitter(rng, [[148 * b, 1, 0.16 * slow], [231 * b, 0.7, 0.13 * slow], [388 * b, 0.5, 0.08], [612 * b, 0.3, 0.05], [1040 * b, 0.16, 0.03], [1730 * b, 0.08, 0.02]], 0.07), 0.4, 0.0012));
      mix(x, puff(rng, 500, 3200, 0.001, 0.022), 0, 0.5);
      mix(x, puff(rng, 500, 1600, 0.0015, 0.04), 0, heavy ? 6 : 4.5);
      mix(x, shape(band(hiss(0.09, rng), 2000, 5000), swell(0.02, 0.09, 1.3)), 0.014, 0.14);
      break;
    }
    case 'stone':
      mix(x, puff(rng, 900, 5200, 0.0008, 0.026 * slow), 0, 0.9);
      mix(x, strike(jitter(rng, [[1350, 0.2, 0.024], [2280, 0.16, 0.018], [3350, 0.1, 0.012]]), 0.08, 0.0003));
      mix(x, thump(heavy ? 120 : 210, heavy ? 62 : 120, 0.055 * slow), 0, heavy ? 0.9 : 0.5);
      mix(x, puff(rng, 1500, 5000, 0.01, 0.07), 0.014, 0.12);
      break;
    case 'water':
      mix(x, splash(rng, heavy ? 0.5 : 0.32, heavy ? 0.7 : 0.4), 0, 1);
      mix(x, thump(heavy ? 100 : 160, heavy ? 60 : 95, 0.08), 0, 0.3);
      break;
    case 'mud': {
      // A suck and a pop: a narrow band that slides up as the boot comes out.
      mix(x, shape(filter(pink(0.2, rng), 'band', line([0, 300], [0.05, 210], [0.17, 760]), 3), swell(0.06, 0.18 * slow, 1.2)), 0, 2.4);
      mix(x, puff(rng, 200, 1300, 0.006, 0.06), 0, 0.8);
      mix(x, bubble(between(rng, 380, 560), 0.05), 0.13, 0.35);
      mix(x, puff(rng, 1800, 4000, 0.002, 0.03), 0.12, 0.6);
      break;
    }
  }
  return x;
}

function step(ground: Ground, rng: Rng, heavy: boolean): Wave {
  const x = blank(heavy ? 0.75 : 0.42);
  mix(x, contact(ground, rng, heavy), 0, 1);
  mix(x, contact(ground, rng, heavy), between(rng, 0.055, 0.075) * (heavy ? 1.9 : 1), heavy ? 0.5 : 0.42);
  if (heavy) {
    // Weight you feel more than hear, with enough overtones for a phone speaker.
    mix(x, thump(82, 41, 0.3, 0.05), 0, 0.95);
    mix(x, shape(band(pink(0.2, rng), 90, 420), pluck(0.006, 0.17)), 0, 0.9);
    mix(x, puff(rng, 280, 1500, 0.002, 0.09), 0, 1);
    mix(x, strike(jitter(rng, [[236, 1, 0.08], [402, 0.6, 0.06], [690, 0.3, 0.04]]), 0.14, 0.0015), 0, 0.5);
    // The heel knocks. This is the part a laptop can play and an ear can place.
    mix(x, strike(jitter(rng, [[560, 1, 0.05], [905, 0.8, 0.04], [1420, 0.5, 0.028]], 0.06), 0.1, 0.0006), 0, 1.5);
    mix(x, puff(rng, 450, 1700, 0.0012, 0.04), 0, 2.4);
  }
  return x;
}

/** An air bubble in water rings, and its pitch climbs as it reaches the surface. */
const bubble = (f: number, seconds: number) => shape(tone((t) => f * (1 + (t / seconds) ** 2 * 0.7), seconds), pluck(0.003, seconds * 1.1));

function splash(rng: Rng, seconds: number, big: number): Wave {
  const x = blank(seconds);
  mix(x, shape(filter(band(hiss(seconds, rng), 380, 7000), 'low', line([0, 6500], [seconds * 0.4, 3000], [seconds, 1100])), pluck(0.006 + big * 0.01, seconds * 0.8)), 0, 0.55);
  mix(x, shape(band(pink(seconds, rng), 120, 700), pluck(0.012, seconds * 0.5)), 0, big);
  for (let i = 0; i < 7 + big * 14; i++) mix(x, bubble(between(rng, 420, 1700), between(rng, 0.02, 0.06)), seconds * 0.12 + rng() ** 1.4 * seconds * 0.7, between(rng, 0.05, 0.2));
  return x;
}

// --- Air, cloth, metal, wood ---------------------------------------------------------------------------

/** Something swung through the air: noise whose pitch rises to the middle of the swing and falls off. */
function whoosh(rng: Rng, seconds: number, low: number, high: number, q: number, peak = 0.45): Wave {
  const mid = seconds * peak;
  const way: Curve = (t) => low + (high - low) * Math.max(0, Math.sin(Math.PI * Math.min(1, t < mid ? (t / mid) * 0.5 : 0.5 + ((t - mid) / (seconds - mid)) * 0.5))) ** 1.5;
  const x = filter(hiss(seconds, rng), 'band', way, q);
  mix(x, filter(hiss(seconds, rng), 'band', (t) => (way as (t: number) => number)(t) * 2.1, q), 0, 0.25);
  return shape(x, swell(mid, seconds, 2.2));
}

const cloth = (rng: Rng, seconds: number, strokes: number) => {
  const x = blank(seconds);
  for (let i = 0; i < strokes; i++) {
    const long = between(rng, 0.09, 0.2);
    mix(x, shape(filter(pink(long, rng), 'band', line([0, between(rng, 700, 1200)], [long, between(rng, 1300, 2600)]), 0.7), swell(long * 0.4, long, 1.5)), (i / strokes) * (seconds - 0.2) + rng() * 0.03, between(rng, 0.5, 1));
  }
  return x;
};

/** Leaves pushed aside: thousands of small ticks in waves. */
const leaves = (rng: Rng, seconds: number, waves: number) => {
  const x = blank(seconds);
  for (let i = 0; i < waves; i++) {
    const long = between(rng, 0.16, 0.32);
    mix(x, shape(band(specks(long, 2600, rng, 2.2), 1500, 7500), swell(long * 0.35, long, 1.3)), (i / waves) * (seconds - 0.3), between(rng, 0.6, 1));
    mix(x, shape(band(hiss(long, rng), 2200, 6000), swell(long * 0.35, long, 1.6)), (i / waves) * (seconds - 0.3), 0.14);
  }
  return x;
};

/** Wood under strain. It sticks and slips many times a second, and the board rings with each slip. */
function creak(rng: Rng, seconds: number, from: number, to: number, body = 1): Wave {
  const slips = blank(seconds);
  let t = 0.02;
  while (t < seconds - 0.05) {
    const u = t / seconds;
    slips[Math.floor(t * RATE)] = between(rng, 0.5, 1);
    t += 1 / (from + (to - from) * u + between(rng, -4, 4) + Math.sin(u * 9) * from * 0.2);
  }
  const x = blank(seconds);
  for (const [f, q, g] of [[310, 9, 1], [540, 11, 0.8], [905, 12, 0.6], [1480, 10, 0.35], [2350, 8, 0.15]]) mix(x, filter(slips, 'band', f * body, q), 0, g);
  return level(shape(x, swell(seconds * 0.4, seconds, 0.8)));
}

const CLAY: Mode[] = [[620, 1, 0.09], [1430, 0.5, 0.05], [2260, 0.2, 0.03]];
const CRATE: Mode[] = [[118, 1, 0.12], [187, 0.8, 0.12], [296, 0.6, 0.09], [447, 0.45, 0.07], [702, 0.3, 0.05], [1180, 0.16, 0.03], [1905, 0.08, 0.02]];
const KEG: Mode[] = [[96, 1, 0.24], [163, 0.75, 0.22], [251, 0.5, 0.16], [402, 0.3, 0.1], [955, 0.14, 0.05]];
const LOG: Mode[] = [[212, 1, 0.08], [467, 0.5, 0.05], [820, 0.25, 0.03], [1490, 0.1, 0.02]];
const CAN: Mode[] = [[287, 0.8, 0.28], [493, 1, 0.34], [811, 0.7, 0.3], [1247, 0.5, 0.22], [1893, 0.34, 0.16], [2719, 0.2, 0.1], [4110, 0.1, 0.06]];
const PLATE: Mode[] = [[618, 1, 0.7], [1009, 0.7, 0.8], [1571, 0.75, 0.6], [2338, 0.5, 0.5], [3227, 0.36, 0.36], [4470, 0.2, 0.22], [6130, 0.1, 0.12]];
const TIN: Mode[] = [[1870, 0.7, 0.1], [2630, 1, 0.13], [3890, 0.7, 0.09], [5240, 0.4, 0.06], [7110, 0.2, 0.04]];

/** Metal parts of the lantern shaking against each other. */
const rattle = (rng: Rng, hits: number, seconds: number) => {
  const x = blank(seconds);
  for (let i = 0; i < hits; i++) mix(x, strike(jitter(rng, TIN, 0.12, 0.5), 0.2, 0.0002), (i / hits) * (seconds - 0.18) + rng() * 0.025, between(rng, 0.25, 1));
  mix(x, strike(jitter(rng, [[930, 1, 0.07], [1460, 0.5, 0.05]], 0.08), 0.12, 0.0008), 0.01, 0.5);
  return x;
};

/** Liquid moving in a half full can. */
const slosh = (rng: Rng, seconds: number) => {
  const x = blank(seconds);
  mix(x, shape(filter(pink(seconds, rng), 'band', line([0, 260], [seconds * 0.4, 620], [seconds, 330]), 2.2), swell(seconds * 0.4, seconds, 1.4)), 0, 1);
  for (let i = 0; i < 5; i++) mix(x, bubble(between(rng, 330, 760), between(rng, 0.04, 0.08)), between(rng, 0.1, seconds - 0.1), 0.12);
  return x;
};

// --- People -----------------------------------------------------------------------------------------------

const CHILD = 1.3;
/** Short sounds of effort and pain: one or two vowels on a falling or rising note. */
const grunt = (rng: Rng, seconds: number, from: number, to: number, a: Vowel, b: Vowel, size = CHILD, rough = 0.25, breath = 0.25) =>
  voiced({
    rng, seconds, size, rough, breath,
    pitch: (t) => from + (to - from) * (t / seconds) ** 0.8 + Math.sin(t * 40) * from * 0.01,
    mouth: [[0, a], [seconds * 0.5, b], [seconds, b]],
    loud: swell(seconds * 0.2, seconds, 1.2),
  });

/** A breath: air in the mouth, not the voice. In is thinner and brighter than out. */
const breathe = (rng: Rng, seconds: number, out: boolean, size = CHILD) => {
  const x = blank(seconds);
  const air = pink(seconds, rng);
  for (const [f, q, g] of out ? [[620, 2.5, 1], [1250, 3, 0.7], [2700, 3, 0.35]] : [[900, 2.5, 0.6], [1900, 3, 0.8], [3300, 3, 0.6]]) mix(x, filter(air, 'band', f * size, q), 0, g);
  return level(shape(x, swell(seconds * (out ? 0.25 : 0.6), seconds, 1.6)));
};

// --- Instruments --------------------------------------------------------------------------------------------

/** Brass gets brighter as it gets louder, and the note is pushed up from slightly below. */
export function tuba(note: number, seconds: number, rng: Rng, hard = 1): Wave {
  const f = midi(note);
  const env = (t: number) => Math.min(1, t / 0.07) ** 1.5 * (t < 0.18 ? 1 : 0.55 + 0.45 * Math.exp(-(t - 0.18) * 3)) * Math.min(1, Math.max(0, (seconds - t) / 0.16));
  const x = saw((t) => f * (1 - 0.03 * Math.exp(-t / 0.03)) * (1 + Math.sin(t * 31) * 0.002), seconds, rng());
  const y = filter(filter(x, 'low', (t) => f * 1.4 + 1050 * hard * env(t) ** 1.6, 0.9), 'low', 1500);
  mix(y, shape(band(pink(0.12, rng), 90, 500), swell(0.02, 0.1)), 0, 0.25 * hard);
  return shape(y, env);
}
/** A rosewood bar tuned like a xylophone: the overtones are an octave and a fifth, and three octaves. */
export const xylo = (note: number, seconds: number, rng: Rng): Wave => {
  const f = midi(note);
  return blend(seconds, [strike([[f, 1, 0.5], [f * 3.01, 0.42, 0.2], [f * 6.2, 0.16, 0.08], [f * 9.7, 0.05, 0.04]], seconds, 0.0005)], [puff(rng, 900, 4500, 0.0006, 0.012), 0, 0.12]);
};
/** Dry bones: like the xylophone, but out of tune with itself and much shorter. */
export const bone = (note: number, rng: Rng): Wave => {
  const f = midi(note);
  return blend(0.3, [strike(jitter(rng, [[f, 1, 0.12], [f * 2.42, 0.6, 0.07], [f * 4.31, 0.35, 0.04], [f * 6.9, 0.18, 0.025]], 0.01), 0.28, 0.0004)], [puff(rng, 1800, 6000, 0.0004, 0.01), 0, 0.25]);
};
/** The comb of a music box, a little out of tune. */
export const box = (note: number, seconds: number, rng: Rng): Wave => {
  const f = midi(note) * (1 + (rng() - 0.5) * 0.009);
  return blend(seconds, [strike([[f, 1, seconds * 0.9], [f * 2.003, 0.2, seconds * 0.5], [f * 5.42, 0.16, 0.35], [f * 9.1, 0.05, 0.1]], seconds, 0.0008)], [puff(rng, 2500, 7000, 0.0005, 0.012), 0, 0.05]);
};
/** Steam organ pipes: nearly pure, breathy, and never quite in tune. */
export function pipe(note: number, seconds: number, rng: Rng): Wave {
  const f = midi(note) * (1 + (rng() - 0.5) * 0.014);
  const env = (t: number) => Math.min(1, t / 0.03) * Math.min(1, Math.max(0, (seconds - t) / 0.06));
  const x = tone((t) => f * (1 + 0.007 * Math.sin(t * 38) - 0.02 * Math.exp(-t / 0.02)), seconds, [1, 0.32, 0.22, 0.05, 0.04]);
  mix(x, filter(hiss(seconds, rng), 'band', Math.min(6000, f * 2), 5), 0, 0.22);
  return shape(x, env);
}
/** A squeezebox: two reeds a few cents apart. */
export function reed(note: number, seconds: number, rng: Rng): Wave {
  const f = midi(note);
  const env = (t: number) => Math.min(1, t / 0.09) * Math.min(1, Math.max(0, (seconds - t) / 0.12)) * (0.85 + 0.15 * Math.sin(t * 9));
  const x = saw(f * 0.9965, seconds, rng());
  mix(x, saw(f * 1.0045, seconds, rng()), 0, 0.9);
  return shape(filter(filter(filter(x, 'low', 2300), 'high', f * 0.8), 'band', 1100, 0.45), env);
}
/** A section of string players, never exactly together. `shiver` makes the bows tremble. */
export function strings(notes: number[], seconds: number, rng: Rng, { rise = 0.5, fall = 0.4, bright = 2200 as Curve, shiver = 0, slide = 0 } = {}): Wave {
  const x = blank(seconds);
  for (const n of notes) for (let v = 0; v < 3; v++) {
    const f = midi(n) * (1 + (v - 1) * 0.0035 + (rng() - 0.5) * 0.002);
    const speed = between(rng, 5, 6.2);
    const at = rng() * 6;
    const voice = saw((t) => f * 2 ** ((slide * t) / seconds / 12) * (1 + 0.0035 * Math.sin(t * speed * 6.28 + at)), seconds, rng());
    if (shiver) { const s = shiver * between(rng, 0.94, 1.06); const p = rng(); shape(voice, (t) => 0.35 + 0.65 * Math.abs(Math.sin(Math.PI * (t * s + p)))); }
    mix(x, voice, 0, 1 / notes.length);
  }
  mix(x, filter(hiss(seconds, rng), 'band', 2600, 0.8), 0, 0.05);
  const y = filter(filter(x, 'low', bright, 0.7), 'high', 90);
  return shape(y, (t) => Math.min(1, t / rise) * Math.min(1, Math.max(0, (seconds - t) / fall)));
}
/** People humming one dark vowel together. */
export function choir(notes: number[], seconds: number, rng: Rng, vowel: Vowel = 'u', { rise = 0.8, fall = 1, slide = 0 } = {}): Wave {
  const x = blank(seconds);
  for (const n of notes) for (let v = 0; v < 2; v++) {
    const f = midi(n) * (1 + (rng() - 0.5) * 0.012);
    const s = between(rng, 4.6, 5.8);
    mix(x, sing({ rng, seconds, size: between(rng, 0.92, 1.02), breath: 0.12, rough: 0.05, pitch: (t) => f * 2 ** ((slide * t) / seconds / 12) * (1 + 0.006 * Math.sin(t * s * 6.28)), mouth: [[0, vowel], [seconds, vowel]], loud: 1 }), 0, 1 / notes.length);
  }
  return shape(x, (t) => Math.min(1, t / rise) ** 1.4 * Math.min(1, Math.max(0, (seconds - t) / fall)));
}
/** A big flat gong: many modes that are not in tune, and the high ones bloom a moment later. */
export function gong(low: number, seconds: number, rng: Rng, bloom = 0.25): Wave {
  const x = blank(seconds);
  const ratios = [1, 1.52, 2.03, 2.71, 3.34, 4.12, 5.08, 6.27, 7.61, 9.2, 11.3, 13.8];
  ratios.forEach((r, i) => {
    const f = low * r * between(rng, 0.985, 1.015);
    const m = strike([[f, 1 / (1 + i * 0.35), seconds * (1.1 / (1 + i * 0.22))], [f * 1.004, 0.6 / (1 + i * 0.35), seconds * (1 / (1 + i * 0.22))]], seconds, 0.003);
    mix(x, shape(m, (t) => 1 - Math.exp(-t / (0.004 + bloom * (i / ratios.length)))));
  });
  mix(x, thump(low * 1.5, low * 0.9, 0.3), 0, 0.8);
  return x;
}
/** A deep skin drum. */
export const drum = (low: number, rng: Rng, seconds = 0.7): Wave => blend(seconds, [thump(low * 2.1, low, seconds, 0.035)], [strike([[low * 1.59, 0.4, 0.18], [low * 2.14, 0.3, 0.14], [low * 2.65, 0.2, 0.1]], 0.4, 0.002)], [puff(rng, 200, 1900, 0.0015, 0.05), 0, 0.5]);
/** A plucked double bass. */
export const pizz = (note: number, seconds: number, rng: Rng): Wave => blend(seconds, [filter(shape(string(midi(note), seconds, rng, { bright: 0.35, fade: 0.992 }), pluck(0.003, seconds)), 'low', 1400), 0, 1.6], [thump(midi(note) * 1.5, midi(note), 0.12), 0, 0.12]);
const shaker = (rng: Rng) => shape(filter(hiss(0.09, rng), 'high', 4200), swell(0.03, 0.09, 1.6));

/** Puts notes on a timeline: [beat, note, beats long, strength]. */
type Note = [beat: number, note: number, long?: number, strong?: number];
export function play(into: Wave, beat: number, notes: Note[], make: (note: number, seconds: number, strong: number) => Wave, gain = 1): void {
  for (const [at, note, long = 1, strong = 1] of notes) mix(into, make(note, long * beat, strong), at * beat, gain * strong);
}
/** A cheap room for music that is mixed ahead of time. */
export function room(x: Wave, amount: number, seconds = 1.6): Wave {
  const wet = blank(x.length / RATE);
  for (const [ms, g] of [[29.7, 0.77], [37.1, 0.74], [41.1, 0.72], [43.7, 0.7], [53.3, 0.66], [61.9, 0.62]]) {
    const n = Math.round((ms / 1000) * RATE);
    const back = 10 ** ((-3 * ms) / 1000 / seconds) * (g > 0 ? 1 : 1);
    const y = new Float32Array(x.length);
    let low = 0;
    for (let i = 0; i < x.length; i++) { low += ((y[i - n] ?? 0) - low) * 0.45; y[i] = x[i] * g + low * back; }
    mix(wet, y, 0, 1 / 6);
  }
  for (const ms of [5.0, 1.7]) {
    const n = Math.round((ms / 1000) * RATE);
    const old = wet.slice();
    for (let i = n; i < wet.length; i++) { wet[i] = -0.7 * old[i] + old[i - n] + 0.7 * wet[i - n]; }
  }
  return mix(x, filter(wet, 'high', 180), 0, amount);
}

// --- The danger notes are D and A flat (26 and 32), as far apart as two notes can be. ---



/** The thud is squeezed so that it does not push everything else down. The edge above it, all that a laptop can play, stays sharp. */
function boot(ground: Ground, rng: Rng): Wave {
  const x = step(ground, rng, true);
  const edge = filter(x.slice(), 'high', 260);
  const low = x.map((v, i) => v - edge[i]);
  return drive(mix(drive(low, 1.6), edge, 0, 2), 1.3);
}
const steps = Object.fromEntries(GROUNDS.flatMap((g): [string, Recipe][] => [
  [`step-${g}`, { lufs: g === 'water' ? -29 : g === 'sand' || g === 'mud' ? -30 : -32, takes: 5, near: 2.2, far: 24, make: (rng) => step(g, rng, false) }],
  [`boot-${g}`, { lufs: -20, takes: 4, near: 7, far: 58, make: (rng) => boot(g, rng) }],
]));

/** Order matters: what is needed first is made first. */
export const BANK: Record<string, Recipe> = {
  // --- Interface: small, dry and wooden ---
  hover: { lufs: -41, takes: 2, make: (rng) => strike(jitter(rng, [[1180, 1, 0.03], [2700, 0.2, 0.02]]), 0.06, 0.0015) },
  click: { lufs: -29, takes: 2, make: (rng) => blend(0.16, [strike(jitter(rng, [[523, 1, 0.09], [1570, 0.3, 0.05], [3230, 0.1, 0.03]], 0.01), 0.15, 0.0008)], [puff(rng, 700, 3000, 0.001, 0.015), 0, 0.2]) },

  // --- The menu, mixed ahead so building the island cannot make it stutter ---
  menu: { lufs: -24, loop: true, dull: true, make: menuMusic },

  ...steps,

  // --- The body ---
  'boot-squelch': { lufs: -27, takes: 3, near: 8, far: 44, make: (rng) => blend(0.3, [contact('mud', rng, false)], [creak(rng, 0.14, 60, 90, 1.6), 0.02, 0.3]) },
  'shoe-squeak': { lufs: -28, takes: 3, near: 8, far: 44, make: (_, k) => {
    // A rubber horn: the pitch is squeezed up and let go.
    const top = [760, 830, 700][k];
    const x = saw(line([0, top * 0.7], [0.03, top], [0.08, top * 0.86], [0.13, top * 0.62]), 0.13, 0.2);
    return shape(filter(filter(x, 'band', 1500, 1.4), 'low', 3400), swell(0.03, 0.13, 1.2));
  } },
  'bone-rattle': { lufs: -28, takes: 3, near: 8, far: 44, make: (rng) => {
    const x = blank(0.34);
    for (let i = 0; i < 5; i++) mix(x, bone(between(rng, 80, 93), rng), i * 0.036 + rng() * 0.02, between(rng, 0.3, 1));
    return x;
  } },
  jump: { lufs: -31, takes: 3, near: 2.5, far: 18, make: (rng) => blend(0.3, [grunt(rng, 0.13, between(rng, 250, 290), 350, 'u', 'a'), 0, 0.5], [cloth(rng, 0.26, 2), 0, 0.7]) },
  land: { lufs: -28, takes: 3, near: 3, far: 26, make: (rng) => blend(0.4, [thump(140, 62, 0.16), 0, 1], [cloth(rng, 0.26, 2), 0.01, 0.8], [contact('dirt', rng, false), 0, 0.6]) },
  slam: { lufs: -19, takes: 3, near: 4, far: 36, make: (rng) => blend(0.7, [thump(120, 44, 0.3, 0.04), 0, 1.1], [puff(rng, 90, 900, 0.004, 0.16), 0, 1.1], [cloth(rng, 0.45, 4), 0.02, 0.8], [thump(100, 55, 0.13), 0.19, 0.4]) },
  dive: { lufs: -28, takes: 2, near: 3, far: 20, make: (rng) => blend(0.45, [whoosh(rng, 0.36, 300, 1300, 1), 0, 1], [cloth(rng, 0.4, 4), 0, 0.5]) },
  slide: { lufs: -28, takes: 2, near: 3, far: 20, make: (rng) => shape(blend(0.55, [band(pink(0.55, rng), 250, 2600), 0, 1], [band(specks(0.55, 1600, rng), 900, 5000), 0, 1.8]), swell(0.08, 0.55, 1.2)) },
  climb: { lufs: -31, takes: 2, near: 2.5, far: 16, make: (rng) => blend(0.5, [contact('stone', rng, false), 0, 0.5], [contact('dirt', rng, false), 0.12, 0.5], [cloth(rng, 0.42, 3), 0.05, 0.7], [grunt(rng, 0.24, 240, 205, 'y', 'u', CHILD, 0.35), 0.1, 0.3]) },
  cloth: { lufs: -40, takes: 4, near: 2, far: 9, make: (rng) => cloth(rng, 0.24, 1) },
  drag: { lufs: -31, takes: 3, near: 3, far: 18, make: (rng) => shape(blend(0.7, [cloth(rng, 0.7, 3), 0, 1], [band(specks(0.7, 700, rng), 500, 3000), 0, 1]), swell(0.3, 0.7, 1)) },
  stroke: { lufs: -28, takes: 4, near: 3, far: 26, make: (rng) => blend(0.8, [shape(splash(rng, 0.75, 0.5), swell(0.16, 0.75, 1)), 0, 1], [bubble(260, 0.1), 0.3, 0.2]) },
  'breath-in': { lufs: -34, takes: 3, near: 1.5, far: 10, make: (rng) => breathe(rng, 0.42, false) },
  'breath-out': { lufs: -31, takes: 3, near: 1.5, far: 10, make: (rng) => blend(0.55, [breathe(rng, 0.5, true)], [grunt(rng, 0.3, 235, 195, 'y', 'y', CHILD, 0.4, 0.8), 0.02, 0.18]) },
  'hush-in': { lufs: -35, takes: 2, make: (rng) => breathe(rng, 0.9, false) },
  'hush-out': { lufs: -34, takes: 2, make: (rng) => shape(breathe(rng, 1.1, true), (t) => 0.75 + 0.25 * Math.sin(t * 52)) },
  oof: { lufs: -25, takes: 4, near: 3, far: 26, make: (rng, k) => grunt(rng, 0.24, [330, 290, 370, 310][k], [190, 170, 215, 180][k], k % 2 ? 'o' : 'a', 'u', CHILD, 0.45, 0.35) },
  wail: { lufs: -19, takes: 3, near: 5, far: 70, make: (rng, k) => {
    // Someone going down: up, a break in the voice, and a long fall.
    const top = [620, 540, 690][k];
    return sing({ rng, seconds: 1.15, size: CHILD, breath: (t) => 0.12 + t * 0.3, rough: line([0, 0.15], [0.3, 0.7], [0.6, 0.2]), pitch: line([0, top * 0.62], [0.1, top], [0.42, top * 0.94], [0.5, top * 0.7], [1.15, top * 0.36]), mouth: [[0, 'a'], [0.45, 'a'], [0.75, 'o'], [1.15, 'u']], loud: line([0, 0], [0.04, 1], [0.45, 0.9], [0.8, 0.45], [1.13, 0]) });
  } },
  heart: { lufs: -24, takes: 1, make: () => {
    // Two valves shutting. The overtones are there for small speakers.
    const beat = (f: number, long: number) => shape(tone((t) => f * (0.72 + 0.28 * Math.exp(-t / 0.025)), long, [1, 0.8, 0.7, 0.5, 0.35, 0.2, 0.1]), swell(0.02, long, 1.8));
    return blend(0.42, [beat(62, 0.14), 0, 1], [beat(74, 0.11), 0.19, 0.62]);
  } },

  // --- What you hold ---
  lantern: { lufs: -40, takes: 5, near: 1.5, far: 14, make: (rng) => rattle(rng, 2 + Math.floor(rng() * 2), 0.26) },
  'lamp-on': { lufs: -32, near: 2, far: 14, make: (rng) => blend(0.6, [rattle(rng, 2, 0.24), 0, 0.5], [shape(filter(hiss(0.5, rng), 'band', line([0, 500], [0.1, 1500], [0.5, 700]), 0.8), swell(0.09, 0.5, 1.5)), 0.08, 0.7]) },
  'lamp-off': { lufs: -33, near: 2, far: 14, make: (rng) => blend(0.45, [breathe(rng, 0.28, true, 1.5), 0, 1], [rattle(rng, 1, 0.2), 0.2, 0.4]) },
  'clank-fuel': { lufs: -31, takes: 4, near: 3, far: 28, make: (rng) => blend(0.5, [strike(jitter(rng, CAN, 0.04), 0.4, 0.0015), 0, 0.4], [slosh(rng, 0.48), 0.02, 0.9]) },
  'clank-battery': { lufs: -32, takes: 4, near: 3, far: 28, make: (rng) => blend(0.4, [strike(jitter(rng, [[178, 1, 0.08], [342, 0.6, 0.06], [1420, 0.24, 0.09], [2590, 0.14, 0.07]], 0.05), 0.3, 0.001)], [rattle(rng, 1, 0.2), 0.05, 0.12]) },
  'clank-propeller': { lufs: -32, takes: 4, near: 3, far: 28, make: (rng) => strike(jitter(rng, PLATE.map(([f, g, t]): Mode => [f, g, t * 0.5]), 0.02), 0.5, 0.0008) },
  'clank-totem': { lufs: -33, takes: 5, near: 3, far: 20, make: (rng) => strike(jitter(rng, [[330, 1, 0.06], [720, 0.5, 0.04], [1390, 0.3, 0.02]]), 0.12, 0.0008) },
  pickup: { lufs: -29, takes: 3, near: 3, far: 18, make: (rng) => blend(0.24, [cloth(rng, 0.2, 1), 0, 1], [strike(jitter(rng, LOG, 0.1), 0.12, 0.001), 0.05, 0.22]) },
  bandage: { lufs: -27, near: 3, far: 14, make: (rng) => blend(0.8, [cloth(rng, 0.7, 5), 0, 1], [shape(band(specks(0.16, 2400, rng, 1.5), 1300, 6500), swell(0.07, 0.16)), 0.5, 1.3]) },
  heal: { lufs: -23, make: (rng) => {
    // A heart comes back: a breath, two warm beats and a small rise.
    const x = blank(1.5);
    mix(x, breathe(rng, 0.45, false), 0, 0.3);
    mix(x, thump(74, 58, 0.16), 0.1, 0.7); mix(x, thump(80, 62, 0.13), 0.28, 0.5);
    play(x, 0.11, [[2, 57, 5], [4, 62, 5], [6, 66, 7]], (n, s) => xylo(n, s, rng), 0.55);
    return room(x, 0.3, 1);
  } },
  found: { lufs: -22, near: 6, far: 40, make: (rng) => {
    const x = blank(1.7);
    play(x, 0.09, [[0, 74, 8], [1, 78, 8], [2, 81, 8], [4, 86, 10]], (n, s) => xylo(n, s, rng), 0.6);
    play(x, 0.09, [[0, 50, 6, 0.7], [4, 57, 8, 0.6]], (n, s) => pizz(n, s, rng), 0.8);
    return room(x, 0.35, 1.2);
  } },
  install: { lufs: -17, near: 7, far: 60, make: (rng) => {
    // A ratchet, a heavy clunk, and two bright notes to say it fits.
    const x = blank(2.1);
    for (let i = 0; i < 6; i++) mix(x, strike(jitter(rng, TIN.map(([f, g, t]): Mode => [f * 0.6, g, t * 0.5]), 0.03), 0.08, 0.0003), i * 0.052, 0.35 + i * 0.05);
    mix(x, strike(jitter(rng, CAN), 0.5, 0.001), 0.42, 0.7);
    mix(x, thump(130, 52, 0.26), 0.42, 1);
    play(x, 0.13, [[4.6, 74, 7], [5.6, 81, 8]], (n, s) => xylo(n, s, rng), 0.55);
    mix(x, tuba(38, 0.8, rng, 0.6), 0.6, 0.35);
    return room(x, 0.2, 1);
  } },
  ripped: { lufs: -19, near: 7, far: 60, make: (rng) => blend(1.1, [creak(rng, 0.5, 90, 40, 1.5), 0, 0.5], [strike(jitter(rng, CAN), 0.5, 0.001), 0.44, 0.7], [strike(jitter(rng, PLATE), 0.6, 0.001), 0.5, 0.25], [thump(120, 50, 0.2), 0.44, 0.7]) },

  // --- Fighting ---
  swish: { lufs: -29, takes: 4, near: 2.5, far: 18, make: (rng) => whoosh(rng, 0.2, 500, between(rng, 1700, 2300), 1.3) },
  punch: { lufs: -19, takes: 4, near: 3, far: 28, make: (rng) => blend(0.32, [puff(rng, 350, 2600, 0.001, 0.035), 0, 0.9], [thump(210, 72, 0.12, 0.018), 0, 1.2], [puff(rng, 120, 700, 0.003, 0.09), 0.002, 0.9], [puff(rng, 600, 1500, 0.0015, 0.05), 0, 4.2], [cloth(rng, 0.2, 1), 0.02, 0.2]) },
  thwack: { lufs: -18, takes: 3, near: 3, far: 30, make: (rng) => blend(0.4, [puff(rng, 250, 1600, 0.002, 0.05), 0, 0.9], [thump(150, 48, 0.2, 0.025), 0, 1.3], [strike(jitter(rng, [[240, 1, 0.08], [395, 0.4, 0.05]]), 0.15, 0.002), 0, 0.3], [puff(rng, 600, 1500, 0.002, 0.06), 0, 6]) },
  swing: { lufs: -18, takes: 3, near: 4, far: 34, make: (rng) => blend(0.62, [whoosh(rng, 0.56, 130, 720, 1.1, 0.52), 0, 1.3], [whoosh(rng, 0.34, 700, 2100, 1.5, 0.6), 0.13, 0.35]) },
  'wind-fisherman': { lufs: -20, takes: 2, near: 5, far: 36, make: (rng) => blend(0.6, [voiced({ rng, seconds: 0.4, size: 0.72, breath: 0.35, rough: 0.8, pitch: line([0, 74], [0.3, 104], [0.4, 90]), mouth: [[0, 'm'], [0.2, 'o'], [0.4, 'm']], loud: swell(0.24, 0.4, 1) }), 0, 1], [strike(jitter(rng, PLATE.map(([f, g, t]): Mode => [f * 1.6, g, t * 0.5])), 0.45, 0.004), 0.05, 0.12]) },
  'wind-clown': { lufs: -20, takes: 2, near: 5, far: 36, make: (rng) => {
    const x = blank(0.55);
    for (let i = 0; i < 4; i++) mix(x, sing({ rng, seconds: 0.11, size: 0.86, breath: 0.25, rough: 0.35, pitch: 170 + i * 36, mouth: [[0, 'i'], [0.11, 'e']], loud: swell(0.03, 0.11, 1) }), i * 0.115, 0.6 + i * 0.14);
    return x;
  } },
  'wind-hermit': { lufs: -20, takes: 2, near: 5, far: 36, make: (rng) => blend(0.6, [breathe(rng, 0.42, false, 0.75), 0, 0.9], [creak(rng, 0.4, 26, 62, 0.8), 0, 0.5]) },
  'hit-fisherman': { lufs: -13, takes: 3, near: 5, far: 48, make: (rng) => blend(0.95, [strike(jitter(rng, PLATE.map(([f, g, t]): Mode => [f * 1.35, g, t])), 0.9, 0.0004), 0, 0.3], [thump(140, 45, 0.28, 0.03), 0, 1.4], [puff(rng, 180, 1900, 0.002, 0.08), 0, 1.2]) },
  'hit-clown': { lufs: -13, takes: 3, near: 5, far: 48, make: (rng, k) => blend(0.7, [strike(jitter(rng, [[262, 1, 0.16], [668, 0.5, 0.09], [1190, 0.25, 0.05]], 0.05), 0.4, 0.001), 0, 1], [thump(150, 46, 0.26, 0.03), 0, 1.3], [puff(rng, 200, 1700, 0.002, 0.06), 0, 1], [puff(rng, 600, 1500, 0.002, 0.05), 0, 3],
    [shape(filter(saw(line([0, 520], [0.04, 980 + k * 60], [0.16, 560]), 0.16), 'band', 1700, 1.5), swell(0.04, 0.16, 1)), 0.03, 0.3]) },
  'hit-hermit': { lufs: -13, takes: 3, near: 5, far: 48, make: (rng) => {
    const x = blend(0.8, [strike(jitter(rng, LOG.map(([f, g, t]): Mode => [f * 0.8, g, t * 2])), 0.4, 0.0006), 0, 1], [thump(145, 45, 0.28, 0.03), 0, 1.4], [puff(rng, 200, 2200, 0.0015, 0.06), 0, 1.1], [puff(rng, 600, 1500, 0.0015, 0.06), 0, 5.5]);
    for (let i = 0; i < 6; i++) mix(x, bone(between(rng, 74, 90), rng), 0.03 + i * 0.05 + rng() * 0.03, 0.3 * (1 - i / 8));
    return x;
  } },
  stunned: { lufs: -19, near: 6, far: 50, make: (rng) => {
    // Dizzy: a small gong whose pitch sways, and bells going round.
    const x = blank(2.2);
    mix(x, shape(tone((t) => 196 * (1 + 0.045 * Math.sin(t * 26) * Math.min(1, t * 3)), 2.1, [1, 0.12, 0.35, 0, 0.1]), pluck(0.004, 2.2)), 0, 0.8);
    for (let i = 0; i < 9; i++) mix(x, box([86, 90, 93][i % 3], 0.5, rng), 0.25 + i * 0.19, 0.2 * (1 - i / 11));
    return x;
  } },
  bonk: { lufs: -17, takes: 3, near: 4, far: 34, make: (rng) => blend(0.34, [strike(jitter(rng, [[430, 1, 0.1], [1010, 0.5, 0.06], [1720, 0.2, 0.03]], 0.08), 0.26, 0.0006), 0, 1], [thump(180, 70, 0.12), 0, 0.8], [puff(rng, 500, 2500, 0.001, 0.02), 0, 0.5]) },
  throw: { lufs: -28, takes: 3, near: 3, far: 20, make: (rng) => blend(0.4, [whoosh(rng, 0.3, 350, 1500, 1.1, 0.35), 0, 1], [grunt(rng, 0.14, 270, 330, 'u', 'a'), 0, 0.25]) },
  grab: { lufs: -31, takes: 3, near: 2.5, far: 14, make: (rng) => blend(0.24, [cloth(rng, 0.2, 1), 0, 1], [thump(180, 110, 0.05), 0.01, 0.4]) },
  crate: { lufs: -20, takes: 4, near: 4, far: 40, make: (rng) => blend(0.45, [strike(jitter(rng, CRATE, 0.08), 0.4, 0.0008)], [puff(rng, 300, 3000, 0.001, 0.03), 0, 0.5], [strike(jitter(rng, CRATE, 0.1), 0.2, 0.001), between(rng, 0.05, 0.09), 0.3]) },
  keg: { lufs: -20, takes: 3, near: 4, far: 40, make: (rng) => blend(0.5, [strike(jitter(rng, KEG, 0.06), 0.5, 0.0012)], [puff(rng, 250, 2200, 0.001, 0.03), 0, 0.4], [slosh(rng, 0.4), 0.06, 0.12]) },
  log: { lufs: -21, takes: 3, near: 4, far: 36, make: (rng) => blend(0.35, [strike(jitter(rng, LOG, 0.08), 0.3, 0.0007)], [thump(120, 55, 0.14), 0, 0.7], [strike(jitter(rng, LOG, 0.1), 0.2, 0.001), 0.08, 0.3]) },
  ball: { lufs: -25, takes: 3, near: 4, far: 30, make: (rng) => shape(blend(0.4, [tone((t) => 155 + 45 * Math.exp(-t / 0.05), 0.36, [1, 0.5, 0.12, 0.2]), 0, 1], [puff(rng, 300, 1500, 0.001, 0.02), 0, 0.5]), pluck(0.002, 0.3)) },
  coconut: { lufs: -23, takes: 4, near: 3.5, far: 32, make: (rng) => blend(0.2, [strike(jitter(rng, CLAY, 0.09), 0.18, 0.0005)], [thump(160, 85, 0.06), 0, 0.5], [puff(rng, 600, 3000, 0.0008, 0.012), 0, 0.3]) },
  fish: { lufs: -25, takes: 2, near: 3, far: 24, make: (rng) => blend(0.24, [puff(rng, 400, 3600, 0.001, 0.05), 0, 1], [thump(190, 95, 0.07), 0, 0.6], [puff(rng, 600, 3000, 0.002, 0.03), 0.08, 0.35]) },
  clang: { lufs: -20, takes: 3, near: 4, far: 40, make: (rng) => blend(0.8, [strike(jitter(rng, CAN), 0.6, 0.0006), 0, 1], [thump(130, 70, 0.1), 0, 0.5]) },
  knock: { lufs: -22, takes: 2, near: 4, far: 34, make: (rng) => blend(0.3, [strike(jitter(rng, [[270, 1, 0.07], [590, 0.6, 0.05], [1220, 0.3, 0.03]]), 0.2, 0.0007)], [thump(120, 60, 0.12), 0, 0.8]) },
  bounce: { lufs: -20, takes: 2, near: 5, far: 40, make: (rng) => {
    const x = shape(tone((t) => 130 + 260 * (t / 0.5) ** 0.6 + 26 * Math.sin(t * 95) * Math.exp(-t * 5), 0.55, [1, 0.5, 0.34, 0.2, 0.1]), pluck(0.008, 0.6));
    return blend(0.6, [x, 0, 0.8], [thump(120, 60, 0.12), 0, 0.8], [creak(rng, 0.25, 70, 160, 1.7), 0, 0.2]);
  } },
  splash: { lufs: -20, takes: 3, near: 5, far: 44, make: (rng) => blend(1.2, [splash(rng, 1.1, 1)], [thump(120, 48, 0.2), 0, 0.7]) },
  plop: { lufs: -26, takes: 2, near: 4, far: 30, make: (rng) => blend(0.6, [bubble(300, 0.12), 0.02, 0.8], [splash(rng, 0.5, 0.3), 0, 0.7]) },

  // --- Tricks and traps ---
  rattle: { lufs: -24, takes: 4, near: 6, far: 48, make: (rng) => {
    // Running with a boat part: loose metal knocking about, on purpose hard to miss.
    const x = blank(0.62);
    for (let i = 0; i < 6; i++) mix(x, strike(jitter(rng, i % 2 ? TIN.map(([f, g, t]): Mode => [f * 0.7, g, t]) : CAN, 0.08), 0.3, 0.0005), i * 0.07 + rng() * 0.03, between(rng, 0.3, 1) * (i % 2 ? 0.4 : 1));
    return x;
  } },
  cough: { lufs: -21, takes: 2, near: 5, far: 34, make: (rng) => {
    const x = blank(0.85);
    for (const [t, g] of [[0, 1], [0.27, 0.7], [0.5, 0.45]]) {
      mix(x, grunt(rng, 0.17, 285, 190, 'a', 'y', CHILD, 0.9, 1.1), t, g);
      mix(x, puff(rng, 700, 3600, 0.002, 0.1), t, 0.35 * g);
    }
    return x;
  } },
  squeak: { lufs: -30, takes: 3, near: 4, far: 22, make: (rng, k) => {
    // A rubber toy pretending to be a bandage.
    const f = [1150, 1290, 1080][k];
    return shape(blend(0.22, [filter(saw(line([0, f * 0.8], [0.05, f * 1.25], [0.12, f], [0.22, f * 0.7]), 0.22), 'band', 2400, 1.6), 0, 1], [filter(hiss(0.22, rng), 'band', 3000, 2), 0, 0.15]), swell(0.05, 0.22, 1.1));
  } },
  pull: { lufs: -24, takes: 3, near: 4, far: 34, make: (rng, k) => {
    // A part jammed in the wreck: it groans, gives a little, and sticks again.
    const x = blank(0.7);
    mix(x, creak(rng, 0.6, [34, 46, 28][k], [82, 96, 110][k], [0.9, 1.1, 0.75][k]), 0, 0.7);
    mix(x, strike(jitter(rng, CAN), 0.3, 0.004), 0.42, 0.3);
    return mix(x, grunt(rng, 0.24, 250, 300, 'u', 'y', CHILD, 0.5), 0.05, 0.22);
  } },
  unlock: { lufs: -19, near: 5, far: 44, make: (rng) => {
    // Clack, and everything that was holding on lets go.
    const x = blank(1.3);
    mix(x, strike(jitter(rng, CAN.map(([f, g, t]): Mode => [f * 1.5, g, t * 0.4])), 0.2, 0.0004), 0, 1);
    mix(x, thump(150, 70, 0.1), 0.02, 0.9);
    for (let i = 0; i < 9; i++) mix(x, strike(jitter(rng, TIN.map(([f, g, t]): Mode => [f * 0.5, g, t])), 0.2, 0.0003), 0.12 + (i / 9) ** 0.8 * 0.45 + rng() * 0.02, 0.45 * (1 - i / 12));
    play(x, 0.1, [[4, 69, 4], [5, 74, 6]], (n, s) => xylo(n, s, rng), 0.4);
    return room(x, 0.2, 1);
  } },
  honk: { lufs: -15, near: 7, far: 80, make: () => {
    const toot = (f: number, long: number) => shape(filter(filter(saw(line([0, f * 0.9], [0.03, f], [long, f * 0.93]), long), 'band', 1050, 1.1), 'low', 2600), (t) => Math.min(1, t / 0.02) * Math.min(1, (long - t) / 0.06));
    return blend(0.75, [toot(349, 0.2)], [toot(277, 0.42), 0.26]);
  } },
  snap: { lufs: -16, takes: 2, near: 5, far: 50, make: (rng) => blend(0.8, [whoosh(rng, 0.12, 900, 3200, 1.5, 0.8), 0, 0.7], [puff(rng, 700, 6000, 0.0006, 0.04), 0.09, 1], [strike(jitter(rng, LOG, 0.1), 0.2, 0.0004), 0.09, 1], [thump(170, 60, 0.12), 0.09, 0.8], [creak(rng, 0.5, 80, 34, 1.4), 0.2, 0.35]) },
  hook: { lufs: -15, takes: 2, near: 6, far: 60, make: (rng) => {
    // The rope runs out through a hand, and the hook sings at the end of it.
    const x = blank(1);
    mix(x, whoosh(rng, 0.3, 400, 2400, 1.4, 0.35), 0, 1.2);
    mix(x, shape(band(specks(0.5, (t) => 240 - t * 260, rng, 1.2), 500, 3600), swell(0.1, 0.5)), 0, 1.4);
    mix(x, strike(jitter(rng, PLATE.map(([f, g, t]): Mode => [f * 1.35, g, t])), 0.7, 0.0004), 0.22, 0.4);
    mix(x, thump(140, 60, 0.14), 0.22, 0.6);
    return x;
  } },
  'wind-hook': { lufs: -20, near: 6, far: 44, make: (rng) => {
    // Round and round over his head, faster each time.
    const x = blank(0.62);
    for (const [t, long] of [[0, 0.24], [0.2, 0.2], [0.37, 0.17], [0.5, 0.12]]) mix(x, whoosh(rng, long, 260, 1100 + t * 1400, 1.8), t, 0.6 + t);
    return x;
  } },
  bite: { lufs: -12, near: 7, far: 70, make: (rng) => {
    const x = blank(1.5);
    mix(x, voiced({ rng, seconds: 0.5, size: 0.62, breath: 0.4, rough: 1, pitch: line([0, 90], [0.3, 190], [0.5, 150]), mouth: [[0, 'o'], [0.3, 'a'], [0.5, 'a']], loud: swell(0.36, 0.5, 1) }), 0, 0.8);
    mix(x, strike(jitter(rng, [[250, 1, 0.09], [560, 0.7, 0.05], [1240, 0.4, 0.03], [2100, 0.2, 0.02]]), 0.3, 0.0004), 0.44, 1.1);
    mix(x, thump(150, 42, 0.3), 0.44, 1.4);
    mix(x, shape(band(specks(0.3, 1500, rng, 1.6), 600, 5000), pluck(0.004, 0.3)), 0.45, 1.6);
    mix(x, voiced({ rng, seconds: 0.6, size: 0.68, breath: 0.2, rough: 1, pitch: line([0, 78], [0.6, 60]), mouth: [[0, 'm'], [0.6, 'm']], loud: swell(0.15, 0.6, 1) }), 0.8, 0.5);
    return x;
  } },
  boo: { lufs: -19, takes: 2, near: 6, far: 50, make: (rng) => {
    const x = blank(1.5);
    mix(x, voiced({ rng, seconds: 1.3, size: 1.05, breath: 1.2, rough: 0.05, pitch: (t) => line([0, 300], [0.25, 520], [1.3, 260])(t) * (1 + 0.03 * Math.sin(t * 38)), mouth: [[0, 'm'], [0.16, 'u'], [1.3, 'u']], loud: swell(0.3, 1.3, 1.3) }), 0, 1);
    mix(x, whoosh(rng, 0.9, 300, 1200, 2.5, 0.4), 0, 0.8);
    return room(x, 0.5, 1.6);
  } },
  whisper: { lufs: -23, near: 30, far: 200, make: (rng) => {
    // Three breathy syllables with no voice in them: somebody is telling the killer something.
    const x = blank(1.3);
    for (const [t, long, a, b, c, d] of [[0, 0.2, 520, 760, 1750, 1200], [0.24, 0.16, 330, 520, 2150, 1700], [0.46, 0.42, 700, 380, 1300, 900]]) {
      const air = hiss(long, rng);
      mix(x, shape(filter(air, 'band', line([0, a], [long, b]), 4), swell(long * 0.35, long, 1.2)), t, 1);
      mix(x, shape(filter(air, 'band', line([0, c], [long, d]), 6), swell(long * 0.35, long, 1.2)), t, 0.9);
      mix(x, shape(filter(hiss(0.07, rng), 'band', 4200, 1.6), swell(0.03, 0.07, 1.3)), t, 0.3);
    }
    return room(x, 0.5, 1.4);
  } },
  rise: { lufs: -19, near: 8, far: 60, make: (rng) => {
    // Falling asleep, backwards: a gasp at the end of a rising breath of voices.
    const x = blank(3.4);
    mix(x, level(choir([57, 62, 69], 2.1, rng, 'o', { rise: 2, fall: 0.06, slide: 3 })), 0, 0.5);
    mix(x, whoosh(rng, 2.1, 200, 1900, 1.8, 0.94), 0, 0.5);
    mix(x, breathe(rng, 0.6, false), 2.06, 0.45);
    play(x, 0.16, [[13, 74, 6], [14, 81, 7]], (n, s) => box(n, s, rng), 0.4);
    return room(x, 0.4, 2);
  } },
  note: { lufs: -27, near: 3, far: 14, make: (rng) => {
    const x = blank(0.5);
    for (let i = 0; i < 5; i++) mix(x, shape(band(specks(0.12, 2100, rng, 1.8), 1600, 8000), swell(0.03, 0.12, 1.2)), i * 0.085 + rng() * 0.02, between(rng, 0.4, 1));
    return x;
  } },

  // --- Hiding ---
  'hide-bush': { lufs: -26, takes: 3, near: 3, far: 26, make: (rng) => leaves(rng, 0.8, 4) },
  'hide-tent': { lufs: -27, takes: 2, near: 3, far: 26, make: (rng) => blend(0.7, [cloth(rng, 0.65, 4), 0, 1], [shape(filter(saw(line([0, 160], [0.3, 420]), 0.3), 'band', 3600, 2), swell(0.2, 0.3)), 0.05, 0.1]) },
  'hide-locker': { lufs: -24, takes: 2, near: 3, far: 34, make: (rng) => blend(0.9, [creak(rng, 0.42, 42, 86, 1.25), 0, 0.5], [strike(jitter(rng, CAN.map(([f, g, t]): Mode => [f * 0.7, g, t * 0.8])), 0.45, 0.002), 0.44, 0.8], [thump(130, 70, 0.1), 0.44, 0.5]) },
  'hide-barrel': { lufs: -25, takes: 2, near: 3, far: 28, make: (rng) => blend(0.7, [shape(band(pink(0.3, rng), 300, 1500), swell(0.15, 0.3)), 0, 0.5], [strike(jitter(rng, KEG), 0.45, 0.0015), 0.27, 1]) },
  search: { lufs: -17, takes: 2, near: 5, far: 46, make: (rng) => blend(0.9, [strike(jitter(rng, CRATE), 0.4, 0.0006), 0, 1], [thump(140, 50, 0.2), 0, 0.8], [creak(rng, 0.35, 110, 50, 1.1), 0.05, 0.35], [strike(jitter(rng, CRATE), 0.3, 0.001), 0.36, 0.5]) },

  // --- The totem. Its words are made in voice.ts as it says them. ---
  eat: { lufs: -20, takes: 2, near: 4, far: 34, make: (rng) => {
    const x = blank(2.3);
    for (let i = 0; i < 4; i++) {
      // Teeth meet, the shell cracks, and the mouth opens wetly.
      mix(x, strike(jitter(rng, [[340, 1, 0.05], [770, 0.6, 0.03], [1500, 0.3, 0.02]]), 0.12, 0.001), i * 0.23, 0.9);
      mix(x, shape(band(specks(0.13, 1300, rng, 1.8), 700, 5200), pluck(0.004, 0.13)), i * 0.23, 1.5 - i * 0.25);
      mix(x, shape(filter(pink(0.1, rng), 'band', line([0, 500], [0.1, 1100]), 3), swell(0.05, 0.1)), i * 0.23 + 0.1, 1.2);
    }
    mix(x, bubble(180, 0.16), 1.02, 0.9);
    // And a burp, because it is that kind of totem.
    mix(x, voiced({ rng, seconds: 0.62, size: 0.72, breath: 0.15, rough: 1, pitch: line([0, 62], [0.2, 84], [0.62, 55]), mouth: [[0, 'u'], [0.12, 'a'], [0.4, 'o'], [0.62, 'm']], loud: swell(0.14, 0.62, 0.9) }), 1.42, 0.8);
    return x;
  } },
  growl: { lufs: -24, takes: 3, near: 4, far: 32, make: (rng) => {
    // An empty stomach: bubbles of gas moving through a tube, so the pitch wanders.
    const x = blank(1.7);
    const path = line([0, 85], [0.35, 150], [0.6, 95], [0.95, 190], [1.3, 110], [1.7, 70]);
    const y = shape(tone((t) => path(t) * (1 + 0.08 * Math.sin(t * 71)), 1.7, [1, 0.7, 0.5, 0.35, 0.2, 0.1]), (t) => 0.3 + 0.7 * Math.abs(Math.sin(t * between(rng, 44, 46) + Math.sin(t * 7) * 3)) ** 1.5);
    mix(x, filter(y, 'band', (t) => path(t) * 3, 1.4), 0, 1);
    for (let i = 0; i < 9; i++) mix(x, bubble(between(rng, 170, 380), between(rng, 0.05, 0.1)), between(rng, 0.1, 1.5), 0.25);
    return shape(x, swell(0.6, 1.7, 0.8));
  } },
  snore: { lufs: -27, takes: 3, near: 4, far: 32, make: (rng, k) => {
    // In through a stone nose, out in a whistle.
    const x = blank(2.4);
    mix(x, voiced({ rng, seconds: 1, size: 0.62, breath: 0.6, rough: 1, pitch: line([0, 46], [1, 62 + k * 4]), mouth: [[0, 'm'], [0.6, 'o'], [1, 'u']], loud: swell(0.7, 1, 1) }), 0, 1);
    mix(x, shape(tone((t) => 620 - 190 * t + 18 * Math.sin(t * 40), 0.9, [1, 0.1]), swell(0.2, 0.9, 1.2)), 1.25, 0.28);
    return mix(x, breathe(rng, 0.9, true, 0.8), 1.2, 0.35);
  } },
  yell: { lufs: -15, takes: 3, near: 9, far: 160, make: (rng, k) => {
    // FEED ME. Two words, the second longer, with a scream on top of the growl.
    const up = [1, 0.94, 1.07][k];
    const drag = [0, 0.1, -0.1][k];
    const pitch = line([0, 150 * up], [0.08, 235 * up], [0.42, 215 * up], [0.5, 170 * up], [0.6, 285 * up], [1.0 + drag, 270 * up], [1.7 + drag * 0.5, 120 * up]);
    const loud = line([0, 0], [0.05, 1], [0.38, 0.9], [0.46, 0.08], [0.52, 0.12], [0.58, 1], [1.2, 0.85], [1.75, 0]);
    const mouth: [number, Vowel][] = [[0, 'e'], [0.1, 'i'], [0.38, 'i'], [0.48, 'm'], [0.54, 'm'], [0.64, 'i'], [1.2, 'e'], [1.75, 'a']];
    const x = sing({ rng, seconds: 1.8, size: 0.78, breath: 0.15, rough: 1, pitch, loud, mouth });
    mix(x, sing({ rng, seconds: 1.8, size: 0.95, breath: 0.25, rough: 0.6, pitch: (t) => pitch(t) * 2.02, loud, mouth }), 0, 0.4);
    mix(x, sing({ rng, seconds: 1.8, size: 0.6, breath: 0.1, rough: 1, pitch: (t) => pitch(t) * 0.5, loud, mouth }), 0, 0.5);
    return filter(drive(level(x), 2.2), 'low', 7000);
  } },

  // --- The boat ---
  crank: { lufs: -16, takes: 4, all: true, near: 9, far: 95, make: (rng, k) => {
    // The cord whirrs, then a few cylinders fire and give up.
    const x = blank(0.62);
    mix(x, shape(filter(saw(line([0, 60], [0.1, 190], [0.2, 90]), 0.2), 'band', 900, 1), swell(0.1, 0.2)), 0, 0.3);
    const fires = 2 + k;
    for (let i = 0; i < fires; i++) mix(x, firing(rng, 0.11), 0.13 + i * (0.098 - k * 0.006), 1 - (i / fires) * 0.55);
    return x;
  } },
  catch: { lufs: -13, near: 12, far: 200, make: (rng) => {
    const x = blank(2.4);
    let t = 0.05;
    let gap = 0.13;
    while (t < 2.3) { mix(x, firing(rng, 0.12), t, Math.min(1, 0.5 + t) * Math.min(1, (2.35 - t) * 2)); t += gap * between(rng, 0.9, 1.1); gap = Math.max(0.052, gap * 0.9); }
    mix(x, horn(0.35), 0.9, 0.32);
    mix(x, horn(0.8), 1.4, 0.32);
    return x;
  } },
  horn: { lufs: -16, near: 12, far: 200, make: () => blend(1.5, [horn(0.4)], [horn(0.8), 0.6]) },
  running: { lufs: -27, near: 11, far: 200, loop: true, dull: true, make: (rng) => {
    const x = blank(2.4);
    for (let t = 0; t < 2.36; t += 0.05) mix(x, firing(rng, 0.09), t + rng() * 0.003, between(rng, 0.7, 1));
    mix(x, band(pink(2.4, rng), 200, 1500), 0, 0.12);
    return looped(filter(x, 'high', 70), 0.4);
  } },

  // --- Fires and machines that never stop ---
  fire: { lufs: -27, near: 3.5, far: 26, loop: true, make: (rng) => {
    const x = shape(filter(pink(6.6, rng), 'band', 210, 0.6), (t) => 0.8 + 0.2 * Math.sin(t * 7.1) * Math.sin(t * 2.3));
    // Pops, rounded off: a lone sharp one would sound like a fault.
    mix(x, drive(filter(specks(6.6, 18, rng, 3), 'band', 2400, 0.9), 3), 0, 0.5);
    for (let i = 0; i < 26; i++) { const t = between(rng, 0, 6.4); mix(x, puff(rng, 700, 5000, 0.0008, between(rng, 0.008, 0.04)), t, between(rng, 0.3, 1.6)); }
    mix(x, band(hiss(6.6, rng), 2500, 6000), 0, 0.03);
    return looped(x, 0.6);
  } },
  lava: { lufs: -27, near: 9, far: 60, loop: true, dull: true, make: (rng) => {
    const x = shape(filter(pink(8, rng), 'low', 130, 0.9), (t) => 0.7 + 0.3 * Math.sin(t * 1.7));
    for (let i = 0; i < 22; i++) mix(x, bubble(between(rng, 60, 130), between(rng, 0.18, 0.4)), between(rng, 0, 7.4), between(rng, 0.1, 0.4));
    return looped(x, 0.8);
  } },
  falls: { lufs: -22, near: 7, far: 60, loop: true, make: (rng) => {
    // A sheet of water landing in a pool: a wide roar that never quite repeats, with gulps in it.
    const x = band(pink(8, rng), 160, 5200);
    mix(x, shape(filter(pink(8, rng), 'band', 420, 0.8), (t) => 0.7 + 0.3 * Math.sin(t * 2.4) * Math.sin(t * 5.3)), 0, 0.8);
    for (let i = 0; i < 60; i++) mix(x, bubble(between(rng, 200, 700), between(rng, 0.04, 0.1)), between(rng, 0, 7.8), between(rng, 0.05, 0.2));
    return looped(x, 0.8);
  } },
  stream: { lufs: -34, near: 4, far: 24, loop: true, make: (rng) => {
    // A brook is mostly bubbles, each one a tiny rising note.
    const x = shape(band(pink(7, rng), 500, 3200), 0.12);
    for (let i = 0; i < 420; i++) mix(x, bubble(between(rng, 480, 1900), between(rng, 0.015, 0.05)), between(rng, 0, 6.9), between(rng, 0.03, 0.16));
    return looped(x, 0.6);
  } },
  frogs: { lufs: -29, near: 9, far: 52, loop: true, dull: true, make: (rng) => {
    // A swamp full of them, each keeping its own time, answering in waves.
    const x = blank(11);
    for (let i = 0; i < 9; i++) {
      const big = i < 5;
      const f = big ? between(rng, 260, 430) : between(rng, 1700, 2500);
      const long = big ? between(rng, 0.2, 0.36) : 0.09;
      const rasp = between(rng, 32, 46);
      const env = swell(long * 0.4, long, 1);
      const call = shape(tone((t) => f * (1 + 0.16 * (t / long)), long, big ? [0.6, 1, 0.7, 0.35, 0.16] : [1, 0.1]), (t) => (big ? 0.12 + 0.88 * Math.max(0, Math.sin(t * 6.283 * rasp)) ** 2 : 1) * env(t));
      const gap = big ? between(rng, 0.9, 1.7) : between(rng, 0.24, 0.4);
      const loud = between(rng, 0.2, 1) * (big ? 1 : 0.3);
      for (let t = rng() * gap; t < 10.6; t += gap * between(rng, 0.9, 1.15)) if (Math.sin(t * 0.6 + i * 1.3) > -0.3) mix(x, call, t, loud);
    }
    for (let i = 0; i < 26; i++) mix(x, bubble(between(rng, 110, 320), between(rng, 0.06, 0.16)), between(rng, 0, 10.7), between(rng, 0.1, 0.5));
    return looped(x, 0.4);
  } },
  draft: { lufs: -28, near: 10, far: 42, loop: true, dull: true, make: (rng) => {
    // Wind through empty rooms: gaps and doorways each hum at a pitch that rises as it blows harder.
    const x = blank(13);
    const blow = (t: number) => 0.5 + 0.28 * Math.sin(t * 0.72) + 0.22 * Math.sin(t * 1.31 + 2);
    for (const [f, q, g] of [[212, 14, 1], [345, 18, 0.8], [598, 24, 0.4]]) mix(x, shape(filter(pink(13, rng), 'band', (t) => f * (0.88 + 0.26 * blow(t)), q), (t) => 0.2 + 0.8 * blow(t) ** 1.6), 0, g * 2.2);
    mix(x, shape(filter(pink(13, rng), 'low', 420), (t) => blow(t) ** 2), 0, 0.25);
    return looped(x, 1);
  } },
  canvas: { lufs: -27, near: 8, far: 36, loop: true, make: (rng) => {
    // Tent cloth: slow billows, and a loose corner that slaps.
    const x = shape(filter(pink(9, rng), 'band', 300, 0.8), (t) => (0.5 + 0.5 * Math.sin(t * 1.4) * Math.sin(t * 0.6)) ** 2);
    for (let t = 0.4; t < 8.3; t += between(rng, 0.7, 2.2)) for (let k = 0; k < 2 + rng() * 3; k++) mix(x, blend(0.14, [puff(rng, 160, 1700, 0.004, 0.07)], [thump(140, 80, 0.09), 0, 0.5]), t + k * between(rng, 0.1, 0.16), between(rng, 0.2, 0.8));
    return looped(x, 0.6);
  } },
  ropes: { lufs: -28, near: 7, far: 36, loop: true, make: (rng) => {
    // A hull against a pier: rope stretches, water slaps under the boards.
    const x = blank(16);
    for (let t = 0.3; t < 14.6; t += between(rng, 1.2, 4.5)) {
      mix(x, creak(rng, between(rng, 0.7, 1.3), between(rng, 16, 30), between(rng, 24, 44), between(rng, 0.7, 1)), t, between(rng, 0.2, 0.45));
      mix(x, shape(band(pink(0.5, rng), 140, 900), swell(0.09, 0.5, 1.5)), t + 0.6, 1.6);
      for (let k = 0; k < 4; k++) mix(x, bubble(between(rng, 200, 620), 0.07), t + 0.65 + rng() * 0.3, 0.2);
    }
    return looped(x, 0.5);
  } },
  hum: { lufs: -36, near: 5, far: 30, loop: true, make: (rng) => {
    // Old mains wiring: 100 Hz and its overtones, with a loose contact.
    const x = shape(tone(100, 6.2, [1, 0.5, 0.35, 0.3, 0.12, 0.16, 0.05, 0.08]), (t) => 0.75 + 0.25 * Math.sin(t * 1.9));
    mix(x, band(specks(6.2, (t) => (Math.sin(t * 2.7) > 0.82 ? 260 : 2), rng), 1800, 6000), 0, 1.1);
    return looped(x, 0.2);
  } },

  // --- The night, in layers. Each is one long take, played twice at different points for left and right. ---
  surf: { lufs: -30, loop: true, make: (rng) => {
    const long = 19;
    const x = blank(long);
    const deep = filter(pink(long, rng), 'low', 260);
    const body = band(pink(long, rng), 200, 1400);
    const foam = band(hiss(long, rng), 1400, 5200);
    // Three waves of different sizes. Each builds, breaks, and drains back over the sand.
    const waves: [number, number, number][] = [[0.6, 1, 6.2], [6.4, 0.7, 5.6], [11.8, 0.88, 6.4]];
    const wave = (t: number, up: number, down: number) => waves.reduce((s, [t0, g, w]) => { const u = (t - t0) / w; return s + (u <= 0 || u >= 1 ? 0 : g * (u < up ? Math.sin((u / up) * Math.PI * 0.5) ** 2 : Math.exp(-(u - up) * down) * (1 - u) ** 0.5)); }, 0);
    mix(x, shape(deep, (t) => 0.35 + wave(t, 0.34, 3)), 0, 0.55);
    mix(x, shape(body, (t) => 0.1 + wave(t - 0.2, 0.36, 3.6)), 0, 0.75);
    mix(x, shape(foam, (t) => 0.02 + wave(t - 0.55, 0.36, 1.8) ** 1.5), 0, 0.6);
    return looped(x, 1);
  } },
  lap: { lufs: -34, loop: true, make: (rng) => {
    // Small water against wood and stones, close by.
    const x = blank(9);
    for (let t = 0.1; t < 8.2; t += between(rng, 0.45, 1.1)) {
      mix(x, shape(filter(pink(0.6, rng), 'band', line([0, 350], [0.25, 900], [0.6, 420]), 1.3), swell(0.2, 0.6, 1.4)), t, between(rng, 0.4, 1));
      for (let i = 0; i < 4; i++) mix(x, bubble(between(rng, 380, 1100), between(rng, 0.03, 0.07)), t + between(rng, 0.05, 0.5), 0.07);
    }
    return looped(x, 0.4);
  } },
  leaves: { lufs: -33, loop: true, make: (rng) => {
    const x = blank(15);
    const gust = (t: number) => 0.45 + 0.35 * Math.sin(t * 0.84) * Math.sin(t * 0.42 + 1) + 0.2 * Math.sin(t * 2.1);
    mix(x, shape(filter(pink(15, rng), 'band', (t) => 380 + 260 * gust(t), 0.6), (t) => 0.4 + gust(t)), 0, 0.9);
    mix(x, shape(band(specks(15, 900, rng, 2.5), 1800, 6500), (t) => Math.max(0, gust(t)) ** 2), 0, 0.8);
    mix(x, shape(band(hiss(15, rng), 2000, 5200), (t) => Math.max(0, gust(t)) ** 2), 0, 0.1);
    return looped(x, 1);
  } },
  crickets: { lufs: -36, takes: 2, all: true, loop: true, make: (rng) => {
    // Each cricket scrapes a file: a burst of short pulses at its own pitch, then a rest.
    const x = blank(12);
    for (let c = 0; c < 6; c++) {
      const f = between(rng, 2600, 5200);
      const near = between(rng, 0.25, 1);
      const pulses = 3 + Math.floor(rng() * 3);
      const rest = between(rng, 0.38, 0.85);
      const chirp = blank(pulses * 0.026 + 0.01);
      for (let p = 0; p < pulses; p++) mix(chirp, shape(tone((t) => f * (1 - t * 0.9), 0.02, [1, 0.06]), swell(0.008, 0.02, 1.3)), p * 0.026, 0.7 + p * 0.1);
      for (let t = rng(); t < 11.8; t += rest * between(rng, 0.93, 1.07)) if (Math.sin(t * 0.55 + c * 1.9) > -0.45) mix(x, chirp, t, near);
    }
    return looped(x, 0.6);
  } },
  chorus: { lufs: -40, loop: true, make: (rng) => {
    // The far-off mass of insects: too many to tell apart, so it shimmers.
    const x = filter(hiss(9, rng), 'band', 5000, 7);
    shape(x, (t) => 0.55 + 0.3 * Math.sin(t * 6.283 * 21) + 0.15 * Math.sin(t * 6.283 * 0.667));
    mix(x, shape(filter(hiss(9, rng), 'band', 3700, 11), (t) => 0.5 + 0.5 * Math.sin(t * 6.283 * 14.4)), 0, 0.7);
    return looped(x, 0.7);
  } },
  night: { lufs: -43, loop: true, dull: true, make: (rng) => {
    // Hardly there: low air, and a note you only notice when it stops.
    const x = filter(filter(pink(14, rng), 'low', 260, 0.7), 'high', 70);
    mix(x, shape(tone(midi(38), 14, [1, 0.4, 0.2, 0.1]), (t) => 0.5 + 0.5 * Math.sin(t * 0.5)), 0, 0.035);
    mix(x, shape(tone(midi(38) * 1.006, 14, [1, 0.4, 0.2]), (t) => 0.5 + 0.5 * Math.cos(t * 0.37)), 0, 0.035);
    return looped(x, 1.2);
  } },
  blood: { lufs: -31, loop: true, dull: true, make: (rng) => {
    // The sky under the blood moon: bowed metal and low voices on the two danger notes.
    const x = choir([38, 44], 13, rng, 'u', { rise: 0.1, fall: 0.1 });
    level(x, 0.5);
    for (const [f, g] of [[311, 0.05], [467, 0.035], [622.5, 0.03], [831, 0.018]]) mix(x, shape(tone((t) => f * (1 + 0.002 * Math.sin(t * 3)), 13), (t) => 0.5 + 0.5 * Math.sin(t * (0.4 + f / 900) + f)), 0, g);
    return looped(filter(x, 'low', 1900), 1.2);
  } },

  // --- One-off sounds in the dark ---
  frog: { lufs: -27, takes: 5, near: 5, far: 45, make: (rng, k) => {
    // Pulses from a throat pouch. Small ones peep, big ones grunt.
    const big = k < 3;
    const f = big ? [340, 410, 290][k] : [1900, 2250][k - 3];
    const x = blank(0.8);
    const calls = big ? 1 + (k % 2) : 2;
    for (let c = 0; c < calls; c++) {
      const long = big ? 0.32 : 0.12;
      mix(x, shape(tone((t) => f * (1 + 0.18 * (t / long)), long, big ? [0.6, 1, 0.7, 0.35, 0.16] : [1, 0.12]), (t) => (big ? 0.15 + 0.85 * Math.max(0, Math.sin(t * 6.283 * 38)) ** 2 : 1) * swell(long * 0.4, long, 1)(t)), c * (big ? 0.42 : 0.2), 1);
    }
    return big ? blend(0.8, [x], [filter(pink(0.8, rng), 'band', 600, 2), 0, 0.001]) : x;
  } },
  owl: { lufs: -28, takes: 2, near: 14, far: 90, make: (rng, k) => {
    const x = blank(2.4);
    const f = [318, 292][k];
    for (const [t, long, g] of [[0, 0.24, 0.7], [0.5, 0.16, 0.6], [0.72, 0.16, 0.6], [1.12, 0.62, 1]]) mix(x, shape(blend(long, [tone((u) => f * (0.95 + 0.07 * Math.sin((u / long) * Math.PI)), long, [1, 0.12, 0.04])], [filter(hiss(long, rng), 'band', f * 1.5, 3), 0, 0.12]), swell(long * 0.35, long, 1)), t, g);
    return x;
  } },
  gull: { lufs: -31, takes: 2, near: 16, far: 90, make: (rng, k) => {
    const x = blank(1.9);
    for (let i = 0; i < 3 + k; i++) {
      const top = between(rng, 1250, 1450);
      mix(x, shape(filter(tone(line([0, top * 0.72], [0.05, top], [0.2, top * 0.82], [0.32, top * 0.6]), 0.32, [0.7, 1, 0.55, 0.3, 0.15]), 'band', 2300, 0.7), swell(0.07, 0.32, 1)), i * 0.4, 1 - i * 0.18);
    }
    return x;
  } },
  beast: { lufs: -27, takes: 3, dull: true, near: 24, far: 160, make: (rng, k) => {
    // Something big, far away. Best not to ask.
    const f = [150, 118, 190][k];
    return sing({ rng, seconds: 2.7, size: 0.62, breath: 0.2, rough: line([0, 0.9], [0.7, 0.35], [2.7, 0.8]), pitch: line([0, f * 0.7], [0.55, f * 1.35], [1.4, f * 1.2], [2.7, f * 0.62]), mouth: [[0, 'u'], [0.6, 'o'], [1.5, 'a'], [2.7, 'u']], loud: swell(0.8, 2.7, 1.3) });
  } },
  twig: { lufs: -27, takes: 3, near: 6, far: 40, make: (rng) => blend(0.3, [strike(jitter(rng, [[980, 1, 0.03], [1860, 0.8, 0.02], [3400, 0.5, 0.012]], 0.12), 0.1, 0.0002)], [puff(rng, 900, 6000, 0.0005, 0.02), 0, 0.8], [shape(band(specks(0.2, 300, rng), 1500, 6000), pluck(0.01, 0.2)), 0.05, 0.8]) },
  rustle: { lufs: -31, takes: 3, near: 5, far: 34, make: (rng) => leaves(rng, 0.7, 3) },
  bat: { lufs: -36, takes: 2, near: 8, far: 30, make: (rng) => {
    const x = blank(0.5);
    for (let i = 0; i < 6; i++) mix(x, shape(tone(line([0, 7200], [0.018, 4300]), 0.02), swell(0.006, 0.02)), i * 0.055 + rng() * 0.02, between(rng, 0.4, 1));
    return x;
  } },
  // What the animals you can see are up to.
  clack: { lufs: -29, takes: 3, near: 3, far: 16, make: (rng) => {
    const x = blank(0.24);
    for (const t of [0, 0.075, 0.13]) mix(x, strike(jitter(rng, [[1450, 1, 0.025], [2650, 0.6, 0.018], [4300, 0.3, 0.01]], 0.1), 0.06, 0.0003), t, between(rng, 0.5, 1));
    return x;
  } },
  flap: { lufs: -28, takes: 3, near: 4, far: 30, make: (rng) => {
    const x = blank(1);
    for (let i = 0; i < 7; i++) mix(x, shape(band(pink(0.1, rng), 250, 2200), swell(0.03, 0.1, 1.4)), 0.02 + i * 0.085 + i * i * 0.004, 1 - i * 0.12);
    return x;
  } },
  hiss: { lufs: -28, takes: 2, near: 4, far: 22, make: (rng) => shape(blend(0.9, [filter(hiss(0.9, rng), 'band', line([0, 2600], [0.3, 4200], [0.9, 3000]), 1.2)], [filter(pink(0.9, rng), 'band', 900, 1.5), 0, 0.5]), swell(0.18, 0.9, 1.3)) },
  squawk: { lufs: -26, takes: 3, near: 4, far: 34, make: (rng, k) => voiced({ rng, seconds: 0.34, size: 1.45, breath: 0.35, rough: 1, pitch: line([0, 420], [0.06, 690 + k * 60], [0.34, 480]), mouth: [[0, 'e'], [0.1, 'a'], [0.34, 'e']], loud: swell(0.07, 0.34, 0.9) }) },
  peep: { lufs: -33, takes: 3, near: 3, far: 16, make: (rng) => {
    const x = blank(0.26);
    for (const t of [0, 0.09, 0.16]) mix(x, shape(tone(line([0, between(rng, 2500, 2900)], [0.05, 3700], [0.08, 2900]), 0.08, [1, 0.25]), swell(0.03, 0.08, 1.2)), t, between(rng, 0.4, 1));
    return x;
  } },
  chatter: { lufs: -26, takes: 3, near: 5, far: 38, make: (rng, k) => {
    const x = blank(0.95);
    for (let i = 0; i < 5 + k; i++) mix(x, voiced({ rng, seconds: 0.1, size: 1.4, breath: 0.3, rough: 0.6, pitch: line([0, 380 + i * 34], [0.05, 560 + i * 40], [0.1, 420]), mouth: [[0, 'u'], [0.05, i % 2 ? 'a' : 'i'], [0.1, 'u']], loud: swell(0.04, 0.1, 1) }), i * 0.115 + rng() * 0.02, 0.5 + 0.5 * Math.sin((i / 6) * Math.PI));
    return x;
  } },
  drip: { lufs: -31, takes: 3, near: 5, far: 26, make: (rng) => blend(0.3, [bubble(between(rng, 700, 1300), 0.05), 0.01, 1], [bubble(between(rng, 900, 1700), 0.04), 0.12, 0.3], [puff(rng, 2000, 6000, 0.0006, 0.008), 0, 0.2]) },
  swampy: { lufs: -28, takes: 3, near: 6, far: 36, make: (rng) => {
    const x = blank(1);
    for (let i = 0; i < 6; i++) mix(x, bubble(between(rng, 110, 330), between(rng, 0.06, 0.16)), between(rng, 0, 0.75), between(rng, 0.3, 1));
    return x;
  } },
  creak: { lufs: -29, takes: 4, near: 6, far: 40, make: (rng, k) => creak(rng, between(rng, 0.8, 1.5), [26, 50, 34, 70][k], [58, 24, 70, 38][k], [1, 0.8, 1.2, 0.9][k]) },
  shutter: { lufs: -25, takes: 2, near: 8, far: 60, make: (rng) => blend(1.3, [creak(rng, 0.7, 40, 66, 1.2), 0, 0.4], [strike(jitter(rng, CRATE), 0.35, 0.0008), 0.72, 1], [strike(jitter(rng, CRATE), 0.3, 0.001), 0.94, 0.4]) },
  groan: { lufs: -27, takes: 2, dull: true, near: 9, far: 60, make: (rng) => blend(2.4, [creak(rng, 2.3, 13, 22, 0.42), 0, 1], [shape(tone((t) => 74 + 9 * Math.sin(t * 2.2), 2.3, [1, 0.5, 0.4, 0.2]), swell(1, 2.3)), 0, 0.12]) },
  chain: { lufs: -31, takes: 2, near: 6, far: 40, make: (rng) => { const x = blank(0.9); for (let i = 0; i < 9; i++) mix(x, strike(jitter(rng, TIN.map(([f, g, t]): Mode => [f * 0.55, g, t])), 0.2, 0.0003), i * 0.075 + rng() * 0.05, between(rng, 0.2, 1)); return x; } },
  static: { lufs: -31, takes: 3, near: 6, far: 36, make: (rng) => {
    // A radio nobody turned off, and something that is nearly a voice in it.
    const x = shape(band(hiss(1.6, rng), 700, 3000), (t) => 0.3 + 0.7 * (Math.sin(t * 31) * Math.sin(t * 7.7) > 0.1 ? 1 : 0.25));
    mix(x, filter(voiced({ rng, seconds: 1.1, size: 1, breath: 0.3, rough: 0.4, pitch: (t) => 135 + 20 * Math.sin(t * 8), mouth: [[0, 'a'], [0.25, 'i'], [0.45, 'o'], [0.7, 'e'], [1.1, 'u']], loud: (t) => Math.max(0, Math.sin(t * 17)) * swell(0.5, 1.1)(t) }), 'band', 1500, 1), 0.25, 0.5);
    return shape(x, swell(0.4, 1.6, 0.7));
  } },
  oldbox: { lufs: -31, near: 9, far: 60, make: (rng) => {
    // A broken music box in the circus. One tooth is missing and the spring is running down.
    const x = blank(6.4);
    let t = 0;
    [[74, 1], [81, 1], [80, 1], [77, 1], [0, 1], [76, 1], [74, 2], [80, 1], [77, 1], [74, 3]].forEach(([n, long], i) => { if (n) mix(x, box(n, 1.5, rng), t, 0.9); t += long * 0.34 * (1 + i * 0.045); });
    return x;
  } },
  prayer: { lufs: -29, near: 8, far: 50, make: (rng) => choir([38, 45, 50], 4.6, rng, 'o', { rise: 1.6, fall: 2 }) },

  // --- Danger. Quiet notes that pile up as the killer comes. ---
  // Short, so there is silence between them, and with enough brass in it for a phone.
  'toe-low': { lufs: -27, make: (rng) => tuba(26, 0.26, rng, 2.2) },
  'toe-high': { lufs: -26.5, make: (rng) => tuba(32, 0.26, rng, 2.2) },
  shiver: { lufs: -29, loop: true, make: (rng) => looped(shape(strings([62, 68, 69], 6.6, rng, { rise: 0.01, fall: 0.01, bright: (t) => 1500 + 1300 * Math.sin(t * 0.52) ** 2, shiver: 11 }), (t) => 0.45 + 0.55 * Math.sin(t * 0.52) ** 2), 0.6) },
  'chase-low': { lufs: -22, takes: 2, make: (rng, k) => blend(0.4, [drum(58, rng, 0.35)], [pizz(k ? 44 : 38, 0.36, rng), 0, 0.7]) },
  'chase-high': { lufs: -29, takes: 4, all: true, make: (rng, k) => xylo([74, 80, 77, 73][k], 0.35, rng) },
  shriek: { lufs: -26, takes: 2, make: (rng, k) => {
    // Violins behind you: a cluster that scrapes upward and is cut off.
    const x = strings(k ? [80, 81, 86, 87] : [81, 82, 87, 88], 1.15, rng, { rise: 0.012, fall: 0.5, bright: 4200, shiver: 15, slide: k ? -1.2 : 1.2 });
    mix(x, drum(52, rng), 0, 0.9);
    return room(drive(level(x), 1.4), 0.3, 1.4);
  } },

  // --- Each killer hums as it walks. You hear it before you see it. ---
  'song-fisherman': { lufs: -19, takes: 2, near: 14, far: 75, make: (rng, k) => {
    // A sea shanty on a wet squeezebox that ends on the wrong note.
    const x = blank(4.6);
    play(x, 0.3, k ? [[0, 62, 2], [2, 60, 1], [3, 58, 2], [5, 57, 1], [6, 56, 5]] : [[0, 50, 1], [1, 57, 2], [3, 57, 1], [4, 60, 1.5], [5.5, 57, 0.5], [6, 53, 2], [8, 56, 5]], (n, s) => mix(reed(n, s, rng), filter(reed(n + 12, s, rng), 'band', 1150, 1), 0, 0.7), 0.7);
    mix(x, strike([[523, 1, 2.2], [1190, 0.4, 1.4], [1720, 0.3, 0.9], [2830, 0.12, 0.5]], 2.4, 0.002), 2, 0.12);
    return room(x, 0.3);
  } },
  'song-clown': { lufs: -22, takes: 2, near: 14, far: 75, make: (rng, k) => {
    // Three beats of fairground organ, slightly too slow.
    const x = blank(4.6);
    play(x, 0.23, k ? [[0, 86, 1], [1, 85, 1], [2, 86, 1], [3, 82, 1], [4, 81, 1], [5, 82, 1], [6, 80, 6]] : [[0, 74, 1], [1, 77, 1], [2, 81, 1], [3, 86, 2], [5, 81, 1], [6, 80, 2], [8, 77, 1], [9, 74, 5]], (n, s) => pipe(n, s * 0.92, rng), 0.6);
    play(x, 0.23, [[0, 50, 1], [1, 62, 0.6, 0.5], [2, 62, 0.6, 0.5], [3, 45, 1], [4, 61, 0.6, 0.5], [5, 61, 0.6, 0.5], [6, 44, 1], [7, 60, 0.6, 0.5], [8, 60, 0.6, 0.5]], (n, s) => pipe(n, s, rng), 0.45);
    return room(x, 0.3);
  } },
  'song-hermit': { lufs: -19, takes: 2, near: 14, far: 75, make: (rng, k) => {
    // Bones tapped together, and a throat that hums underneath.
    const x = blank(4.6);
    play(x, 0.17, k ? [[0, 74], [2, 74], [3, 80], [6, 79], [7, 74], [10, 68], [12, 74]] : [[0, 74], [1, 74], [3, 77], [4, 80], [6, 74], [9, 74], [10, 74], [12, 73], [13, 68]], (n) => mix(bone(n, rng), bone(n + 12, rng), 0.004, 0.6), 0.8);
    mix(x, voiced({ rng, seconds: 4, size: 0.7, breath: 0.1, rough: 0.9, pitch: (t) => 73.4 * (1 + 0.01 * Math.sin(t * 20)), mouth: [[0, 'm'], [1.2, 'o'], [2.2, 'm'], [3.1, 'u'], [4, 'm']], loud: swell(1.8, 4, 1) }), 0.1, 0.3);
    return room(x, 0.35);
  } },

  // --- Moments ---
  // Friends often sit in one room, so a traitor sounds like everybody else.
  'role-survivor': { lufs: -21, make: (rng) => landing(rng) },
  'role-killer': { lufs: -18, make: (rng) => {
    const x = blank(4.4);
    play(x, 0.42, [[0, 26, 1.7, 0.8], [2, 32, 1.7, 0.9], [4, 26, 5, 1]], (n, s) => tuba(n, s, rng, 1.2), 0.8);
    play(x, 0.42, [[4, 38, 5, 0.5], [4, 44, 5, 0.5]], (n, s) => tuba(n, s, rng, 1), 0.7);
    mix(x, drum(46, rng), 0, 0.7); mix(x, drum(46, rng), 0.84, 0.8); mix(x, drum(41, rng, 1), 1.68, 1.1);
    return room(x, 0.35);
  } },
  loosed: { lufs: -20.5, make: (rng) => {
    // The killer is let go: a bell, and something exhales.
    const x = gong(98, 3.6, rng, 0.5);
    level(x, 0.8);
    mix(x, breathe(rng, 1.6, true, 0.6), 0.5, 0.35);
    mix(x, tuba(26, 1.8, rng, 0.9), 0.1, 0.5);
    return x;
  } },
  moon: { lufs: -14.5, make: (rng) => {
    // Bowed metal swelling into a gong, and a choir that slides down out of tune.
    const x = blank(6.4);
    const bow = blank(1.9);
    for (const f of [233, 311, 466, 831, 1107]) mix(bow, tone((t) => f * (1 + 0.004 * Math.sin(t * 22)), 1.9, [1, 0.2]), 0, 0.2);
    mix(x, shape(bow, (t) => (t / 1.9) ** 3 * Math.min(1, (1.9 - t) / 0.05)), 0, 0.7);
    mix(x, gong(58, 4.6, rng, 0.7), 1.8, 0.55);
    mix(x, drum(38, rng, 1.2), 1.8, 1.3);
    mix(x, level(choir([50, 56, 62, 68], 4.4, rng, 'a', { rise: 0.35, fall: 2.4, slide: -1.6 })), 1.85, 0.42);
    mix(x, shape(tuba(26, 4.4, rng, 1.3), (t) => Math.max(0, 1 - t / 4.4) ** 1.2), 1.8, 0.5);
    return room(x, 0.4, 2.4);
  } },
  hurt: { lufs: -20, make: (rng) => {
    // One heart gone: a string snaps and two notes sink.
    const x = blank(1.2);
    mix(x, shape(string(midi(50), 0.7, rng, { bright: 0.9, fade: 0.985 }), (t) => Math.min(1, (0.7 - t) / 0.08)), 0, 0.8);
    play(x, 0.17, [[0.4, 68, 3], [1.5, 62, 5]], (n, s) => xylo(n, s, rng), 0.5);
    return room(x, 0.3);
  } },
  down: { lufs: -18, make: (rng) => {
    const x = blank(2.6);
    play(x, 0.3, [[0, 50, 1], [1, 49, 1], [2, 48, 1], [3, 44, 4]], (n, s) => tuba(n, s, rng, 0.9), 0.7);
    mix(x, drum(44, rng), 0, 0.7);
    return room(x, 0.4);
  } },
  ghost: { lufs: -20, make: (rng) => {
    const x = blank(4.2);
    mix(x, whoosh(rng, 2.2, 250, 1500, 2.5, 0.6), 0, 0.6);
    mix(x, level(choir([62, 69], 3, rng, 'u', { rise: 1, fall: 1.4, slide: 2 })), 0.6, 0.3);
    play(x, 0.3, [[3, 86, 4], [4, 81, 4], [5, 80, 4], [6, 74, 6]], (n, s) => box(n, s, rng), 0.35);
    return room(x, 0.5, 2.2);
  } },
  ghostbox: { lufs: -31, loop: true, make: (rng) => {
    // What the dead hear: a slow music box.
    const x = blank(17);
    play(x, 0.62, [[0, 74, 4], [2, 81, 4], [3, 80, 3], [4, 77, 4], [7, 74, 4], [8, 76, 3], [9, 77, 4], [12, 69, 4], [14, 74, 4], [15, 73, 3], [16, 68, 4], [19, 74, 4], [20, 70, 4], [23, 69, 3]], (n, s) => box(n, s, rng), 0.6);
    return looped(room(x, 0.5, 2.4), 1);
  } },
  revive: { lufs: -20, near: 6, far: 45, make: (rng) => {
    const x = blank(2);
    mix(x, breathe(rng, 0.5, false), 0, 0.35);
    play(x, 0.12, [[2, 62, 5], [3, 66, 5], [4, 69, 5], [5, 74, 9]], (n, s) => xylo(n, s, rng), 0.6);
    play(x, 0.12, [[2, 38, 6], [5, 50, 8]], (n, s) => pizz(n, s, rng), 0.7);
    return room(x, 0.35, 1.2);
  } },
  news: { lufs: -24, make: (rng) => room(blend(1.4, [strike([[392, 1, 1.1], [1078, 0.4, 0.6], [2117, 0.2, 0.3]], 1.3, 0.001)], [drum(66, rng, 0.4), 0, 0.3]), 0.3) },
  'news-good': { lufs: -24, make: (rng) => { const x = blank(1.4); play(x, 0.13, [[0, 62, 6], [1, 69, 7]], (n, s) => xylo(n, s, rng), 0.6); return room(x, 0.35); } },
  'news-bad': { lufs: -24, make: (rng) => { const x = blank(1.6); play(x, 0.2, [[0, 56, 3], [1, 50, 6]], (n, s) => box(n, s, rng), 0.6); mix(x, drum(60, rng, 0.4), 0.2, 0.25); return room(x, 0.4); } },
  escape: { lufs: -18, dull: true, make: escapeMusic },
  win: { lufs: -17, make: (rng) => {
    // Brass and bars, relieved and a bit silly.
    const x = blank(6);
    const b = 0.19;
    play(x, b, [[0, 74], [1, 78], [2, 81], [3, 86, 2], [5, 83], [6, 86, 3], [10, 81], [11, 83], [12, 81], [13, 78], [14, 74, 2], [18, 86, 4]], (n, s) => xylo(n, s + 0.35, rng), 0.5);
    play(x, b, [[0, 38, 1.5], [3, 45, 1.5], [6, 43, 1.5], [9, 38, 1.5], [10, 45, 1.5], [14, 38, 1.5], [16, 33, 1], [17, 37, 1], [18, 38, 5]], (n, s) => tuba(n, s, rng, 1), 0.6);
    play(x, b, [[6, 62, 3], [6, 67, 3], [10, 62, 3], [10, 66, 3], [18, 62, 5], [18, 66, 5], [18, 69, 5]], (n, s) => reed(n, s, rng), 0.3);
    for (const t of [0, 3, 6, 10, 14, 18]) mix(x, drum(60, rng, 0.4), t * b, 0.5);
    mix(x, gong(330, 2, rng, 0.05), 18 * b, 0.1);
    return room(x, 0.3);
  } },
  lose: { lufs: -18, make: (rng) => {
    // The sad tuba, with a wobble on the last note.
    const x = blank(6);
    play(x, 0.42, [[0, 50, 1], [1, 49, 1], [2, 48, 1]], (n, s) => tuba(n, s, rng, 1), 0.7);
    const last = saw((t) => midi(47) * (1 + 0.035 * Math.sin(t * 27) * Math.min(1, t)) * 2 ** (-Math.max(0, t - 1.3) / 5), 2.4);
    mix(x, shape(filter(last, 'low', 900), (t) => Math.min(1, t / 0.07) * Math.min(1, (2.4 - t) / 0.9)), 1.26, 0.6);
    play(x, 0.42, [[4, 62, 2, 0.5], [5, 68, 2, 0.5], [9.4, 26, 3, 0.8]], (n, s) => (n < 40 ? pizz(n + 12, s, rng) : xylo(n, s + 0.4, rng)), 0.6);
    return room(x, 0.4, 2);
  } },

  // --- What the air itself does ---
  'air-night': { lufs: -20, takes: 2, make: (rng) => impulse(rng, 1.5, 2600, 0.012) },
  'air-room': { lufs: -20, takes: 2, make: (rng) => impulse(rng, 0.55, 4200, 0.003) },
};

/** You have arrived. */
function landing(rng: Rng): Wave {
  const x = blank(4);
  play(x, 0.2, [[0, 62, 4], [2, 69, 4], [4, 74, 4], [6, 78, 4, 0.9], [8, 76, 5], [11, 73, 8, 0.8]], (n, s) => xylo(n, s + 0.4, rng), 0.6);
  play(x, 0.2, [[0, 38, 4], [4, 45, 4], [8, 40, 4], [11, 45, 6]], (n, s) => pizz(n, s, rng), 0.9);
  return room(x, 0.4);
}

/** The boat's horn: two reeds a fifth apart, in a tin funnel. */
const horn = (long: number): Wave => shape(filter(blend(long, [saw(midi(45), long)], [saw(midi(52) * 1.003, long), 0, 0.8]), 'low', 1100, 0.9), (u) => Math.min(1, u / 0.05) * Math.min(1, (long - u) / 0.12));

/** One cylinder of a small old engine. */
function firing(rng: Rng, seconds: number): Wave {
  return blend(seconds, [thump(between(rng, 105, 125), 52, seconds, 0.02), 0, 1], [puff(rng, 150, 1300, 0.002, seconds * 0.5), 0, 0.8], [strike([[340, 0.3, 0.05], [780, 0.2, 0.03]], 0.08, 0.001)]);
}

/** What a clap would leave behind: scattered early echoes, then a tail that gets darker. */
function impulse(rng: Rng, seconds: number, bright: number, gap: number): Wave {
  const x = shape(hiss(seconds, rng), (t) => (t < gap ? 0 : Math.exp((-6.9 * t) / seconds) * Math.min(1, (t - gap) / 0.03)));
  for (let i = 0; i < 9; i++) x[Math.floor((gap + rng() ** 1.5 * 0.09) * RATE)] += (rng() < 0.5 ? -1 : 1) * between(rng, 0.8, 2.4);
  return filter(filter(x, 'low', line([0, bright], [seconds, bright * 0.25])), 'high', 160);
}

/** A slow waltz for tuba and xylophone. Thirty-two bars, then round again. */
function menuMusic(rng: Rng): Wave {
  const beat = 0.5;
  const bars = 24;
  const x = blank(bars * 3 * beat + 3);
  // D minor, with the flat fifth creeping in where a happier tune would settle.
  const bass = [38, 45, 38, 45, 43, 38, 44, 45, 38, 45, 34, 41, 43, 44, 45, 38, 46, 41, 43, 38, 44, 44, 45, 45];
  const chords = [[62, 65], [62, 65], [62, 65], [61, 67], [62, 70], [62, 65], [62, 68], [61, 67], [62, 65], [62, 65], [62, 65], [60, 65], [62, 70], [62, 68], [61, 67], [62, 65], [62, 65], [60, 65], [62, 70], [62, 65], [62, 68], [60, 68], [61, 67], [61, 67]];
  bass.forEach((n, bar) => {
    play(x, beat, [[bar * 3, n, 0.95, 0.8]], (m, s) => tuba(m, s, rng, 0.6), 0.36);
    for (const c of chords[bar]) play(x, beat, [[bar * 3 + 1, c, 0.7, 0.8], [bar * 3 + 2, c, 0.7, 0.6]], (m, s) => pizz(m, s, rng), 0.4);
  });
  const tune: Note[] = [
    [0, 74, 2], [2, 77], [3, 81, 2], [5, 80], [6, 77, 2], [8, 74], [9, 73, 3], [12, 74, 1], [13, 70, 1], [14, 67, 1], [15, 65, 2], [17, 69], [18, 68, 3], [21, 69, 3],
    [24, 74, 2], [26, 77], [27, 81, 2], [29, 82], [30, 86, 2], [32, 82], [33, 81, 3], [36, 79, 1], [37, 77, 1], [38, 74, 1], [39, 80, 3], [42, 73, 2], [44, 76], [45, 74, 3],
  ];
  play(x, beat, tune, (n, s) => xylo(n, Math.max(0.7, s), rng), 0.6);
  // The second half is a music box, further away.
  const far: Note[] = [[48, 82, 2], [50, 81], [51, 77, 3], [54, 79, 2], [56, 77], [57, 74, 3], [60, 80, 2], [62, 77], [63, 72, 2], [65, 68], [66, 73, 3], [69, 76, 1], [70, 73, 1], [71, 69, 1]];
  play(x, beat, far, (n, s) => box(n, s + 0.8, rng), 0.42);
  // Voices very far away hold it all together.
  mix(x, level(choir([50, 57], 16, rng, 'u', { rise: 5, fall: 5 }), 0.1), 6 * beat, 1);
  mix(x, level(choir([50, 57], 12.5, rng, 'u', { rise: 3, fall: 4 }), 0.12), 48 * beat, 1);
  for (let bar = 0; bar < bars; bar += 1) if (bar % 4 === 3) mix(x, shaker(rng), (bar * 3 + 2.5) * beat, 0.05);
  // The tail of the last bar rings into the first.
  const wet = room(x, 0.4, 2.2);
  const long = Math.round(bars * 3 * beat * RATE);
  const y = wet.slice(0, long);
  for (let i = long; i < wet.length; i++) y[i - long] += wet[i];
  return y;
}

/** How long the boat waits, in seconds. The tune ends when it goes. */
export const HOLD_OUT = 45;

/** The boat is about to leave: a drum, then a tuba, then everyone, faster and faster until it does. */
function escapeMusic(rng: Rng): Wave {
  const x = blank(HOLD_OUT + 1);
  const end = HOLD_OUT - 0.25;
  // The same few hits are used all the way through. Making each one again would take a phone a second.
  const low = drum(50, rng, 0.35);
  const high = drum(72, rng, 0.3);
  const shake = shaker(rng);
  const bars = [74, 77, 80, 81, 86, 81, 80, 77].map((n) => xylo(n, 0.4, rng));
  let t = 0;
  let n = 0;
  while (t < end) {
    const u = t / HOLD_OUT;
    const gap = 0.34 - 0.18 * u ** 1.2;
    const beat = n % 4;
    mix(x, beat ? high : low, t, (beat ? 0.4 : 0.9) * (0.65 + 0.35 * u));
    if (u > 0.12) mix(x, tuba([38, 38, 44, 38][beat] + (n % 16 > 11 ? 1 : 0) + (u > 0.7 ? 1 : 0), gap * 0.85, rng, 0.8), t, 0.4);
    if (u > 0.3 && n % 2) mix(x, shake, t, 0.16);
    if (u > 0.45) mix(x, bars[n % 8], t, 0.2 + 0.16 * u);
    t += gap;
    n++;
  }
  mix(x, strings([62, 68], 14, rng, { rise: 11, fall: 0.2, bright: 2400, shiver: 12, slide: 1 }), end - 14, 0.25);
  // It creeps in and ends on top of everything.
  shape(x, (at) => 0.42 + 0.58 * Math.min(1, at / (HOLD_OUT * 0.85)) ** 1.5);
  mix(x, drum(41, rng, 0.9), end, 1.2);
  return room(x, 0.2, 1);
}

export function render(name: string, take: number, rng: Rng): Wave {
  const r = BANK[name];
  return finish(r.make(rng, take), r.lufs, r.loop);
}

/** What the first minute of a match cannot do without. */
const FIRST = [/^(click|hover|heart|swing|swish|punch|loosed|hurt)$/, /^(boot|step)-/, /^(role|wind|hit)-/, /^toe-/, /^chase-/, /^(shriek|crickets|leaves|night|surf|chorus|yell|eat|pickup|found)$/, /^song-/, /^air-/];
/** Every sound and take in the order to make them: urgent ones first, then the menu, then the rest, then more takes. */
export function order(most: number): [name: string, take: number][] {
  const names = Object.keys(BANK);
  const urgent = FIRST.flatMap((like) => names.filter((n) => like.test(n)));
  const all = [...new Set([...urgent, ...names])];
  // The echo of the night needs both its halves before it can start.
  const list = all.flatMap((n): [string, number][] => (n.startsWith('air-') ? [[n, 0], [n, 1]] : [[n, 0]]));
  for (let take = 1; take < 8; take++) for (const n of all) if (!n.startsWith('air-') && take < (BANK[n].takes ?? 1) && (take < most || BANK[n].all)) list.push([n, take]);
  return list;
}


