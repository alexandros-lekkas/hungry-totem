/**
 * Sounds that only some nights need: the musket, the killers' gimmicks and the twists. Nobody waits for them and nobody
 * pays for them otherwise: `sound.need('musket')` has them made in the background, about a tenth of a second of work each.
 */
import type { Recipe } from './bank';
import { PRIZES, SAYS } from './prizes';
import { between, blank, blend, drive, filter, hiss, level, line, mix, pink, pluck, saw, shape, specks, strike, swell, tone, type Rng, type Vowel, type Wave } from './dsp';
import { CAN, CRATE, KEG, TIN, band, bubble, creak, higher, jitter, leaves, puff, thump, voiced } from './stuff';

type Call = [at: number, seconds: number, from: number, to: number, how: Vowel | '!'];
/** The things a parrot repeats, as it would: when, how long, from which pitch to which. `!` is a click of the tongue. */
const PARROT: Record<string, Call[]> = {
  down: [[0, 0.62, 1050, 420, 'a']], yell: [[0, 0.2, 700, 860, 'i'], [0.26, 0.42, 900, 620, 'i']], hit: [[0, 0.05, 900, 1700, '!'], [0.07, 0.24, 980, 520, 'a']],
  engine: [[0, 0.16, 330, 460, 'u'], [0.2, 0.16, 330, 470, 'u'], [0.4, 0.34, 350, 560, 'u']], unlock: [[0, 0.05, 1300, 2300, '!'], [0.12, 0.05, 1500, 2700, '!'], [0.26, 0.05, 800, 1500, '!']],
  honk: [[0, 0.16, 640, 620, 'e'], [0.24, 0.32, 510, 480, 'e']], snap: [[0, 0.05, 1900, 3100, '!'], [0.05, 0.3, 1200, 700, 'a']], clang: [[0, 0.05, 2100, 3400, '!'], [0.02, 0.36, 1320, 1290, 'i']],
  pull: [[0, 0.2, 520, 820, 'i'], [0.26, 0.22, 760, 470, 'o']], boo: [[0, 0.5, 560, 640, 'u']], punch: [[0, 0.05, 620, 1100, '!'], [0.05, 0.14, 640, 420, 'o']],
};
/** A voice out of a throat as wide as a thumb, that rattles. */
const beak = (rng: Rng, seconds: number, from: number, to: number, vowel: Vowel): Wave =>
  shape(voiced({ rng, seconds, size: 1.5, breath: 0.3, rough: 1, pitch: line([0, from * 0.8], [seconds * 0.15, from], [seconds, to]), mouth: [[0, 'e'], [seconds * 0.2, vowel], [seconds, vowel]], loud: swell(Math.min(0.05, seconds * 0.4), seconds, 0.8) }), (t) => 0.62 + 0.38 * Math.sin(t * 6.283 * 47));

/** By what they belong to. A name before the first dash is what `need` takes. */
export const NIGHTS: Record<string, Recipe> = {
  ...PRIZES,
  // --- The musket: click, hiss, and then everybody on the island knows ---
  'musket-click': { lufs: -26, takes: 3, near: 3, far: 26, make: (rng) => blend(0.4, [strike(jitter(rng, higher(TIN, 0.7)), 0.16, 0.0003), 0, 0.9], [strike(jitter(rng, [[620, 1, 0.05], [1480, 0.7, 0.04]]), 0.12, 0.0004), 0.07, 0.9], [strike(jitter(rng, higher(CAN, 2)), 0.2, 0.0005), 0.07, 0.3]) },
  'musket-hiss': { lufs: -23, near: 5, far: 36, make: (rng) => {
    // The pan flashes, the powder spits and runs up: 0.9 s in which everybody can jump aside.
    const x = blank(0.95);
    mix(x, level(puff(rng, 1200, 6000, 0.002, 0.12)), 0, 0.8);
    mix(x, level(shape(filter(hiss(0.95, rng), 'band', line([0, 1900], [0.95, 4600]), 1.2), line([0, 0.3], [0.2, 0.35], [0.9, 1], [0.95, 0]))), 0, 0.6);
    return mix(x, band(specks(0.9, (t) => 80 + t * 420, rng, 1.6), 1200, 6500), 0, 0.9);
  } },
  'musket-bang': { lufs: -11.5, takes: 2, near: 9, far: 75, make: (rng) => {
    // The crack, a black powder boom that pushes, smoke rushing out, then the island throws it back three times.
    const x = blank(2.6);
    mix(x, level(puff(rng, 900, 8000, 0.0004, 0.05)), 0, 0.75);
    mix(x, thump(170, 38, 0.5, 0.045), 0, 1.3);
    mix(x, level(puff(rng, 220, 1500, 0.002, 0.24)), 0, 1.1);
    mix(x, level(shape(filter(pink(1.1, rng), 'low', line([0, 2400], [1.1, 260])), pluck(0.02, 1))), 0.03, 0.4);
    for (const [t, g, top] of [[0.34, 0.2, 1500], [0.62, 0.13, 1050], [1.05, 0.08, 700]]) mix(x, level(filter(blend(1.2, [puff(rng, 120, 1800, 0.012, 0.9)], [thump(110, 45, 0.3), 0, 0.5]), 'low', top)), t, g);
    return x;
  } },
  // The same shot over the hill: no crack, only the boom rolling along the shore. It is played for whoever is further than 60 m.
  'musket-far': { lufs: -21, takes: 2, near: 60, far: 400, make: (rng) => {
    const x = blank(3.4);
    for (const [t, g, top] of [[0, 1, 620], [0.22, 0.6, 480], [0.55, 0.45, 420], [1.0, 0.28, 360], [1.6, 0.16, 300]]) mix(x, level(filter(blend(1.6, [puff(rng, 90, 900, 0.02, 1.2)], [thump(95, 48, 0.4), 0, 0.7]), 'low', top)), t, g);
    // What is left of the crack after a few hundred metres.
    mix(x, level(puff(rng, 500, 1900, 0.003, 0.09)), 0, 0.3);
    return x;
  } },
  // --- Powder kegs. The bang is the musket's with a body: shorter than one expects, so that friends are heard again at once ---
  'blast-hiss': { lufs: -23, takes: 3, near: 6, far: 45, make: (rng) => {
    const x = blank(0.62);
    mix(x, level(shape(filter(hiss(0.6, rng), 'band', line([0, 2100], [0.6, 3300]), 1.1), line([0, 0], [0.06, 1], [0.44, 1], [0.6, 0]))), 0, 0.6);
    return mix(x, shape(band(specks(0.6, () => 260, rng, 1.6), 1200, 6500), line([0, 0], [0.06, 1], [0.44, 1], [0.6, 0])), 0, 0.9);
  } },
  'blast-bang': { lufs: -11.5, takes: 2, near: 10, far: 85, make: (rng) => {
    const x = blank(2.4);
    mix(x, level(puff(rng, 600, 5200, 0.0006, 0.06)), 0, 0.6);
    mix(x, thump(120, 30, 0.75, 0.07), 0, 1.5);
    mix(x, thump(74, 34, 0.5, 0.03), 0.045, 0.8);
    mix(x, level(puff(rng, 140, 1100, 0.004, 0.34)), 0.01, 1.1);
    // Staves and pebbles come down again.
    for (let i = 0; i < 7; i++) mix(x, strike(jitter(rng, CRATE, 0.3), 0.2, 0.001), 0.75 + rng() * 0.9, 0.05 + rng() * 0.07);
    for (const [t, g, top] of [[0.42, 0.18, 1100], [0.85, 0.1, 760]]) mix(x, level(filter(blend(1.2, [puff(rng, 90, 1300, 0.012, 0.9)], [thump(90, 38, 0.35), 0, 0.6]), 'low', top)), t, g);
    return x;
  } },
  'blast-far': { lufs: -20, takes: 2, near: 60, far: 400, make: (rng) => {
    const x = blank(3.6);
    for (const [t, g, top] of [[0, 1, 520], [0.26, 0.65, 420], [0.7, 0.42, 360], [1.3, 0.24, 300]]) mix(x, level(filter(blend(1.8, [puff(rng, 70, 760, 0.03, 1.3)], [thump(78, 38, 0.55), 0, 0.9]), 'low', top)), t, g);
    return x;
  } },
  'musket-ram': { lufs: -26, takes: 2, near: 3, far: 26, make: (rng) => {
    // Powder in, the rod down the barrel and up again, twice, and it knocks at the bottom.
    const x = blank(1.5);
    for (const [t, up] of [[0, 0], [0.32, 1], [0.72, 0], [1.02, 1]]) mix(x, level(shape(filter(hiss(0.26, rng), 'band', line([0, up ? 2600 : 1300], [0.26, up ? 1300 : 2900]), 3), swell(0.12, 0.26, 1.2))), t, 0.4);
    for (const t of [0.26, 0.98]) { mix(x, strike(jitter(rng, higher(CAN, 0.9, 0.6)), 0.3, 0.0008), t, 0.8); mix(x, thump(150, 80, 0.07), t, 0.4); }
    return x;
  } },

  // --- The night of everything: the totem laughs deep in its stone belly, five or six times, and the last one is a chuckle ---
  'chaos-laugh': { lufs: -22, takes: 3, near: 12, far: 60, make: (rng, k) => {
    const x = blank(2.9);
    const n = [5, 6, 5][k];
    const low = [96, 88, 104][k];
    for (let i = 0; i < n; i++) {
      const last = i === n - 1;
      const [at, p, long] = [i * 0.34 + (last ? 0.22 : 0), low * (1.25 - (i / n) * 0.35), last ? 0.42 : 0.27];
      const ha = (size: number, breath: number) => voiced({ rng, seconds: long, size, breath, rough: 0.8, pitch: line([0, p * 1.3], [long, p * 0.78]), mouth: [[0, 'o'], [long * 0.3, 'a'], [long, 'o']], loud: swell(0.05, long, 0.9) });
      mix(x, ha(0.62, 0.35), at, last ? 0.6 : 1);
      mix(x, ha(0.46, 0.2), at + 0.012, 0.6);
      mix(x, thump(p * 0.9, p * 0.5, 0.16), at, 0.35);
    }
    return x;
  } },
  // The whole island jumps: a gulp, a thud, and everything rattles.
  'chaos-jolt': { lufs: -20, takes: 2, near: 9, far: 60, make: (rng) => {
    const x = blank(1.5);
    mix(x, thump(58, 150, 0.16, 0.04), 0, 0.9);
    mix(x, thump(130, 36, 0.5, 0.04), 0.1, 1.3);
    mix(x, level(puff(rng, 160, 1900, 0.005, 0.35)), 0.1, 0.8);
    for (let i = 0; i < 9; i++) mix(x, strike(jitter(rng, CRATE, 0.3), 0.18, 0.001), 0.55 + rng() * 0.6, 0.08 + rng() * 0.1);
    return x;
  } },

  // --- The killers' gimmicks ---
  'gimmick-chain': { lufs: -25, takes: 3, near: 6, far: 40, make: (rng) => {
    // Anchor chain dragged over a board edge, link by link.
    const x = blank(0.8);
    for (let i = 0; i < 8; i++) { const t = i * 0.075 + rng() * 0.03; mix(x, strike(jitter(rng, higher(CAN, between(rng, 1.4, 1.9), 0.5)), 0.16, 0.0006), t, between(rng, 0.3, 0.9)); mix(x, strike([[between(rng, 190, 260), 1, 0.04]], 0.07, 0.001), t, 0.4); }
    return x;
  } },
  'gimmick-balloon': { lufs: -25, takes: 2, near: 5, far: 34, make: (rng, k) => {
    // Two fingers along the rubber: it chirps, catches, and lets go. Air sighs out of the neck.
    const x = blank(1.2);
    const f = [740, 860][k];
    const rub = (from: number, long: number, a: number, b: number) => mix(x, shape(filter(tone((t) => (a + (b - a) * (t / long)) * (1 + 0.03 * Math.sin(t * 410)), long, [0.7, 1, 0.6, 0.5, 0.3, 0.15]), 'band', 1900, 0.8), swell(long * 0.6, long, 0.9)), from, 1);
    rub(0, 0.16, f, f * 1.5); rub(0.2, 0.1, f * 1.3, f * 1.7); rub(0.36, 0.3, f * 0.9, f * 1.35);
    mix(x, level(shape(filter(hiss(0.5, rng), 'band', 2600, 1.2), swell(0.1, 0.5, 1.3))), 0.68, 0.3);
    return x;
  } },
  'gimmick-laugh': { lufs: -22, takes: 3, near: 9, far: 60, make: (rng, k) => {
    // Up the scale, held back, and the last one comes too late.
    const x = blank(1.9);
    const n = [6, 5, 7][k];
    for (let i = 0; i < n; i++) { const late = i === n - 1 ? 0.34 : 0; const p = (190 + (i * 150) / n) * [1, 0.9, 1.1][k]; mix(x, voiced({ rng, seconds: 0.15, size: 0.86, breath: 0.3, rough: 0.35, pitch: line([0, p * 1.18], [0.15, p * 0.88]), mouth: [[0, 'i'], [0.05, i % 2 ? 'e' : 'i'], [0.15, 'e']], loud: swell(0.04, 0.15, 1) }), 0.05 + i * 0.17 + late, 0.55 + (0.45 * i) / n); }
    return x;
  } },
  'gimmick-birds': { lufs: -28, takes: 2, near: 10, far: 50, make: (rng) => {
    // Two of them are singing. They all go up at once, and then there is nothing.
    const x = blank(2.3);
    for (const [t, f] of [[0, 3300], [0.13, 2700], [0.3, 3500], [0.42, 2850], [0.54, 3100]]) mix(x, shape(tone((u) => f * (1 + 0.16 * Math.sin(u * 55) - 1.4 * u), 0.1, [1, 0.15]), swell(0.03, 0.1, 1.2)), t, 0.9);
    mix(x, leaves(rng, 1.1, 3), 0.72, 0.7);
    for (let b = 0; b < 5; b++) for (let i = 0; i < 8; i++) mix(x, shape(band(pink(0.08, rng), 350, 2600), swell(0.025, 0.08, 1.4)), 0.74 + b * 0.08 + i * between(rng, 0.075, 0.095), 0.9 * (1 - i / 9));
    return x;
  } },

  // The totem is fed up with him (audio/bored.ts). A long low grumble that ends on a question.
  'gimmick-fedup': { lufs: -24, takes: 3, near: 4, far: 20, make: (rng, k) => {
    const x = blank(2.1);
    const base = [58, 52, 64][k];
    mix(x, voiced({ rng, seconds: 1.9, size: 0.5, breath: 0.3, rough: 1, pitch: line([0, base], [0.7, base * 1.25], [1.3, base * 0.9], [1.9, base * 1.35]), mouth: [[0, 'm'], [0.5, 'o'], [1.1, 'u'], [1.6, 'o'], [1.9, 'm']], loud: swell(0.8, 1.9, 0.8) }), 0, 1);
    for (let i = 0; i < 5; i++) mix(x, bubble(between(rng, 120, 240), 0.11), between(rng, 0.2, 1.6), 0.25);
    return x;
  } },
  // Stone breaks through, takes hold, and drags. The earth shuts with a gulp.
  'gimmick-pulled': { lufs: -17, takes: 2, near: 8, far: 60, make: (rng) => {
    const x = blank(2);
    mix(x, level(puff(rng, 160, 2600, 0.004, 0.3)), 0, 0.9);
    for (let i = 0; i < 6; i++) mix(x, strike(jitter(rng, [[310, 1, 0.05], [720, 0.6, 0.03], [1500, 0.25, 0.02]]), 0.12, 0.001), 0.02 + i * between(rng, 0.03, 0.06), 0.7);
    mix(x, thump(120, 46, 0.4), 0.3, 1);
    mix(x, level(shape(filter(pink(0.85, rng), 'band', line([0, 900], [0.85, 210]), 1.3), swell(0.55, 0.85, 1))), 0.36, 0.9);
    mix(x, band(specks(0.9, (t) => 220 * (1 - t), rng, 1.7), 300, 3200), 0.34, 0.8);
    mix(x, thump(170, 40, 0.5, 0.06), 1.12, 1.2);
    mix(x, bubble(95, 0.22), 1.18, 1.1);
    return x;
  } },
  // Under your feet, somewhere: a growl with stones rolling in it. Heard far off.
  'gimmick-rumble': { lufs: -18, takes: 2, near: 14, far: 95, make: (rng, k) => {
    const x = blank(3);
    const y = saw((t) => (k ? 47 : 52) + 26 * Math.min(1, t / 1.6) + 2 * Math.sin(t * 23), 2.8, 0.2);
    mix(x, shape(drive(filter(y, 'low', line([0, 240], [1.5, 620], [2.8, 260])), 2), (t) => swell(1.4, 2.8, 0.9)(t) * (0.7 + 0.3 * Math.sin(t * 61))), 0, 0.9);
    mix(x, level(shape(filter(pink(2.8, rng), 'low', line([0, 160], [1.5, 420], [2.8, 150])), swell(1.4, 2.8, 0.8))), 0, 0.8);
    // Small speakers have no such depth: a throat over it, and gravel, carry it there.
    mix(x, voiced({ rng, seconds: 2.5, size: 0.46, breath: 0.45, rough: 1, pitch: line([0, 62], [1.3, 96 + k * 8], [2.5, 58]), mouth: [[0, 'u'], [0.9, 'o'], [1.5, 'a'], [2.5, 'o']], loud: swell(1.3, 2.5, 0.9) }), 0.15, 1.5);
    mix(x, level(shape(band(pink(2.7, rng), 350, 2400), (t) => swell(1.4, 2.7, 0.9)(t) * (0.6 + 0.4 * Math.sin(t * 61)))), 0.1, 0.6);
    for (let i = 0; i < 18; i++) mix(x, strike(jitter(rng, [[between(rng, 240, 620), 1, 0.05], [1380, 0.5, 0.03]]), 0.1, 0.001), 0.3 + rng() * 2, between(rng, 0.4, 1));
    return x;
  } },
  // The ground lets go of him: a burst of earth, and clods that fall back.
  'gimmick-out': { lufs: -17, takes: 2, near: 8, far: 60, make: (rng) => {
    const x = blank(1.7);
    mix(x, thump(130, 42, 0.45, 0.05), 0, 1.2);
    mix(x, level(puff(rng, 140, 2200, 0.006, 0.45)), 0, 0.9);
    mix(x, level(band(specks(1.4, (t) => 260 * (1 - t / 1.4) ** 2, rng, 1.7), 260, 3400)), 0.05, 1.1);
    mix(x, level(puff(rng, 500, 3000, 0.004, 0.3)), 0, 0.7);
    for (let i = 0; i < 7; i++) mix(x, thump(between(rng, 150, 260), 80, 0.07), 0.35 + rng() * 0.9, between(rng, 0.2, 0.5));
    return x;
  } },

  // --- Twists ---
  // A plane nobody sees, a crate under silk, and a red light that beeps until somebody comes.
  'airdrop-plane': { lufs: -20, near: 60, far: 400, make: (rng) => {
    // Two old engines a hair apart, so they beat. It comes, passes over, and its note sinks.
    const long = 11;
    const pass = (t: number) => 1 / (1 + ((t - 5) / 2.1) ** 2);
    const fall = (t: number) => 1 - 0.13 * (1 / (1 + Math.exp(-(t - 5) * 1.5)));
    const x = saw((t) => 92 * fall(t), long, 0.1);
    mix(x, saw((t) => 93.4 * fall(t), long, 0.6), 0, 0.9);
    const y = filter(x, 'low', (t) => 260 + 1100 * pass(t));
    mix(y, filter(pink(long, rng), 'band', (t) => 300 + 500 * pass(t), 0.8), 0, 0.8);
    return shape(y, (t) => pass(t) ** 0.8 * Math.min(1, t / 1.5, (long - t) / 1.5));
  } },
  'airdrop-chute': { lufs: -25, takes: 2, near: 14, far: 90, make: (rng) => {
    // Silk snaps open, breathes, and the ropes take the weight.
    const x = blank(1.6);
    mix(x, level(puff(rng, 140, 1600, 0.012, 0.22)), 0, 1); mix(x, thump(100, 60, 0.2), 0.02, 0.6);
    for (let i = 0; i < 5; i++) mix(x, level(puff(rng, 200, 2200, 0.012, 0.09)), 0.35 + i * 0.2 + rng() * 0.06, between(rng, 0.15, 0.4));
    return mix(x, creak(rng, 0.9, 30, 48, 0.9), 0.3, 0.25);
  } },
  'airdrop-land': { lufs: -15, takes: 2, near: 10, far: 120, make: (rng) => {
    const x = blend(1.6, [thump(100, 38, 0.45, 0.04), 0, 1.3], [strike(jitter(rng, higher(CRATE, 0.75, 1.5)), 0.6, 0.0008), 0, 0.9], [level(puff(rng, 250, 2600, 0.002, 0.12)), 0, 0.6], [strike(jitter(rng, higher(CRATE, 0.8)), 0.4, 0.001), 0.21, 0.4], [strike(jitter(rng, higher(TIN, 0.6)), 0.2, 0.0005), 0.05, 0.2]);
    return mix(x, leaves(rng, 0.9, 3), 0.25, 0.4);
  } },
  // Patient, a little out of tune, and the light blinks with it.
  'airdrop-beep': { lufs: -26, near: 8, far: 70, make: () => blend(0.5, [shape(tone(988, 0.12, [1, 0.12, 0.2]), swell(0.02, 0.12, 0.6)), 0, 1], [shape(tone(740, 0.16, [1, 0.12, 0.2]), swell(0.02, 0.16, 0.7)), 0.17, 0.8]) },

  'rowboat-push': { lufs: -20, takes: 3, near: 7, far: 65, make: (rng, k) => {
    // The keel bites, slides an arm's length over sand and shells, and stops.
    const x = blank(1.3);
    const slide = swell(0.3, 1.05, 1.2);
    mix(x, level(shape(band(pink(1.05, rng), 220, 2100), slide)), 0.05, 0.9);
    mix(x, shape(band(specks(1.05, 900, rng, 1.8), 700, 4500), slide), 0.05, 1);
    mix(x, creak(rng, 1, [24, 32, 20][k], [60, 48, 70][k], 0.7), 0.05, 0.5);
    return mix(x, strike(jitter(rng, higher(KEG, 0.9)), 0.4, 0.002), 1.02, 0.45);
  } },
  'rowboat-launch': { lufs: -19, near: 7, far: 70, make: (rng) => {
    const x = blank(2.4);
    mix(x, level(shape(band(pink(0.8, rng), 220, 1900), swell(0.4, 0.8, 1.2))), 0, 0.7);
    mix(x, level(shape(filter(hiss(1.3, rng), 'band', line([0, 1800], [0.4, 1100], [1.3, 600]), 0.8), swell(0.14, 1.3, 1.6))), 0.65, 0.8);
    mix(x, thump(90, 46, 0.35), 0.68, 0.8); mix(x, strike(jitter(rng, higher(KEG, 0.7, 1.4)), 0.6, 0.003), 0.7, 0.4);
    for (let i = 0; i < 22; i++) mix(x, bubble(between(rng, 240, 1100), between(rng, 0.03, 0.08)), 0.8 + rng() ** 1.4 * 1.4, between(rng, 0.08, 0.3));
    return x;
  } },
  // One pull of the oars: the lock groans, the blade goes in, and it drips on the way back.
  'rowboat-oar': { lufs: -25, takes: 3, near: 5, far: 48, make: (rng) => {
    const x = blend(1.7, [creak(rng, 0.5, 40, 74, 1.1), 0, 0.5], [strike(jitter(rng, higher(KEG, 1.5, 0.5)), 0.2, 0.002), 0.5, 0.5], [level(puff(rng, 500, 2600, 0.01, 0.14)), 0.1, 0.45], [level(shape(filter(pink(0.6, rng), 'band', line([0, 320], [0.3, 760], [0.6, 360]), 1), swell(0.25, 0.6, 1.4))), 0.14, 0.6]);
    for (let i = 0; i < 9; i++) mix(x, bubble(between(rng, 600, 1800), 0.03), 0.8 + i * 0.09 + rng() * 0.05, between(rng, 0.06, 0.2));
    return x;
  } },

  // The balloon's burner: gas under pressure through a ring of holes, and the canvas over it hums with it.
  'balloon-burner': { lufs: -17, takes: 3, near: 9, far: 120, make: (rng, k) => {
    const long = 1.75;
    const loud = line([0, 0], [0.05, 1], [1.1, 0.86], [1.4, 0.5], [long, 0]);
    const x = blank(long + 0.05);
    mix(x, strike(jitter(rng, higher(TIN, 0.8)), 0.12, 0.0004), 0, 0.3);
    mix(x, level(shape(filter(pink(long, rng), 'low', line([0, 500], [0.08, 1500 + k * 120], [1.2, 1050], [long, 320])), (t) => loud(t) * (0.86 + 0.14 * Math.sin(t * 6.283 * (27 + k * 2))))), 0.02, 1);
    mix(x, level(shape(filter(hiss(long, rng), 'band', line([0, 2600], [0.1, 4200], [long, 1700]), 0.9), loud)), 0.02, 0.24);
    return mix(x, thump(74, 44, 0.4), 0.02, 0.45);
  } },
  // A set coming alive: the crank's whirr, static, a carrier that drifts in tune, and three short, three long, three short.
  'balloon-radio': { lufs: -18, takes: 3, near: 12, far: 400, make: (rng, k) => {
    const long = 2.1;
    const x = blank(long);
    const talk = (t: number) => 0.55 + 0.45 * Math.sin(t * 6.283 * (3 + k)) * Math.sin(t * 6.283 * 7.3);
    mix(x, level(shape(filter(hiss(long, rng), 'band', line([0, 1500], [0.7, 2600 + k * 300], [1.4, 1300], [long, 2200]), 1.3), (t) => swell(0.1, long, 0.6)(t) * talk(t))), 0, 0.75);
    mix(x, level(shape(tone(line([0, 410], [0.9, 520 + k * 70], [long, 380]), long, [1, 0.3, 0.12]), (t) => swell(0.2, long, 0.8)(t) * 0.5)), 0, 0.12);
    const beep = [0.09, 0.24, 0.09][k];
    for (let i = 0; i < 3; i++) mix(x, shape(tone(() => 780, beep, [1, 0, 0.2]), (t) => Math.min(1, t / 0.008, (beep - t) / 0.012)), 0.35 + i * (beep + 0.1), 0.34);
    for (let t = 0; t < long - 0.1; t += 0.115) mix(x, strike(jitter(rng, higher(TIN, 1.7)), 0.05, 0.0004), t, 0.07);
    return x;
  } },
  // Heard: the static clears, a warm low horn from far off, and another one back.
  'balloon-answer': { lufs: -15, near: 16, far: 400, make: (rng) => {
    const x = blank(4.2);
    mix(x, level(shape(filter(hiss(0.9, rng), 'band', line([0, 2600], [0.9, 700]), 1), swell(0.05, 0.9, 1.4))), 0, 0.35);
    for (const [at, f] of [[0.7, 146.8], [2.1, 196]]) mix(x, level(shape(filter(saw(line([0, f * 0.97], [0.25, f], [1.6, f * 0.99]), 1.7), 'low', line([0, 300], [0.3, 900], [1.7, 350])), swell(0.22, 1.7, 1.3))), at, 0.6);
    return x;
  } },
  // Down it comes: wicker on the ground, and ropes that take the strain.
  'balloon-land': { lufs: -17, near: 10, far: 90, make: (rng) => {
    const x = blank(1.8);
    mix(x, thump(95, 42, 0.5), 0, 1);
    mix(x, strike(jitter(rng, CRATE), 0.3, 0.002), 0.02, 0.6);
    return mix(x, creak(rng, 1.1, 22, 48, 0.9), 0.25, 0.6);
  } },
  // A blade through canvas, and the breath that comes out.
  'balloon-rip': { lufs: -16, takes: 2, near: 8, far: 90, make: (rng) => {
    const x = blank(1.9);
    mix(x, level(shape(band(specks(0.5, (t) => 1500 - t * 1700, rng, 2.4), 700, 5200), swell(0.06, 0.5, 1.1))), 0, 1);
    mix(x, level(shape(filter(pink(1.7, rng), 'band', line([0, 1500], [1.7, 380]), 0.9), swell(0.12, 1.7, 1.5))), 0.12, 0.7);
    return mix(x, thump(100, 48, 0.25), 0.02, 0.4);
  } },
  // A light thrown from up there: it whistles down, lands and hisses.
  'balloon-flare': { lufs: -17, near: 14, far: 140, make: (rng) => {
    const x = blank(4);
    mix(x, level(shape(filter(hiss(1.4, rng), 'band', line([0, 3600], [1.4, 1300]), 6), swell(0.3, 1.4, 1.2))), 0, 0.5);
    mix(x, thump(110, 50, 0.2), 1.38, 0.6);
    return mix(x, level(shape(filter(hiss(2.5, rng), 'band', line([0, 2900], [2.5, 1900]), 0.8), swell(0.06, 2.5, 1.6))), 1.4, 0.7);
  } },
  // The rope parts, the basket groans off the ground, and one long breath of the flame.
  'balloon-lift': { lufs: -16, near: 12, far: 150, make: (rng) => {
    const x = blank(3.6);
    mix(x, strike(jitter(rng, higher(CRATE, 1.4)), 0.25, 0.001), 0, 0.8);
    mix(x, thump(120, 52, 0.3), 0, 0.7);
    mix(x, creak(rng, 1.3, 26, 58, 0.9), 0.15, 0.6);
    return mix(x, level(shape(filter(pink(3.1, rng), 'low', line([0, 500], [0.4, 1700], [3.1, 300])), line([0, 0], [0.3, 1], [1.9, 0.8], [3.1, 0]))), 0.4, 0.9);
  } },

  'beast-snore': { lufs: -21, takes: 3, near: 10, far: 75, make: (rng, k) => {
    // A chest as big as a boat. In, a wait, and out through loose lips.
    const x = blank(4.2);
    mix(x, voiced({ rng, seconds: 1.5, size: 0.46, breath: 0.7, rough: 1, pitch: line([0, 34], [1.5, 47 + k * 3]), mouth: [[0, 'm'], [0.8, 'o'], [1.5, 'u']], loud: swell(1, 1.5, 1) }), 0, 1);
    mix(x, level(shape(filter(pink(1.7, rng), 'low', line([0, 700], [1.7, 260])), (t) => swell(0.4, 1.7, 1.2)(t) * (0.55 + 0.45 * Math.sin(t * 6.283 * (17 - t * 4))))), 2.1, 0.6);
    return mix(x, thump(52, 40, 0.5), 2.1, 0.3);
  } },
  'beast-wake': { lufs: -16, near: 12, far: 110, make: (rng) => {
    // The snore stops. A snort, a long growl that finds its note, and it stands up.
    const x = blank(3.4);
    for (const [t, g] of [[0.55, 0.7], [0.85, 1]]) mix(x, level(shape(filter(pink(0.24, rng), 'band', line([0, 260], [0.24, 900]), 1), swell(0.06, 0.24, 1))), t, g);
    mix(x, voiced({ rng, seconds: 1.9, size: 0.5, breath: 0.25, rough: 1, pitch: line([0, 38], [0.7, 62], [1.5, 78], [1.9, 58]), mouth: [[0, 'm'], [0.7, 'o'], [1.5, 'a'], [1.9, 'o']], loud: line([0, 0], [0.5, 0.6], [1.4, 1], [1.9, 0]) }), 1.2, 1);
    for (const t of [2.2, 2.75]) mix(x, thump(88, 34, 0.4, 0.05), t, 0.8);
    return x;
  } },
  // One stride, played as often as its feet come down.
  'beast-step': { lufs: -17, takes: 4, near: 9, far: 90, make: (rng) => blend(0.8, [thump(92, 33, 0.42, 0.05), 0, 1.2], [level(puff(rng, 180, 1100, 0.003, 0.12)), 0, 0.7], [level(puff(rng, 550, 1700, 0.002, 0.05)), 0, 0.5], [shape(band(specks(0.5, 900, rng, 2), 800, 4600), pluck(0.03, 0.45)), 0.04, 1], [thump(80, 40, 0.2), 0.13, 0.4]) },
  'beast-roar': { lufs: -14, takes: 2, near: 26, far: 400, make: (rng, k) => {
    const up = [1, 0.88][k];
    const pitch = line([0, 60 * up], [0.35, 118 * up], [1.1, 104 * up], [1.9, 48 * up]);
    const mouth: [number, Vowel][] = [[0, 'm'], [0.25, 'o'], [0.6, 'a'], [1.4, 'a'], [1.9, 'u']];
    const loud = line([0, 0], [0.22, 1], [1.2, 0.85], [1.9, 0]);
    const x = blank(2.5);
    mix(x, voiced({ rng, seconds: 1.9, size: 0.5, breath: 0.35, rough: 1, pitch, mouth, loud }), 0, 1);
    mix(x, voiced({ rng, seconds: 1.9, size: 0.72, breath: 0.5, rough: 1, pitch: (t) => pitch(t) * 1.51, mouth, loud }), 0, 0.5);
    return drive(level(x), 1.8);
  } },
  // Head first into a rock or a trunk at full speed. It shakes, something splits, and it has to think about that.
  'beast-crash': { lufs: -14, takes: 2, near: 12, far: 110, make: (rng) => {
    const x = blank(2.1);
    mix(x, thump(105, 34, 0.5, 0.05), 0, 0.9);
    mix(x, level(puff(rng, 300, 3000, 0.001, 0.14)), 0, 1);
    mix(x, strike(jitter(rng, higher(CRATE, 0.8, 1.6)), 0.5, 0.0008), 0, 1.1);
    for (const t of [0.05, 0.12, 0.23]) mix(x, level(puff(rng, 1200, 4600, 0.0004, 0.02)), t, 0.7);
    mix(x, level(leaves(rng, 1, 3)), 0.12, 0.6);
    // What air it had goes out through the snout.
    mix(x, voiced({ rng, seconds: 0.9, size: 0.5, breath: 0.6, rough: 1, pitch: line([0, 82], [0.25, 64], [0.9, 38]), mouth: [[0, 'a'], [0.4, 'o'], [0.9, 'm']], loud: swell(0.12, 0.9, 1.1) }), 0.55, 0.9);
    return drive(level(x), 1.6);
  } },
  'beast-chew': { lufs: -23, takes: 2, near: 6, far: 45, make: (rng) => {
    const x = blank(1.5);
    for (let i = 0; i < 4; i++) { mix(x, level(shape(filter(pink(0.2, rng), 'band', line([0, 380], [0.2, 800]), 1.6), swell(0.08, 0.2))), i * 0.34, 0.8); mix(x, strike(jitter(rng, [[260, 1, 0.06], [610, 0.6, 0.04], [1200, 0.4, 0.03]]), 0.12, 0.001), i * 0.34 + 0.1, 0.7); }
    return x;
  } },

  // The whole tree goes up: whoever is under it has been seen.
  'parrots-burst': { lufs: -18, takes: 2, near: 20, far: 400, make: (rng) => {
    const x = blank(2.6);
    for (let b = 0; b < 7; b++) for (let i = 0; i < 12; i++) mix(x, shape(band(pink(0.09, rng), 280, 2600), swell(0.028, 0.09, 1.4)), 0.02 + b * 0.07 + i * between(rng, 0.085, 0.105), 0.8 * (1 - i / 14));
    for (let i = 0; i < 9; i++) { const f = between(rng, 480, 760); mix(x, voiced({ rng, seconds: 0.26, size: 1.45, breath: 0.35, rough: 1, pitch: line([0, f * 0.7], [0.05, f * 1.15], [0.26, f * 0.75]), mouth: [[0, 'e'], [0.08, 'a'], [0.26, 'e']], loud: swell(0.05, 0.26, 0.9) }), 0.08 + rng() ** 1.3 * 1.9, between(rng, 0.2, 0.6) * (1 - i / 14)); }
    return mix(x, leaves(rng, 1.1, 4), 0, 0.5);
  } },
  // What they heard, told again by something with a beak: the tune of it is right and everything else is wrong.
  ...Object.fromEntries(Object.entries(PARROT).map(([word, calls]) => [`parrots-${word}`, { lufs: -21, takes: 2, near: 9, far: 75, make: (rng) => {
    const last = calls[calls.length - 1];
    const x = blank(last[0] + last[1] + 0.75);
    // It clears its throat first and is very pleased with itself afterwards.
    mix(x, beak(rng, 0.1, 520, 760, 'e'), 0, 0.55);
    for (const [at, long, from, to, vowel] of calls) mix(x, vowel === '!' ? strike(jitter(rng, [[from, 1, 0.03], [to, 0.6, 0.02], [to * 1.7, 0.3, 0.012]]), 0.08, 0.0003) : beak(rng, long, from, to, vowel), 0.22 + at, 0.9);
    return mix(x, beak(rng, 0.2, 980, 560, 'a'), last[0] + last[1] + 0.42, 0.7);
  } } satisfies Recipe])),
};

/** What the rules call the sounds of the twists, and what they are here. */
export const TWISTS: Record<string, string> = {
  ...SAYS,
  plane: 'airdrop-plane', landing: 'airdrop-land', beep: 'airdrop-beep', shove: 'rowboat-push', launch: 'rowboat-launch', oar: 'rowboat-oar',
  snore: 'beast-snore', wake: 'beast-wake', roar: 'beast-roar', gallop: 'beast-step', chew: 'beast-chew', burst: 'parrots-burst',
  burner: 'balloon-burner', radio: 'balloon-radio', answer: 'balloon-answer', land: 'balloon-land', rip: 'balloon-rip', lift: 'balloon-lift', flare: 'balloon-flare', jolt: 'chaos-jolt',
};
