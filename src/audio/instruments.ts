/**
 * The band: a low marimba, a thumb piano, hollow logs, skin drums, a plucked string, a big shell, a low flute and a choir of stones.
 * Each killer brings an instrument of his own: a wet squeezebox, a fairground organ, bones.
 * Each is a handful of single notes. `band.ts` plays them live, so a long piece costs no more memory than a short one.
 */
import {
  RATE, between, blank, blend, clamp01, drive, filter, hiss, level, lerp, line, looped, midi, mix, pink, pluck, saw, shape, sing, string, strike, swell, tone,
  type Rng, type Vowel, type Wave,
} from './dsp';
import { iron } from './stuff';
import { CHANTS, FLUTES, type FluteLine } from './tune';

interface Made { lufs: number; takes?: number; loop?: boolean; make(rng: Rng, take: number): Wave }

const sag = (from: number, to: number, drop: number) => (t: number) => to + (from - to) * Math.exp(-t / drop);
const thud = (rng: Rng, low: number, high: number, fall: number) => shape(filter(filter(hiss(fall + 0.01, rng), 'high', low), 'low', high), pluck(0.002, fall));

/** A rosewood bar over a gourd: warm, short on top, and the two halves of the bar never quite agree. */
function wood(note: number, rng: Rng): Wave {
  const f = midi(note);
  const ring = lerp(1.7, 0.75, clamp01((note - 45) / 36));
  const x = strike([[f, 1, ring], [f * 1.0035, 0.28, ring * 0.8], [f * 3.93, 0.46, ring * 0.3], [f * 9.4, 0.17, 0.09]], ring + 0.1, 0.0018);
  mix(x, strike([[midi(43), 0.12, 0.09], [212, 0.1, 0.06]], 0.14, 0.002));
  mix(x, thud(rng, 250, 1800, 0.03), 0, 0.14);
  // The mallet's head: what tells you, on any speaker, that something was struck.
  return mix(x, thud(rng, 1600, 5600, 0.014), 0, 0.13);
}
/** A hollow log with a slit in it. */
const log = (f: number, rng: Rng) => blend(0.4, [strike([[f, 1, 0.2], [f * 1.52, 0.3, 0.12], [f * 2.76, 0.22, 0.07], [f * 5.1, 0.06, 0.03]], 0.35, 0.0012)], [thud(rng, 300, 1800, 0.018), 0, 0.14], [thud(rng, 1800, 5200, 0.009), 0, 0.09]);
/** A hand on a goat skin. */
const skin = (low: number, seconds: number, rng: Rng, slap = 0.3) => blend(seconds,
  [shape(tone(sag(low * 1.7, low * between(rng, 0.985, 1.015), 0.03), seconds, [1, 0.3, 0.08]), pluck(0.003, seconds))],
  [strike([[low * 1.59, 0.42, seconds * 0.3], [low * 2.14, 0.32, seconds * 0.2], [low * 2.92, 0.2, 0.12]], seconds * 0.6, 0.002)],
  [thud(rng, 160, 1300, 0.045), 0, slap],
  // Fingertips, for speakers without a bottom.
  [level(thud(rng, 700, 4200, 0.022)), 0, slap * 0.62]);
const bass = (note: number, rng: Rng): Wave => {
  const s = 1.5;
  const x = filter(shape(string(midi(note), s, rng, { bright: 0.4, fade: 0.993 }), pluck(0.004, s)), 'low', (t) => 900 + 2200 * Math.exp(-t / 0.06));
  // Small speakers cannot play the bottom of a low string, so its octave carries it.
  return blend(s, [level(x)], [shape(tone(midi(note), s, [1, 0.7, 0.3, 0.1]), pluck(0.006, s * 0.8)), 0, 0.5]);
};
/** Someone blows into a big shell. It starts flat and gets brighter as it gets louder. */
function shell(note: number, seconds: number, rng: Rng): Wave {
  const f = midi(note);
  const env = (t: number) => Math.min(1, t / 0.09) ** 1.4 * (0.62 + 0.38 * Math.exp(-t * 2)) * clamp01((seconds - t) / (seconds * 0.45));
  const x = saw((t) => f * (1 - 0.045 * Math.exp(-t / 0.05)) * (1 + 0.0035 * Math.sin(t * 27)), seconds, rng());
  const y = filter(filter(x, 'low', (t) => f * 1.6 + 1100 * env(t) ** 1.5, 0.9), 'low', 2300);
  mix(y, filter(pink(seconds, rng), 'band', f * 4, 1.2), 0, 0.12);
  return shape(y, env);
}

/** A whole breath of a low bamboo flute, sliding from note to note, because a flute made of separate notes sounds like a toy. */
export function flute(line: FluteLine, step: number, rng: Rng): Wave {
  const { notes, slow = 0 } = line;
  const last = notes[notes.length - 1];
  const seconds = (last[0] + last[2]) * step + 0.35;
  const n = notes.map(([at, note, long, strong = 1], i) => {
    const late = i === 0 ? 0.02 : between(rng, 0, 0.03);
    return { hertz: midi(note), from: at * step + late, to: (at + long) * step, note, strong, joined: i > 0 && notes[i - 1][0] + notes[i - 1][2] >= at };
  });
  const x = blank(seconds);
  const air = filter(filter(hiss(seconds, rng), 'high', 380), 'low', 5400);
  let phase = 0;
  let loud = 0;
  let pitch = midi(n[0].note) * 0.955;
  let k = 0;
  const wander = rng() * 6;
  for (let i = 0; i < x.length; i++) {
    const t = i / RATE;
    while (k + 1 < n.length && t >= n[k + 1].from) {
      k++;
      if (!n[k].joined) pitch = midi(n[k].note) * 0.965;
    }
    const at = n[k];
    const age = t - at.from;
    const inside = age >= 0 && t < at.to;
    // It leans in from below, holds, then lets the breath go.
    const want = inside ? at.strong * (0.72 + 0.28 * Math.sin(Math.PI * clamp01(age / (at.to - at.from)) ** 0.8)) : 0;
    loud += (want - loud) * (want > loud ? 0.0011 : 0.0005);
    pitch += (at.hertz - pitch) * (at.joined ? 0.0009 : 0.0006);
    const deep = clamp01((age - 0.28) / 0.6);
    const shake = Math.sin(t * (28.5 + 2 * Math.sin(t * 0.9 + wander)));
    const f = pitch * (1 + 0.0065 * deep * shake + 0.0012 * Math.sin(t * 5.1 + wander)) * (1 - slow * clamp01((t - last[0] * step) / (last[2] * step)) ** 2);
    phase += f / RATE;
    const p = phase * Math.PI * 2;
    const v = loud * (1 + 0.1 * deep * shake);
    const chiff = inside ? Math.exp(-age / 0.035) : 0;
    x[i] = v * (Math.sin(p) + 0.3 * v * Math.sin(2 * p + 0.4) + 0.13 * v * v * Math.sin(3 * p + 1) + 0.03 * v * Math.sin(4 * p)) + air[i] * (0.13 * v + 0.35 * chiff * at.strong);
  }
  return filter(x, 'low', 5600, 0.6);
}

/** Mist: a few low notes that breathe. Every part goes round a whole number of times, so the loop has no seam. */
function fog(notes: [number, number][], rng: Rng): Wave {
  const long = 12;
  const x = blank(long);
  for (const [note, strong] of notes) for (let v = 0; v < 3; v++) {
    const f = Math.round(midi(note) * long + (v - 1) * 3) / long;
    const swing = 1 + Math.floor(rng() * 3);
    const [a, b, c] = [rng() * 6.28, rng() * 6.28, rng() * 6.28];
    // Four steady sines. Each turns by a fixed step and is set right again five hundred times a second: a tenth of the work of asking for them.
    const speed = [(6.283185 * swing) / long, 6.283185 * f, 12.56637 * f, 18.84956 * f];
    const from = [a, b, c, 0];
    const [turnS, turnC, S, C] = [speed.map((w) => Math.sin(w / RATE)), speed.map((w) => Math.cos(w / RATE)), new Float64Array(4), new Float64Array(4)];
    const [ts0, ts1, ts2, ts3] = turnS;
    const [tc0, tc1, tc2, tc3] = turnC;
    for (let i = 0; i < x.length; i += 64) {
      for (let k = 0; k < 4; k++) { const p = (speed[k] * i) / RATE + from[k]; S[k] = Math.sin(p); C[k] = Math.cos(p); }
      let s0 = S[0], s1 = S[1], s2 = S[2], s3 = S[3], c0 = C[0], c1 = C[1], c2 = C[2], c3 = C[3], n = 0;
      for (let j = i; j < i + 64 && j < x.length; j++) {
        x[j] += strong * (0.55 + 0.45 * s0) * (s1 + 0.22 * s2 + 0.06 * s3);
        n = s0 * tc0 + c0 * ts0; c0 = c0 * tc0 - s0 * ts0; s0 = n;
        n = s1 * tc1 + c1 * ts1; c1 = c1 * tc1 - s1 * ts1; s1 = n;
        n = s2 * tc2 + c2 * ts2; c2 = c2 * tc2 - s2 * ts2; s2 = n;
        n = s3 * tc3 + c3 * ts3; c3 = c3 * tc3 - s3 * ts3; s3 = n;
      }
    }
  }
  const breath = looped(filter(pink(long + 2, rng), 'band', 330, 1.1), 2);
  return mix(level(x), level(breath), 0, 0.16);
}

/** A flat iron tine on a gourd, plucked with a thumb, with a bottle cap that buzzes along. */
function tine(note: number, rng: Rng): Wave {
  const f = midi(note);
  const ring = lerp(1.5, 0.9, clamp01((note - 57) / 24));
  const x = strike([[f, 1, ring], [f * 2.01, 0.12, ring * 0.5], [f * 5.6, 0.16, 0.12], [f * 9.8, 0.05, 0.04]], ring + 0.1, 0.0016);
  const cap = filter(drive(x.slice(), 5), 'band', Math.min(4600, f * 7), 1.8);
  mix(x, shape(cap, pluck(0.004, 0.24)), 0, 0.15);
  mix(x, strike([[196, 0.16, 0.08], [331, 0.1, 0.05]], 0.12, 0.0015));
  return mix(x, thud(rng, 400, 5200, 0.012), 0, 0.14);
}

/** What a hollow in a boulder does to a voice: a few short boxy echoes and a rumble. */
function hollow(x: Wave): Wave {
  const y = blank(x.length / RATE);
  for (const [ms, g] of [[4.3, 0.6], [9.1, 0.45], [15.7, 0.32], [23.9, 0.2]]) mix(y, x, ms / 1000, g);
  return mix(x, filter(filter(y, 'low', 900), 'high', 90), 0, 0.9);
}
/** One held note of the choir: three stones that never quite agree. */
function stones(note: number, vowel: Vowel, seconds: number, rng: Rng): Wave {
  const x = blank(seconds);
  for (const [by, size, late] of [[1, 0.8, 0], [0.9955, 0.72, 0.03], [1.005, 0.88, 0.055]]) {
    const f = midi(note) * by;
    const w = rng() * 6;
    mix(x, level(sing({ rng, seconds: seconds - late, size, breath: 0.14, rough: 0.12, pitch: (t) => f * (1 - 0.03 * Math.exp(-t / 0.05)) * (1 + 0.004 * Math.sin(t * 24 + w)), mouth: [[0, 'm'], [0.14, vowel], [seconds, vowel]], loud: 1 })), late, 0.5);
  }
  return shape(hollow(filter(x, 'low', 2600)), (t) => Math.min(1, t / 0.11) ** 1.3 * clamp01((seconds - t) / (seconds * 0.5)));
}

/** The words, as mouths: "hun-gry to-tem", and then "feed me". */
const WORDS: { mouth: [Vowel, Vowel]; pop?: 'h' | 'k' | 't' | 'f' }[] = [
  { mouth: ['a', 'm'], pop: 'h' }, { mouth: ['i', 'i'], pop: 'k' }, { mouth: ['u', 'u'], pop: 't' }, { mouth: ['e', 'm'], pop: 't' }, { mouth: ['i', 'y'], pop: 'f' }, { mouth: ['i', 'i'] },
];
/** The choir sings the call. Low, half asleep, all in one breath. */
export function chant(call: FluteLine, rng: Rng): Wave {
  const { notes, step, slow = 0 } = call;
  const last = notes[notes.length - 1];
  const seconds = (last[0] + last[2]) * step + 0.5;
  const x = blank(seconds);
  const mouth: [number, Vowel][] = [[0, 'm']];
  const pitch: [number, number][] = [[0, midi(notes[0][1]) * 0.94]];
  const loud: [number, number][] = [[0, 0]];
  notes.forEach(([at, note, long, strong = 1], i) => {
    const [from, to] = [at * step + 0.02, (at + long) * step];
    const word = WORDS[i % WORDS.length];
    const f = midi(note);
    const bend = i === notes.length - 1 ? 1 - slow : 1;
    mouth.push([from, word.mouth[0]], [Math.max(from + 0.06, to - 0.12), word.mouth[0]], [to, word.mouth[1]]);
    pitch.push([from + 0.045, f], [to, f * bend]);
    loud.push([from + 0.05, strong], [to - 0.05, strong * 0.75], [to, word.pop === 'h' || i === notes.length - 1 ? 0 : strong * 0.3]);
  });
  loud.push([seconds, 0]);
  for (const [by, size, late, gain] of [[1, 0.78, 0, 1], [0.995, 0.7, 0.028, 0.8], [1.006, 0.88, 0.05, 0.7], [0.5, 0.66, 0.02, 0.75]].slice(seconds > 5 ? 1 : 0)) {
    const [p, l] = [line(...pitch), line(...loud)];
    const w = rng() * 6;
    mix(x, level(sing({ rng, seconds: seconds - late, size, breath: 0.055, rough: by === 0.5 ? 0.4 : 0.14, pitch: (t) => p(t) * by * (1 + 0.004 * Math.sin(t * 23 + w)), mouth, loud: l })), late, gain * 0.4);
  }
  notes.forEach(([at, , , strong = 1], i) => {
    const { pop } = WORDS[i % WORDS.length];
    const t = Math.max(0, at * step - 0.015);
    if (pop === 'h') mix(x, shape(filter(hiss(0.09, rng), 'band', 900, 0.8), swell(0.05, 0.09, 1.4)), t, 0.1 * strong);
    else if (pop === 'f') mix(x, shape(filter(hiss(0.1, rng), 'band', 2400, 0.7), swell(0.06, 0.1, 1.4)), t, 0.07 * strong);
    else if (pop) mix(x, shape(filter(hiss(0.03, rng), 'band', pop === 't' ? 3600 : 1700, 1.2), pluck(0.003, 0.028)), t, 0.22 * strong);
  });
  return filter(hollow(x), 'low', 5000);
}

/** The Fisherman: two wet reeds that beat against each other, and the bag takes a moment to fill. */
function squeeze(note: number, rng: Rng): Wave {
  const s = 1.5;
  const f = midi(note);
  const x = saw((t) => f * 0.994 * (1 - 0.02 * Math.exp(-t / 0.06)), s, rng());
  mix(x, saw((t) => f * 1.006 * (1 - 0.02 * Math.exp(-t / 0.08)), s, rng()), 0, 0.9);
  const y = filter(filter(x, 'low', 1500), 'band', 700, 0.45);
  mix(y, filter(hiss(s, rng), 'band', 900, 1), 0, 0.06);
  return shape(y, (t) => Math.min(1, t / 0.07) * (0.8 + 0.2 * Math.sin(t * 11)) * clamp01((s - t) / 0.9));
}
/** The Clown: one pipe of a fairground organ that has been out in the rain. */
function organ(note: number, rng: Rng): Wave {
  const s = 0.9;
  const f = midi(note) * 1.006;
  const x = tone((t) => f * (1 + 0.008 * Math.sin(t * 36) - 0.025 * Math.exp(-t / 0.02)), s, [1, 0.34, 0.26, 0.06, 0.05]);
  mix(x, filter(hiss(s, rng), 'band', f * 2, 4), 0, 0.16);
  return filter(shape(x, (t) => Math.min(1, t / 0.018) * clamp01((s - t) / 0.55)), 'low', 3600);
}
/** The Hermit: a thigh bone on a skull. */
const knuckle = (note: number, rng: Rng) => { const f = midi(note); return blend(0.4, [strike([[f, 1, 0.16], [f * 2.42, 0.5, 0.09], [f * 4.31, 0.22, 0.04]], 0.36, 0.0009)], [strike([[310, 0.5, 0.11], [742, 0.25, 0.06]], 0.2, 0.001), 0, 0.6], [thud(rng, 900, 3200, 0.012), 0, 0.12]); };

export const TINES = [51, 57, 62, 68, 74, 80, 86];
export const STONES = [45, 50, 56, 62];
export const SQUEEZES = [44, 50, 56];
export const ORGANS = [62, 68, 74, 80];
export const BONES = [57, 62, 68];
export const IRONS = [44, 50, 56];
export const WOODS = [38, 42, 46, 50, 54, 58, 62, 66, 70, 74, 78];
export const BASSES = [26, 32, 38, 44];
export const SHELLS = [38, 44, 50];
const each = (kind: string, notes: number[], make: (note: number) => Made) => Object.fromEntries(notes.map((n) => [`${kind}-${n}`, make(n)]));

export const INSTRUMENTS: Record<string, Made> = {
  ...each('wood', WOODS, (n) => ({ lufs: -20, make: (rng) => wood(n, rng) })),
  ...each('bass', BASSES, (n) => ({ lufs: -20, make: (rng) => bass(n, rng) })),
  ...each('shell', SHELLS, (n) => ({ lufs: -20, make: (rng) => shell(n, 1.7, rng) })),
  ...each('tine', TINES, (n) => ({ lufs: -21, make: (rng) => tine(n, rng) })),
  ...each('stone', STONES, (n) => ({ lufs: -21, make: (rng) => stones(n, n > 52 ? 'o' : 'u', 1.9, rng) })),
  ...each('squeeze', SQUEEZES, (n) => ({ lufs: -21, make: (rng) => squeeze(n, rng) })),
  ...each('organ', ORGANS, (n) => ({ lufs: -22, make: (rng) => organ(n, rng) })),
  ...each('bone', BONES, (n) => ({ lufs: -22, make: (rng) => knuckle(n, rng) })),
  ...each('iron', IRONS, (n) => ({ lufs: -20, make: (rng) => iron(n, 0.8, rng) })),
  'log-low': { lufs: -22, takes: 2, make: (rng) => log(146.8 * between(rng, 0.99, 1.01), rng) },
  'log-high': { lufs: -22, takes: 2, make: (rng) => log(207.7 * between(rng, 0.99, 1.01), rng) },
  'skin-deep': { lufs: -20, takes: 2, make: (rng) => drive(level(skin(62, 0.9, rng, 0.4)), 1.3) },
  'skin-low': { lufs: -20, takes: 2, make: (rng) => skin(84, 0.55, rng, 0.25) },
  'skin-mid': { lufs: -20, takes: 2, make: (rng) => skin(124, 0.36, rng, 0.3) },
  slap: { lufs: -22, takes: 2, make: (rng) => blend(0.22, [skin(196, 0.16, rng, 0.2)], [thud(rng, 420, 2100, 0.05), 0, 0.55]) },
  seeds: { lufs: -24, takes: 2, make: (rng) => shape(filter(filter(hiss(0.11, rng), 'high', 5200), 'low', 9500), swell(0.045, 0.11, 1.5)) },
  scrape: { lufs: -24, takes: 2, make: (rng) => {
    // A stick along a notched gourd. The one joke in the band, so it is used sparingly.
    const x = blank(0.5);
    for (let t = 0, i = 0; t < 0.34; t += 0.021 - 0.0004 * i, i++) mix(x, log(330 * (1 + i * 0.012), rng), t, 0.35 + 0.05 * i);
    return filter(x, 'low', 2200);
  } },
  fog: { lufs: -24, loop: true, make: (rng) => fog([[38, 1], [45, 0.5], [50, 0.35], [53, 0.12]], rng) },
  'fog-bad': { lufs: -24, loop: true, make: (rng) => fog([[38, 1], [44, 0.6], [50, 0.3], [51, 0.16]], rng) },
  ...Object.fromEntries(Object.entries(CHANTS).map(([name, call]) => [`choir-${name}`, { lufs: -20, make: (rng: Rng) => chant(call, rng) } satisfies Made])),
  ...Object.fromEntries(Object.entries(FLUTES).map(([name, line]) => [`flute-${name}`, { lufs: -20, make: (rng: Rng) => flute(line, line.step, rng) } satisfies Made])),
};
