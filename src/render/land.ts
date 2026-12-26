/** The ground, the sky and everything planted on the island. */
import * as THREE from 'three';
import {
  CAMP, DECOR, EDGE, FALLS, GRID, STREAMS, LAMPS, LAVA, PLACES,
  clamp, floorAt, isBlocked, landHeight, noise, pavedAt, smooth, type Decor, type DecorKind,
} from '../sim/island';
import { STANDS } from '../sim/prizes';
import { clayed, shadowy } from './clay';
import { Houses } from './houses';
import { surface } from './kit';
import { clearing, dress, lanes, type Planted } from './dressing';
import { SCENERY as BUILT, buildPlaces, type Scenery } from './models';
import { GROUND } from './patterns';
import { crafted, plantShape } from './crafts';
import { FAR, blades, giant, isPlant, lily, pebbles, thick, tuft, withShade } from './plants';
import { Fires } from './effects';
import { lay } from './lie';
import { carving, drawnBy } from './grasp';
import { GLOW_MAP, uncut } from './sky';
import { Pictures } from './pictures';
import { quality } from './quality';
import { bowed } from './veil';
import { stow } from './stow';
import { Quilt, type Piece } from './quilt';
import { HEARTH, PLAIN, SEEN, WIND, rimmed } from './surface';
import { draws, shades, slim, whole } from './thrift';

const CHUNK = 32;
type Kind = Planted['kind'] | 'giant';
const SCENERY = { ...BUILT, blades: { near: blades }, thick: { near: thick }, giant: { near: giant, big: true } } as Record<Kind, Scenery>;
// Only nearby trees need the cutout. Leave the far forest, bushes and their shadows alone.
const trees = rimmed(surface.clone(), 0.12);
trees.defines = { ...trees.defines, TREE: '' };
const soil = rimmed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), 0.03, { land: true });

const TONES = Object.fromEntries(Object.entries({
  grass: '#425330', deep: '#2c3e28', dry: '#685936', sand: '#98835f', wet: '#5a4d3e', bed: '#27433f', rock: '#59504a', ash: '#2f2a2a',
}).map(([k, v]) => [k, new THREE.Color(v)])) as Record<string, THREE.Color>;

/** Returns the colour, and how much of path, sand and rock there is in it. */
function groundColor(c: THREE.Color, soilOf: THREE.Vector4, x: number, z: number, h: number, steep: number): void {
  const patch = noise(x / 11 + 70, z / 11);
  c.copy(TONES.grass).lerp(TONES.deep, smooth(patch * 1.6 - 0.35)).lerp(TONES.dry, smooth(noise(x / 26, z / 26 + 40) * 2.4 - 1.35) * 0.7);
  let [path, sand, rock] = [0, 0, 0];
  const lay = (tone: string, amount: number, kind = '') => {
    if (!amount) return;
    // Paths are coloured by the shader, which gives them an edge.
    if (kind !== 'path') c.lerp(TONES[tone], amount);
    path = path * (1 - amount) + (kind === 'path' ? amount : 0);
    sand = sand * (1 - amount) + (kind === 'sand' ? amount : 0);
    rock = rock * (1 - amount) + (kind === 'rock' ? amount : 0);
  };
  lay('rock', smooth((steep - 0.75) / 0.45), 'rock');
  if (LAVA) lay('ash', smooth((34 - Math.hypot(x - LAVA.x, z - LAVA.z)) / 14), 'rock');
  lay('sand', smooth((1.75 - h + patch * 0.5) / 0.6), 'sand');
  lay('wet', smooth((0.45 - h) / 0.5), 'sand');
  lay('bed', smooth((-0.4 - h) / 1.6), 'sand');
  lay('path', pavedAt(x, z) * (0.6 + 0.4 * patch), 'path');
  for (const p of PLACES) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (p === CAMP) {
      // Trodden earth, not round and not wide.
      if (d < p.flat) lay('path', 0.95 * smooth((1.12 - clearing(x, z)) / 0.22), 'path');
      continue;
    }
    if (d < p.flat) lay('path', 0.8 * smooth((p.flat - d + (patch - 0.5) * 8) / 4) * smooth((h - 1.4) / 0.6) * smooth(noise(x / 5 + 9, z / 5) * 2.2), 'path');
  }
  soilOf.set(path, sand, rock, 9);
}

/** The triangles of a chunk in squares of `s` metres. Its border keeps every point, so no gap opens beside a finer chunk. */
function coarse(s: number): number[] {
  const n = CHUNK + 1;
  const list: number[] = [];
  for (let j = 0; j < CHUNK; j += s) for (let i = 0; i < CHUNK; i += s) {
    const at = (x: number, z: number) => (j + z) * n + i + x;
    const loop: number[] = [];
    for (let k = 0; k < s; k++) if (!k || !i) loop.push(at(0, k));
    for (let k = 0; k < s; k++) if (!k || j + s === CHUNK) loop.push(at(k, s));
    for (let k = 0; k < s; k++) if (!k || i + s === CHUNK) loop.push(at(s, s - k));
    for (let k = 0; k < s; k++) if (!k || !j) loop.push(at(s - k, 0));
    if (loop.length === 4) list.push(loop[0], loop[1], loop[3], loop[3], loop[1], loop[2]);
    else loop.forEach((p, k) => list.push(at(s / 2, s / 2), p, loop[(k + 1) % loop.length]));
  }
  return list;
}
const DETAIL = [1, 2, 4].map((s) => (s > 1 ? coarse(s) : undefined));

/** All of it in one call. */
function* ground(): Generator<void, Quilt> {
  const pieces: Piece[] = [];
  const points: Float32Array[][] = [];
  const c = new THREE.Color();
  const mix = new THREE.Vector4();
  const lane = yield* lanes();
  const n = CHUNK + 1;
  const index: number[] = [];
  for (let j = 0; j < CHUNK; j++) for (let i = 0; i < CHUNK; i++) {
    const a = j * n + i;
    index.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
  }
  for (let cz = -EDGE; cz < EDGE; cz += CHUNK) {
    for (let cx = -EDGE; cx < EDGE; cx += CHUNK) {
      let high = -9;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) high = Math.max(high, landHeight(cx + i, cz + j));
      // Deep sea.
      if (high < -4) continue;
      const pos = new Float32Array(n * n * 3);
      const nor = new Float32Array(n * n * 3);
      const col = new Float32Array(n * n * 4);
      const soils = new Float32Array(n * n * 4);
      for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) {
        const x = cx + i;
        const z = cz + j;
        const h = landHeight(x, z);
        pos[k * 3] = x;
        pos[k * 3 + 1] = h;
        pos[k * 3 + 2] = z;
        const gx = (landHeight(x + 1, z) - landHeight(x - 1, z)) / 2;
        const gz = (landHeight(x, z + 1) - landHeight(x, z - 1)) / 2;
        const l = Math.hypot(gx, 1, gz);
        nor[k * 3] = -gx / l;
        nor[k * 3 + 1] = 1 / l;
        nor[k * 3 + 2] = -gz / l;
        groundColor(c, mix, x, z, h, Math.hypot(gx, gz));
        const at = (z + EDGE) * GRID + x + EDGE;
        mix.w = x + EDGE >= 0 && x + EDGE < GRID ? lane[at] ?? 9 : 9;
        mix.toArray(soils, k * 4);
        c.toArray(col, k * 4);
        // The fraction says how much road there is, apart from the bare ground of camps.
        col[k * 4 + 3] = GROUND + 0.4 * pavedAt(x, z);
      }
      pieces.push({ box: new THREE.Box3().setFromArray(pos), first: pieces.length * n * n, lists: [index, DETAIL[1]!, DETAIL[2]!] });
      points.push([pos, nor, col, soils]);
      yield;
    }
  }
  const g = new THREE.BufferGeometry();
  (['position', 'normal', 'color', 'soil'] as const).forEach((name, k) => {
    const wide = name === 'color' || name === 'soil' ? 4 : 3;
    const all = new Float32Array(points.length * n * n * wide);
    points.forEach((p, i) => all.set(p[k], i * n * n * wide));
    g.setAttribute(name, new THREE.BufferAttribute(all, wide));
  });
  const quilt = new Quilt(g, soil, pieces);
  quilt.mesh.receiveShadow = true;
  // After whatever stands on it, so what they cover is never painted.
  quilt.mesh.renderOrder = 5;
  quilt.mesh.name = 'ground';
  stow(quilt.mesh, ['normal', 'color', 'soil']);
  return quilt;
}

// --- Plants and scenery ---------------------------------------------------------------------------

const shapes = new Map<string, THREE.BufferGeometry>();
export function shapeOf(kind: Kind, far: boolean): THREE.BufferGeometry {
  const key = kind + far;
  let g = shapes.get(key);
  if (!g) {
    if (isPlant(kind)) g = plantShape(kind, far);
    else {
      g = far ? farOf(kind)!() : SCENERY[kind].near();
      if (!far && farOf(kind)) g = withShade(g, shapeOf(kind, true));
    }
    g.userData.keep = true;
    shapes.set(key, g);
  }
  return g;
}
drawnBy((kind) => shapeOf(kind, false));
const farOf = (kind: Kind) => FAR[kind] ?? SCENERY[kind].far;
const SMALL: Kind[] = ['fern', 'flower', 'reeds', 'stump', 'blades', 'thick'];

/** From here on the simpler shape does. */
const nearOf = (kind: Kind) => (PLAIN ? (SMALL.includes(kind) ? 0 : 9) : kind === 'blades' ? 8 : kind === 'fern' || kind === 'flower' ? 9 : SMALL.includes(kind) ? 13 : kind === 'jungle' || kind === 'giant' ? 17 : 21);
const wideOf = (kind: Kind) => (SCENERY[kind].big ? 16 : 7);
/** Plants that stand before the last picture make way: how far they have come, 0 to 1, and each of them. */
export interface Way { cleared: number; clears(x: number, z: number, kind: string, scale: number): number }
/** All of one kind. Only what is near and in front of the camera is drawn. */
class Crowd {
  readonly meshes: THREE.InstancedMesh[] = [];
  private matrices: Float32Array;
  private reach: number;
  /** Few of a kind, or small ones without a simpler shape, share a call, as fine as the nearest of them asks for. */
  private few: boolean;
  private nearest = 0;
  private close: number;
  /** Nearest first, as seen from `from`, so the card does not colour leaves that others then cover. */
  private order: Float64Array;
  private from = { x: 1e9, z: 0 };

  constructor(readonly kind: Kind, private list: Planted[]) {
    const m = new THREE.Object3D();
    this.matrices = new Float32Array(list.length * 16);
    this.order = new Float64Array(list.length);
    list.forEach((o, i) => {
      lay(kind, o, m, SCENERY[kind].big || SMALL.includes(kind) ? 0.05 : 0);
      // No two trees alike: some tall and slim, some low and wide, most a little crooked.
      if (kind === 'jungle' || kind === 'giant' || kind === 'tree' || kind === 'palm') {
        const luck = (n: number) => { const v = Math.sin(o.x * 12.99 + o.z * 78.23 + n) * 43758.5; return v - Math.floor(v); };
        const tall = 0.86 + 0.52 * luck(1) ** 1.6;
        m.scale.set(o.scale * (1.12 - 0.22 * (tall - 0.86) / 0.52), o.scale * tall, o.scale * (1.12 - 0.22 * (tall - 0.86) / 0.52));
        m.rotation.set((luck(2) - 0.5) * 0.2, o.turn, (luck(3) - 0.5) * 0.2);
        // One with boards on it stands as it was made, or they would hang beside the trunk.
        if ((o as Decor).climb) { m.scale.setScalar(o.scale); m.rotation.set(0, o.turn, 0); }
      }
      m.updateMatrix();
      m.matrix.toArray(this.matrices, i * 16);
    });
    this.reach = SCENERY[kind].big ? 110 : kind === 'blades' ? 34 : kind === 'thick' ? 38 : SMALL.includes(kind) ? 42 : 88;
    // Close by, further off, and what is only a shape in the mist. thrift.ts picks simpler triangles for each.
    this.few = !farOf(kind) && (list.length < 5 || SMALL.includes(kind) || kind === 'dead');
    const near = (this.close = nearOf(kind));
    for (const [level, away] of (this.few ? [0] : SMALL.includes(kind) ? [4, near] : farOf(kind) ? [4, near, 55] : [4, near]).entries()) {
      const far = level > 0 && !!farOf(kind);
      const tree = !level && ['tree', 'jungle', 'giant', 'palm', 'dead', 'perch'].includes(kind);
      const mesh = new THREE.InstancedMesh(shapeOf(kind, far), tree ? trees : SCENERY[kind].material ?? surface, list.length);
      mesh.name = kind + (level ? ` far${level}` : '');
      slim(mesh.geometry);
      mesh.onBeforeRender = () => draws(mesh.geometry, this.few ? this.nearest - wideOf(kind) : level || !SMALL.includes(kind) ? away : 0);
      mesh.onAfterRender = mesh.onAfterShadow = () => whole(mesh.geometry);
      mesh.onBeforeShadow = () => shades(mesh.geometry);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = !level && !['fern', 'flower', 'reeds', 'blades', 'thick'].includes(kind);
      mesh.receiveShadow = true;
      const { index, userData: { shade } } = mesh.geometry;
      if (shade) {
        mesh.onBeforeShadow = () => mesh.geometry.setDrawRange(shade[0], shade[1]);
        mesh.onAfterShadow = () => mesh.geometry.setDrawRange(0, index!.count - shade[1]);
      }
      mesh.userData.all = level ? new Float32Array() : this.matrices;
      this.meshes.push(mesh);
    }
  }

  update(x: number, z: number, dx: number, dz: number, pictures: Pictures, way?: Way): void {
    const counts = [0, 0, 0];
    const first = [110, 110, 110];
    this.nearest = 1e9;
    const painted = pictures.has(this.kind as DecorKind);
    const near = quality.now.reach * (PLAIN ? 0.75 : 1);
    const wide = wideOf(this.kind);
    const { list, matrices, meshes } = this;
    const reach = this.reach * near;
    const { order, from } = this;
    if (Math.hypot(x - from.x, z - from.z) > 2) {
      this.from = { x, z };
      // The distance in quarters of a metre, and after it which one it is.
      for (let i = 0; i < list.length; i++) order[i] = Math.floor(Math.hypot(list[i].x - x, list[i].z - z) * 4) * 65536 + i;
      order.sort();
    }
    // They are sorted from at most two metres away: from the first on that is further off than that and the reach together, nothing shows.
    const end = Math.ceil((reach + 2.1) * 4) * 65536;
    for (let n = 0; n < order.length; n++) {
      const key = order[n];
      if (key >= end) break;
      const i = key % 65536;
      const o = list[i];
      const ox = o.x - x;
      const oz = o.z - z;
      const square = ox * ox + oz * oz;
      if (square > reach * reach) continue;
      const d = Math.sqrt(square);
      // Things just behind still throw shadows into view.
      const ahead = ox * dx + oz * dz;
      if (d > 24 && ahead + wide < d * (PLAIN ? 0.33 : 0.42)) continue;
      const stays = way?.cleared ? 1 - way.clears(o.x, o.z, this.kind, o.scale) : 1;
      if (stays <= 0) continue;
      this.nearest = Math.min(this.nearest, d);
      const level = this.few ? 0 : d > 55 * near && meshes[2] ? 2 : d > this.close ? 1 : 0;
      if (painted && d > (PLAIN ? 33 : 55) * near) { pictures.add(this.kind as DecorKind, o.turn, matrices, i * 16); continue; }
      first[level] = Math.min(first[level], d);
      const { array } = meshes[level].instanceMatrix;
      const to = counts[level]++ * 16;
      for (let k = 0; k < 16; k++) array[to + k] = matrices[i * 16 + k];
      // Sinks away at the end of its reach instead of popping up.
      const left = (reach - d) / (reach * 0.2);
      if (left < 1 || stays < 1) for (let k = 0; k < 12; k++) array[to + k] *= Math.min(1, left) * stays;
    }
    this.meshes.forEach((m, level) => {
      m.count = counts[level];
      m.visible = m.count > 0;
      m.renderOrder = first[level] / 110 - 2;
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.addUpdateRange(0, m.count * 16);
      m.instanceMatrix.needsUpdate = true;
    });
  }

  /** Every frame, for upright plants with long leaves: those near the eye lie down (veil.ts). */
  bow(x: number, z: number): void {
    const { count, instanceMatrix } = this.meshes[0];
    const { array } = instanceMatrix;
    for (let i = 0; i < count * 16; i += 16) {
      const off = Math.hypot(array[i + 12] - x, array[i + 14] - z);
      if (off > 4.5) continue;
      // As wide as it was made, so its first height is known.
      const tall = Math.fround(Math.hypot(array[i], array[i + 2]) * bowed(off));
      if (Math.abs(array[i + 5] - tall) < 1e-4) continue;
      array[i + 5] = tall;
      instanceMatrix.addUpdateRange(i, 16);
      instanceMatrix.needsUpdate = true;
    }
  }
}

/** Where grass gathers: separate clumps, more of them in some parts than others. */
const lush = (x: number, z: number) => 0.62 * noise(x / 2.3 + 50, z / 2.3) + 0.38 * noise(x / 9, z / 9 + 20);

const UP = new THREE.Vector3(0, 1, 0);
const slope = new THREE.Vector3();
const turn = new THREE.Quaternion();
const place = new THREE.Matrix4();
const wide = new THREE.Vector3();
/** Grass, stones and lilies are the same on every island, so each shape is made once and stays on the card. */
const made = new Map<string, THREE.BufferGeometry>();
const once = (name: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry => {
  let g = made.get(name);
  if (!g) made.set(name, (g = make()));
  g.userData.keep = true;
  return g;
};
interface Tuft { x: number; y: number; z: number; q: THREE.Quaternion; size: number; pebbly: boolean; luck: number }

/** Lily pads in loose groups on the still water of the swamp. */
function lilies(): THREE.InstancedMesh | undefined {
  const at: THREE.Matrix4[] = [];
  const m = new THREE.Object3D();
  for (const p of PLACES) if (p.name === 'Swamp') for (let j = -36; j <= 36; j++) for (let i = -36; i <= 36; i++) {
    const a = Math.sin((p.x + i) * 127.1 + (p.z + j) * 311.7) * 43758.5453;
    const f = a - Math.floor(a);
    const [x, z] = [p.x + i + f - 0.5, p.z + j + ((f * 17) % 1) - 0.5];
    const h = landHeight(x, z);
    if (h > -0.1 || h < -0.9 || Math.hypot(x - p.x, z - p.z) < 8 || isBlocked(x, z) || noise(x / 4 + 11, z / 4) + f * 0.25 < 0.62) continue;
    m.position.set(x, 0.02, z);
    m.rotation.y = f * 40;
    m.scale.setScalar(0.8 + 0.6 * f);
    m.updateMatrix();
    at.push(m.matrix.clone());
  }
  if (!at.length) return;
  const mesh = new THREE.InstancedMesh(once('lily', lily), surface, at.length);
  at.forEach((x, i) => mesh.setMatrixAt(i, x));
  mesh.receiveShadow = true;
  mesh.name = 'lily';
  return mesh;
}

interface Round { x: number; z: number; r: number }
/** Which of these circles may cover a point, without asking all of them. */
function byPlace(list: Round[]): (x: number, z: number) => Round[] {
  const cells = new Map<string, Round[]>();
  const at = (v: number) => Math.floor(v / 4);
  for (const o of list) for (let i = at(o.x - o.r); i <= at(o.x + o.r); i++) for (let j = at(o.z - o.r); j <= at(o.z + o.r); j++) {
    const key = `${i} ${j}`;
    cells.set(key, [...(cells.get(key) ?? []), o]);
  }
  return (x, z) => cells.get(`${at(x)} ${at(z)}`) ?? [];
}

/** Grass, and small stones beside the paths, always around you. Where each tuft stands depends only on the place. */
class Grass {
  readonly mesh: THREE.InstancedMesh;
  /** Thinner clumps, further off. */
  readonly thin: THREE.InstancedMesh;
  readonly stones: THREE.InstancedMesh;
  private at = { x: 1e9, z: 0, cx: 0, cz: 0, dx: 0, dz: 0, share: 1 };
  private far = PLAIN ? 11 : 21;
  private gap = PLAIN ? 1.1 : 0.72;

  constructor() {
    const g = once('tuft', () => tuft(PLAIN ? 9 : 14, PLAIN ? 3 : 5));
    this.stones = new THREE.InstancedMesh(once('pebbles', pebbles), surface, 400);
    this.stones.frustumCulled = false;
    this.stones.receiveShadow = true;
    this.mesh = new THREE.InstancedMesh(g, surface, Math.ceil((this.far * 2) / this.gap + 2) ** 2);
    const h = once('thin', () => tuft(5, 2));
    this.thin = new THREE.InstancedMesh(h, surface, this.mesh.instanceMatrix.count);
    this.mesh.name = this.thin.name = 'grass';
    // After the plants close by and before the ground.
    this.mesh.renderOrder = -1.9;
    this.thin.renderOrder = -1.85;
    for (const mesh of [this.mesh, this.thin]) {
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
    }
  }

  /** What stands in each square that was near once. Working it out takes long, so it happens a few squares at a time. */
  private known = new Map<number, Tuft | null>();
  /** Some squares are still to do. */
  private more = false;
  private wet = byPlace([...STREAMS.flat().map((p) => ({ x: p.x, z: p.z, r: p.w / 2 + 0.6 })), ...FALLS.map((p) => ({ x: p.x, z: p.z, r: 4 })),
    // Nor grass out of a trunk.
    ...DECOR.filter((o) => o.kind === 'jungle' || o.kind === 'tree').map((o) => ({ x: o.x, z: o.z, r: (o.kind === 'jungle' ? 1.5 : 0.75) * o.scale }))]);

  private grow(i: number, j: number): Tuft | null {
    const a = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    const f = a - Math.floor(a);
    const px = (i + f - 0.5) * this.gap;
    const pz = (j + ((f * 17) % 1) - 0.5) * this.gap;
    const paved = pavedAt(px, pz);
    const y = landHeight(px, pz);
    const pebbly = paved > 0.2 && paved < 0.75 && (f * 31) % 1 < 0.22;
    if (y < 1.7 || (!pebbly && (paved > 0.5 || lush(px, pz) + f * 0.16 + (paved > 0.03 ? 0.24 : 0) < (PLACES.some((p) => Math.hypot(p.x - px, p.z - pz) < p.flat + 6) ? 0.53 : 0.58) || this.wet(px, pz).some((w) => Math.hypot(w.x - px, w.z - pz) < w.r)))) return null;
    if (isBlocked(px, pz) || PLACES.some((p) => Math.hypot(p.x - px, p.z - pz) < p.flat * 0.86 && p !== CAMP) || clearing(px, pz) < 0.98) return null;
    // Not up through the floor of a hut.
    if (floorAt(px, pz, y, 0.35).y > y + 0.02) return null;
    // Leans with the ground, so no blade floats on a slope.
    const [gx, gz] = [landHeight(px + 0.4, pz) - y, landHeight(px, pz + 0.4) - y];
    if (Math.hypot(gx, gz) > 0.42) return null;
    const q = new THREE.Quaternion().setFromUnitVectors(UP, slope.set(-gx, 0.4, -gz).normalize()).multiply(turn.setFromAxisAngle(UP, f * 40));
    // Low by roads and round camps, so nobody's feet are hidden there.
    const low = PLACES.some((p) => Math.hypot(p.x - px, p.z - pz) < p.flat + 9) || paved > 0.01 ? 0.62 : 1;
    return { x: px, y, z: pz, q, size: low * (0.62 + f * 0.62 + 0.75 * smooth(noise(px / 9 + 30, pz / 9) * 2.2 - 0.7)), pebbly, luck: (f * 53) % 1 };
  }

  /** Round (x, z), but only what a camera at (cx, cz) that looks towards (dx, dz) can see. */
  update(x: number, z: number, cx: number, cz: number, dx: number, dz: number): void {
    const share = quality.now.grass;
    const { at } = this;
    if (!this.more && Math.hypot(x - at.x, z - at.z) < 1.5 && Math.hypot(cx - at.cx, cz - at.cz) < 1.5 && dx * at.dx + dz * at.dz > 0.985 && at.share === share) return;
    this.at = { x, z, cx, cz, dx, dz, share };
    const counts = [0, 0, 0];
    const meshes = [this.mesh, this.thin, this.stones];
    const [ci, cj] = [Math.round(x / this.gap), Math.round(z / this.gap)];
    const r = Math.floor(this.far / this.gap);
    // Somewhere new, as when you come back to life: from your feet outwards, over a few frames. Behind the loading picture at once.
    const until = this.known.size ? performance.now() + 5 : Infinity;
    this.more = false;
    for (let k = 0; k <= r && !this.more; k++) {
      this.more = performance.now() > until;
      for (let j = -k; j <= k && !this.more; j++) for (let i = -k; i <= k; i += Math.abs(j) === k || !k ? 1 : 2 * k) {
        const key = (cj + j + 4096) * 8192 + ci + i + 4096;
        if (!this.known.has(key)) this.known.set(key, this.grow(ci + i, cj + j));
      }
    }
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      const key = (j + 4096) * 8192 + i + 4096;
      const o = this.known.get(key);
      if (!o || o.luck > share) continue;
      const d = Math.hypot(o.x - x, o.z - z);
      if (d > this.far) continue;
      const [ax, az] = [o.x - cx, o.z - cz];
      if (ax * dx + az * dz + 3 < Math.hypot(ax, az) * 0.3) continue;
      const which = o.pebbly ? 2 : d > (PLAIN ? 5 : 7.5) ? 1 : 0;
      const { instanceMatrix } = meshes[which];
      if (counts[which] >= instanceMatrix.count) continue;
      // Shrinks away at the edge instead of popping up.
      const s = o.size * clamp((this.far - d) / 5, 0, 1);
      place.compose(slope.set(o.x, o.y, o.z), o.q, wide.setScalar(s)).toArray(instanceMatrix.array, counts[which]++ * 16);
    }
    meshes.forEach((m, i) => {
      m.count = counts[i];
      m.visible = m.count > 0;
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.addUpdateRange(0, m.count * 16);
      m.instanceMatrix.needsUpdate = true;
    });
  }

  reset(): void {
    this.at.x = 1e9;
  }
}

/** Everything that belongs to one island. */
export class Land {
  readonly root = new THREE.Group();
  private crowds: Crowd[] = [];
  /** Metres the camera goes before it is worked out anew which plants are drawn, and how finely. */
  stride = 0.8;
  /** What grows here and is only drawn. */
  green: readonly Planted[] = [];
  private grass = new Grass();
  private soil?: Quilt;
  private pictures = new Pictures();
  private seen = { x: 1e9, z: 0, a: 9, v: 0, cleared: 0 };
  private lava?: THREE.Mesh;
  /** The colours of all halos: first the lamps, then a place for every stand. */
  halos = new THREE.Float32BufferAttribute([], 4);
  private fires?: Fires;

  /** Builds the island a piece at a time. Whoever runs it decides when to let the page breathe. */
  *raise(): Generator<void | Promise<void>, void> {
    this.root.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose();
      else if (o instanceof THREE.Mesh || o instanceof THREE.Points) o.geometry.dispose();
    });
    this.root.clear();
    this.grass = new Grass();
    this.soil = undefined;
    this.crowds = [];
    this.soil = yield* ground();
    const pads = lilies();
    if (pads) this.root.add(pads);
    this.root.add(this.pictures.mesh, this.soil.mesh, this.grass.mesh, this.grass.thin, this.grass.stones);
    this.root.add(...(yield* buildPlaces()));

    const kinds = new Map<Kind, Planted[]>();
    // Weak machines keep what closes the view, not what lies at your feet, and one kind of big tree.
    const green = (yield* dress()).filter((o, i) => !PLAIN || (o.kind === 'blades' && i % 3 === 0));
    this.green = green;
    for (const o of [...DECOR, ...green]) {
      // Two shapes of big tree, side by side. Which is which depends only on where it stands.
      const kind = !PLAIN && o.kind === 'jungle' && Math.abs(Math.sin(o.x * 5.3 + o.z * 3.1)) < 0.6 ? 'giant' : o.kind;
      const list = kinds.get(kind);
      if (list) list.push(o);
      else kinds.set(kind, [o]);
    }
    const crowds: Crowd[] = [];
    const furniture = new Houses(110);
    for (const [kind, list] of kinds) {
      yield isPlant(kind) ? crafted(kind) : undefined;
      if (farOf(kind)) shapeOf(kind, true);
      yield;
      // Tents, signs, graves and so on: few of each, so all of them share one call.
      const g = shapeOf(kind, false);
      if (SCENERY[kind].material === clayed && list.length * g.attributes.position.count < 60000) furniture.spread(g, list as Decor[], SCENERY[kind].big ? 0.05 : 0);
      else crowds.push(new Crowd(kind, list));
    }
    yield* carving();
    const things = furniture.build(clayed, shadowy);
    things.name = 'furniture';
    this.root.add(things);
    yield;
    this.crowds = crowds;
    for (const c of this.crowds) this.root.add(...c.meshes);

    // The lamps, and after them the prizes, which stands.ts lights. All in one drawing.
    const lights = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([...LAMPS.flatMap((l) => [l.x, l.y, l.z]), ...STANDS.flatMap((s) => [s.x, s.y + 0.22, s.z])], 3));
    const amber = new THREE.Color('#ffa04a');
    this.halos = new THREE.Float32BufferAttribute([...LAMPS.flatMap(() => [amber.r, amber.g, amber.b, 0.55]), ...STANDS.flatMap(() => [0, 0, 0, 0])], 4);
    lights.setAttribute('color', this.halos).setAttribute('halo', new THREE.Float32BufferAttribute([...LAMPS.flatMap(() => [3.4, 1.2]), ...STANDS.flatMap(() => [2.6, 0.6])], 2));
    const halo = new THREE.Points(lights, uncut(new THREE.PointsMaterial({ map: GLOW_MAP, vertexColors: true, size: 1, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), 'each'));
    halo.frustumCulled = false;
    // After the sea, or the water would paint over the lower half of a halo in front of it.
    halo.renderOrder = 4;
    this.root.add(halo);
    this.fires = new Fires(DECOR.flatMap((o) => (o.kind === 'torch' ? [{ x: o.x, y: o.y + 1.72 * o.scale, z: o.z, size: 0.55 }] : o.kind === 'bonfire' ? [{ x: o.x, y: o.y + 0.05, z: o.z, size: 1.05 * o.scale }] : [])));
    this.root.add(this.fires.mesh);
    this.lava = undefined;
    if (LAVA) {
      this.lava = new THREE.Mesh(new THREE.CircleGeometry(4.7, 26).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
        uniforms: { time: { value: 0 } },
        vertexShader: 'varying vec2 p; void main() { p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec2 p; uniform float time;
          void main() {
            float a = sin(p.x * 2.1 + time * 0.5) + sin(p.y * 2.7 - time * 0.4 + sin(p.x * 1.7 + time * 0.3)) + sin((p.x + p.y) * 3.1 + time * 0.2);
            float hot = smoothstep(-0.9, 1.1, a);
            // A dark crust along the shore, torn by the same waves.
            hot *= smoothstep(4.25, 3.35, length(p) + a * 0.12);
            gl_FragColor = vec4(mix(vec3(0.16, 0.02, 0.01), vec3(1.0, 0.38, 0.05), hot) * (0.6 + hot) * smoothstep(4.5, 3.6, length(p) + a * 0.1), 1.0);
          }`,
      }));
      // The floor of the crater rises through it at its rim: any higher, and its edge would hang in the air.
      this.lava.position.set(LAVA.x, LAVA.y - 0.29, LAVA.z);
      this.root.add(this.lava);
    }
    this.seen.x = 1e9;
  }

  update(camera: THREE.Camera, focus: { x: number; z: number }, time: number, finale?: Way): void {
    this.arrange(camera, focus, time, finale);
    this.crowds.find((c) => c.kind === 'thick')?.bow(camera.position.x, camera.position.z);
  }
  private arrange(camera: THREE.Camera, focus: { x: number; z: number }, time: number, finale?: Way): void {
    if (this.fires) this.fires.mesh.material.uniforms.time.value = time;
    if (this.lava) (this.lava.material as THREE.ShaderMaterial).uniforms.time.value = time;
    WIND.value = time;
    SEEN.value.set(focus.x, focus.z);
    HEARTH.value.set(CAMP.x, landHeight(CAMP.x, CAMP.z) + 1.1, CAMP.z, 1 + 0.12 * Math.sin(WIND.value * 9.1) + 0.1 * Math.sin(WIND.value * 5.3 + 1));
    const way = camera.getWorldDirection(new THREE.Vector3());
    const l = Math.hypot(way.x, way.z) || 1;
    const a = Math.atan2(way.x, way.z);
    const { x, z } = camera.position;
    this.grass.update(focus.x, focus.z, x, z, way.x / l, way.z / l);
    const fine = quality.now.reach;
    this.soil?.update(camera, ({ box }) => {
      const d = Math.max(Math.abs((box.min.x + box.max.x) / 2 - x), Math.abs((box.min.z + box.max.z) / 2 - z));
      return d < 16 + 32 * fine ? 0 : d < 90 * fine ? 1 : 2;
    });
    if (Math.hypot(x - this.seen.x, z - this.seen.z) < this.stride && Math.abs(a - this.seen.a) < (PLAIN ? 0.1 : 0.05) && this.seen.v === quality.version && this.seen.cleared === (finale?.cleared ?? 0)) return;
    this.seen = { x, z, a, v: quality.version, cleared: finale?.cleared ?? 0 };
    this.pictures.begin();
    for (const c of this.crowds) c.update(x, z, way.x / l, way.z / l, this.pictures, finale);
    this.pictures.done();
  }

  /** Those of the trees the menu has made already, so that a match finds the paints ready. */
  early(renderer: THREE.WebGLRenderer): Promise<void> {
    const made = [...shapes.keys()].filter((key) => key.endsWith('false')).map((key) => key.slice(0, -5) as DecorKind);
    return this.pictures.paint(renderer, made, (kind) => shapeOf(kind, false), (kind) => SCENERY[kind].material ?? surface);
  }
  /** The card has lost its memory. */
  forget(): void {
    this.pictures.forget();
    this.seen.x = 1e9;
  }
  /** Makes the pictures that stand for far trees and rocks, of each kind once. */
  async paint(renderer: THREE.WebGLRenderer): Promise<void> {
    await this.pictures.paint(renderer, new Set([...DECOR.map((o) => o.kind), ...(PLAIN ? [] : ['giant' as DecorKind])]), (kind) => shapeOf(kind, false), (kind) => SCENERY[kind].material ?? surface);
    this.seen.x = 1e9;
  }
}
