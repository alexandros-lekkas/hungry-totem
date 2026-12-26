/**
 * What people call out while they emote: "hey!", "mm-hm", "brrr". No words, only a throat and a mouth, and everybody has
 * their own: the eight friends by their look, and the killers. A look's sounds are made once somebody wears it.
 */
import type { Recipe } from './bank';
import { mannerOf } from '../render/manners';
import { VOWELS, between, blank, clamp01, filter, hiss, level, line, mix, shape, sing, swell, type Rng, type Vowel, type Wave } from './dsp';

interface Voice {
  /** How high they talk, in hertz. */
  pitch: number;
  /** The throat: 1 is a grown man, more is smaller. */
  size: number;
  rough: number;
  breath: number;
  /** How slowly the mouth moves. */
  slow: number;
  /** How far the voice goes up and down: 1 as people do, 2 like a clown. */
  lively: number;
  /** An old voice trembles. */
  shaky?: number;
  /** A young one breaks. */
  breaks?: boolean;
}
export const VOICES: Record<string, Voice> = {
  0: { pitch: 158, size: 1.06, rough: 0.12, breath: 0.1, slow: 0.86, lively: 1.1 }, // Jogger: quick, short of breath
  1: { pitch: 92, size: 0.86, rough: 0.3, breath: 0.05, slow: 1.2, lively: 0.75 }, // Bodybuilder: from the chest
  2: { pitch: 325, size: 1.36, rough: 0.06, breath: 0.1, slow: 0.82, lively: 1.35 }, // Tiny tourist: a squeak
  3: { pitch: 226, size: 1.17, rough: 0.05, breath: 0.05, slow: 1, lively: 1.05 }, // Lifeguard: clear, made to carry
  4: { pitch: 121, size: 0.95, rough: 0.35, breath: 0.12, slow: 1.12, lively: 1.3 }, // Sunburnt dad: jolly
  5: { pitch: 252, size: 1.12, rough: 0.55, breath: 0.09, slow: 1.18, lively: 1, shaky: 0.055 }, // Grandma: old and shaky
  6: { pitch: 186, size: 1.12, rough: 0.16, breath: 0.12, slow: 0.95, lively: 1.15, breaks: true }, // Camper: his voice is breaking
  7: { pitch: 104, size: 0.9, rough: 0.8, breath: 0.12, slow: 1.12, lively: 0.85 }, // Old fisher: hoarse
  fisherman: { pitch: 61, size: 0.7, rough: 1, breath: 0.1, slow: 1.5, lively: 0.6 },
  clown: { pitch: 236, size: 0.98, rough: 0.35, breath: 0.12, slow: 1.05, lively: 2.1 },
  hermit: { pitch: 82, size: 0.78, rough: 0.9, breath: 0.26, slow: 1.35, lively: 0.7 },
  junkman: { pitch: 71, size: 0.66, rough: 1, breath: 0.2, slow: 1.4, lively: 0.65 },
};

/** One syllable: when, how long, from which vowel to which, how high at its start, top and end (1 is how they talk), how loud. `h` is the breath before it, `m` a closed mouth. */
interface Syllable { at: number; long: number; v: readonly Vowel[]; tune: readonly [number, number, number]; loud?: number; h?: number; hold?: number }

const airy = (w: Voice): number => w.breath * Math.min(1, (w.pitch / 230) ** 1.15);

/** Air through the open mouth, before the voice begins. */
function breathed(rng: Rng, seconds: number, v: Vowel, size: number): Wave {
  const air = hiss(seconds, rng);
  const x = blank(seconds);
  const [a, b, c] = VOWELS[v];
  for (const [f, g] of [[a, 0.5], [b, 1], [c, 0.8]]) mix(x, filter(air, 'band', f * size, 3), 0, g);
  return level(shape(x, swell(seconds * 0.55, seconds, 1.1)));
}

function call(rng: Rng, who: string, list: readonly Syllable[], shake = 0): Wave {
  const w = VOICES[who];
  const end = Math.max(...list.map((s) => s.at + s.long * w.slow));
  const x = blank(end + 0.06);
  const mood = between(rng, 0.96, 1.05);
  for (const s of list) {
    const long = s.long * w.slow;
    const at = s.at + (s.h ?? 0) * 0.6;
    const lift = (n: number) => w.pitch * mood * Math.max(0.6, 1 + (n - 1) * w.lively);
    const [a, b, c] = s.tune.map(lift);
    const glide = line([0, a], [long * 0.32, b], [long, c]);
    const from = between(rng, 0, 6);
    const crack = w.breaks && rng() < 0.6 ? long * between(rng, 0.42, 0.6) : 9;
    const pitch = (t: number) => glide(t) * (1 + (w.shaky ?? 0.012) * Math.sin(from + t * (w.shaky ? 37 : 31))) * (t > crack && t < crack + 0.055 ? 1.48 : 1);
    const mouth = s.v.map((v, i): [number, Vowel] => [s.v.length < 2 ? 0 : (i / (s.v.length - 1)) * long * 0.8, v]);
    const loud = line([0, 0], [Math.min(0.035, long * 0.2), 1], [long * (s.hold ?? 0.6), 0.8], [long, 0]);
    // It starts and ends with a little more air than voice.
    // The cords of a deep voice open slowly and drown in the same breath that only softens a high one.
    const breath = (t: number) => airy(w) * (1 + 1.6 * Math.exp(-t / 0.025) + 1.1 * clamp01((t - long * 0.75) / (long * 0.25)));
    const voice = sing({ rng, seconds: long, size: w.size * between(rng, 0.98, 1.02), rough: w.rough, breath, pitch, mouth, loud: shake ? (t) => loud(t) * (1 - 0.75 * (0.5 + 0.5 * Math.sin(t * 6.283 * shake))) : loud });
    mix(x, level(voice), at, s.loud ?? 1);
    if (s.h) mix(x, breathed(rng, s.h, s.v[0] === 'm' ? 'u' : s.v[0], w.size), s.at, (s.loud ?? 1) * (0.16 + 0.5 * w.breath));
  }
  // Calling out is brighter than talking: the mouth opens, the cords snap harder.
  mix(x, filter(x, 'high', 1300, 0.7), 0, 1.1);
  // A throat full of the sea.
  if (who === 'fisherman') shape(x, (t) => 0.7 + 0.3 * Math.sin(t * 6.283 * (17 + 4 * Math.sin(t * 9))));
  // A motor that turns over, and slows down.
  if (who === 'junkman') shape(x, (t) => 0.35 + 0.65 * Math.abs(Math.sin(t * 3.1416 * (15 - 4 * t))));
  return x;
}

type Call = readonly Syllable[];
/** Three of each, so that nobody says the same thing twice in a row. */
const CALLS: Record<string, readonly Call[]> = {
  // Hey! Hey-ey? Heya!
  wave: [
    [{ at: 0, long: 0.36, h: 0.07, v: ['e', 'e', 'i'], tune: [1.15, 1.5, 1.05] }],
    [{ at: 0, long: 0.5, h: 0.08, v: ['e', 'e', 'i'], tune: [1.25, 1.1, 1.6] }],
    [{ at: 0, long: 0.2, h: 0.07, v: ['e', 'i'], tune: [1.2, 1.35, 1.3] }, { at: 0.22, long: 0.28, v: ['i', 'a'], tune: [1.65, 1.6, 1.15] }],
  ],
  // Ah! Oh-oh! Eh!
  point: [
    [{ at: 0, long: 0.25, v: ['a', 'a'], tune: [1.3, 1.55, 1.15] }],
    [{ at: 0, long: 0.13, v: ['o', 'o'], tune: [1.3, 1.4, 1.3] }, { at: 0.2, long: 0.24, v: ['o', 'o'], tune: [1.5, 1.65, 1.15] }],
    [{ at: 0, long: 0.24, h: 0.05, v: ['e', 'a'], tune: [1.2, 1.6, 1.3] }],
  ],
  // Mm-hm! Yeah! Aha!
  thumb: [
    [{ at: 0, long: 0.17, v: ['m', 'm'], tune: [1.1, 1.12, 1.02], loud: 0.8 }, { at: 0.2, long: 0.26, h: 0.04, v: ['m', 'm'], tune: [1.35, 1.5, 1.3] }],
    [{ at: 0, long: 0.36, v: ['i', 'e', 'a'], tune: [1.2, 1.5, 1.05] }],
    [{ at: 0, long: 0.12, v: ['a', 'a'], tune: [1.1, 1.15, 1.1], loud: 0.8 }, { at: 0.17, long: 0.3, h: 0.06, v: ['a', 'a'], tune: [1.45, 1.6, 1.2] }],
  ],
  // Aaah. Hoo. Mmh, that is better.
  sit: [
    [{ at: 0, long: 0.75, h: 0.09, v: ['a', 'a', 'a'], tune: [1.35, 1.3, 0.8], hold: 0.35 }],
    [{ at: 0, long: 0.16, v: ['u', 'u'], tune: [1.2, 1.15, 0.95] }, { at: 0.3, long: 0.6, h: 0.1, v: ['a', 'o'], tune: [1.15, 1.1, 0.78], hold: 0.35, loud: 0.8 }],
    [{ at: 0, long: 0.7, v: ['m', 'm', 'm'], tune: [1.1, 1.25, 0.82], hold: 0.4 }],
  ],
};
/** With each scoop of the arm: two, three or four of them in the same while (render/manners.ts). */
const rounds = (n: number): readonly Call[] => {
  const all = Array.from({ length: n }, (_, i) => ({ at: (i * 1.89) / n, up: (i * 2) / (n - 1) }));
  return [
    all.map(({ at, up }) => ({ at, long: 0.24, h: 0.05, v: ['e', 'i'], tune: [1.1, 1.3 + up * 0.12, 1.15 + up * 0.12], loud: 0.8 + up * 0.1 })),
    all.map(({ at }, i) => (i < n - 1 ? { at, long: 0.2, v: ['o', 'i'], tune: [1.2, 1.5, 1.3] } : { at, long: 0.42, h: 0.06, v: ['e', 'e', 'i'], tune: [1.2, 1.35, 1.7] })),
    all.map(({ at, up }) => ({ at, long: 0.2, h: 0.05, v: ['o', 'o'], tune: [1.25, 1.35 - up * 0.05, 1.1], loud: 1 - up * 0.12 })),
  ];
};
const SHIVERS: readonly (readonly [Call, number])[] = [
  // Brrr, with the lips.
  [[{ at: 0, long: 0.95, v: ['u', 'y', 'u'], tune: [1.15, 1.35, 1], hold: 0.7 }], 23],
  // Ooh-hoo-hoo.
  [[0, 0.26, 0.5].map((at, i) => ({ at, long: 0.21, h: 0.05, v: ['u', 'u'], tune: [1.45 - i * 0.08, 1.55 - i * 0.1, 1.35 - i * 0.1], loud: 1 - i * 0.15 })), 13],
  [[{ at: 0, long: 0.5, v: ['u', 'y'], tune: [1.2, 1.3, 1.1], hold: 0.7 }, { at: 0.62, long: 0.45, v: ['y', 'u'], tune: [1.1, 1.2, 0.95], hold: 0.7, loud: 0.7 }], 21],
];

/** Their note for the song: an A, in the octave they talk in. Played faster or slower it gives the others. */
export const sungAt = (who: string): number => 57 + 12 * Math.round(Math.log2((VOICES[who].pitch * 1.3) / 220));

const MADE: Record<string, (rng: Rng, k: number, who: string) => Wave> = {
  ...Object.fromEntries(Object.entries(CALLS).map(([name, list]) => [name, (rng: Rng, k: number, who: string) => call(rng, who, list[k % list.length])])),
  come: (rng, k, who) => call(rng, who, rounds(mannerOf(who).rounds)[k % 3]),
  shiver: (rng, k, who) => call(rng, who, SHIVERS[k % 3][0], SHIVERS[k % 3][1]),
  // Shh! Lower and darker out of a bigger mouth.
  hush: (rng, k, who) => {
    const f = 2450 * VOICES[who].size ** 0.7;
    const long = [0.75, 0.5, 0.95][k % 3];
    const x = filter(hiss(long, rng), 'band', line([0, f * 0.85], [long * 0.3, f * 1.08], [long, f]), 1.5);
    mix(x, filter(hiss(long, rng), 'band', f * 1.9, 1.6), 0, 0.42);
    return shape(x, swell(long * 0.2, long, 1.3));
  },
  // What they dance to, one note of it.
  la: (rng, k, who) => {
    const w = VOICES[who];
    const f = 440 * 2 ** ((sungAt(who) - 69) / 12);
    const long = 0.42;
    return sing({ rng, seconds: long, size: w.size, rough: w.rough * 0.6, breath: airy(w), pitch: (t) => f * (1 - 0.06 * Math.exp(-t / 0.03) + (w.shaky ?? 0.007) * 0.5 * Math.sin(t * 36)), mouth: [[0, 'm'], [0.07, k ? 'a' : 'm'], [long, 'm']], loud: line([0, 0], [0.04, 1], [long * 0.6, 0.7], [long, 0]) });
  },
};
/** Loudness of each. Everybody carries as far as everybody else: who has the higher voice must not be found more easily. */
const LEVEL: Record<string, number> = { wave: -25, point: -25, come: -26, thumb: -28, hush: -31, shiver: -29, sit: -29, la: -30 };

/** Metres, as far as the sounds of the hands reached before there were voices: a call must not give anybody away from further off. */
const FAR: Record<string, number> = { hush: 10, la: 24 };

export const say = (what: string, who: string): string => `say-${what}-${who}`;
export const THROATS: Record<string, Recipe> = Object.fromEntries(Object.entries(MADE).flatMap(([what, make]) => Object.keys(VOICES).map((who): [string, Recipe] => [
  say(what, who), { lufs: LEVEL[what], takes: what === 'la' ? 2 : 3, near: 3.5, far: FAR[what] ?? 16, dull: what !== 'hush', make: (rng, k) => make(rng, k, who) },
])));
/** What to ask for before somebody with this look can speak. The killers' come with all their other sounds. */
export const throatOf = (name: string): string | undefined => /^say-\w+-(\d)$/.exec(name)?.[1];
