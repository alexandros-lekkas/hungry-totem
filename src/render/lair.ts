/**
 * What the Hermit becomes among plants: one more plant of this island, made of the leaves that grow round it, and black inside.
 * One geometry of many parts, each with a root of its own, so thicket.ts can close, part and shake them. No more triangles than two bushes.
 */
import * as THREE from 'three';
import { bundle, hanging, heart, leaf, mixed, oval, roll, stem, step } from './leaf';
import { FOLIAGE, SMOOTH } from './patterns';
import type { V } from './sculpt';

const { sin, cos } = Math;
/** `fern` lies round the foot, `broad` are the cut leaves at his chest, `small` cover the dark, `crown` hangs over his head. `face` and `finger` are his. */
export type Kind = 'dark' | 'fern' | 'broad' | 'small' | 'crown' | 'vine' | 'flower' | 'face' | 'finger';
export interface Part {
  kind: Kind;
  /** Its points in the geometry. */
  from: number;
  to: number;
  root: THREE.Vector3;
  /** Which way it grows, from above. */
  way: number;
  /** When it closes, 0 is first and 1 last. */
  late: number;
}

const TURN = 2.39996;
/** Three greens, as they stand side by side here: bluish, plain and yellowish. */
const GREENS: [string, string][] = [['#142c20', '#2b5036'], ['#182f1b', '#35602e'], ['#223719', '#4c6a31']];
const DEAD: [string, string] = ['#2a2116', '#5a4a30'];
/** A light midrib and light edges, as the big plants of the island have. `cols`: points across the leaf. */
function ribbed(g: THREE.BufferGeometry, cols: 3 | 5, rib = 1.6, edge = 1.2): THREE.BufferGeometry {
  const { position: p, color: c } = g.attributes;
  const mid = (cols - 1) / 2;
  for (let i = 0; i < p.count; i++) {
    const at = i % cols, centre = i - at + mid;
    const k = at === mid ? rib : at === 0 || at === cols - 1 ? edge : 1;
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
    // The points beside the middle go close to it, so that the rib is a line.
    if (at !== mid && k === 1) p.setXYZ(i, ...[p.getX(centre) * 0.84 + p.getX(i) * 0.16, p.getY(centre) * 0.84 + p.getY(i) * 0.16, p.getZ(centre) * 0.84 + p.getZ(i) * 0.16] as V);
  }
  return g;
}
const hex = (a: string, b: string, t: number) => `#${mixed(a, b, t).getHexString()}`;

export function lair(plain: boolean): { geometry: THREE.BufferGeometry; parts: Part[] } {
  const made: THREE.BufferGeometry[] = [];
  const parts: Part[] = [];
  let points = 0;
  const add = (kind: Kind, geometry: THREE.BufferGeometry, root: V, way: number, late: number) => {
    made.push(geometry);
    const n = geometry.attributes.position.count;
    parts.push({ kind, from: points, to: points + n, root: new THREE.Vector3(...root), way, late });
    points += n;
  };
  const out = (a: number, r: number, y: number, twist = 0): V => [sin(a + twist * r) * r, y, cos(a + twist * r) * r];

  // The dark inside. Nearly black, a little green towards its top, where the night comes through the leaves.
  const dark = new THREE.SphereGeometry(1, plain ? 8 : 10, plain ? 5 : 6).scale(0.38, 0.65, 0.38).translate(0, 0.8, 0);
  const at = dark.attributes.position;
  const ink = new Float32Array(at.count * 4);
  for (let i = 0; i < at.count; i++) {
    const c = mixed('#020302', '#0c160e', step(1.3, 1.55, at.getY(i)));
    ink.set([c.r, c.g, c.b, FOLIAGE + 0.02], i * 4);
  }
  dark.setAttribute('color', new THREE.BufferAttribute(ink, 4));
  add('dark', dark, [0, 0.1, 0], 0, 0.5);

  // Fern fronds round the foot.
  const ferns = plain ? 7 : 9;
  for (let i = 0; i < ferns; i++) {
    const a = i * TURN + 0.5;
    const [far, up] = [[1.34, 0.5], [1.05, 0.72], [1.22, 0.32]][i % 3];
    const k = 0.92 + 0.2 * roll(i + 2);
    const p = (r: number, y: number) => out(a, r * k, y * k, 0.22);
    add('fern', leaf([p(0.1, -0.04), p(far * 0.36, up * 0.72), p(far * 0.7, up), p(far, up * 0.72), p(far * 1.2, up * 0.12)],
      (t) => 0.135 * (0.3 + 0.95 * step(0, 0.5, t)) * (1 - t ** 2.4) ** 0.8 + 0.004, hex('#1d4021', '#35602e', roll(i + 21)),
      { rows: plain ? 4 : 6, curved: !plain, fold: 0.42, tip: '#4f7a3a', root: 0.3, sway: [0.02, 0.3] }), p(0.1, 0), a, 0.3 * roll(i + 40));
  }
  // Broad leaves cut into fingers, as on the plants beside the road, in three layers, the lowest reaching out furthest.
  const broad = plain ? 9 : 13;
  for (let i = 0; i < broad; i++) {
    const a = i * TURN + 1.1;
    const tier = i % 3;
    const high = [0.46, 0.82, 1.2][tier] + 0.14 * roll(i + 5);
    const long = [1.24, 0.98, 0.7][tier] * (0.85 + 0.3 * roll(i + 8));
    const p = (r: number, y: number) => out(a, r, y, 0.12);
    const from = p(0.14, high - 0.2);
    const [dark1, light1] = i === 6 ? DEAD : GREENS[(Math.floor(i / 3) + tier) % 3];
    const veined = !plain && i === 1;
    const g = leaf([from, p(0.34, high + 0.1), p(0.34 + long * 0.42, high + 0.08 + 0.1 * (roll(i + 77) - 0.5)), p(0.3 + long * 0.8, high - (i === 6 ? 0.55 : 0.36))],
      heart([0.38, 0.37, 0.32][tier] * (i === 6 ? 0.7 : 1)), hex(dark1, light1, 0.25 + 0.5 * roll(i + 31)),
      { splits: 4, deep: 0.7, round: !plain, light: true, vein: veined, fold: i === 6 ? 0.8 : 0.42, sweep: 0.5, tip: hex(dark1, light1, 0.85), root: 0.3, sway: [0.06, 0.26] });
    add('broad', veined ? g : ribbed(g, 3, 1.3, 1.12), from, a, 0.25 + 0.2 * tier + 0.1 * roll(i + 50));
  }
  // The leaves of an ordinary bush, lying on the dark.
  const small = plain ? 14 : 32;
  const middle = new THREE.Vector3(0, 0.6, 0);
  for (let i = 0; i < small; i++) {
    const a = i * TURN + 0.2;
    const h = (i + 0.5) / small;
    const y = 0.3 + 1.2 * h;
    const r = 0.42 * Math.sqrt(Math.max(0.1, 1 - ((y - 0.84) / 0.78) ** 2));
    const l = 0.34 + 0.14 * roll(i + 3);
    add('small', leaf([out(a, r * 0.8, y), out(a, r + l * 0.45, y + 0.07), out(a, r + l * 0.8, y - l * 0.5)], oval(l * 0.42),
      hex(...GREENS[i % 3], 0.12 + 0.6 * h * roll(i + 11) + 0.2 * h), { rows: 3, blunt: true, fold: 0.32, root: 0.3, sway: [0.05, 0.12], lit: { from: middle, much: 0.7 } }), out(a, r * 0.8, y), a, 0.25 + 0.5 * h);
  }
  // Long blades. No two are alike and none stands in the middle, so it has no top like a head. The first three reach far out to the sides.
  const crown = plain ? 10 : 15;
  for (let i = 0; i < crown; i++) {
    const reaches = i < 3;
    const a = reaches ? [0.7, 2.5, 4.7][i] : i * TURN + 2.2;
    const [far, up, drop] = reaches ? [[1.72, 1.12, 0.85], [1.5, 1.62, 0.75], [1.8, 0.86, 0.62]][i] : [[1.16, 1.4, 0.8], [0.86, 1.56, 0.86], [1.3, 1.2, 0.7], [0.7, 1.5, 0.66]][i % 4];
    const s = reaches ? 1 : 0.86 + 0.24 * roll(i + 3);
    const p = (r: number, y: number) => out(a, r, y, reaches ? 0.12 : 0.3 * (roll(i + 90) - 0.5));
    const from = p(!reaches && i % 4 === 3 ? -0.16 : 0.12, 0.6);
    const [dark1, light1] = i === 7 ? DEAD : GREENS[i % 3];
    const g = leaf([from, p(far * 0.24, up * s * 0.8), p(far * 0.52, up * s), p(far * 0.82, up * s - drop * 0.24), p(far * 1.04, up * s - drop)],
      (t) => (reaches ? 0.25 : 0.2) * step(0.02, 0.4, t) * (1 - t) ** 0.7 * (1 - 0.2 * t) + 0.01, hex(dark1, light1, 0.15 + 0.45 * roll(i + 50)),
      { rows: plain ? 6 : 7, curved: !plain, fold: 0.45, tip: hex(dark1, light1, 0.95), root: 0.35, sway: [0.03, 0.34] });
    add('crown', ribbed(g, plain ? 3 : 5), from, a, 0.6 + 0.4 * roll(i + 60));
  }
  // A smaller plant grows against it on one side, so its outline leans.
  const [sx, sz] = [sin(5.6) * 0.86, cos(5.6) * 0.86];
  for (let i = 0; i < (plain ? 9 : 15); i++) {
    const a = i * TURN;
    const y = 0.16 + 0.42 * (1 - (i + 0.5) / 15);
    const r = 0.12 + 0.2 * (i / 15);
    const l = 0.34 + 0.12 * roll(i + 33);
    const p = (d: number, h: number): V => [sx + sin(a) * d, h, sz + cos(a) * d];
    add('small', leaf([p(r * 0.4, y - 0.14), p(r + l * 0.45, y + 0.1), p(r + l * 0.85, y - l * 0.4)], oval(l * 0.42), hex(...GREENS[i % 3], 0.2 + 0.5 * roll(i + 44)),
      { rows: 3, blunt: true, fold: 0.32, tip: GREENS[i % 3][1], root: 0.25, sway: [0.04, 0.12] }), p(0, 0.1), a, 0.2 + 0.3 * roll(i));
  }
  // A red flower, which only some have.
  const bloom: V = out(3.6, 0.42, 0.7);
  const petals = [stem([bloom, [bloom[0] * 1.35, 1.2, bloom[2] * 1.35], [bloom[0] * 1.55, 1.62, bloom[2] * 1.55]], () => 0.02, () => mixed('#4d6430', '#6f8340', 0.4), { sides: 3, rows: 3, kind: FOLIAGE, sway: 0.2 })];
  for (let i = 0; i < 4; i++) {
    const side = i % 2 ? 1 : -1, y = 1.2 + i * 0.12, l = 0.27 - i * 0.04, k = 1.36 + i * 0.05;
    const [bx, bz] = [bloom[0] * k, bloom[2] * k];
    const q = (d: number, h: number): V => [bx + cos(3.6) * side * l * d, y + h, bz - sin(3.6) * side * l * d];
    petals.push(stem([q(0, -0.02), q(0.45, 0.02), q(0.85, 0.12), q(1.05, 0.25)], (t) => 0.07 * sin(Math.PI * (0.14 + 0.86 * t) ** 0.8) ** 0.75 + 0.003, (t) => mixed('#94222a', '#d08a3a', step(0.72, 1, t) * 0.8), { sides: 4, rows: 4, kind: FOLIAGE, sway: 0.2 }));
  }
  add('flower', bundle(petals), bloom, 3.6, 0.8);
  // A creeper over two of them, as it hangs from every tree here.
  for (let i = 0; i < 1; i++) {
    const a = 1.9 + i * 2.6;
    const top = out(a, 0.62, 1.5 - i * 0.16);
    add('vine', hanging(top, 0.62 + 0.2 * i, 17 + i * 9, '#2b4526', '#547038', 0.1), top, a, 0.8);
  }
  // Two leaves lie over his brow and two under his eyes, so that what is left between them is a dark slit. All that is his looks along +z and turns with them.
  for (const [i, [x, y, dx, dy, l]] of ([[-0.05, 1.5, -0.3, -0.04, 0.42], [0.06, 1.53, 0.31, -0.07, 0.4], [-0.1, 1.05, -0.24, 0.02, 0.36], [0.1, 1.0, 0.27, 0.05, 0.38]] as const).entries()) {
    const from: V = [x, y, 0.32];
    add('face', leaf([from, [x + dx * 0.5, y + dy * 0.2 + 0.03, 0.6 - 0.02 * i], [x + dx, y + dy - 0.05, 0.72]], oval(l * 0.4), hex('#1d3c24', '#3a6236', 0.3 + 0.2 * i), { rows: 3, blunt: true, fold: 0.3, root: 0.3, sway: [0.02, 0.06] }), from, 0, 0.65);
  }
  // His beard comes out from under them: uneven grey ropes with moss, of different lengths.
  const strands = plain ? 5 : 8;
  for (let i = 0; i < strands; i++) {
    const s = (i / (strands - 1)) * 2 - 1;
    const [r1, r2, r3] = [roll(i + 71), roll(i + 9), roll(i + 19)];
    const long = 0.34 + 0.3 * r1 - 0.12 * s * s;
    const from: V = [s * 0.17, 1.1, 0.42];
    const strand = stem([from, [s * 0.2 + 0.1 * (r2 - 0.5), 1.02, 0.6 + 0.06 * r3], [s * 0.15 + 0.2 * (r3 - 0.5), 1.08 - long * 0.62, 0.62 + 0.05 * r2], [s * 0.16 + 0.26 * (r2 - 0.5), 1.08 - long, 0.56 + 0.1 * r1]],
      (t) => 0.03 * (1 - t) ** 0.6 * (0.55 + 0.8 * roll(Math.round(t * 5) + i * 3)) + 0.005, (t, b) => mixed('#2b261b', i % 3 ? '#675c43' : '#4f5f30', 0.25 + 0.75 * t).multiplyScalar(0.8 + 0.25 * cos(b)), { sides: 4, rows: plain ? 3 : 4, kind: FOLIAGE, cap: false, sway: 0.14 });
    add('face', strand, from, 0, 0.7);
  }
  // Twigs in it, crooked like nothing that grows.
  for (let i = 0; i < 3; i++) {
    const s = i % 2 ? 1 : -1;
    const y = [0.98, 0.86, 0.72][i];
    const from: V = [s * 0.08, y, 0.6];
    add('face', stem([from, [s * 0.2, y + 0.09, 0.7], [s * 0.23, y + 0.01, 0.76], [s * 0.36, y + 0.13, 0.82]], (t) => 0.011 * (1 - t) + 0.004, (t) => mixed('#241a16', '#4d382e', t), { sides: 3, rows: 5, kind: SMOOTH, cap: false }), from, 0, 0.75);
  }
  // Four fingers and a thumb come out from under the ferns.
  for (let i = 0; i < 5; i++) {
    const thumb = i === 4;
    const s = thumb ? -2.3 : i - 1.5;
    const x = s * 0.07;
    const long = thumb ? 0.2 : 0.29 - 0.03 * Math.abs(s - 0.3);
    const from: V = [x * 0.6, 0.1, 0.8];
    const finger = stem([from, [x * 1.05, 0.16, 0.8 + long * 0.42], [x * 1.4, 0.1, 0.8 + long * 0.82], [x * 1.5, -0.02, 0.8 + long]],
      (t) => (thumb ? 0.036 : 0.03) * (1 + 0.18 * Math.exp(-(((t - 0.36) / 0.1) ** 2)) - 0.35 * t ** 3),
      (t, b) => mixed('#120e0c', '#5f4a40', step(0.05, 0.75, t)).multiplyScalar(t > 0.86 && cos(b) > 0.2 ? 0.4 : 1), { sides: 5, rows: plain ? 4 : 5, kind: SMOOTH });
    add('finger', finger, from, 0, 0.1);
  }
  const geometry = bundle(made);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 2.2);
  return { geometry, parts };
}

/** One torn leaf with its stalk at the middle and its length along +z. */
export const torn = (): THREE.BufferGeometry => leaf([[0, 0, -0.5], [0, 0.07, 0], [0, -0.04, 0.5]], oval(0.24), '#35602e', { rows: 3, fold: 0.3, tip: '#4f7a3a', root: 0.6, sway: [0, 0], side: new THREE.Vector3(1, 0, 0) });

/** Leaves and a twig that stay in his beard and hair, where they hang on his head as it was sculpted. */
export const caught = (): THREE.BufferGeometry => {
  const put: [at: V, turn: V, size: number][] = [[[0.09, 1.33, 0.34], [1.0, 0.5, 0.4], 0.23], [[-0.12, 1.2, 0.35], [1.3, -0.4, -0.6], 0.21], [[0.02, 1.04, 0.33], [1.5, 0.2, 1.1], 0.19], [[-0.13, 1.74, 0.2], [0.4, -0.9, 0.3], 0.24], [[0.12, 1.79, 0.13], [-0.3, 1.2, -0.3], 0.21]];
  return bundle(put.map(([p, turn, size]) => torn().applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(size, size, size)))));
};
