/**
 * How the totem talks. It mumbles, but the mumble follows the words: one syllable per syllable, the
 * vowels it reads, up at the end of a question, slow and sly on dots, loud on capitals.
 */
import { RATE, between, blank, filter, finish, hiss, line, mix, pluck, shape, sing, swell, type Rng, type Vowel, type Wave } from './dsp';

interface Syllable {
  before: string;
  vowel: Vowel;
  after: string;
  word: number;
  last: boolean;
}

export interface Line {
  wave: Wave;
  /** When each syllable starts, in seconds, for anyone who wants to move a mouth. */
  beats: number[];
}

const SOUNDS: Record<string, Vowel> = { a: 'a', e: 'e', i: 'i', o: 'o', u: 'u', y: 'i' };

function syllables(text: string): (Syllable | number)[] {
  const out: (Syllable | number)[] = [];
  text.split(/\s+/).forEach((raw, word) => {
    const letters = raw.toLowerCase().replace(/[^a-z]/g, '').replace(/([^aeiouy])e$/, '$1');
    const parts = letters.match(/[^aeiouy]*[aeiouy]+(?:[^aeiouy]+$)?/g) ?? (letters ? [`${letters}y`] : []);
    parts.slice(0, 4).forEach((p, i) => {
      const v = p.search(/[aeiouy]/);
      out.push({ before: p.slice(0, v), vowel: SOUNDS[p[v]], after: p.slice(v).replace(/[aeiouy]/g, ''), word, last: i === parts.length - 1 });
    });
    if (/\.\.\.$/.test(raw)) out.push(0.42);
    else if (/[.!?]$/.test(raw)) out.push(0.24);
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
  const asks = /\?/.test(text);
  const sly = /\.\.\.|psst|snake|really/i.test(text);
  const sad = /hungry|boring|starv/i.test(text);
  const pace = (shout ? 0.24 : sly ? 0.165 : sad ? 0.19 : 0.155) * [1.14, 1, 0.8, 1][mood];
  const low = (shout ? 150 : sad ? 88 : 104) * [0.84, 1, 1.32, 1][mood];
  const size = [0.7, 0.74, 0.84, 0.74][mood];
  const count = parts.filter((p) => typeof p !== 'number').length || 1;
  const beats: number[] = [];
  const pieces: [number, Wave, number][] = [];
  let t = 0.03;
  let n = 0;
  let since = 0;
  // Nobody says every sentence to the same tune. Which one it is means nothing.
  let tune = Math.floor(rng() * 3);
  let hurry = 1;
  parts.forEach((p, i) => {
    if (typeof p === 'number') { t += p; since = 0; tune = (tune + 1 + Math.floor(rng() * 2)) % 3; hurry = between(rng, 0.89, 1.12); return; }
    if (t > LONGEST) return;
    // The end of a sentence is slower, as it is when people talk.
    const ends = typeof parts[i + 1] === 'number' || i === parts.length - 1 || t + pace * 1.3 > LONGEST;
    const strong = since === 0 || p.before.length > 1 || n % 3 === 0;
    const long = pace * hurry * between(rng, 0.85, 1.12) * (ends ? 1.7 : strong ? 1.12 : 0.88);
    // Pitch sinks through a sentence. Stressed syllables poke out, and questions climb at the end.
    const u = Math.min(1, since / Math.max(4, count * 0.7));
    const fall = [1.16 - 0.3 * u, 0.94 + 0.9 * u * (1 - u), 1.1 - 0.62 * u + 0.5 * u * u][tune];
    const rise = ends && asks && !parts.slice(i + 1).some((q) => typeof q !== 'number' && text.indexOf('?') < 0) ? 1.45 : ends ? 0.8 : 1;
    const from = low * fall * (strong ? 1.16 : 1) * between(rng, 0.95, 1.06);
    const closed: Vowel = /[mnbpwv]/.test(p.before) || !p.before ? 'm' : 'u';
    const shut = /[mn]/.test(p.after) ? 'm' : p.vowel === 'i' ? 'e' : 'y';
    const dip = Math.min(0.045, long * 0.3);
    const wave = sing({
      rng, seconds: long + 0.03, size,
      breath: sly ? 0.17 : mood === 2 ? 0.24 : 0.1, rough: shout ? 1 : sad ? 0.5 : 0.72,
      pitch: line([0, from], [long * 0.6, from * (1 + (rise - 1) * 0.5)], [long, from * rise]),
      mouth: [[0, closed], [dip, p.vowel], [long * 0.72, p.vowel], [long, shut]],
      loud: line([0, 0], [dip, strong ? 1 : 0.72], [long * 0.7, strong ? 0.85 : 0.6], [long + 0.03, 0]),
    });
    pieces.push([t, wave, 1]);
    // Consonants: a pop for p, t, k; a hiss for s, f, h.
    if (/[ptkcqbdg]/.test(p.before)) pieces.push([t - 0.012, shape(filter(hiss(0.03, rng), 'band', /[ptd]/.test(p.before) ? 2600 : 1300, 1.4), pluck(0.001, 0.028)), 0.35]);
    if (/[sfhzx]/.test(p.before + p.after)) pieces.push([/[sfhzx]/.test(p.before) ? t - 0.05 : t + long - 0.02, shape(filter(hiss(0.09, rng), 'band', /[sz]/.test(p.before + p.after) ? 4300 : 2100, 1.6), swell(0.04, 0.09, 1.4)), sly ? 0.09 : 0.12]);
    beats.push(t);
    t += long + (p.last ? 0.028 : 0);
    n++;
    since++;
  });
  const x = blank(t + 0.25);
  for (const [at, w, g] of pieces) mix(x, w, Math.max(0, at), g);
  // The voice comes out of a hollow in stone: a short boxy ring, and a rumble an octave down.
  const hollow = blank(x.length / RATE);
  for (const [ms, g] of [[3.1, 0.5], [7.4, 0.35], [12.7, 0.22]]) mix(hollow, x, ms / 1000, g);
  mix(x, filter(hollow, 'band', 330, 0.9), 0, 0.9);
  return { wave: finish(x, shout ? -17 : sly ? -25 : -23.5), beats };
}
