/** What sounds are built from: knocks, feet, water, cloth, metal, wood, throats and instruments. The sounds themselves are in bank.ts and acts.ts. */
import {
  RATE, between, blank, blend, filter, hiss, level, line, midi, mix, pink, pluck,
  saw, shape, sing, specks, strike, string, swell, tone, type Curve, type Rng, type Throat, type Vowel, type Wave,
} from './dsp';

export type Mode = [number, number, number];
/** The same body, but smaller. */
export const higher = (modes: Mode[], by: number, ring = 1): Mode[] => modes.map(([f, g, t]) => [f * by, g, t * ring]);
export const jitter = (rng: Rng, modes: Mode[], pitch = 0.04, fade = 0.2): Mode[] => {
  const all = 1 + (rng() - 0.5) * 2 * pitch;
  return modes.map(([f, g, t]) => [f * all * (1 + (rng() - 0.5) * 0.02), g * between(rng, 0.7, 1.25), t * (1 + (rng() - 0.5) * fade)]);
};
export const band = (x: Wave, lo: Curve, hi: Curve) => filter(filter(x, 'high', lo), 'low', hi);
/** A soft low push of air: the body of most knocks. */
export const thump = (from: number, to: number, seconds: number, drop = 0.03) => shape(tone((t) => to + (from - to) * Math.exp(-t / drop), seconds, [1, 0.25, 0.08]), pluck(0.003, seconds));
export const puff = (rng: Rng, lo: number, hi: number, rise: number, fall: number) => shape(band(hiss(rise + fall, rng), lo, hi), pluck(rise, fall));

/** A voice at full strength. A bare throat is as quiet as real vocal cords and would vanish in a mix. */
export const voiced = (t: Throat): Wave => level(sing(t));

// --- Feet -------------------------------------------------------------------------------------------

export type Ground = 'sand' | 'dirt' | 'grass' | 'planks' | 'stone' | 'water' | 'mud';
export const GROUNDS: Ground[] = ['sand', 'dirt', 'grass', 'planks', 'stone', 'water', 'mud'];

/** One contact of a foot with the ground. A step is a heel and then a softer ball of the foot. */
export function contact(ground: Ground, rng: Rng, heavy: boolean): Wave {
  const x = blank(heavy ? 0.6 : 0.36);
  const slow = heavy ? 1.7 : 1;
  switch (ground) {
    case 'sand':
      mix(x, shape(band(pink(0.26, rng), 260, heavy ? 1700 : 2600), swell(0.03 * slow, 0.17 * slow, 1.4)), 0, 0.9);
      mix(x, shape(band(specks(0.24, 1500, rng, 2), 700, 2700), swell(0.05, 0.22, 1.2)), 0, 1.7);
      mix(x, thump(heavy ? 92 : 135, heavy ? 50 : 80, 0.08 * slow), 0, 0.35);
      mix(x, puff(rng, 500, 1600, 0.002, 0.03), 0, 0.8);
      break;
    case 'dirt':
      mix(x, thump(heavy ? 96 : 150, heavy ? 48 : 82, 0.11 * slow), 0, 0.75);
      mix(x, puff(rng, 220, 1500, 0.004, 0.075 * slow), 0, 0.85);
      mix(x, puff(rng, 500, 1600, 0.002, 0.05), 0, 2);
      mix(x, shape(band(specks(0.16, 520, rng), 1200, 4800), pluck(0.012, 0.16)), 0.006, 1.6);
      mix(x, shape(band(hiss(0.1, rng), 2000, 5000), swell(0.025, 0.1, 1.3)), 0.012, 0.16);
      // Grit under the sole, which is all a phone can play of it.
      mix(x, puff(rng, 1500, 4200, 0.001, 0.028), 0.002, 0.6);
      break;
    case 'grass':
      mix(x, shape(band(pink(0.2, rng), heavy ? 300 : 480, 1300), swell(0.03 * slow, 0.15 * slow, 1.4)), 0, 0.75);
      // First the shoe, then the blades it bends. Without the knock a run is one long hiss.
      mix(x, puff(rng, 240, 1000, 0.0018, 0.045 * slow), 0, heavy ? 1.6 : 2.4);
      mix(x, shape(filter(hiss(0.3, rng), 'band', line([0, 2400], [0.07, heavy ? 3000 : 3900], [0.25, 2600]), 0.8), swell(0.03, 0.15 * slow, 1.6)), 0, heavy ? 0.22 : 0.36);
      mix(x, shape(band(specks(0.24, 700, rng), 1700, heavy ? 4600 : 6500), swell(0.035, 0.19, 1.2)), 0, 0.8);
      mix(x, thump(heavy ? 88 : 130, heavy ? 46 : 78, 0.1 * slow), 0.004, heavy ? 0.45 : 0.27);
      // Two or three stems give way.
      for (let i = 0; i < 3; i++) mix(x, puff(rng, 2000, 4600, 0.0004, 0.006), 0.03 + rng() * 0.13, heavy ? 0.7 : between(rng, 1.1, 1.9));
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
      if (heavy) {
        // An iron heel on rock, and grit that turns under it.
        mix(x, strike(jitter(rng, [[1520, 1, 0.045], [2390, 0.8, 0.03], [3640, 0.45, 0.018]], 0.06), 0.06, 0.0002), 0, 2.2);
        mix(x, level(shape(band(specks(0.16, 900, rng, 2), 1500, 5200), swell(0.03, 0.16, 1.2))), 0.02, 0.7);
      }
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

export function step(ground: Ground, rng: Rng, heavy: boolean): Wave {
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
export const bubble = (f: number, seconds: number) => shape(tone((t) => f * (1 + (t / seconds) ** 2 * 0.7), seconds), pluck(0.003, seconds * 1.1));

export function splash(rng: Rng, seconds: number, big: number): Wave {
  const x = blank(seconds);
  mix(x, shape(filter(band(hiss(seconds, rng), 380, 7000), 'low', line([0, 6500], [seconds * 0.4, 3000], [seconds, 1100])), pluck(0.006 + big * 0.01, seconds * 0.8)), 0, 0.55);
  mix(x, shape(band(pink(seconds, rng), 120, 700), pluck(0.012, seconds * 0.5)), 0, big);
  for (let i = 0; i < 7 + big * 14; i++) mix(x, bubble(between(rng, 420, 1700), between(rng, 0.02, 0.06)), seconds * 0.12 + rng() ** 1.4 * seconds * 0.7, between(rng, 0.05, 0.2));
  return x;
}

// --- Air, cloth, metal, wood ---------------------------------------------------------------------------

/** Something swung through the air: noise whose pitch rises to the middle of the swing and falls off. */
export function whoosh(rng: Rng, seconds: number, low: number, high: number, q: number, peak = 0.45): Wave {
  const mid = seconds * peak;
  const way: Curve = (t) => low + (high - low) * Math.max(0, Math.sin(Math.PI * Math.min(1, t < mid ? (t / mid) * 0.5 : 0.5 + ((t - mid) / (seconds - mid)) * 0.5))) ** 1.5;
  const x = filter(hiss(seconds, rng), 'band', way, q);
  mix(x, filter(hiss(seconds, rng), 'band', (t) => (way as (t: number) => number)(t) * 2.1, q), 0, 0.25);
  return shape(x, swell(mid, seconds, 2.2));
}

export const cloth = (rng: Rng, seconds: number, strokes: number) => {
  const x = blank(seconds);
  for (let i = 0; i < strokes; i++) {
    const long = between(rng, 0.09, 0.2);
    mix(x, shape(filter(pink(long, rng), 'band', line([0, between(rng, 700, 1200)], [long, between(rng, 1300, 2600)]), 0.7), swell(long * 0.4, long, 1.5)), (i / strokes) * (seconds - 0.2) + rng() * 0.03, between(rng, 0.5, 1));
  }
  return x;
};

/** Leaves pushed aside: thousands of small ticks in waves. */
export const leaves = (rng: Rng, seconds: number, waves: number) => {
  const x = blank(seconds);
  for (let i = 0; i < waves; i++) {
    const long = between(rng, 0.16, 0.32);
    mix(x, shape(band(specks(long, 2600, rng, 2.2), 1500, 7500), swell(long * 0.35, long, 1.3)), (i / waves) * (seconds - 0.3), between(rng, 0.6, 1));
    mix(x, shape(band(hiss(long, rng), 2200, 6000), swell(long * 0.35, long, 1.6)), (i / waves) * (seconds - 0.3), 0.14);
  }
  return x;
};

/** Wood under strain. It sticks and slips many times a second, and the board rings with each slip. */
export function creak(rng: Rng, seconds: number, from: number, to: number, body = 1): Wave {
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

export const CLAY: Mode[] = [[620, 1, 0.09], [1430, 0.5, 0.05], [2260, 0.2, 0.03]];
export const CRATE: Mode[] = [[118, 1, 0.12], [187, 0.8, 0.12], [296, 0.6, 0.09], [447, 0.45, 0.07], [702, 0.3, 0.05], [1180, 0.16, 0.03], [1905, 0.08, 0.02]];
export const KEG: Mode[] = [[96, 1, 0.24], [163, 0.75, 0.22], [251, 0.5, 0.16], [402, 0.3, 0.1], [955, 0.14, 0.05]];
export const LOG: Mode[] = [[212, 1, 0.08], [467, 0.5, 0.05], [820, 0.25, 0.03], [1490, 0.1, 0.02]];
export const CAN: Mode[] = [[287, 0.8, 0.28], [493, 1, 0.34], [811, 0.7, 0.3], [1247, 0.5, 0.22], [1893, 0.34, 0.16], [2719, 0.2, 0.1], [4110, 0.1, 0.06]];
export const PLATE: Mode[] = [[618, 1, 0.7], [1009, 0.7, 0.8], [1571, 0.75, 0.6], [2338, 0.5, 0.5], [3227, 0.36, 0.36], [4470, 0.2, 0.22], [6130, 0.1, 0.12]];
export const TIN: Mode[] = [[1870, 0.7, 0.1], [2630, 1, 0.13], [3890, 0.7, 0.09], [5240, 0.4, 0.06], [7110, 0.2, 0.04]];

/** Metal parts of the lantern shaking against each other. */
export const rattle = (rng: Rng, hits: number, seconds: number) => {
  const x = blank(seconds);
  for (let i = 0; i < hits; i++) mix(x, strike(jitter(rng, TIN, 0.12, 0.5), 0.2, 0.0002), (i / hits) * (seconds - 0.18) + rng() * 0.025, between(rng, 0.25, 1));
  mix(x, strike(jitter(rng, [[930, 1, 0.07], [1460, 0.5, 0.05]], 0.08), 0.12, 0.0008), 0.01, 0.5);
  return x;
};

/** Liquid moving in a half full can. */
export const slosh = (rng: Rng, seconds: number) => {
  const x = blank(seconds);
  mix(x, shape(filter(pink(seconds, rng), 'band', line([0, 260], [seconds * 0.4, 620], [seconds, 330]), 2.2), swell(seconds * 0.4, seconds, 1.4)), 0, 1);
  for (let i = 0; i < 5; i++) mix(x, bubble(between(rng, 330, 760), between(rng, 0.04, 0.08)), between(rng, 0.1, seconds - 0.1), 0.12);
  return x;
};

/** One cylinder of a small old engine. */
export function firing(rng: Rng, seconds: number): Wave {
  return blend(seconds, [thump(between(rng, 105, 125), 52, seconds, 0.02), 0, 1], [puff(rng, 150, 1300, 0.002, seconds * 0.5), 0, 0.8], [strike([[340, 0.3, 0.05], [780, 0.2, 0.03]], 0.08, 0.001)]);
}

// --- People -----------------------------------------------------------------------------------------------

export const CHILD = 1.3;
/** Short sounds of effort and pain: one or two vowels on a falling or rising note. */
export const grunt = (rng: Rng, seconds: number, from: number, to: number, a: Vowel, b: Vowel, size = CHILD, rough = 0.25, breath = 0.25) =>
  voiced({
    rng, seconds, size, rough, breath,
    pitch: (t) => from + (to - from) * (t / seconds) ** 0.8 + Math.sin(t * 40) * from * 0.01,
    mouth: [[0, a], [seconds * 0.5, b], [seconds, b]],
    loud: swell(seconds * 0.2, seconds, 1.2),
  });

/** A breath: air in the mouth, not the voice. In is thinner and brighter than out. */
export const breathe = (rng: Rng, seconds: number, out: boolean, size = CHILD) => {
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
/** A length of pipe on a string, hit with a spanner. Something in it is loose. */
export const iron = (note: number, seconds: number, rng: Rng): Wave => {
  const f = midi(note);
  const x = strike(jitter(rng, [[f, 1, 0.42], [f * 2.01, 0.9, 0.34], [f * 2.76, 0.6, 0.24], [f * 5.4, 0.6, 0.15], [f * 8.93, 0.26, 0.07]], 0.002), seconds, 0.0006);
  mix(x, level(puff(rng, 1400, 4200, 0.0005, 0.018)), 0, 0.16);
  return mix(x, shape(filter(saw(f, Math.min(0.3, seconds)), 'band', 1900, 1.4), pluck(0.012, 0.22)), 0.006, 0.3);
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

/** Puts notes on a timeline: [beat, note, beats long, strength]. */
export type Note = [beat: number, note: number, long?: number, strong?: number];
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
