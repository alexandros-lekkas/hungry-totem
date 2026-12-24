/** Tools for making sound one sample at a time. No Web Audio here, so it runs in a worker or a test. */
export const RATE = 32000;
export type Wave = Float32Array;
export type Rng = () => number;
/** A fixed number, or one that changes with time in seconds. */
export type Curve = number | ((t: number) => number);

const TAU = Math.PI * 2;
const at = (c: Curve, t: number) => (typeof c === 'number' ? c : c(t));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const between = (rng: Rng, a: number, b: number) => a + (b - a) * rng();
export const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);
export const db = (v: number) => 10 ** (v / 20);

export const blank = (seconds: number): Wave => new Float32Array(Math.max(1, Math.ceil(seconds * RATE)));

/** Straight lines between points: [time, value], ... */
export function line(...points: [number, number][]): (t: number) => number {
  const n = points.length;
  const at = Float64Array.from(points, (p) => p[0]);
  const value = Float64Array.from(points, (p) => p[1]);
  // Asked for one sample after the other, so the answer is nearly always between the same two points as before.
  let i = 1;
  return (t) => {
    if (t <= at[0]) return value[0];
    if (i > 1 && t < at[i - 1]) i = 1;
    while (i < n && t >= at[i]) i++;
    return i >= n ? value[n - 1] : value[i - 1] + ((value[i] - value[i - 1]) * (t - at[i - 1])) / (at[i] - at[i - 1]);
  };
}
/** A quick rise and a natural fall. `fall` is the time to drop by 60 dB. */
export const pluck = (rise: number, fall: number): Pluck => Object.assign((t: number) => (t < 0 ? 0 : t < rise ? t / rise : Math.exp((-6.9 * (t - rise)) / fall)), { rise, fall });
interface Pluck { (t: number): number; rise: number; fall: number }
/** Rises to a peak and falls again, both ends smooth. */
export const swell = (peak: number, end: number, power = 2) => (t: number) => {
  if (t <= 0 || t >= end) return 0;
  const u = t < peak ? t / peak : 1 - (t - peak) / (end - peak);
  return Math.sin((u * Math.PI) / 2) ** power;
};

// --- Raw material ------------------------------------------------------------------------------

export function hiss(seconds: number, rng: Rng): Wave {
  const x = blank(seconds);
  for (let i = 0; i < x.length; i++) x[i] = rng() * 2 - 1;
  return x;
}

/** Equal energy in every octave, like most noises outdoors. */
export function pink(seconds: number, rng: Rng): Wave {
  const x = blank(seconds);
  let [a, b, c] = [0, 0, 0];
  for (let i = 0; i < x.length; i++) {
    const w = rng() * 2 - 1;
    a = 0.99765 * a + w * 0.099046;
    b = 0.963 * b + w * 0.2965164;
    c = 0.57 * c + w * 1.0526913;
    x[i] = (a + b + c + w * 0.1848) * 0.25;
  }
  return x;
}

/** Many tiny separate knocks: gravel, leaves, fire, bubbles bursting. `rate` is knocks a second. */
export function specks(seconds: number, rate: Curve, rng: Rng, spread = 3): Wave {
  const x = blank(seconds);
  for (let i = 0; i < x.length; i++) {
    if (rng() < at(rate, i / RATE) / RATE) x[i] = (rng() < 0.5 ? -1 : 1) * (0.1 + 0.9 * rng() ** spread);
  }
  return x;
}

/** A sum of harmonics. `parts` are their strengths. Harmonics that would alias are left out. */
export function tone(freq: Curve, seconds: number, parts: readonly number[] = [1], start = 0): Wave {
  const x = blank(seconds);
  let phase = start;
  const many = parts.length > 1;
  for (let i = 0; i < x.length; i++) {
    const f = at(freq, i / RATE);
    phase += f / RATE;
    if (phase > 1) phase -= 1;
    // Each harmonic follows from the two below it, so only the first asks for a sine.
    const one = Math.sin(TAU * phase);
    const two = many ? 2 * Math.cos(TAU * phase) : 0;
    let [below, here, v] = [0, one, 0];
    for (let k = 0; k < parts.length && f * (k + 1) < RATE * 0.45; k++) {
      v += parts[k] * here;
      const next = two * here - below;
      below = here;
      here = next;
    }
    x[i] = v;
  }
  return x;
}

/** A saw wave with its corners rounded so it does not alias. */
export function saw(freq: Curve, seconds: number, start = 0): Wave {
  const x = blank(seconds);
  let p = start;
  for (let i = 0; i < x.length; i++) {
    const d = at(freq, i / RATE) / RATE;
    p += d;
    if (p >= 1) p -= 1;
    let v = 2 * p - 1;
    if (p < d) { const u = p / d; v -= u + u - u * u - 1; }
    else if (p > 1 - d) { const u = (p - 1) / d; v -= u * u + u + u + 1; }
    x[i] = v;
  }
  return x;
}

/** Something struck: each mode is [pitch, strength, seconds to fade by 60 dB]. */
export function strike(modes: readonly (readonly [number, number, number])[], seconds: number, hard = 0.0006): Wave {
  const x = blank(seconds);
  for (const [f, g, fade] of modes) {
    if (f > RATE * 0.45) continue;
    const w = (TAU * f) / RATE;
    const r = Math.exp(-6.9 / (fade * RATE));
    const c = 2 * r * Math.cos(w);
    // y[n] = r^n sin(wn), without calling sin every time.
    let y2 = 0;
    let y1 = r * Math.sin(w);
    const end = Math.min(x.length, Math.ceil(fade * 1.3 * RATE));
    for (let n = 1; n < end; n++) {
      x[n] += g * y1;
      const y = c * y1 - r * r * y2;
      y2 = y1;
      y1 = y;
    }
  }
  const rise = Math.max(1, hard * RATE);
  for (let i = 0; i < rise * 6 && i < x.length; i++) x[i] *= 1 - Math.exp(-i / rise);
  return x;
}

/** A plucked string: a short burst of noise going round and round, losing its top end. */
export function string(freq: number, seconds: number, rng: Rng, { bright = 0.5, fade = 0.996 } = {}): Wave {
  const x = blank(seconds);
  const period = RATE / freq - 0.5;
  const size = Math.floor(period);
  const frac = period - size;
  const loop = new Float32Array(size + 2);
  let soft = 0;
  for (let i = 0; i < loop.length; i++) { soft += (rng() * 2 - 1 - soft) * bright; loop[i] = soft; }
  let head = 0;
  let last = 0;
  const n = loop.length;
  for (let i = 0; i < x.length; i++) {
    const a = loop[(head + n - size) % n];
    const b = loop[(head + n - size - 1 + n) % n];
    const v = a * (1 - frac) + b * frac;
    const y = (v + last) * 0.5 * fade;
    last = v;
    loop[head] = y;
    head = (head + 1) % n;
    x[i] = y;
  }
  return x;
}

// --- Changing it ---------------------------------------------------------------------------------

/** A clean two-pole filter whose pitch may move while it runs. */
export function filter(x: Wave, kind: 'low' | 'high' | 'band', freq: Curve, q = 0.707): Wave {
  const y = new Float32Array(x.length);
  const k = 1 / q;
  const moving = typeof freq !== 'number';
  // What each kind takes of the sound itself and of the two poles.
  const m0 = kind === 'high' ? 1 : 0;
  const m1 = kind === 'low' ? 0 : kind === 'band' ? k : -k;
  const m2 = kind === 'low' ? 1 : kind === 'band' ? 0 : -1;
  let s1 = 0, s2 = 0, a1 = 0, a2 = 0, a3 = 0;
  const all = x.length;
  // Sixteen at a time, with nothing to decide in between.
  for (let from = 0; from < all; from += 16) {
    if (from === 0 || moving) {
      const g = Math.tan(Math.PI * Math.min(0.46, Math.max(12, at(freq, from / RATE)) / RATE));
      a1 = 1 / (1 + g * (g + k));
      a2 = g * a1;
      a3 = g * a2;
    }
    const to = Math.min(all, from + 16);
    for (let i = from; i < to; i++) {
      const v = x[i];
      const v3 = v - s2;
      const v1 = a1 * s1 + a2 * v3;
      const v2 = s2 + a2 * s1 + a3 * v3;
      s1 = 2 * v1 - s1;
      s2 = 2 * v2 - s2;
      y[i] = m0 * v + m1 * v1 + m2 * v2;
    }
  }
  return y;
}

/** Changes the loudness over time, in place. */
export function shape(x: Wave, env: Curve): Wave {
  if (typeof env === 'function' && 'fall' in env) {
    // The commonest shape by far. Each sample is the last one times the same number, set right again every 64.
    const { rise, fall } = env as Pluck;
    const less = Math.exp(-6.9 / (fall * RATE));
    let i = 0;
    for (; i < x.length && i / RATE < rise; i++) x[i] *= i / RATE / rise;
    while (i < x.length) {
      const to = Math.min(x.length, i + 64);
      for (let v = env(i / RATE); i < to; i++) { x[i] *= v; v *= less; }
    }
    return x;
  }
  for (let i = 0; i < x.length; i++) x[i] *= at(env, i / RATE);
  return x;
}

/** Adds one sound into another at a time in seconds, in place. */
export function mix(into: Wave, x: Wave, when = 0, gain = 1): Wave {
  const from = Math.round(when * RATE);
  const end = Math.min(x.length, into.length - from);
  for (let i = Math.max(0, -from); i < end; i++) into[from + i] += x[i] * gain;
  return into;
}

export function blend(seconds: number, ...parts: [Wave, number?, number?][]): Wave {
  const x = blank(seconds);
  for (const [w, when = 0, gain = 1] of parts) mix(x, w, when, gain);
  return x;
}

export function drive(x: Wave, amount: number): Wave {
  const top = Math.tanh(amount);
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * amount) / top;
  return x;
}

export const peak = (x: Wave) => { let m = 0; for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > m) m = v; } return m; };
export function level(x: Wave, to = 1): Wave {
  const m = peak(x);
  if (m > 0) for (let i = 0; i < x.length; i++) x[i] *= to / m;
  return x;
}

/** Plays a sound faster or slower, which also moves its pitch. */
export function pitched(x: Wave, rate: number): Wave {
  const y = new Float32Array(Math.floor(x.length / rate));
  const last = x.length;
  for (let i = 0; i < y.length; i++) {
    const p = i * rate;
    const n = Math.floor(p);
    const a = n > 0 ? x[n - 1] : 0, b = x[n], c = n + 1 < last ? x[n + 1] : 0, d = n + 2 < last ? x[n + 2] : 0;
    const t = p - n;
    y[i] = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  }
  return y;
}

/** Makes the end run into the beginning, so it can repeat for ever. It gets shorter by `over`. */
export function looped(x: Wave, over: number): Wave {
  const n = Math.round(over * RATE);
  const y = x.slice(0, x.length - n);
  for (let i = 0; i < n; i++) {
    const t = i / n;
    y[i] = x[i] * Math.sqrt(t) + x[y.length + i] * Math.sqrt(1 - t);
  }
  return y;
}

/** Whether anything worth hearing is left above 6.5 kHz. Most knocks and voices have nothing there, and then half the memory does. */
export function bright(x: Wave): boolean {
  const top = filter(filter(x, 'high', 6500), 'high', 6500);
  let [all, high] = [1e-12, 0];
  for (let i = 0; i < x.length; i++) { all += x[i] * x[i]; high += top[i] * top[i]; }
  return high / all > 0.0006;
}

/** Keeps a finished sound at a lower speed: everything above the new limit goes, and so does the memory. */
export function thinned(x: Wave, by: number, loop: boolean): Wave {
  if (by === 1) return x;
  // Run in from the end and out into the beginning, so a loop still closes.
  const edge = 1536;
  const long = new Float32Array(x.length + edge * 2);
  long.set(x, edge);
  if (loop) { long.set(x.subarray(x.length - edge), 0); long.set(x.subarray(0, edge), x.length + edge); }
  // Browsers draw straight lines between the points of a slow sound, which mirrors whatever sits just under the limit. So stop well short of it.
  const top = (RATE / by) * (by >= 2 ? 0.36 : 0.4);
  const low = filter(filter(long, 'low', top, 0.54), 'low', top, 1.31);
  const from = edge / by;
  return pitched(low, by).slice(from, from + Math.floor(x.length / by));
}

// --- Loudness -------------------------------------------------------------------------------------

/** How loud the loudest eighth of a second sounds, in LUFS: bass counts less and treble a bit more. */
export function loudness(x: Wave): number {
  const low = filter(x, 'high', 60, 0.6);
  const top = filter(x, 'high', 1700, 0.7);
  const size = Math.round(RATE * 0.125);
  let sum = 0;
  let best = 0;
  for (let i = 0; i < x.length; i++) {
    const v = low[i] + top[i] * 0.58;
    sum += v * v;
    low[i] = v;
    if (i >= size) sum -= low[i - size] * low[i - size];
    if (sum > best) best = sum;
  }
  return -0.691 + 10 * Math.log10(best / size + 1e-12);
}

/** Sets the loudness, rounds off peaks and makes sure both ends are silent. */
export function finish(x: Wave, lufs: number, loop = false): Wave {
  const y = loop ? x.slice() : filter(x, 'high', 28, 0.7);
  const gain = db(lufs - loudness(y));
  const knee = 0.6;
  for (let i = 0; i < y.length; i++) {
    const v = y[i] * gain;
    const m = Math.abs(v);
    y[i] = m <= knee ? v : Math.sign(v) * (knee + (0.94 - knee) * Math.tanh((m - knee) / (0.94 - knee)));
  }
  if (!loop) {
    const head = Math.min(32, y.length);
    for (let i = 0; i < head; i++) y[i] *= i / head;
    const tail = Math.min(Math.round(RATE * 0.02), y.length >> 1);
    for (let i = 0; i < tail; i++) y[y.length - 1 - i] *= (i / tail) ** 2;
  }
  return y;
}

// --- A throat -------------------------------------------------------------------------------------

/** Where the mouth rings for each vowel: three pitches and how strong each is. */
export const VOWELS = {
  a: [730, 1090, 2440, 1, 0.55, 0.16],
  e: [530, 1840, 2480, 1, 0.35, 0.22],
  i: [280, 2250, 2950, 1, 0.22, 0.2],
  o: [560, 860, 2410, 1, 0.5, 0.05],
  u: [310, 870, 2240, 1, 0.22, 0.03],
  y: [440, 1020, 2240, 1, 0.3, 0.08],
  m: [250, 1050, 2150, 0.55, 0.05, 0.02],
} as const;
export type Vowel = keyof typeof VOWELS;

export interface Throat {
  pitch: Curve;
  seconds: number;
  /** Which vowel the mouth is making at what time. */
  mouth: readonly (readonly [time: number, vowel: Vowel])[];
  loud: Curve;
  /** 1 is a grown man. Smaller is a bigger creature. */
  size?: number;
  /** Breath in the voice, 0 to 1. */
  breath?: Curve;
  /** Gravel: every other pulse of the voice is weaker, and the pitch wobbles. */
  rough?: Curve;
  rng: Rng;
}

/** A voice: pulses from the vocal cords, rung through a mouth that moves from vowel to vowel. */
export function sing({ pitch, seconds, mouth, loud, size = 1, breath = 0.06, rough = 0.1, rng }: Throat): Wave {
  const src = blank(seconds);
  let phase = 0;
  let odd = 1;
  let wobble = 0;
  let strength = 1;
  for (let i = 0; i < src.length; i++) {
    const t = i / RATE;
    const r = at(rough, t);
    phase += (at(pitch, t) * (1 + wobble)) / RATE;
    if (phase >= 1) {
      phase -= 1;
      odd = -odd;
      wobble = (rng() - 0.5) * 0.12 * r;
      strength = 1 - r * (odd > 0 ? 0.55 : 0) - rng() * r * 0.3;
    }
    // Opens slowly and snaps shut, which is what gives a voice its buzz.
    const open = phase < 0.45 ? 0.5 - 0.5 * Math.cos((Math.PI * phase) / 0.45) : phase < 0.6 ? Math.cos(((phase - 0.45) / 0.15) * Math.PI * 0.5) : 0;
    const air = at(breath, t);
    src[i] = open * strength + (rng() * 2 - 1) * air * (0.35 + open);
  }
  // Lips turn flow into pressure: the top end comes up.
  let last = 0;
  for (let i = 0; i < src.length; i++) { const v = src[i]; src[i] = (v - last) * 6 + v * 0.05; last = v; }
  const out = blank(seconds);
  const formant = (n: number) => (t: number) => {
    let a = mouth[0];
    let b = a;
    for (const m of mouth) { if (m[0] <= t) a = b = m; else { b = m; break; } }
    // The mouth glides rather than jumps.
    const span = b[0] - a[0];
    const u = span > 0 ? clamp01((t - a[0]) / span) : 0;
    const s = clamp01((u - 0.45) / 0.55);
    return lerp(VOWELS[a[1]][n], VOWELS[b[1]][n], s * s * (3 - 2 * s));
  };
  for (let f = 0; f < 3; f++) {
    const place = formant(f);
    const amount = formant(f + 3);
    const band = filter(src, 'band', (t) => place(t) * size, [5, 8, 9][f]);
    // Lips are slow: half a millisecond is close enough.
    for (let i = 0; i < out.length; i += 16) {
      const a = amount(i / RATE);
      for (let j = i; j < i + 16 && j < out.length; j++) out[j] += band[j] * a;
    }
  }
  // A little of the raw voice keeps the bottom full.
  mix(out, filter(src, 'low', 240 * size + 60, 0.7), 0, 0.25);
  return shape(out, loud);
}

/** The same numbers every time for the same seed. */
export function seeded(seed: number): Rng {
  // In an array it is a plain number. By itself it would be a new object for every sample of noise.
  const state = new Uint32Array([seed]);
  return () => {
    const a = (state[0] += 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
