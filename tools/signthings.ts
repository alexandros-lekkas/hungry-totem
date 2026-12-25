/**
 * The pictures on the signs that hang on things: solid little models, one light from the upper left, one dark outline.
 * Things are the game's own models, hands are its own hands (handshape.ts). signthings.mjs puts them on one sheet.
 */
import * as THREE from 'three';
import { thingsReady } from '../src/render/models';
import { makeCake } from '../src/render/twists/cake';
import { armsOf } from '../src/render/handshape';
import { ACROSS, ACTS, HOUSE, WIDE } from '../src/acts';
import { both, brick, cut, drum, egg, limb, melt, orb, put, ring, sculpt, type Shape, type V } from '../src/render/sculpt';

const BIG = 512;
/** One picture on the sheet, and how wide its outline is. */
let CELL = 128;
let EDGE = 4;
const INK = '#17110f';
const [GOLD, CREAM, SKIN, WOOD, DEEP, RED, STEEL, STONE] = ['#dd9c3c', '#e8d6b2', '#c98f64', '#a06232', '#5f3520', '#b8402f', '#98a5ad', '#8f8780'];
const canvas = document.createElement('canvas');
document.body.append(canvas);
const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
r.setSize(BIG, BIG);
r.toneMapping = THREE.ACESFilmicToneMapping;
r.toneMappingExposure = 1.5;

const clay = (color: string, rough = 0.45, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
const painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
type Bit = [Shape, string];
/** Modelled like everything on the island, out of soft shapes. */
const mould = (size: number, ...bits: Bit[]) => new THREE.Mesh(sculpt(bits.map(([shape, color]) => ({ shape, color })), [-size, -size, -size], [size, size, size], size / 44, 0.1 * size), painted);
const all = (...o: THREE.Object3D[]) => new THREE.Group().add(...o);
const at = <T extends THREE.Object3D>(o: T, [x, y, z]: V = [0, 0, 0], [a, b, c]: V = [0, 0, 0], size = 1): T => {
  o.position.set(x, y, z);
  o.rotation.set(a, b, c);
  o.scale.setScalar(size);
  return o;
};
/** A flat shape cut out of thick board, with round edges. */
function slab(points: [number, number][], color: string, deep = 0.22, soft = 0.09): THREE.Mesh {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: deep, bevelEnabled: true, bevelThickness: soft, bevelSize: soft, bevelSegments: 6, curveSegments: 20 });
  g.translate(0, 0, -deep / 2);
  return new THREE.Mesh(g, clay(color));
}
/** The one arrow: how far a point is from it, `along` it and `beside` it. Straight, bent or round a drum it is as thick everywhere. */
const HEAD = 0.62;
const dart = (long: number) => (along: number, beside: number, over: number): number => {
  const v = Math.abs(beside);
  const shaft = Math.max(v - 0.19, -long / 2 - along, along - long / 2 + HEAD * 0.8);
  const head = Math.max(long / 2 - HEAD - along, (v * HEAD + (along - long / 2) * 0.52) / Math.hypot(HEAD, 0.52));
  const [flat, deep] = [Math.min(shaft, head), Math.abs(over) - 0.1];
  return Math.hypot(Math.max(flat, 0), Math.max(deep, 0)) + Math.min(Math.max(flat, deep), 0) - 0.07;
};
const arrow = (long = 1.5) => mould(long / 2 + 0.35, [(x, y, z) => dart(long)(y, x, z), GOLD]);
/** Bent in the plane of the picture, clockwise or not, its middle at `mid`. */
const bend = (big: number, mid: number, long: number, way = 1) => mould(big + 0.8, [(x, y, z) => {
  let a = Math.atan2(y, x) - mid;
  a = Math.atan2(Math.sin(a), Math.cos(a));
  return dart(long)(a * big * way, Math.hypot(x, y) - big, z) * 0.8;
}, GOLD]);
/** Laid round something upright, its middle towards you. */
const round = (big: number, long: number) => mould(big + 0.6, [(x, y, z) => dart(long)(Math.atan2(x, z) * big, y, Math.hypot(x, z) - big) * 0.8, GOLD]);
const chevron = (x: number) => at(slab([[-0.32, 0.8], [0.02, 0.8], [0.5, 0], [0.02, -0.8], [-0.32, -0.8], [0.12, 0]], GOLD), [x, 0, 0]);
const star = (n: number, big: number, small: number, color: string, deep = 0.16) => slab(Array.from({ length: n * 2 }, (_, i) => {
  const [a, l] = [(i / n) * Math.PI, i % 2 ? small : big];
  return [Math.sin(a) * l, Math.cos(a) * l];
}), color, deep, 0.05);
/** The game's own hand with a short sleeve. Fingers along +z, back up, thumb at +x. About 2 high. */
function hand(pose: 'fist', cuff = '#4b7f82'): THREE.Group {
  const { position, normal, index } = armsOf('3', 1.4)[pose]!;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  // No arm: the cuff closes it, or what stands behind.
  g.setIndex([...index].filter((_, i, l) => [0, 1, 2].every((k) => position[l[i - (i % 3) + k] * 3 + 2] > -0.15)));
  const bare = at(new THREE.Mesh(g, clay(SKIN, 0.55)), [0, 0, 0], [0, 0, 0], 9);
  return !cuff ? all(bare) : all(bare, mould(2, [put(drum([0, 0, 0], 0.2, 0.5, 0.56, 0.9, 0.12), [0, 0, -1.45], [-Math.PI / 2, 0, 0]), cuff]));
}
/** An open hand, fingers up and spread, palm to you: at 28 points only a gap between the fingers says hand. */
const palm = () => mould(1.3,
  [melt(0.13, egg([0, -0.22, 0], [0.5, 0.5, 0.24]), limb([-0.33, 0, 0], [-0.52, 0.62, 0.05], 0.17, 0.15), limb([-0.11, 0.1, 0], [-0.17, 0.92, 0.05], 0.175, 0.155), limb([0.13, 0.1, 0], [0.2, 0.9, 0.05], 0.175, 0.155), limb([0.34, 0, 0], [0.56, 0.6, 0.05], 0.165, 0.14), limb([-0.3, -0.42, 0.05], [-0.92, 0.02, 0.12], 0.21, 0.165), limb([0, -0.5, 0], [0, -1, 0], 0.3, 0.27)), SKIN]);
/** Lines behind what flies. */
const speed = (x: number, y: number, longs = [0.5, 0.8, 0.5]) => all(...longs.map((l, i) => at(new THREE.Mesh(new THREE.CapsuleGeometry(0.075, l, 6, 12), clay(CREAM)), [x - l / 2, y + (1 - i) * 0.42, 0], [0, 0, Math.PI / 2])));

const bush = (): Bit[] => [
  [melt(0.1, orb([-0.55, -0.25, 0], 0.5), orb([0.55, -0.25, 0], 0.5), orb([0, 0.2, 0], 0.62), orb([-0.35, 0.3, 0.05], 0.36), orb([0.42, 0.22, 0.05], 0.4), orb([0, -0.3, 0.15], 0.55)), '#587f35'],
];
const eyes = (y: number, z: number, wide = 0.26, size = 0.17): Bit[] => [-1, 1].flatMap((s): Bit[] => [
  [egg([s * wide, y, z], [size, size * 1.25, 0.12]), '#f3ead6'], [egg([s * wide + 0.03, y - 0.01, z + 0.1], [size * 0.45, size * 0.55, 0.05]), INK],
]);
const crate = () => mould(1,
  [brick([0, 0, 0], [0.62, 0.62, 0.62], 0.05), '#b87a40'],
  ...[-1, 1].flatMap((s): Bit[] => [
    [brick([0, s * 0.56, 0], [0.72, 0.13, 0.72], 0.04), WOOD], [brick([s * 0.56, 0, 0.62], [0.14, 0.6, 0.09], 0.03), WOOD], [brick([0.62, 0, s * 0.56], [0.09, 0.6, 0.14], 0.03), WOOD]]),
  [put(brick([0, 0, 0], [0.12, 0.72, 0.06], 0.03), [0, 0, 0.64], [0, 0, 0.78]), WOOD]);
const door = () => all(
  mould(1.3, [cut(brick([0, 0, 0], [0.8, 1.12, 0.14], 0.06), brick([0, -0.2, 0], [0.55, 1.1, 0.5], 0.02)), WOOD], [brick([0, -0.05, -0.12], [0.6, 1, 0.04], 0.02), '#241a26']),
  at(mould(1.3, [brick([0.52, 0, 0], [0.52, 0.95, 0.07], 0.04), '#b87a40'], [brick([0.52, 0.45, 0.03], [0.34, 0.3, 0.07], 0.03), WOOD], [brick([0.52, -0.4, 0.03], [0.34, 0.4, 0.07], 0.03), WOOD], [orb([0.9, 0, 0.12], 0.1), GOLD]), [-0.55, -0.05, 0.15], [0, -1.15, 0]));
const bust = (x: number, z: number, shirt: string, skin: string) => mould(1.2, [orb([x, 0.38, z], 0.36), skin], [both(egg([x, -0.62, z], [0.6, 0.62, 0.36]), brick([x, -0.2, z], [1, 0.62, 1], 0.05)), shirt]);
const mark = (x: number, y: number, long: number) => {
  const g = new THREE.SphereGeometry(1, 28, 20), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const v = p.getY(i); p.setXYZ(i, p.getX(i) * 0.17 * (1 - 0.35 * v) - 0.26 * v * v + x, v * long + y, p.getZ(i) * 0.16); }
  g.computeVertexNormals();
  return new THREE.Mesh(g, clay('#eddfc4', 0.35));
};
const ear = () => mould(1.2,
  [cut(egg([0, 0, 0], [0.62, 0.86, 0.26]), egg([-0.02, 0.1, 0.3], [0.38, 0.56, 0.24])), SKIN], [melt(0.12, orb([-0.18, -0.72, 0], 0.26), limb([-0.32, -0.2, 0.05], [-0.2, -0.65, 0.05], 0.18)), SKIN],
  [melt(0.08, limb([0.18, 0.34, 0.1], [0.2, -0.06, 0.12], 0.1), limb([0.2, -0.06, 0.12], [-0.12, -0.24, 0.12], 0.1)), '#d98857']);
/** A bent rod, thinner towards its end: from one angle to the other round 0. */
const horn = (big: number, from: number, to: number, ra: number, rb: number): Shape => {
  const n = 14, p = (t: number): V => [Math.cos(from + (to - from) * t) * big, Math.sin(from + (to - from) * t) * big, 0];
  return melt(0.02, ...Array.from({ length: n }, (_, i) => limb(p(i / n), p((i + 1) / n), ra + (rb - ra) * (i / n), ra + (rb - ra) * ((i + 1) / n))));
};
/** Water up to a wavy line, with foam on it. */
const water = (y: number, shift: number, color: string) => {
  const top = (x: number) => y + 0.2 * Math.sin(x * 4.2 + shift), n = 24, xs = Array.from({ length: n + 1 }, (_, i) => -1.25 + (2.5 * i) / n);
  return all(slab([...xs.map((x): [number, number] => [x, top(x)]), ...xs.slice(1, -1).reverse().map((x): [number, number] => [x, y - 0.15 - 0.85 * Math.sqrt(1 - (x / 1.25) ** 2)])], color, 0.3),
    mould(1.4, [melt(0.03, ...xs.slice(1).map((x, i) => limb([xs[i], top(xs[i]), 0.1], [x, top(x), 0.1], 0.12))), '#eddfc4']));
};
/** One long pointed leaf from the ground up, leaning. */
const blade = (lean: number, long: number, wide: number, color: string, z: number) => {
  const side = Array.from({ length: 13 }, (_, i): [number, number] => [Math.sin(Math.PI * (i / 12) ** 0.8) * wide + 0.04 * (1 - i / 12), (i / 12) * long]);
  return at(all(slab([...side, ...side.slice().reverse().map(([x, y]): [number, number] => [-x, y])], color, 0.12), mould(1.2, [limb([0, 0.1, 0.13], [0, long * 0.86, 0.13], 0.055, 0.02), '#a9c063'])), [0, -1, z], [0.12, 0, lean]);
};
const wave = (r0: number) => at(new THREE.Mesh(new THREE.TorusGeometry(r0, 0.1, 12, 32, 1.5), clay(GOLD)), [0.05, 0, 0], [0, 0, -0.75]);

// --- The host's board ---------------------------------------------------------------------------------------------
/** Flat like a slab, seen from the front, with a hole or a sign on it. */
const pip = (x: number, y: number, z: number, r = 0.17): Shape => orb([x, y, z], r);
const palmTree = (x: number, foot: number, high: number, lean: number, size = 1) => {
  const top: V = [x + lean, foot + high, 0];
  const leaf = (a: number, long: number, z: number): Shape => melt(0.05, ...[0, 1, 2].map((i): Shape => {
    const p = (t: number): V => [top[0] + Math.cos(a) * long * t * size, top[1] + (Math.sin(a) * long * t - 0.62 * long * t * t) * size, z * t * size];
    return limb(p(i / 3), p((i + 1) / 3), (0.17 - 0.02 * i) * size, (0.15 - 0.045 * i) * size);
  }));
  return mould(3,
    [melt(0.05, limb([x, foot, 0], [x + lean * 0.35, foot + high * 0.5, 0], 0.15 * size, 0.12 * size), limb([x + lean * 0.35, foot + high * 0.5, 0], top, 0.12 * size, 0.1 * size)), '#a86f43'],
    [melt(0.03, leaf(0.25, 0.95, 0.2), leaf(Math.PI - 0.25, 0.95, 0.2), leaf(1.05, 0.95, -0.1), leaf(Math.PI - 1.05, 0.95, -0.1), leaf(-0.25, 0.6, 0.9), leaf(Math.PI + 0.35, 0.6, 0.9)), '#6d9a41'],
    [melt(0.02, orb([top[0] - 0.12 * size, top[1] - 0.12 * size, 0.2 * size], 0.12 * size), orb([top[0] + 0.14 * size, top[1] - 0.14 * size, 0.2 * size], 0.12 * size)), DEEP]);
};
/** A thick coin. */
const coin = (r: number, x: number, y: number, deep: number): Shape => put(drum([0, 0, 0], deep, r, r, 1, 0.16), [x, y, 0], [Math.PI / 2, 0, 0]);
/** Sand in the sea with grass on it. `wide`: half its width. All stand on the same line. */
const isle = (wide: number) => mould(3, [both(egg([0, -1.1, 0], [wide, 0.42, wide * 0.6]), brick([0, 0, 0], [9, 1.32, 9], 0)), '#e2bd78'], [egg([0, -0.92, 0], [wide * 0.76, 0.36, wide * 0.44]), '#6d9a41']);
/** The frame all three islands are seen in: as wide as the large one. */
const ISLES = new THREE.Box2(new THREE.Vector2(-2.12, -1.62), new THREE.Vector2(2.12, 2.62));
const FRAMED: Record<string, THREE.Box2> = { small: ISLES, normal: ISLES, large: ISLES };

/** name: [what, turned how, seen from how high] */
const THINGS: Record<string, [() => THREE.Object3D, number, number]> = {
  take: [() => at(palm(), [0, 0, 0], [0, 0, -0.12]), 0.2, 0.1],
  fist: [() => all(at(star(9, 1.95, 1.45, GOLD), [0, 0, -2]), at(hand('fist', ''), [0, 0, 0], [0.1, 0.12, 0.1], 3)), 0, 0.1],
  jump: [() => all(at(arrow(1.6), [0, 0.4, 0]), mould(1.4, [brick([0, -0.8, 0], [0.95, 0.15, 0.42], 0.12), '#5d8538'])), -0.2, 0.2],
  next: [() => at(arrow(1.7), [0, 0, 0], [0, 0, -Math.PI / 2]), -0.15, 0.15],
  run: [() => all(chevron(-0.45), chevron(0.45)), -0.2, 0.15],
  throw: [() => bend(0.95, Math.PI * 0.5, 2.5, -1), 0, 0.1],
  toss: [() => all(at(crate(), [0.45, 0.2, 0], [0.3, 0.6, -0.25], 0.95), speed(-0.55, 0.1)), 0, 0.15],
  close: [() => all(...[1, -1].map((s) => at(mould(1.2, [brick([0, 0, 0], [0.26, 1.05, 0.2], 0.14), RED]), [0, 0, 0], [0, 0, s * 0.78]))), -0.15, 0.15],
  eye: [() => mould(1.3, [egg([0, 0, 0], [1.2, 0.74, 0.5]), '#eddfc4'], [egg([0, 0, 0.32], [0.46, 0.46, 0.26]), '#d8402f'], [egg([0, 0, 0.5], [0.22, 0.24, 0.13]), INK], [orb([-0.17, 0.2, 0.55], 0.1), '#ffffff']), 0, 0.05],
  gift: [() => mould(1.3, [brick([0, -0.35, 0], [0.78, 0.62, 0.78], 0.06), '#b8402f'], [brick([0, 0.3, 0], [0.9, 0.18, 0.9], 0.06), '#c8503c'], [brick([0, -0.2, 0], [0.17, 0.8, 0.93], 0.03), GOLD], [brick([0, -0.2, 0], [0.93, 0.8, 0.17], 0.03), GOLD], [put(ring([0, 0, 0], 0.24, 0.1), [-0.3, 0.72, 0], [Math.PI / 2, 0, 0.5]), GOLD], [put(ring([0, 0, 0], 0.24, 0.1), [0.3, 0.72, 0], [Math.PI / 2, 0, -0.5]), GOLD]), 0.5, 0.35],
  drop: [() => all(at(arrow(1.6), [0, 0.4, 0], [0, 0, Math.PI]), mould(1.4, [brick([0, -0.8, 0], [0.95, 0.15, 0.42], 0.12), '#5d8538'])), -0.2, 0.2],
  tick: [() => slab([[-0.95, 0.05], [-0.55, 0.42], [-0.2, 0.05], [0.62, 0.95], [1, 0.58], [-0.2, -0.72]], '#86aa4a'), -0.15, 0.1],
  search: [() => at(all(mould(1.7, [put(ring([0, 0, 0], 0.72, 0.16), [0, 0.5, 0], [Math.PI / 2, 0, 0]), '#c98f3a'], [limb([0, -0.38, 0], [0, -0.55, 0], 0.13), STEEL], [limb([0, -0.65, 0], [0, -1.35, 0], 0.2, 0.24), WOOD]), at(new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.1, 40), clay('#9cc3cf', 0.15)), [0, 0.5, 0], [Math.PI / 2, 0, 0])), [0, 0, 0], [0, 0, 0.7]), -0.2, 0.1],
  door: [() => all(at(door(), [-0.3, 0, 0]), at(arrow(1.35), [0.75, -0.25, 1.1], [0, 0, -Math.PI / 2])), -0.2, 0.1],
  hide: [() => mould(1.2, ...bush(), ...eyes(-0.12, 0.62)), 0, 0.12],
  lantern: [() => mould(1.4, [drum([0, -1, 0], 0.14, 0.62, 0.58, 1, 0.06), DEEP], [drum([0, -0.28, 0], 0.6, 0.46, 0.46, 1, 0.1), '#eebb52'], [egg([0, -0.36, 0.4], [0.17, 0.32, 0.12]), '#fbeec2'], ...[0, 1, 2, 3].map((i): Bit => { const [x, z] = [Math.sin(i * 1.571 + 0.6) * 0.52, Math.cos(i * 1.571 + 0.6) * 0.52]; return [limb([x, -0.95, z], [x, 0.4, z], 0.07), DEEP]; }), [drum([0, 0.5, 0], 0.2, 0.68, 0.34, 1, 0.06), WOOD], [put(cut(ring([0, 0, 0], 0.42, 0.075), brick([0, 0, 1], [1, 1, 1], 0)), [0, 0.72, 0], [Math.PI / 2, 0, 0]), STEEL]), 0, 0.15],
  lock: [() => mould(1.3, [melt(0.02, put(cut(ring([0, 0, 0], 0.45, 0.15), brick([0, 0, 1], [1, 1, 1], 0)), [0, 0.45, 0], [Math.PI / 2, 0, 0]), limb([-0.45, 0.45, 0], [-0.45, 0, 0], 0.15), limb([0.45, 0.45, 0], [0.45, 0, 0], 0.15)), STEEL], [brick([0, -0.42, 0], [0.78, 0.6, 0.3], 0.14), '#cf9134'], [orb([0, -0.32, 0.3], 0.15), INK], [limb([0, -0.35, 0.3], [0, -0.68, 0.3], 0.08), INK]), -0.3, 0.15],
  wait: [() => mould(1.4,
    ...[-1, 1].flatMap((s): Bit[] => [[drum([0, s * 1.05, 0], 0.13, 0.85, 0.85, 1, 0.07), WOOD], [limb([s * 0.72, -1, 0.1], [s * 0.72, 1, 0.1], 0.08), WOOD]]),
    [(x, y, z) => (Math.hypot(x, z) - (0.07 + 0.52 * Math.min(1, Math.abs(y) / 0.62))) * 0.7 + Math.max(0, Math.abs(y) - 0.92), '#7fa3ad'],
    [(x, y, z) => { const r = Math.hypot(x, z - 0.06) - (0.07 + 0.52 * Math.min(1, Math.abs(y) / 0.62)); return Math.max(r, Math.min(Math.max(y - 0.5, -y), Math.max(y + 0.45, -0.92 - y))) * 0.7; }, GOLD],
    [limb([0, 0.1, 0.12], [0, -0.6, 0.35], 0.045), GOLD]), 0, 0.15],
  people: [() => all(bust(0.5, -0.45, '#4b7f82', '#8a5233'), bust(-0.35, 0.2, '#e8d9b4', SKIN)), 0, 0.1],
  push: [() => all(mould(1.3, [brick([0, 0, -0.35], [1, 1, 0.16], 0.12), STONE], [brick([0, 0, -0.18], [0.72, 0.72, 0.14], 0.1), '#c9bfb2']), at(palm(), [0.3, -0.35, 0.45], [-0.25, 0, 0.3], 1)), -0.35, 0.15],
  turn: [() => all(
    mould(1.4, [drum([0, 0.1, 0], 0.95, 0.88, 0.88, 1, 0.1), STONE], [drum([0, 1.08, 0], 0.1, 0.98, 0.98, 1, 0.06), '#6f6863'], [melt(0.02, put(ring([0, 0, 0], 0.27, 0.09), [0, 0.52, 0.86], [Math.PI / 2, 0, 0]), orb([0, 0.52, 0.86], 0.11)), INK]),
    at(round(1.12, 2.6), [0, -0.45, 0])), 0, 0.3],
  wind: [() => all(
    mould(1.7, [put(drum([0, 0, 0], 0.14, 0.4, 0.4, 1, 0.06), [-0.35, -0.45, 0], [Math.PI / 2, 0, 0]), '#6d7880'], [limb([-0.35, -0.45, 0.25], [0.55, 0.35, 0.25], 0.17), STEEL], [limb([0.55, 0.35, 0.2], [0.55, 0.35, 1.1], 0.27), RED]),
    at(bend(1.3, Math.PI * 0.62, 2.9, -1), [-0.25, -0.35, -0.2])), 0.35, 0.2],
  pull: [() => all(mould(1.3, [limb([-1.05, 0.95, 0], [1.05, 0.95, 0], 0.13), WOOD], [(x, y, z) => { const wavy = 0.1 * Math.sin(x * 7), low = -0.35 + 0.35 * x; return Math.max(Math.abs(z - wavy) - 0.09, Math.abs(x) - 0.85, y - 0.95, low - y) * 0.6; }, '#e8d9b4']), at(arrow(1.35), [0.35, -0.55, 0.45], [0, 0, Math.PI])), -0.2, 0.1],
  spark: [() => all(mould(1.6, [(x, y, z) => { const t = Math.max(-1, Math.min(1, (y + 0.35) / 0.95)); return Math.max(Math.hypot(x + 0.3, z) - (0.92 - 0.2 * t * t), Math.abs(y + 0.35) - 0.95) * 0.8 - 0.04; }, '#b5542f'], ...[-0.88, 0.18].map((y): Bit => [put(ring([0, 0, 0], 0.84, 0.13), [-0.3, y, 0]), '#8d9aa5']), [limb([-0.3, 0.6, 0.3], [0.15, 0.98, 0.5], 0.07), CREAM]), at(star(8, 0.85, 0.42, GOLD), [0.62, 0.85, 1.3]), at(star(8, 0.42, 0.22, '#f6e2ac'), [0.62, 0.85, 1.5], [0, 0, 0.3])), 0, 0.25],
  cake: [() => makeCake(), 0.4, 0.4],
  rowboat: [() => { const hull = (k: number, y: number): Shape => egg([0, y, 0], [1.3 * k, 0.75 * k, 0.6 * k]); return mould(1.7, [cut(cut(hull(1, 0.1), hull(0.84, 0.16)), brick([0, 1.1, 0], [2, 1, 2], 0)), '#b87a40'], [brick([-0.35, -0.08, 0], [0.12, 0.05, 0.46], 0.03), WOOD], [brick([0.35, -0.08, 0], [0.12, 0.05, 0.46], 0.03), WOOD], ...[-1, 1].flatMap((s): Bit[] => [[limb([-0.1, 0.45, s * 0.2], [0.45, -0.25, s * 1.15], 0.065), CREAM], [put(egg([0, 0, 0], [0.13, 0.32, 0.06]), [0.55, -0.4, s * 1.3], [s * 0.9, 0, 0.4]), CREAM]])); }, 0.45, 0.55],
  smash: [() => all(at(star(9, 1.75, 1.2, GOLD), [0, 0, -1.6]), at(THINGS.lock[0](), [0, 0.12, 0], [0, 0, 0.28], 1.25)), 0, 0.1],
  held: [() => all(bust(0, 0, '#e8d9b4', SKIN), ...[-1, 1].map((s) => mould(1.4, [melt(0.1, limb([s * 0.98, 0.15, 0.1], [s * 0.72, -0.3, 0.45], 0.24, 0.24), ...[0, -0.27, -0.54].map((y) => limb([s * 0.72, y - 0.1, 0.45], [s * 0.2, y - 0.16, 0.6], 0.14, 0.12))), '#6d6474']))), 0, 0.1],
  alone: [() => bust(0, 0, '#77747c', '#8f8c93'), 0, 0.1],
  leave: [() => all(bust(-0.45, 0, '#4b7f82', '#8a5233'), bust(0.45, 0, '#e8d9b4', SKIN), at(THINGS.close[0](), [0, -0.1, 1.4], [0, 0, 0], 1.05)), 0, 0.05],
  hands: [() => all(at(crate(), [0, 0.35, 0], [0.15, 0.5, 0], 1.05), ...[-1, 1].map((s) => mould(1.8, [melt(0.12, limb([s * 1.15, -1.25, 0.6], [s * 0.85, -0.45, 0.75], 0.27, 0.3), ...[0, 1, 2].map((i) => limb([s * 0.85, -0.4 + i * 0.22, 0.85], [s * 0.3, -0.35 + i * 0.25, 1.02], 0.15, 0.12))), SKIN]))), 0, 0.12],
  engine: [() => mould(1.6,
    [melt(0.1, brick([-0.35, 0.55, 0], [0.66, 0.4, 0.5], 0.2), brick([-0.35, 0.3, 0], [0.6, 0.2, 0.42], 0.1)), '#3f7d80'], [brick([-0.35, 0.98, 0], [0.5, 0.14, 0.38], 0.1), RED], [brick([-0.35, 0.2, 0], [0.74, 0.1, 0.54], 0.05), CREAM],
    [brick([-0.35, -0.4, 0], [0.24, 0.6, 0.2], 0.08), '#55636c'], [egg([-0.35, -1, 0], [0.45, 0.24, 0.24]), '#55636c'],
    ...[0, 1, 2].map((i): Bit => [put(egg([0, 0.34, 0], [0.1, 0.32, 0.2]), [-0.88, -1, 0], [i * 2.1 + 0.3, 0, 0]), '#c9963f']),
    [melt(0.02, limb([0.2, 0.6, 0.45], [0.65, 0.4, 0.5], 0.06), limb([0.65, 0.4, 0.5], [1.08, 0.5, 0.5], 0.06)), CREAM], [limb([1.2, 0.12, 0.5], [1.2, 0.88, 0.5], 0.17), '#b87a40']), 0, 0.12],
  boat: [() => {
    const hull = (k: number, y: number): Shape => egg([0.1, y, 0], [1.42 * k, 0.98 * k, 0.72 * k]);
    const top = (x: number) => 0.24 + 0.16 * Math.max(0, x) ** 2;
    const open = (a: Shape, more = 0): Shape => (x, y, z) => Math.max(a(x, y, z), (y - top(x) - more) * 0.9);
    return mould(1.7, [open(cut(hull(1, 0.2), hull(0.84, 0.3))), '#b5382a'], [(x, y, z) => Math.max(cut(hull(1.05, 0.2), hull(0.9, 0.2))(x, y, z), Math.abs(y - top(x)) - 0.07), WOOD],
      [(x, y, z) => Math.max(cut(hull(1.03, 0.2), hull(0.9, 0.2))(x, y, z), Math.abs(y - top(x) + 0.28) - 0.07), CREAM],
      [brick([-0.35, 0.12, 0], [0.13, 0.06, 0.55], 0.03), WOOD], [brick([0.4, 0.14, 0], [0.13, 0.06, 0.52], 0.03), WOOD],
      [brick([-1.36, 0.72, 0], [0.26, 0.24, 0.24], 0.09), '#3f7d80'], [brick([-1.36, 0.98, 0], [0.22, 0.08, 0.2], 0.05), RED], [brick([-1.42, 0, 0], [0.1, 0.6, 0.1], 0.05), '#55636c']);
  }, 0.35, 0.42],
  hook: [() => mould(1.6, [melt(0.03, limb([0.1, 1.1, 0], [0.1, 0.45, 0], 0.17), limb([0.1, 0.45, 0], [0.5, 0, 0], 0.17), put(horn(0.68, -3.2, 0.35, 0.17, 0.17), [-0.12, -0.35, 0])), '#c3ced4'], [limb([-0.8, -0.35, 0], [-0.86, 0.28, 0], 0.29, 0.02), '#c3ced4'], [limb([-0.3, 1.15, 0], [0.5, 1.15, 0], 0.24), WOOD]), 0.2, 0.1],
  ghost: [() => mould(1.3, [(x, y, z) => { const a = Math.atan2(z, x), low = -0.95 + 0.14 * Math.cos(a * 6); return Math.max(melt(0.2, orb([0, 0.35, 0], 0.68), limb([0, 0.3, 0], [0, -1.2, 0], 0.68, 0.82), limb([0.5, -0.1, 0.2], [1, 0.25, 0.4], 0.2, 0.16), limb([-0.5, -0.1, 0.2], [-1, 0.25, 0.4], 0.2, 0.16))(x, y, z), low - y) * 0.8; }, '#d3e0e6'], [egg([-0.24, 0.5, 0.66], [0.12, 0.17, 0.1]), INK], [egg([0.24, 0.5, 0.66], [0.12, 0.17, 0.1]), INK], [egg([0, 0.08, 0.72], [0.17, 0.22, 0.12]), INK]), 0, 0.05],
  steal: [() => all(mould(1.3, [cut(cut(melt(0.2, egg([-0.45, 0, 0], [0.66, 0.5, 0.2]), egg([0.45, 0, 0], [0.66, 0.5, 0.2])), egg([-0.42, 0.02, 0.1], [0.25, 0.19, 0.6])), egg([0.42, 0.02, 0.1], [0.25, 0.19, 0.6])), '#eddfc4'], [egg([-0.42, 0.02, -0.02], [0.3, 0.24, 0.1]), INK], [egg([0.42, 0.02, -0.02], [0.3, 0.24, 0.1]), INK], [limb([1, 0.05, -0.05], [1.2, 0.4, -0.1], 0.1, 0.06), '#eddfc4'], [limb([1, 0.05, -0.05], [1.25, -0.1, -0.1], 0.1, 0.06), '#eddfc4'])), 0, 0.05],
  swipe: [() => at(all(mark(-0.62, -0.05, 1), mark(0, 0.05, 1.15), mark(0.62, -0.05, 1)), [0, 0, 0], [0, 0, -0.42]), 0, 0.1],
  noise: [() => all(at(ear(), [-0.35, 0, 0]), wave(0.8), wave(1.15)), 0, 0.05],
  tell: [() => all(mould(1.2, [melt(0.08, egg([0, 0.12, 0], [1.02, 0.78, 0.26]), limb([-0.45, -0.4, 0], [-0.8, -0.95, 0], 0.2, 0.05)), '#eddfc4'], ...[-0.46, 0, 0.46].map((x): Bit => [orb([x, 0.12, 0.24], 0.13), '#6d43a0']))), 0, 0.05],
  plus: [() => mould(1.1, [melt(0.04, brick([0, 0, 0], [0.3, 0.9, 0.22], 0.1), brick([0, 0, 0], [0.9, 0.3, 0.22], 0.1)), '#eddfc4']), -0.2, 0.15],
  musket: [() => at(mould(1.7, [melt(0.08, limb([-1.35, -0.3, 0], [-0.55, 0, 0], 0.27, 0.17), limb([-0.55, 0, 0], [0.75, 0.02, 0], 0.15, 0.12)), WOOD], [limb([-0.5, 0.17, 0], [1.3, 0.17, 0], 0.11, 0.1), STEEL], [limb([1.22, 0.17, 0], [1.42, 0.17, 0], 0.15), '#c98f3a'], [limb([-0.5, 0.25, 0.08], [-0.68, 0.52, 0.08], 0.09, 0.06), STEEL], [put(ring([0, 0, 0], 0.16, 0.045), [-0.38, -0.22, 0], [Math.PI / 2, 0, 0]), '#c98f3a']), [0, 0, 0], [0, 0, 0.62]), 0, 0.1],
  powder: [() => mould(1.5, [horn(0.95, -2.7, 0.3, 0.42, 0.12), '#d9c08c'], [put(drum([0, 0, 0], 0.13, 0.47, 0.47, 1, 0.06), [-0.88, 0.02, 0], [0, 0, -0.35]), DEEP], [limb([0.9, -0.05, 0], [0.92, 0.22, 0], 0.16, 0.12), '#c98f3a']), 0.2, 0.1],
  sea: [() => all(at(water(0.35, 0, '#2f6f86'), [0, 0, -0.7]), at(water(-0.3, 2.4, '#4c9db0'), [0, 0, 0.2])), 0, 0.05],
  plants: [() => all(blade(1.05, 1.5, 0.17, '#4c7430', -0.5), blade(-0.95, 1.25, 0.17, '#4c7430', -0.5), blade(0.62, 2, 0.19, '#5d8538', -0.2), blade(-0.52, 1.75, 0.19, '#6f9a42', 0), blade(0.17, 2.3, 0.2, '#6f9a42', 0.15), blade(-0.14, 1.5, 0.18, '#86a94c', 0.4)), 0, 0.1],
  unseen: [() => all(mould(1.3, [egg([0, 0, 0], [1.2, 0.78, 0.5]), '#eddfc4'], [egg([0, 0, 0.36], [0.46, 0.46, 0.26]), INK]), at(mould(1.5, [brick([0, 0, 0], [1.42, 0.2, 0.14], 0.1), RED]), [0, 0, 1.1], [0, 0, 0.72])), 0, 0.05],
  dice: [() => mould(1.3, [cut(brick([0, 0, 0], [0.9, 0.9, 0.9], 0.26), melt(0.001, pip(0, 0, 0.98, 0.27), pip(0.98, 0.42, -0.42, 0.23), pip(0.98, -0.42, 0.42, 0.23), ...[-0.44, 0.44].flatMap((x) => [-0.44, 0.44].map((z) => pip(x, 0.98, z, 0.23))), pip(0, 0.98, 0, 0.23))), '#f0e2c4'],
    [orb([0, 0, 0.8], 0.25), RED], ...([[0.8, 0.42, -0.42], [0.8, -0.42, 0.42]] as V[]).map((c): Bit => [orb(c, 0.21), INK]), ...[-0.44, 0.44].flatMap((x) => [-0.44, 0.44].map((z): Bit => [orb([x, 0.8, z], 0.21), INK])), [orb([0, 0.8, 0], 0.21), INK]), -0.68, 0.55],
  feather: [() => {
    const half = (s: number): [number, number][] => Array.from({ length: 15 }, (_, i) => { const t = i / 14; return [s * (0.06 + 0.5 * Math.sin(Math.PI * t ** 0.75) ** 0.7) * (i % 5 === 4 && t < 0.9 ? 0.55 : 1), -0.85 + 2.25 * t]; });
    return at(all(slab([...half(1), ...half(-1).reverse()], '#f0e6d0', 0.12), mould(1.7, [melt(0.03, limb([0, -1.45, 0.12], [0, 0, 0.2], 0.1, 0.08), limb([0, 0, 0.2], [0, 1.15, 0.16], 0.08, 0.03)), '#c98f3a'])), [0, 0, 0], [0, 0, -0.62]);
  }, 0, 0.1],
  bang: [() => all(at(star(9, 1.9, 1.05, RED, 0.2), [0, 0, -0.6]), at(star(9, 1.32, 0.72, '#ee9a34', 0.2), [0, 0, 0], [0, 0, 0.3]), at(star(8, 0.78, 0.42, '#fbeec2', 0.2), [0, 0, 0.6])), -0.12, 0.1],
  bot: [() => mould(1.7, [brick([0, -0.15, 0], [1.02, 0.8, 0.62], 0.3), '#8fa3ad'], [brick([0, -0.1, 0.56], [0.78, 0.5, 0.14], 0.12), '#26313a'], ...[-1, 1].flatMap((s): Bit[] => [[orb([s * 0.36, 0, 0.7], 0.19), '#ffc65a'], [put(drum([0, 0, 0], 0.16, 0.3, 0.3, 1, 0.06), [s * 1.08, -0.15, 0], [0, 0, Math.PI / 2]), '#5f727d']]), [limb([-0.3, -0.38, 0.7], [0.3, -0.38, 0.7], 0.06), '#ffc65a'], [limb([0, 0.6, 0], [0, 1.1, 0], 0.09), '#5f727d'], [orb([0, 1.22, 0], 0.24), RED]), -0.28, 0.15],
  moon: [() => all(mould(1.4, [cut(coin(1.15, 0, 0, 0.26), coin(0.98, 0.56, 0.3, 1)), '#f3e2b4']), at(star(5, 0.4, 0.19, GOLD, 0.16), [0.55, 0.42, 0])), 0, 0.05],
  boar: [() => mould(1.6, [melt(0.16, egg([0, 0.12, 0], [1.02, 0.98, 0.7]), egg([0, -0.4, 0.2], [0.8, 0.66, 0.7])), '#7a5142'],
    ...[-1, 1].flatMap((s): Bit[] => [[melt(0.05, limb([s * 0.68, 0.78, -0.05], [s * 1.12, 1.36, -0.05], 0.3, 0.06)), '#5a392f'], [limb([s * 0.2, 0.44, 0.72], [s * 0.7, 0.68, 0.52], 0.12, 0.1), '#33211d'], [orb([s * 0.4, 0.3, 0.66], 0.16), '#ffb83f'], [orb([s * 0.38, 0.29, 0.79], 0.07), INK],
      [melt(0.03, limb([s * 0.4, -0.72, 0.8], [s * 0.72, -0.62, 0.95], 0.13, 0.14), limb([s * 0.72, -0.62, 0.95], [s * 0.88, -0.3, 0.95], 0.14, 0.11), limb([s * 0.88, -0.3, 0.95], [s * 0.8, 0.12, 0.9], 0.11, 0.02)), '#f3e7cb'], [orb([s * 0.17, -0.36, 1.12], 0.11), '#4a2a26']]),
    [egg([0, -0.36, 0.86], [0.46, 0.36, 0.26]), '#d08f7d'], [melt(0.05, limb([0, 0.95, -0.1], [0, 1.4, -0.1], 0.2, 0.04), limb([-0.18, 0.92, -0.1], [-0.26, 1.24, -0.1], 0.16, 0.04), limb([0.18, 0.92, -0.1], [0.26, 1.24, -0.1], 0.16, 0.04)), '#33211d']), 0, 0.05],
  crate: [() => {
    const cap = (r: number): Shape => both(egg([0, 0.35, 0], [1.4 * r, 1.05 * r, 1.1 * r]), brick([0, 1.4, 0], [3, 1.05, 3], 0));
    const third = (from: number, to: number): Shape => (x, y, z) => Math.max(cap(1)(x, y, z), (() => { const k = x / Math.sqrt(Math.max(0.01, 1 - Math.min(0.98, ((y - 0.35) / 1.05) ** 2))); return Math.max(from - k, k - to) * 0.5; })());
    return all(mould(1.7, [third(-3, -0.86), RED], [third(-0.86, -0.3), '#f0e2c4'], [third(-0.3, 0.3), RED], [third(0.3, 0.86), '#f0e2c4'], [third(0.86, 3), RED], ...[-1.25, -0.42, 0.42, 1.25].map((x): Bit => [limb([x, 0.4, 0.25], [x * 0.38, -0.62, 0.3], 0.055), CREAM])), at(crate(), [0, -1.02, 0], [0, 0.5, 0], 0.82));
  }, 0, 0.08],
  balloon: [() => {
    // Wide above, drawn in towards its mouth, in upright stripes.
    const [mid, r] = [0.45, 1.2];
    const skin: Shape = melt(0.25, orb([0, mid, 0], r), limb([0, mid - 0.5, 0], [0, mid - 1.5, 0], 0.88, 0.3));
    const wide = (y: number) => (y > mid - 0.35 ? Math.sqrt(Math.max(0.03, r * r - (y - mid) ** 2)) : Math.max(0.3, 1.1 - (mid - 0.35 - y) * 0.66));
    const stripe = (from: number, to: number): Shape => (x, y, z) => Math.max(skin(x, y, z), Math.max(from - x / wide(y), x / wide(y) - to) * 0.45);
    return all(mould(1.9, ...[-3, -0.8, -0.28, 0.28, 0.8].map((from, i, l): Bit => [stripe(from, l[i + 1] ?? 3), i % 2 ? '#f0e2c4' : RED]), [egg([0, mid + r - 0.05, 0], [0.42, 0.11, 0.42]), RED]),
      mould(2.2, ...[-1, 1].map((s): Bit => [limb([s * 0.32, -1.05, 0.2], [s * 0.42, -1.6, 0.25], 0.06), CREAM]), [brick([0, -1.82, 0], [0.5, 0.3, 0.42], 0.08), '#b87a40'], [brick([0, -1.56, 0], [0.58, 0.09, 0.5], 0.05), DEEP], [brick([0, -1.86, 0], [0.53, 0.06, 0.45], 0.03), WOOD]));
  }, 0, 0.06],
  drums: [() => {
    const N = 3, h = 0.76, r = 0.98, k = h * 0.42;
    // Signs laid round the stone: how far along it (u) and how high (v).
    const [bar, box] = [(u: number, v: number, w: number, t: number) => Math.max(Math.abs(u) - w, Math.abs(v) - t), Math.max];
    const signs: [(u: number, v: number) => number, string][] = [
      [(u, v) => box(-v - k * 0.85, (Math.abs(u) * 1.75 + v - k) * 0.5), RED],
      [(u, v) => Math.abs(Math.hypot(u, v) - k * 0.72) - k * 0.3, '#1f5f7a'],
      [(u, v) => Math.min(bar(u, v, k, k * 0.3), bar(u, v, k * 0.3, k)), '#b8700f'],
    ];
    const one = (i: number, turn: number) => {
      const y0 = ((N - 1) / 2 - i) * h;
      return mould(1.7, [drum([0, y0, 0], h * 0.45, r, r, 1, 0.09), i % 2 ? '#a89c90' : '#d0c4b5'],
        ...signs.map(([flat, color], j): Bit => [(x, y, z) => { let g = Math.atan2(x, z) - turn - ((j - i) * Math.PI * 2) / 3; g = Math.atan2(Math.sin(g), Math.cos(g)); return Math.max(flat(g * r, y - y0), Math.abs(Math.hypot(x, z) - r) - 0.07) * 0.8; }, color]));
    };
    return all(...Array.from({ length: N }, (_, i) => one(i, i === 1 ? 0.75 : 0)), mould(1.8, [drum([0, (N * h) / 2 + 0.05, 0], 0.09, 0.72, 0.62, 1, 0.05), DEEP], [drum([0, -(N * h) / 2 - 0.05, 0], 0.09, 1.08, 1.08, 1, 0.05), DEEP]));
  }, 0, 0.2],
  slide: [() => {
    const N: number = 3, c = 2.08 / N, w = c - 0.09;
    /** Where each piece stands now, and where it belongs. Two have changed places, and one is missing. */
    const P: [number, number, number, number, number?, number?][] = [[0, 2, 0, 2], [1, 2, 2, 2], [2, 2, 1, 2], [0, 1, 0, 1], [1, 1, 1, 1], [2, 1, 2, 1], [0, 0, 0, 0], [1, 0, 1, 0]];
    const tile = ([i, j, a, b, x = 0, y = 0]: [number, number, number, number, number?, number?]) => {
      const g = new THREE.BoxGeometry(w, w, 0.36), uv = g.getAttribute('uv');
      for (let k = 0; k < uv.count; k++) uv.setXY(k, (a + uv.getX(k)) / N, (b + uv.getY(k)) / N);
      return at(new THREE.Mesh(g, SUNSET()), [(i - (N - 1) / 2) * c + x * c, (j - (N - 1) / 2) * c + y * c, 0.16]);
    };
    return all(mould(1.6, [cut(brick([0, 0, 0], [1.26, 1.26, 0.22], 0.1), brick([0, 0, 0.3], [1.06, 1.06, 0.3], 0.02)), WOOD], [brick([0, 0, 0.02], [1.06, 1.06, 0.05], 0.01), '#120d14']), ...P.map(tile));
  }, -0.2, 0.18],
  mill: [() => all(mould(1.8, [melt(0.05, limb([0, 0.35, -0.6], [0, -1.5, -0.6], 0.5, 0.85)), '#d0c4b5'], [limb([0, 0.75, -0.6], [0, 1.15, -0.6], 0.66, 0.05), RED], [brick([0, -1.25, 0.12], [0.24, 0.36, 0.2], 0.08), DEEP]),
    at(mould(1.9, ...[0, 1, 2, 3].flatMap((i): Bit[] => { const a: V = [0, 0, (i * Math.PI) / 2]; return [[put(brick([0, 0.8, 0], [0.09, 0.82, 0.08], 0.03), [0, 0, 0], a), WOOD], [put(brick([0.3, 0.95, 0], [0.24, 0.6, 0.05], 0.03), [0, 0, 0], a), '#f0e2c4']]; }), [orb([0, 0, 0.08], 0.2), DEEP]), [0, 0.35, 0.35], [0, 0, 0.35])), -0.2, 0.05],
  bell: [() => at(mould(1.6, [melt(0.12, orb([0, 0.55, 0], 0.62), limb([0, 0.5, 0], [0, -0.45, 0], 0.62, 0.86), drum([0, -0.78, 0], 0.1, 1.12, 1.12, 1, 0.07)), GOLD], [orb([0, -1.08, 0], 0.26), DEEP], [limb([0, 1.1, 0], [0, 1.38, 0], 0.17, 0.15), DEEP]), [0, 0, 0], [0, 0, 0.3]), 0, 0.05],
  head: [() => mould(1.6, [melt(0.08, brick([0, 0, 0], [0.92, 1, 0.75], 0.28), brick([0, 0.52, 0.6], [0.98, 0.2, 0.3], 0.12), brick([0, -0.28, 0.75], [0.17, 0.18, 0.18], 0.08), brick([-1, 0, 0], [0.14, 0.45, 0.25], 0.08), brick([1, 0, 0], [0.14, 0.45, 0.25], 0.08)), STONE],
    [brick([0, -0.66, 0.68], [0.52, 0.08, 0.14], 0.03), INK], [egg([0, 0.16, 0.72], [0.36, 0.3, 0.2]), INK], [egg([0, 0.16, 0.82], [0.26, 0.22, 0.2]), '#bfe0ff'], [melt(0.1, egg([-0.45, 1, 0], [0.5, 0.14, 0.5]), egg([0.2, 1.02, 0.1], [0.4, 0.12, 0.45])), '#5d8538']), -0.35, 0.12],
  small: [() => all(isle(1.0), palmTree(-0.12, -0.7, 1.7, 0.25, 1.35)), 0, 0.12],
  normal: [() => all(isle(1.55), palmTree(-0.45, -0.7, 1.8, -0.3, 1.25), palmTree(0.55, -0.7, 1.05, 0.25, 1.05)), 0, 0.12],
  large: [() => all(isle(2.05), at(mould(2.6, [melt(0.15, limb([0, -0.75, 0], [0, 1.4, 0], 1.05, 0.2), limb([0.7, -0.8, 0], [0.75, 0.2, 0], 0.6, 0.2)), STONE], [orb([0, 1.5, 0.05], 0.36), '#f0e6d0']), [0.2, 0, -0.9]), palmTree(-1.0, -0.7, 1.5, -0.25, 1.1), palmTree(1.25, -0.75, 1.0, 0.25, 0.95)), 0, 0.12],
};
/** The painting on the tiles: sun, sea, a hill. */
let sunset: THREE.Material | undefined;
function SUNSET(): THREE.Material {
  if (sunset) return sunset;
  const p = Object.assign(document.createElement('canvas'), { width: 192, height: 192 }), c = p.getContext('2d')!;
  c.fillStyle = '#2f7f97'; c.fillRect(0, 0, 192, 192);
  c.fillStyle = '#f0a03c'; c.beginPath(); c.arc(96, 96, 72, 0, 7); c.fill();
  c.fillStyle = '#fbeec2'; c.beginPath(); c.arc(96, 96, 40, 0, 7); c.fill();
  const map = new THREE.CanvasTexture(p);
  map.colorSpace = THREE.SRGBColorSpace;
  return (sunset = new THREE.MeshStandardMaterial({ map, roughness: 0.6 }));
}
/** The portraits hudthings.mjs made. */
const MADE_ALREADY = ['fuel', 'battery', 'propeller', 'coconut', 'fish', 'bandage', 'totem', 'snare', 'heart'];

/** The model as large as its square allows, with a dark line round all of it. */
const make = async (name: string): Promise<HTMLCanvasElement> => {
  const small = Object.assign(document.createElement('canvas'), { width: CELL, height: CELL });
  const c = small.getContext('2d')!;
  c.imageSmoothingQuality = 'high';
  if (MADE_ALREADY.includes(name)) {
    const image = new Image();
    image.src = `/art/thing-${name}.webp`;
    await image.decode();
    // The rope is thin and dark: it needs more light than the rest.
    c.filter = name === 'snare' ? 'brightness(1.6) saturate(1.1)' : 'saturate(0.88) brightness(0.96)';
    c.drawImage(image, EDGE, EDGE, CELL - 2 * EDGE, CELL - 2 * EDGE);
    return edged(small);
  }
  const [build, turn, high] = THINGS[name];
  const thing1 = all(build());
  // No glow round a flame: it would be part of the outline.
  thing1.traverse((o) => { if (o instanceof THREE.Sprite || ((o as THREE.Mesh).material as THREE.Material | undefined)?.blending === THREE.AdditiveBlending) o.visible = false; });
  thing1.rotation.y = turn;
  const scene = new THREE.Scene();
  const lamp = (color: string, power: number, x: number, y: number, z: number) => {
    const l = new THREE.DirectionalLight(color, power);
    l.position.set(x, y, z);
    scene.add(l);
  };
  // A lamp, not the sun.
  lamp('#ffc48c', 2.6, -2.4, 3.4, 4);
  lamp('#8fb0e0', 1.8, 3.4, 2, -3);
  scene.add(new THREE.HemisphereLight('#bcd0ea', '#5b4433', 1.5), thing1);
  scene.updateMatrixWorld(true);
  const middle = new THREE.Box3().setFromObject(thing1, true).getCenter(new THREE.Vector3());
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  cam.position.copy(middle).add(new THREE.Vector3(0, Math.sin(high), Math.cos(high)).multiplyScalar(30));
  cam.lookAt(middle);
  cam.updateMatrixWorld(true);
  const seen = new THREE.Box2();
  const v = new THREE.Vector3();
  thing1.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.visible) return;
    const [p, index] = [(o.geometry as THREE.BufferGeometry).attributes.position, (o.geometry as THREE.BufferGeometry).index];
    for (let i = 0; i < (index?.count ?? p.count); i++) {
      v.fromBufferAttribute(p as THREE.BufferAttribute, index ? index.getX(i) : i).applyMatrix4(o.matrixWorld).applyMatrix4(cam.matrixWorldInverse);
      seen.expandByPoint(new THREE.Vector2(v.x, v.y));
    }
  });
  if (FRAMED[name]) seen.copy(FRAMED[name]);
  const [size, mid] = [seen.getSize(new THREE.Vector2()), seen.getCenter(new THREE.Vector2())];
  const half = (Math.max(size.x, size.y) / 2) * (CELL / (CELL - 3 * EDGE));
  Object.assign(cam, { left: mid.x - half, right: mid.x + half, top: mid.y + half, bottom: mid.y - half });
  cam.updateProjectionMatrix();
  r.render(scene, cam);
  c.drawImage(canvas, 0, 0, CELL, CELL);
  return edged(small);
};
function edged(small: HTMLCanvasElement): HTMLCanvasElement {
  const line = Object.assign(document.createElement('canvas'), { width: CELL, height: CELL });
  const l = line.getContext('2d')!;
  for (let i = 0; i < 32; i++) l.drawImage(small, Math.sin((i / 16) * Math.PI) * EDGE, Math.cos((i / 16) * Math.PI) * EDGE);
  l.globalCompositeOperation = 'source-in';
  l.fillStyle = INK;
  l.fillRect(0, 0, CELL, CELL);
  l.globalCompositeOperation = 'source-over';
  l.drawImage(small, 0, 0);
  return line;
}
const sheet = async (house = false, only?: string): Promise<string> => {
  // The board shows its signs as large as 70 points, those in the world are never over 46.
  if (house) [CELL, EDGE] = [192, 6];
  const [all, wide]: [readonly string[], number] = only ? [[only], 1] : house ? [HOUSE, ACROSS] : [ACTS, WIDE];
  const s = Object.assign(document.createElement('canvas'), { width: wide * CELL, height: Math.ceil(all.length / wide) * CELL });
  for (const [i, n] of all.entries()) s.getContext('2d')!.drawImage(await make(n), (i % wide) * CELL, Math.floor(i / wide) * CELL);
  return s.toDataURL('image/png');
};
await thingsReady;
Object.assign(window, { sheet });
document.body.dataset.ready = '1';
