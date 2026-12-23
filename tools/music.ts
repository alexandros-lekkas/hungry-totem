// @ts-nocheck: runs in node, whose types this project does not have.
/**
 * Plays the score into files without a browser, and measures it.
 *   node tools/music.mjs [piece,piece,...] [--out dir] [--seed 3]
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RATE, finish, seeded, type Wave } from '../src/audio/dsp';
import { INSTRUMENTS } from '../src/audio/instruments';
import { BANK } from '../src/audio/bank';
import { LAYERS, MASTER } from '../src/audio/band';
import { voicing } from '../src/audio/pitch';
import { Tunesmith, type Ending, type Layer, type Mood, type Sting } from '../src/audio/tune';

const args = process.argv.slice(2);
const opt = (n: string, d: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const out = opt('out', 'out');
const seed = Number(opt('seed', '3'));
mkdirSync(out, { recursive: true });

const made = new Map<string, Wave>();
let bytes = 0, spent = 0;
for (const [name, r] of [...Object.entries(INSTRUMENTS), ['heart', BANK.heart] as const]) for (let k = 0; k < (r.takes ?? 1); k++) {
  const from = performance.now();
  const w = finish(r.make(seeded(k * 101 + name.length * 13 + name.charCodeAt(0) * 7 + name.charCodeAt(name.length - 1)), k), r.lufs, r.loop);
  spent += performance.now() - from; bytes += w.length * 4;
  made.set(`${name}/${k}`, w);
}
console.log(`${made.size} notes, ${(bytes / 1e6).toFixed(1)} MB, made in ${spent.toFixed(0)} ms`);

function fft(re: Float64Array, im: Float64Array, back = false): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = ((back ? 2 : -2) * Math.PI) / len, h = len >> 1;
    const c = new Float64Array(h), s = new Float64Array(h);
    for (let k = 0; k < h; k++) { c[k] = Math.cos(a * k); s[k] = Math.sin(a * k); }
    for (let i = 0; i < n; i += len) for (let k = 0; k < h; k++) {
      const p = i + k, q = p + h;
      const xr = re[q] * c[k] - im[q] * s[k], xi = re[q] * s[k] + im[q] * c[k];
      re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi;
    }
  }
  if (back) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
/** The browser scales an impulse so that echoes are about as loud as what goes in. This is its formula, from the standard. */
function echo(x: Wave, ears: Wave[]): Wave[] {
  let power = 0;
  for (const e of ears) for (const v of e) power += v * v;
  const scale = (1 / Math.sqrt(power / (2 * ears[0].length))) * 0.00125 * (44100 / RATE);
  let n = 1; while (n < x.length + ears[0].length) n <<= 1;
  const [ar, ai] = [new Float64Array(n), new Float64Array(n)]; ar.set(x); fft(ar, ai);
  return ears.map((e) => {
    const [r, i] = [new Float64Array(n), new Float64Array(n)]; r.set(e); fft(r, i);
    for (let k = 0; k < n; k++) { const v = ar[k] * r[k] - ai[k] * i[k]; i[k] = ar[k] * i[k] + ai[k] * r[k]; r[k] = v; }
    fft(r, i, true);
    return Float32Array.from(r.subarray(0, x.length), (v) => v * scale);
  });
}

type When = { mood(t: number): Partial<Mood>; at?: [number, 'sting' | 'end', Sting | Ending, number?][]; seconds: number };
const calm: Mood = { place: 'match', near: 0, hot: 0, left: 0, talk: false, blood: false, gone: false, hunter: false };
const ramp = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const PIECES: Record<string, When> = {
  menu: { seconds: 300, mood: () => ({ place: 'menu' }) },
  explore: { seconds: 180, mood: () => ({}) },
  'explore-bloodmoon': { seconds: 120, mood: () => ({ blood: true }) },
  camp: { seconds: 60, mood: () => ({ camp: true }) },
  alone: { seconds: 120, mood: () => ({ alone: true }) },
  hidden: { seconds: 40, mood: (t) => ({ hidden: true, near: t < 14 ? 0.9 - 0.03 * t : t < 26 ? 0.4 : 0 }) },
  ...Object.fromEntries((['fisherman', 'clown', 'hermit'] as const).map((killer) => [`his-${killer}`, { seconds: 60, mood: (t: number) => (t < 26 ? { killer, near: 0.15 + 0.7 * ramp(t, 2, 24) } : { killer, near: 0.55 + 0.4 * ramp(t, 28, 44), hot: 1 }) } satisfies When])),
  stalk: { seconds: 80, mood: (t) => ({ near: t < 60 ? 0.15 + 0.8 * ramp(t, 4, 56) : 0.95 * (1 - ramp(t, 60, 72)) }) },
  hunter: { seconds: 40, mood: (t) => ({ hunter: true, near: ramp(t, 4, 34) }) },
  chase: { seconds: 75, mood: (t) => ({ near: t < 5 ? 0.6 : 0.45 + 0.5 * ramp(t, 8, 45) - 0.5 * ramp(t, 55, 68), hot: t < 62 ? ramp(t, 1, 2.5) : 1 - ramp(t, 62, 65) }) },
  boat: { seconds: 47.5, mood: (t) => (t < 1 ? {} : t < 46 ? { place: 'boat', left: 46 - t } : { place: 'silent' }) },
  'sting-caught': { seconds: 7, mood: () => ({ near: 0.3 }), at: [[1, 'sting', 'caught']] },
  'sting-saved': { seconds: 6, mood: () => ({}), at: [[1, 'sting', 'saved']] },
  'sting-betrayed': { seconds: 7, mood: () => ({}), at: [[1, 'sting', 'betrayed']] },
  'sting-fed': { seconds: 5, mood: () => ({}), at: [[1, 'sting', 'fed']] },
  ...Object.fromEntries([1 / 3, 2 / 3, 1].map((share, i) => [`sting-fitted-${i + 1}`, { seconds: 6, mood: () => ({}), at: [[1, 'sting', 'fitted', share]] } satisfies When])),
  'sting-moon': { seconds: 8, mood: () => ({ blood: true }), at: [[1, 'sting', 'moon']] },
  'end-escaped': { seconds: 15, mood: () => ({ place: 'silent' }), at: [[0.3, 'end', 'escaped']] },
  'end-killed': { seconds: 15, mood: () => ({ place: 'silent' }), at: [[0.3, 'end', 'killed']] },
  'end-traitor': { seconds: 13, mood: () => ({ place: 'silent' }), at: [[0.3, 'end', 'traitor']] },
  'end-hunter': { seconds: 13, mood: () => ({ place: 'silent' }), at: [[0.3, 'end', 'hunter']] },
  /** A whole round in three minutes: menu, walk, footsteps, chase, caught, saved, fed, betrayed, the boat, home, menu. */
  journey: { seconds: 205, at: [[92, 'sting', 'caught'], [103, 'sting', 'saved'], [112, 'sting', 'fed'], [121, 'sting', 'betrayed'], [176, 'end', 'escaped']], mood: (t) => {
    if (t < 22 || t > 190) return { place: 'menu' };
    if (t < 131) return { near: t < 45 ? 0 : t < 93 ? 0.95 * ramp(t, 45, 68) : t < 99 ? 0.5 : 0.5 * (1 - ramp(t, 99, 102)), hot: t < 70 || t > 92 ? 0 : 1, gone: t > 92 && t < 103 };
    return t < 176 ? { place: 'boat', left: 176 - t } : { place: 'silent' };
  } },
};

const wanted = args[0] && !args[0].startsWith('--') ? args[0].split(',') : Object.keys(PIECES);
const ears = [0, 1].map((k) => { const r = BANK['air-night']; return finish(r.make(seeded(k + 5), k), r.lufs); });
for (const name of wanted) {
  const piece = PIECES[name];
  const size = Math.ceil(piece.seconds * RATE);
  const strips = Object.fromEntries(Object.keys(LAYERS).map((k) => [k, [new Float32Array(size), new Float32Array(size), new Float32Array(size)]])) as Record<Layer, Float32Array[]>;
  const smith = new Tunesmith(seeded(seed));
  const coin = seeded(9);
  const at = [...(piece.at ?? [])];
  let t = 0.05, last = { fog: 0, bad: 0, t: 0 }, most = 0, played = 0;
  const live: number[] = [];
  const lines: string[] = [];
  const cut = (l: Layer, when: number) => { for (const s of strips[l]) for (let i = Math.floor(when * RATE); i < size; i++) s[i] *= Math.exp(-(i / RATE - when) / 0.09); };
  while (t < piece.seconds) {
    while (at.length && at[0][0] <= t) { const [, kind, what, share] = at.shift()!; if (kind === 'sting') smith.sting(what as Sting, 0, share).forEach((l) => cut(l, t)); else { smith.end(what as Ending); cut('flute', t); cut('wood', t); } }
    const s = smith.next({ ...calm, ...piece.mood(t) });
    s.cut?.forEach((l) => cut(l, t));
    for (const m of s.notes) {
      const v = voicing(m.play, m.note);
      const takes = INSTRUMENTS[v.name]?.takes ?? 1;
      const w = made.get(`${v.name}/${Math.floor(coin() * takes)}`);
      if (!w) throw new Error(`no ${v.name}`);
      const L = LAYERS[m.layer];
      const from = Math.round((t + m.wait) * RATE);
      const cutAt = m.ring && (m.ring + 0.25) * RATE < w.length / v.rate ? m.ring * RATE : Infinity;
      const long = Math.min(Math.floor(w.length / v.rate), cutAt + 0.25 * RATE);
      const a = ((L.pan + 1) * Math.PI) / 4;
      const [gl, gr] = [Math.cos(a), Math.sin(a)];
      const [l, r, e] = strips[m.layer];
      for (let i = 0; i < long && from + i < size; i++) { const p = i * v.rate, n = p | 0; const y = (w[n] + ((w[n + 1] ?? 0) - w[n]) * (p - n)) * m.gain * L.gain * (i > cutAt ? Math.exp((cutAt - i) / (0.05 * RATE)) : 1); l[from + i] += y * gl; r[from + i] += y * gr; e[from + i] += y * L.echo; }
      live.push(t + m.wait + long / RATE); played++;
      lines.push(`${(t + m.wait).toFixed(3)}\t${m.play}\t${m.note ?? ''}\t${m.gain.toFixed(2)}`);
    }
    most = Math.max(most, live.filter((x) => x > t).length);
    const [f, fb] = [made.get('fog/0')!, made.get('fog-bad/0')!];
    const [l, r, e] = strips.air;
    for (let i = Math.round(last.t * RATE), end = Math.min(size, Math.round((t + s.seconds) * RATE)), from = i; i < end; i++) {
      const u = (i - from) / (end - from), g = (last.fog + (s.fog - last.fog) * u) * LAYERS.air.gain, b = last.bad + (s.bad - last.bad) * u;
      const y = g * (f[i % f.length] * (1 - b) + fb[i % fb.length] * b);
      l[i] += y * 0.7; r[i] += y * 0.7; e[i] += y * LAYERS.air.echo;
    }
    last = { fog: last.fog + (s.fog - last.fog) * 0.15, bad: last.bad + (s.bad - last.bad) * 0.15, t: t + s.seconds };
    t += s.seconds;
  }
  const [L, R, E] = [0, 1, 2].map((k) => { const x = new Float32Array(size); for (const s of Object.values(strips)) for (let i = 0; i < size; i++) x[i] += s[k][i]; return x; });
  const wet = echo(E, ears);
  const wav = Buffer.alloc(44 + size * 4);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + size * 4, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(2, 22); wav.writeUInt32LE(RATE, 24); wav.writeUInt32LE(RATE * 4, 28); wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(size * 4, 40);
  let peak = 0;
  for (let i = 0; i < size; i++) for (const [c, d] of [[0, L], [1, R]] as const) { const v = (d[i] + wet[c][i]) * MASTER; peak = Math.max(peak, Math.abs(v)); wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 4 + c * 2); }
  const file = join(out, `${name}.wav`);
  writeFileSync(file, wav);
  writeFileSync(join(out, `${name}.tsv`), lines.join('\n'));
  const sh = (...a: string[]) => spawnSync('ffmpeg', ['-y', '-hide_banner', ...a], { encoding: 'utf8', maxBuffer: 1 << 28 }).stderr;
  const log = sh('-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-');
  const sum = log.slice(log.lastIndexOf('Summary'));
  const M = [...log.matchAll(/M:\s*(-?[\d.]+)/g)].map((x) => Number(x[1])).filter((v) => v > -110).sort((a, b) => a - b);
  // Energy by band, as a share of the whole.
  const N = 1 << 15; const bands: Record<string, [number, number]> = { '<120': [20, 120], '120-500': [120, 500], '500-2k': [500, 2000], '2-5k': [2000, 5000], '>5k': [5000, 16000] };
  const p = Object.fromEntries(Object.keys(bands).map((b) => [b, 0])); let all = 0;
  for (let s = 0; s + N < size; s += N) { const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = (L[s + i] + R[s + i] + wet[0][s + i] + wet[1][s + i]) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)); fft(re, im); for (let k = 1; k < N / 2; k++) { const v = re[k] ** 2 + im[k] ** 2, hz = (k * RATE) / N; all += v; for (const b in bands) if (hz >= bands[b][0] && hz < bands[b][1]) p[b] += v; } }
  console.log(`${name.padEnd(18)} ${String(piece.seconds).padStart(5)} s  ${sum.match(/I:\s*(-?[\d.]+)/)?.[1]} LUFS  true peak ${sum.match(/Peak:\s*(-?[\d.]+)/)?.[1]} dB  loudest ${M.at(-1)}  median ${M[M.length >> 1]}  silent(<-45) ${((100 * M.filter((v) => v < -45).length) / M.length).toFixed(0)}%  ${Object.entries(p).map(([b, v]) => `${b} ${(10 * Math.log10(v / all + 1e-9)).toFixed(0)}`).join('  ')}  voices ${most}  notes/s ${(played / piece.seconds).toFixed(1)}`);
  sh('-i', file, '-lavfi', 'showspectrumpic=s=1600x360:legend=1:mode=combined:scale=log:fscale=log:start=40:stop=16000:drange=80:color=magma', join(out, `${name}.png`));
  sh('-i', file, '-c:a', 'libmp3lame', '-q:a', '3', join(out, `${name}.mp3`));
}
