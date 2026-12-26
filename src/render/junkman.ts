/**
 * The Junkman: what the island threw away, grown together. A dented piece of a boat's hull for a body, held by net, cable, weed and
 * barnacles. His shoulder, his belly and what sticks out of his back are the very can, battery and propeller of the game, in their
 * real size, so that the part he lies down as is a part of him. His one eye hangs before his chest in the cage of a lamp.
 */
import type { Frame, Outfit, Part } from './dress';
import { brick, cut, drum, egg, join, limb, melt, orb, put, type Shape, type V } from './sculpt';

const { abs, atan2, cos, hypot, max, min, PI, sin } = Math;
export const [HULL, RUST, DEEP, BLACK, LEATHER, SOLE, WEED, SHELL, ROPE, CLOTH] = ['#82a09a', '#a35a2c', '#5a3222', '#1d1c21', '#6b523a', '#29241f', '#5d7430', '#a7a595', '#b09b68', '#58534a'];
/** Bones that carry something stiff: chest, right arm and right fore arm, head, left shin and foot, the lamp, and what bangs on his back. */
const [CHEST, HEAD, ARM, FORE, SHIN, FOOT, LAMP, PACK] = [1, 2, 4, 6, 9, 11, 14, 15];

const step = (a: number, b: number, v: number) => { const t = max(0, min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => { const [p, q] = [rgb(a), rgb(b)]; return `#${p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join('')}`; };
/** Few, big and soft: where it is rusty, 0 to 1. */
export const rusty = (x: number, y: number, z: number, seed = 0) => step(-0.05, 0.4, sin(x * 5.1 + 1.3 * sin(y * 4.3 + seed) + seed) * sin(y * 6.2 + 1.1 * sin(z * 5 + seed * 2)) + 0.45 * sin(z * 6.7 + x * 3.1 + seed * 3));
export const metal = (paint: string, seed: number) => (x: number, y: number, z: number) => { const r = rusty(x, y, z, seed); return r < 0.6 ? mix(paint, RUST, r / 0.6) : mix(RUST, DEEP, (r - 0.6) * 1.1); };

/** Asked only from near by: further off than a hand, how far its ball is will do. */
const near = (s: Shape, [a, b, c]: V, r: number): Shape => (x, y, z) => { const d = hypot(x - a, y - b, z - c) - r; return d > 0.06 ? d : s(x, y, z); };
/** Goes from point to point, as thick as the ends say. */
export const line = (ra: number, rb: number, ...p: V[]): Shape => {
  const n = p.length - 1;
  const middle = [0, 1, 2].map((k) => (min(...p.map((v) => v[k])) + max(...p.map((v) => v[k]))) / 2) as unknown as V;
  return near(melt(0.012, ...p.slice(1).map((q, i) => limb(p[i], q, ra + ((rb - ra) * i) / n, ra + ((rb - ra) * (i + 1)) / n))), middle, max(...p.map((v) => hypot(v[0] - middle[0], v[1] - middle[1], v[2] - middle[2]))) + max(ra, rb));
};
const flip = (v: V): V => [-v[0], v[1], v[2]];

export const junkman = (): Outfit => {
  const f: Frame = { hip: [0.17, 0.53, 0], knee: [0.2, 0.31, 0.02], ankle: [0.21, 0.11, 0], shoulder: [0.35, 1.14, 0.03], elbow: [0.5, 0.84, 0.02], hand: [0.55, 0.5, 0.08], waist: 0.7, neck: 1.16 };
  const [S, E, H] = [f.shoulder, f.elbow, f.hand];

  // --- The hull: a belly and a hump, bent in where it was thrown, torn open in front ---
  const whole = melt(0.14, egg([0, 0.78, 0.01], [0.29, 0.24, 0.24]), egg([0, 1.06, -0.06], [0.37, 0.27, 0.28]), egg([-0.05, 1.27, -0.16], [0.27, 0.2, 0.23]), limb(flip(S), S, 0.13));
  const mouth = egg([-0.02, 1.13, 0.27], [0.17, 0.085, 0.16]);
  const torso = cut(cut(cut(whole, egg([-0.36, 0.86, 0.2], [0.13, 0.12, 0.1])), egg([0.16, 1.36, -0.36], [0.16, 0.13, 0.09])), mouth);
  const paint = metal(HULL, 1.1);
  const parts: Part[] = [{
    stuff: 'metal', on: 'body', stain: true, shape: torso,
    color: (x, y, z) => mix(paint(x, y, z), '#0c0a0a', step(0.012, -0.012, mouth(x, y, z)) * step(0.3, 0.22, z + 0.02)),
  }];
  /** Lies on the hull along a line: `off` says how far a point is from it, `out` how far it stands off. */
  const laid = (off: Shape, r: number, out = r * 0.45): Shape => (x, y, z) => { const w = whole(x, y, z) - out; return abs(w) > 0.08 ? abs(w) - r : hypot(w, off(x, y, z)) - r; };
  // Cable round and round, climbing to the left.
  const wound: Shape = (x, y, z) => {
    const turn = atan2(x, z) / (2 * PI);
    const h = (y - 0.765 - 0.05 * sin(turn * 2 * PI + 0.6)) / 0.15 - turn;
    const k = max(0, min(2, Math.round(h)));
    return (h - k) * 0.15 * 0.95;
  };
  parts.push({ color: BLACK, stuff: 'gloss', on: 'body', shape: laid(wound, 0.021) });
  // A torn net over hump and right shoulder.
  const net: Shape = (x, y, z) => {
    // Seen from behind his right shoulder: thrown over him from there.
    const [a, b] = [0.87 * x - 0.49 * z, 0.8 * y + 0.29 * x + 0.52 * z];
    const cell = 0.135;
    const on = (v: number) => abs(v - Math.round(v / cell) * cell);
    const edge = max(1.0 + 0.16 * sin(a * 11) - y, (x - 0.1 - 0.05 * sin(y * 17)) * 0.9, 0.27 + 0.39 * x - 0.59 * (y - 1.1) + 0.7 * (z + 0.06));
    return hypot(max(edge, 0), min(on(a + b), on(a - b)) * 0.75);
  };
  parts.push({ color: ROPE, stuff: 'cloth', on: 'body', shape: laid(net, 0.0125, 0.004) });

  // --- The eye's cage, hanging from a bent pipe ---
  const top: V = [-0.02, 1.27, 0.47];
  parts.push({ color: metal('#6d6860', 4), stuff: 'metal', on: 'head', stiff: HEAD, shape: line(0.03, 0.022, [0.01, 1.12, 0.1], [0, 1.24, 0.24], [-0.01, 1.37, 0.33], [-0.02, 1.4, 0.42], [-0.02, 1.36, 0.48], top) });
  const hang = (s: Shape) => put(s, [-0.02, 1.11, 0.485], [0.2, 0, 0.1]);
  const bars = Array.from({ length: 6 }, (_, i) => i * (PI / 3) + 0.52).map((a, i) => { const [s, c] = [sin(a), cos(a)]; const w = i === 1 ? 0.125 : 0.102; return line(0.0115, 0.0115, [s * 0.075, 0.095, c * 0.075], [s * w, 0.03, c * w], [s * w * 0.97, -0.045, c * w * 0.97], [s * 0.055, -0.105, c * 0.055]); });
  parts.push(
    { color: metal('#3c3b3a', 2), stuff: 'metal', on: 'head', stiff: LAMP, fine: 0.8, shape: hang(join(...bars)) },
    { color: metal('#77705f', 5), stuff: 'metal', on: 'head', stiff: LAMP, shape: hang(melt(0.03, drum([0, 0.105, 0], 0.016, 0.15, 0.1, 1, 0.012), drum([0, 0.14, 0], 0.035, 0.085, 0.035, 1, 0.012))) },
    { color: RUST, stuff: 'metal', on: 'head', stiff: LAMP, shape: hang(melt(0.02, drum([0, -0.115, 0], 0.017, 0.05, 0.07, 1, 0.01), orb([0, -0.135, 0], 0.025))) },
    // The back of the lamp is shut, and black inside: the eye sits deep and shines only forwards.
    { color: '#0b0a0b', stuff: 'leather', on: 'head', stiff: LAMP, shape: hang(cut(egg([0, -0.01, -0.012], [0.085, 0.1, 0.08]), egg([0, -0.01, 0.055], [0.078, 0.09, 0.095]))) },
  );

  // --- Right arm: a stove pipe and a drain, with the tines of an anchor ---
  const [rs, re, rh] = [flip(S), flip(E), flip(H)];
  parts.push(
    { color: metal('#8f7b62', 2.2), stuff: 'metal', on: 'arms', stiff: ARM, stain: true, shape: melt(0.03, limb(rs, re, 0.105, 0.075), orb(rs, 0.147)) },
    { color: metal(HULL, 3.4), stuff: 'metal', on: 'arms', stiff: FORE, stain: true, shape: melt(0.03, orb(re, 0.092), limb([re[0], re[1] - 0.05, re[2]], [rh[0], rh[1] + 0.06, rh[2] - 0.01], 0.085, 0.12)) },
    { color: (_x, y) => mix(DEEP, '#8d959b', 0.8 * step(rh[1] - 0.1, rh[1] - 0.27, y)), stuff: 'metal', on: 'arms', stiff: FORE, shape: melt(0.05, egg([rh[0], rh[1] - 0.01, rh[2]], [0.095, 0.075, 0.095]),
      ...[[-0.065, 0.045, -0.05], [-0.02, 0.085, 0.045], [0.05, 0.05, 0.06]].map(([x, z, o]) => line(0.036, 0.009, [rh[0] + x, rh[1] - 0.04, rh[2] + z], [rh[0] + x * 1.7 + o * 0.2, rh[1] - 0.13, rh[2] + z * 1.5], [rh[0] + x * 1.6, rh[1] - 0.21, rh[2] + z * 1.5 + 0.02], [rh[0] + x * 0.8, rh[1] - 0.275, rh[2] + z + 0.055])),
      line(0.034, 0.01, [rh[0] + 0.06, rh[1] - 0.02, rh[2] - 0.03], [rh[0] + 0.13, rh[1] - 0.09, rh[2] - 0.01], [rh[0] + 0.12, rh[1] - 0.17, rh[2] + 0.04])) },
  );

  // --- Left arm: cables twisted into a rope, and a glove somebody lost ---
  const strand = (o: number, r: number): Shape => {
    const at = (t: number): V => {
      const [a, b, u] = t < 0.5 ? [S, E, t * 2] : [E, H, t * 2 - 1];
      const w = 0.05 * (1 - 0.7 * t * t);
      return [a[0] + (b[0] - a[0]) * u + sin(t * 9 + o) * w, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u + cos(t * 9 + o) * w];
    };
    return line(r, r * 0.85, ...Array.from({ length: 11 }, (_, i) => at(i / 10)));
  };
  parts.push(
    { color: BLACK, stuff: 'gloss', on: 'arms', shape: join(strand(0, 0.047), strand(2.1, 0.043)) },
    { color: '#7a3226', stuff: 'gloss', on: 'arms', shape: strand(4.2, 0.045) },
    { color: LEATHER, stuff: 'leather', on: 'arms', shape: melt(0.035, egg([H[0], H[1] - 0.02, H[2]], [0.1, 0.115, 0.1]), limb([H[0], H[1] + 0.06, H[2] - 0.01], [H[0] - 0.01, H[1] + 0.13, H[2] - 0.02], 0.085, 0.1),
      limb([H[0] - 0.06, H[1] + 0.01, H[2] + 0.05], [H[0] - 0.085, H[1] - 0.09, H[2] + 0.1], 0.036, 0.032), ...[-0.055, 0, 0.055].map((z) => line(0.04, 0.032, [H[0] + 0.03, H[1] - 0.07, H[2] + z], [H[0] + 0.03, H[1] - 0.16, H[2] + z * 1.15 + 0.015], [H[0] - 0.015, H[1] - 0.2, H[2] + z * 1.1 + 0.03]))) },
  );

  // --- Legs: what is left of a boiler suit, one boot, and a pail on a pipe ---
  const [hr, kr, ar] = [flip(f.hip), flip(f.knee), flip(f.ankle)];
  const { hip, knee, ankle } = f;
  parts.push(
    { color: CLOTH, stuff: 'cloth', on: 'legs', shape: melt(0.07, limb([-0.1, 0.62, 0], [0.1, 0.62, 0], 0.18), limb(hr, kr, 0.135, 0.115), limb(kr, [ar[0], 0.22, 0], 0.115, 0.125), limb(hip, [knee[0], knee[1] + 0.03, knee[2]], 0.135, 0.13)) },
    { color: LEATHER, stuff: 'leather', on: 'legs', shape: melt(0.05, limb([ar[0], 0.1, -0.03], [ar[0] - 0.02, 0.085, 0.15], 0.105, 0.1), limb([ar[0], 0.1, -0.02], [ar[0], 0.24, -0.01], 0.1, 0.112)) },
    { color: SOLE, stuff: 'leather', on: 'legs', shape: melt(0.02, limb([ar[0], 0.02, -0.04], [ar[0] - 0.02, 0.02, 0.16], 0.075, 0.075), brick([ar[0] - 0.01, 0.02, 0.06], [0.085, 0.03, 0.13], 0.03)) },
    { color: metal('#5b5650', 6), stuff: 'metal', on: 'legs', stiff: SHIN, shape: melt(0.03, limb([knee[0], knee[1] + 0.02, knee[2]], [ankle[0], 0.17, 0.01], 0.052), orb([knee[0], knee[1], knee[2]], 0.075)) },
    { color: metal('#8d9690', 7.7), stuff: 'metal', on: 'legs', stiff: FOOT, stain: true, shape: melt(0.012, drum([ankle[0], 0.09, 0.03], 0.09, 0.155, 0.108, 1, 0.014), put(drum([0, 0, 0], 0.012, 0.168, 0.166, 1, 0.012), [ankle[0], 0.012, 0.03])) },
  );

  // --- What the sea grew on him ---
  const weed = (r: number, ...p: V[]) => line(r, r * 0.35, ...p);
  const dangle = (x: number, y: number, z: number, long: number, r = 0.022, lean = 0): Shape => weed(r, ...Array.from({ length: 5 }, (_, i): V => [x + lean * i * 0.02 + sin(i * 1.9 + x * 20) * 0.014, y - (long * i) / 4, z + cos(i * 1.7 + x * 9) * 0.012]));
  parts.push(
    { color: WEED, stuff: 'leather', on: 'chest', stiff: CHEST, shape: join(dangle(0.27, 1.27, 0.2, 0.3), dangle(0.34, 1.25, 0.17, 0.2, 0.019), dangle(0.21, 1.24, 0.22, 0.17, 0.018), dangle(-0.12, 1.42, -0.37, 0.52, 0.026), dangle(-0.05, 1.4, -0.4, 0.36), dangle(0.08, 1.33, -0.4, 0.5, 0.024)) },
    { color: '#6f8438', stuff: 'leather', on: 'head', stiff: LAMP, shape: join(dangle(-0.07, 1.0, 0.5, 0.17, 0.016, -0.3), dangle(0.0, 0.985, 0.47, 0.26, 0.017), dangle(0.04, 1.0, 0.5, 0.12, 0.014)) },
    { color: '#6f8438', stuff: 'leather', on: 'head', stiff: HEAD, shape: line(0.017, 0.012, [-0.02, 1.4, 0.36], [0.02, 1.38, 0.38], [0.03, 1.33, 0.37], [0.025, 1.24, 0.385]) },
    { color: WEED, stuff: 'leather', on: 'arms', stiff: FORE, shape: join(dangle(re[0] - 0.05, re[1] - 0.05, re[2] + 0.075, 0.24, 0.02, -0.4), dangle(re[0] + 0.02, re[1] - 0.06, re[2] + 0.1, 0.15, 0.018), dangle(re[0] - 0.02, re[1] - 0.04, re[2] - 0.1, 0.3, 0.02)) },
    { color: WEED, stuff: 'leather', on: 'legs', stiff: SHIN, shape: join(line(0.02, 0.015, [knee[0] + 0.07, 0.33, 0.06], [knee[0] + 0.02, 0.29, 0.115], [knee[0] - 0.06, 0.27, 0.07]), dangle(knee[0] + 0.03, 0.29, 0.11, 0.13, 0.016)) },
  );
  /** Where a line from inside comes out of a shape, and which way it faces there. */
  const skin = (s: Shape, from: V, way: V): [V, V] => {
    const l = hypot(...way), d = way.map((v) => v / l);
    let t = 0;
    for (let i = 0; i < 90; i++) t += max(0.0015, -s(from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t) * 0.6) * (s(from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t) < 0 ? 1 : 0);
    const p: V = [from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t], e = 0.004;
    const g = [s(p[0] + e, p[1], p[2]) - s(p[0] - e, p[1], p[2]), s(p[0], p[1] + e, p[2]) - s(p[0], p[1] - e, p[2]), s(p[0], p[1], p[2] + e) - s(p[0], p[1], p[2] - e)], k = hypot(...g) || 1;
    return [p, [g[0] / k, g[1] / k, g[2] / k]];
  };
  /** A low ridged cone with a hole in it. */
  const barnacle = ([p, n]: [V, V], r: number): Shape => {
    const on = (h: number): V => [p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h];
    const l = hypot(n[0], n[2]) || 1, [ux, uz] = [n[2] / l, -n[0] / l];
    const v: V = [n[1] * uz, n[2] * ux - n[0] * uz, -n[1] * ux];
    const cone = limb(on(-r * 0.4), on(r * 0.28), r, r * 0.42);
    const ridged: Shape = (x, y, z) => { const d = [x - p[0], y - p[1], z - p[2]]; return cone(x, y, z) - 0.09 * r * cos(7 * atan2(d[0] * v[0] + d[1] * v[1] + d[2] * v[2], d[0] * ux + d[2] * uz)); };
    return near(cut(ridged, limb(on(r * 0.62), on(r * 1.4), r * 0.26, r * 0.5)), p, r * 1.7);
  };
  /** A crust: `list` sits on a thin grey skin. */
  const crust = (s: Shape, from: V, list: [V, number][]): Shape => {
    const at = list.map(([way, r]) => [skin(s, from, way), r] as const);
    const [a, b] = [0, 1].map((k) => [0, 1, 2].map((i) => (k ? max : min)(...at.map(([[p]]) => p[i]))));
    const bed: Shape = (x, y, z) => hypot(max(0, min(...at.map(([[p], r]) => hypot(x - p[0], y - p[1], z - p[2]) - r * 1.05))), s(x, y, z)) - 0.009;
    const middle: V = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    return near(melt(0.012, bed, ...at.map(([p, r]) => barnacle(p, r))), middle, hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2 + 0.07);
  };
  const upper = limb([re[0], re[1] - 0.05, re[2]], [rh[0], rh[1] + 0.06, rh[2] - 0.01], 0.085, 0.12);
  const grey = (s: Shape) => (x: number, y: number, z: number) => mix('#6d6b60', SHELL, step(0.008, 0.03, s(x, y, z)));
  parts.push(
    { color: grey(whole), stuff: 'leather', on: 'chest', stiff: CHEST, fine: 0.8, shape: crust(whole, [0, 1.12, -0.05], [[[0.6, 0.36, 1], 0.05], [[0.42, 0.42, 1], 0.036], [[0.5, 0.2, 1], 0.04], [[0.76, 0.5, 1], 0.036], [[0.74, 0.22, 1], 0.034], [[0.3, 0.3, 1], 0.026]]) },
    { color: grey(upper), stuff: 'leather', on: 'arms', stiff: FORE, fine: 0.8, shape: crust(upper, [(re[0] + rh[0]) / 2, 0.65, rh[2] - 0.02], [[[-1, 0.1, 0.5], 0.042], [[-0.8, 0.5, 0.8], 0.032], [[-1, -0.4, 0.3], 0.032], [[-0.5, -0.1, 1], 0.034]]) },
  );

  return {
    frame: f, parts, rough: 0.7, loose: 0.055,
    // One eye, so both ovals lie in the same place.
    eyes: { x: 0, y: 1.1, z: 0.482, w: 0.036, h: 0.038, glow: true },
    most: 40500, hook: top, strap: [0.34, 1.19, -0.02],
    bolted: [
      { thing: 'fuel', at: [0.4, 1.39, -0.05], turn: [0.12, 0.35, -0.42], middle: [0.03, 0.41, 0], bone: PACK, stuff: 'metal', half: [0.17, 0.22, 0.09], seed: 2 },
      { thing: 'battery', at: [0.02, 0.83, 0.25], turn: [-0.1, 0.05, 0.13], middle: [0, 0.26, 0], bone: CHEST, stuff: 'gloss', half: [0.19, 0.15, 0.12], seed: 5 },
      { thing: 'propeller', at: [-0.24, 1.43, -0.33], turn: [0.3, 0.25, 0.35], middle: [0, 0.49, 0.03], bone: CHEST, stuff: 'metal', half: [0.06, 0.06, 0.05], seed: 9 },
    ],
  };
};
