/**
 * How the totem talks. It mumbles, but the mumble follows the words: one syllable per syllable, the
 * vowels it reads, up at the end of a question, slow and sly on dots, loud on capitals.
 */
import { LIPS_RATE } from '../render/lips';
import { RATE, between, blank, filter, finish, hiss, line, mix, pluck, shape, sing, swell, type Rng, type Vowel, type Wave } from './dsp';

interface Syllable {
  before: string;
  vowel: Vowel;
  /** Where the mouth has moved by the end of it. */
  to: Vowel;
  after: string;
  word: number;
  last: boolean;
}

export interface Line {
  wave: Wave;
  /** When each syllable starts, in seconds, for anyone who wants to move a mouth. */
  beats: number[];
  /** How far the mouth is open, LIPS_RATE times a second. */
  open: Float32Array<ArrayBuffer>;
}

const SOUNDS: Record<string, Vowel> = { a: 'a', e: 'e', i: 'i', o: 'o', u: 'u', y: 'i' };
/** Two letters, one sound, or a slide from one to another. */
const PAIRS: Record<string, [from: Vowel, to?: Vowel]> = {
  ee: ['i'], ea: ['i'], oo: ['u'], ai: ['e', 'i'], ay: ['e', 'i'], ey: ['e', 'i'], oi: ['o', 'i'], oy: ['o', 'i'], ou: ['a', 'u'], au: ['o'], oa: ['o', 'u'], ie: ['a', 'i'], you: ['i', 'u'],
};

/** The pause after a question, which is how the sentence before it knows that it was one. */
const ASKED = 0.26;

function syllables(text: string): (Syllable | number)[] {
  const out: (Syllable | number)[] = [];
  text.split(/\s+/).forEach((raw, word) => {
    const letters = raw.toLowerCase().replace(/[^a-z]/g, '').replace(/([^aeiouy])e$/, '$1');
    const parts = letters.match(/[^aeiouy]*[aeiouy]+(?:[^aeiouy]+$)?/g) ?? (letters ? [`${letters}y`] : []);
    parts.slice(0, 4).forEach((p, i) => {
      const v = p.search(/[aeiouy]/);
      const [vowel, to] = PAIRS[p.slice(v).match(/^[aeiouy]+/)![0]] ?? [SOUNDS[p[v]]];
      out.push({ before: p.slice(0, v), vowel, to: to ?? vowel, after: p.slice(v).replace(/[aeiouy]/g, ''), word, last: i === parts.length - 1 });
    });
    if (/\.\.\.$/.test(raw)) out.push(0.42);
    else if (/\?[!"')]*$/.test(raw)) out.push(ASKED);
    else if (/[.!]["')]*$/.test(raw)) out.push(0.24);
    else if (/[,;:]$/.test(raw)) out.push(0.12);
  });
  return out;
}

/** Longest line it will say in full. After that it trails off. */
const LONGEST = 5;

/** `mood` is how hungry it is: 0 full and warm, 1 as usual, 2 thin and quick, 3 a roar. */
export function speak(text: string, rng: Rng, mood = 1): Line {
  const parts = syllables(text);
  const shout = mood === 3 || (text === text.toUpperCase() && /[A-Z]/.test(text));
  const sly = /\.\.\.|psst|snake|really/i.test(text);
  const sad = /hungry|boring|starv/i.test(text);
  const pace = (shout ? 0.24 : sly ? 0.165 : sad ? 0.19 : 0.155) * [1.14, 1, 0.8, 1][mood];
  const low = (shout ? 150 : sad ? 88 : 104) * [0.84, 1, 1.32, 1][mood];
  const size = [0.7, 0.74, 0.84, 0.74][mood];
  const count = parts.filter((p) => typeof p !== 'number').length || 1;
  const beats: number[] = [];
  const wide: number[] = [];
  const pieces: [number, Wave, number][] = [];
  let t = 0.03;
  // Now and then it does something else first: smacks its lips, thinks, laughs to itself, sniffs. It means nothing.
  const first = shout || rng() > 0.28 ? -1 : Math.floor(rng() * 4);
  if (first === 0) { for (const at of [0.03, 0.19]) pieces.push([at, shape(filter(hiss(0.05, rng), 'band', line([0, 700], [0.05, 1900]), 3), pluck(0.003, 0.045)), 0.7]); t = 0.42; }
  if (first === 1) { pieces.push([0.03, sing({ rng, seconds: 0.42, size, breath: 0.12, rough: 0.6, pitch: line([0, low * 0.95], [0.2, low * 1.2], [0.42, low * 0.85]), mouth: [[0, 'm'], [0.42, 'm']], loud: swell(0.15, 0.42, 1.1) }), 1]); t = 0.58; }
  if (first === 2) { for (let i = 0; i < 3; i++) pieces.push([0.03 + i * 0.15, sing({ rng, seconds: 0.12, size, breath: 0.35, rough: 0.8, pitch: line([0, low * (1.15 - i * 0.07)], [0.12, low * (0.95 - i * 0.07)]), mouth: [[0, 'u'], [0.12, 'o']], loud: swell(0.035, 0.12, 1) }), 0.9 - i * 0.15]); t = 0.6; }
  if (first === 3) { for (const at of [0.03, 0.2]) pieces.push([at, shape(filter(hiss(0.13, rng), 'band', line([0, 1300], [0.13, 2400]), 1.6), swell(0.09, 0.13, 1.4)), 0.16]); t = 0.44; }
  /** One word it likes the taste of. */
  const savour = Math.floor(rng() * count * 1.6);
  let n = 0;
  let since = 0;
  // Nobody says every sentence to the same tune. Which one it is means nothing.
  let tune = Math.floor(rng() * 5);
  let hurry = 1;
  parts.forEach((p, i) => {
    if (typeof p === 'number') { t += p; since = 0; tune = (tune + 1 + Math.floor(rng() * 4)) % 5; hurry = between(rng, 0.89, 1.12); return; }
    if (t > LONGEST) return;
    // The end of a sentence is slower, as it is when people talk.
    const ends = typeof parts[i + 1] === 'number' || i === parts.length - 1 || t + pace * 1.3 > LONGEST;
    const strong = since === 0 || p.before.length > 1 || n % 3 === 0;
    const long = pace * hurry * between(rng, 0.85, 1.12) * (ends ? 1.7 : n === savour && p.last ? 1.55 : strong ? 1.12 : 0.88);
    // Pitch sinks through a sentence. Stressed syllables poke out, and questions climb at the end.
    const u = Math.min(1, since / Math.max(4, count * 0.7));
    const fall = [1.16 - 0.3 * u, 0.94 + 0.9 * u * (1 - u), 1.1 - 0.62 * u + 0.5 * u * u, u < 0.6 ? 1.02 : 1.02 - 0.45 * (u - 0.6), 0.88 + 0.3 * Math.abs(1 - 2 * u)][tune];
    const rise = parts[i + 1] === ASKED ? 1.45 : ends ? 0.8 : 1;
    const from = low * fall * (strong ? 1.27 : 1) * between(rng, 0.95, 1.06);
    // l, r and w are nothing but the way the mouth opens, so it takes its time over them.
    const glide = /[lrwj]$/.test(p.before);
    const closed: Vowel = /[wr]$/.test(p.before) ? 'u' : /[lj]$/.test(p.before) ? 'i' : /[mnbpv]/.test(p.before) || !p.before ? 'm' : 'u';
    const shut = /[mn]/.test(p.after) ? 'm' : p.to === 'i' ? 'e' : 'y';
    const dip = Math.min(glide ? 0.075 : 0.045, long * (glide ? 0.45 : 0.3));
    const wave = sing({
      rng, seconds: long + 0.03, size,
      breath: sly ? 0.17 : mood === 2 ? 0.24 : 0.1, rough: shout ? 1 : sad ? 0.5 : 0.72,
      pitch: line([0, from], [long * 0.6, from * (1 + (rise - 1) * 0.5)], [long, from * rise]),
      mouth: [[0, closed], [dip * (glide ? 0.35 : 0.01), closed], [dip, p.vowel], [long * (p.to === p.vowel ? 0.72 : 0.5), p.vowel], [long * 0.82, p.to], [long, shut]],
      loud: line([0, 0], [dip, strong ? 1 : 0.72], [long * 0.7, strong ? 0.85 : 0.6], [long + 0.03, 0]),
    });
    pieces.push([t, wave, 1]);
    // Consonants: a pop for p, t, k; a hiss for s, f, h.
    // b, d and g hum before they open. p, t and k are only a pop.
    const soft = /[bdg]/.test(p.before);
    if (soft) pieces.push([t - 0.045, sing({ rng, seconds: 0.055, size, breath: 0.05, rough: 0.5, pitch: () => from * 0.9, mouth: [[0, 'm'], [0.055, 'm']], loud: swell(0.03, 0.055, 0.8) }), 0.55]);
    if (/[ptkcqbdg]/.test(p.before)) pieces.push([t - 0.012, shape(filter(hiss(0.04, rng), 'band', /[ptd]/.test(p.before) ? 1900 : 1000, 1.1), pluck(0.004, 0.036)), soft ? 0.18 : 0.38]);
    // sh and ch are lower than s. th is hardly there.
    const air = p.before + p.after;
    if (/[sfhzx]/.test(air)) pieces.push([/[sfhzx]/.test(p.before) ? t - 0.05 : t + long - 0.02, shape(filter(hiss(0.09, rng), 'band', /[sc]h/.test(air) ? 2200 : /th/.test(air) ? 1500 : /[szx]/.test(air) ? 3300 : 1800, /[sc]h/.test(air) ? 1.8 : 1.1), swell(0.045, 0.09, 1.8)), (sly ? 0.12 : 0.155) * (/th/.test(air) ? 0.6 : 1)]);
    beats.push(t);
    wide.push(WIDE[p.vowel] ?? 0.6);
    t += long + (p.last ? 0.028 : 0);
    n++;
    since++;
  });
  const x = blank(t + 0.25);
  // It is stone: whatever it does with its mouth, there is no air above this in it.
  for (const [at, w, g] of pieces) mix(x, w, Math.max(0, at), g);
  // The voice comes out of a hollow in stone: a short boxy ring, and a rumble an octave down.
  x.set(filter(filter(x, 'low', 5200), 'low', 5200));
  const hollow = blank(x.length / RATE);
  for (const [ms, g] of [[3.1, 0.5], [7.4, 0.35], [12.7, 0.22]]) mix(hollow, x, ms / 1000, g);
  mix(x, filter(hollow, 'band', 330, 0.9), 0, 0.9);
  const wave = finish(x, shout ? -17 : sly ? -25 : -23.5);
  return { wave, beats, open: opening(wave, beats, wide) };
}

/** How far a stone jaw drops for each sound. */
const WIDE: Record<string, number> = { a: 1, o: 0.8, e: 0.65, u: 0.45, i: 0.4 };
/** As loud as it is, and as wide as the vowel. */
function opening(wave: Wave, beats: number[], wide: number[]): Float32Array<ArrayBuffer> {
  const step = Math.floor(RATE / LIPS_RATE);
  const out = new Float32Array(Math.ceil(wave.length / step));
  let top = 1e-6;
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    // Every fourth point will do.
    for (let j = i * step; j < Math.min(wave.length, (i + 1) * step); j += 4) sum += wave[j] * wave[j];
    out[i] = Math.sqrt((sum * 4) / step);
    top = Math.max(top, out[i]);
  }
  let n = -1;
  for (let i = 0; i < out.length; i++) {
    while (n + 1 < beats.length && beats[n + 1] <= i / LIPS_RATE) n++;
    out[i] = Math.min(1, (out[i] / top) * 1.5) * (n < 0 ? 0.3 : wide[n]);
  }
  return out;
}
