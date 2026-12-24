/**
 * Leaves out what nobody would see: detail smaller than the pixels it would land on, and things the mist has swallowed.
 * quality.ts says how thrifty to be. The simpler shapes are lists of triangles over the same points, kept behind the
 * full list, so they cost next to no memory. thin.worker.ts makes them.
 */
import * as THREE from 'three';
import { follows } from './follows';
import type { Done, Task } from './thin.worker';
import { LEVEL, PHONE, quality } from './quality';

/** A stretch of a shape's list of triangles, and how far it may stray from the full one, in metres. */
export interface Cut { from: number; count: number; error: number }
/** What to draw from near to far, and what to cast shadows with. */
export interface Cuts { full: Cut; seen: Cut[]; shade?: Cut }

/** How far off a shape may be, seen from a metre away: a bit over a pixel on a small laptop. */
const MISS = 0.0018;
const ERRORS = [0.0025, 0.006, 0.012, 0.025, 0.06, 0.15];
/** The moon's shadow has pixels of about this size, in metres. */
const SHADE = 0.022;

let worker: Worker | undefined;
let count = 0;
const waiting = new Map<number, (lists: Uint32Array[]) => void>();
/** Not kept on the shape itself, because a copy of a shape has its own triangles. */
const known = new WeakMap<THREE.BufferGeometry, Cuts>();

/**
 * Asks for simpler versions of a shape. Until they are there, the full one is drawn. `far` is the start of the list
 * that counts from further off, and `cast` the start that throws shadows, where a shape says so itself. `done` gets them.
 */
export function slim(g: THREE.BufferGeometry, { far, cast, done }: { far?: number; cast?: number; done?: (cuts: Cuts, index: Uint32Array | Uint16Array) => void } = {}): void {
  if (known.has(g) || typeof Worker === 'undefined' || !g.attributes.position) return;
  const { position: p, normal: n, color: c, skinIndex, skinWeight } = g.attributes;
  const wide = skinIndex ? 10 : 7;
  const index = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: p.count }, (_, i) => i);
  const from = g.drawRange.start;
  const all = Math.min(g.drawRange.count, index.length - from);
  const cuts: Cuts = { full: { from, count: all, error: 0 }, seen: [] };
  known.set(g, cuts);
  if (all < 600) return;
  // Plain lists go to the worker as they are, which costs the page nothing. Packed and shared ones are read out here.
  const plain = (a?: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, size?: number) => a instanceof THREE.BufferAttribute && !a.normalized && (!size || a.itemSize === size);
  const lists = plain(p, 3) && plain(n, 3) && plain(c, 4) && (!skinIndex || (plain(skinIndex) && plain(skinWeight)))
    ? { normal: new Float32Array(n.array), color: new Float32Array(c.array), ...(skinIndex && { bones: new Uint16Array(skinIndex.array), pull: new Float32Array(skinWeight.array) }) } : undefined;
  const extra = new Float32Array(lists ? 0 : p.count * wide);
  if (!lists) for (let i = 0; i < p.count; i++) {
    const at = i * wide;
    if (n) {
      extra[at] = n.getX(i);
      extra[at + 1] = n.getY(i);
      extra[at + 2] = n.getZ(i);
    }
    if (c) {
      extra[at + 3] = c.getX(i);
      extra[at + 4] = c.getY(i);
      extra[at + 5] = c.getZ(i);
      if (c.itemSize > 3) extra[at + 6] = c.getW(i);
    }
    if (skinIndex) follows(extra, i * wide + 7, skinIndex.array, skinWeight.array, i);
  }
  const jobs: Cut[] = ERRORS.map((error) => ({ from, count: error > 0.02 ? far ?? all : all, error }));
  jobs.push({ from, count: cast ?? all, error: SHADE });
  const position = p instanceof THREE.BufferAttribute && p.itemSize === 3 ? new Float32Array(p.array) : Float32Array.from({ length: p.count * 3 }, (_, i) => p.getComponent(Math.floor(i / 3), i % 3));
  const { length } = index;
  waiting.set(++count, (lists) => {
    const shade = lists.pop()!;
    // A step that saves next to nothing is not worth having.
    const worth = lists.map((l, i) => l.length < (i ? lists[i - 1].length : all) * 0.92);
    const total = lists.reduce((sum, l, i) => sum + (worth[i] ? l.length : 0), length + shade.length);
    const next = p.count > 65535 ? new Uint32Array(total) : new Uint16Array(total);
    // As it is now: the worker has the copy.
    if (g.index) next.set((g.index.array as Uint32Array).subarray(0, length));
    else for (let i = 0; i < length; i++) next[i] = i;
    let at = length;
    const put = (l: Uint32Array, error: number): Cut => {
      next.set(l, at);
      at += l.length;
      return { from: at - l.length, count: l.length, error };
    };
    // Takes the old list off the card. The rest goes back up with the next frame that needs it.
    g.dispose();
    g.setIndex(new THREE.BufferAttribute(next, 1));
    g.setDrawRange(from, all);
    cuts.seen = lists.flatMap((l, i) => (worth[i] ? put(l, jobs[i].error) : []));
    cuts.shade = put(shade, SHADE);
    done?.(cuts, next);
  });
  if (!worker) {
    worker = new Worker(new URL('./thin.worker.ts', import.meta.url), { type: 'module', name: 'thin' });
    worker.onmessage = ({ data: { id, lists } }: MessageEvent<Done>) => {
      waiting.get(id)?.(lists);
      waiting.delete(id);
    };
  }
  const task: Task = { id: count, position, extra, wide, index, cuts: jobs, lists };
  worker.postMessage(task, [position.buffer, extra.buffer, index.buffer as ArrayBuffer, ...Object.values(lists ?? {}).map((l) => l.buffer)]);
}

/** How far a shape may stray, `away` metres off, before anybody could see it. */
export const fits = (away: number, size = 1) => (Math.max(away, 0) * MISS) / size / quality.now.reach;
/** Draws the version that fits how far away the shape is. `size` is how much bigger than made it stands there. */
export function draws(g: THREE.BufferGeometry, away: number, size = 1): void {
  const cuts = known.get(g);
  if (!cuts) return;
  const miss = fits(away, size);
  let best = cuts.full;
  for (const cut of cuts.seen) if (cut.error <= miss) best = cut;
  g.setDrawRange(best.from, best.count);
}
/** The triangles of the shape as it was made, whatever is being drawn of it now. */
export function finest(g: THREE.BufferGeometry): { from: number; count: number } {
  const from = g.drawRange.start;
  return known.get(g)?.full ?? { from, count: Math.min(g.drawRange.count, g.index!.count - from) };
}
export function whole(g: THREE.BufferGeometry): void {
  const cuts = known.get(g);
  if (cuts) g.setDrawRange(cuts.full.from, cuts.full.count);
}
export function shades(g: THREE.BufferGeometry): void {
  const cuts = known.get(g);
  if (cuts?.shade) g.setDrawRange(cuts.shade.from, cuts.shade.count);
}

/** How much nearer things look through this lens than through the game's own. */
export const zoomed = (camera: THREE.Camera) => Math.max(1, camera.projectionMatrix.elements[5] / 1.74);

const eye = new THREE.Vector3();
const spot = new THREE.Vector3();
const ball = new THREE.Sphere();
/** From now on this mesh draws itself as simply as its distance allows. Its shape may still be on its way. `core`: how much of the room it may take it really fills. */
export function thrifty(mesh: THREE.Mesh, core = 1): void {
  mesh.onBeforeRender = (_r, _s, camera) => {
    const g = mesh.geometry;
    // Your own body only throws a shadow.
    if ((mesh.material as THREE.Material).colorWrite === false) return g.setDrawRange(0, 0);
    if (!g.boundingSphere) g.computeBoundingSphere();
    const room = (mesh as Partial<THREE.SkinnedMesh>).boundingSphere ?? g.boundingSphere!;
    if (!(room.radius > 0)) return;
    ball.copy(room).applyMatrix4(mesh.matrixWorld);
    draws(g, (eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(ball.center) - ball.radius * core) / zoomed(camera), ball.radius / room.radius);
  };
  mesh.onBeforeShadow = () => shades(mesh.geometry);
  mesh.onAfterRender = mesh.onAfterShadow = () => {
    whole(mesh.geometry);
    if (mesh.geometry.drawRange.count === 0) mesh.geometry.setDrawRange(0, Infinity);
  };
}

/** Things that can be hidden whole. Asked for each frame, so it only touches what changes. */
export function hide(o: THREE.Object3D, gone: boolean): void {
  if ((o.userData.gone ?? false) === gone) return;
  o.userData.gone = gone;
  o.traverse((c) => (gone ? c.layers.disable(0) : c.layers.enable(0)));
}
/** Leaves out loose things and people the mist hides anyway. `far`: metres at the best quality. */
export function mistHides(list: readonly THREE.Object3D[], camera: THREE.Camera, far: number): void {
  const limit = far * quality.now.reach;
  eye.setFromMatrixPosition(camera.matrixWorld);
  for (const o of list) {
    if (o instanceof THREE.Sprite) continue;
    const away = Math.hypot(o.position.x - eye.x, o.position.z - eye.z);
    hide(o, away > limit && spot.copy(o.position).sub(eye).lengthSq() > limit * limit);
    // Nobody can make out the shadow of something so small in the mist.
    const dark = away < 45 * quality.now.reach;
    if ((o.userData.dark ?? true) === dark) continue;
    o.userData.dark = dark;
    o.traverse((c) => {
      if (dark ? c.userData.casts : c.castShadow) [c.castShadow, c.userData.casts] = [dark, !dark];
    });
  }
}

/** Skinned bodies know how much room they take, so they are skipped when nobody looks their way. */
export function roomFor(mesh: THREE.SkinnedMesh, middle: number, radius: number): void {
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, middle, 0), radius);
  mesh.frustumCulled = true;
}

/** Random numbers in a block, for soft noise that costs one look into a picture instead of eight sums. Medium and low use it. */
export const GRAINS = { grains: { value: null as THREE.Data3DTexture | null } };
export const CHEAP = PHONE || LEVEL !== 'high';
if (CHEAP) {
  const n = 32;
  let seed = 7;
  const map = new THREE.Data3DTexture(Uint8Array.from({ length: n ** 3 }, () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 24), n, n, n);
  map.format = THREE.RedFormat;
  map.wrapS = map.wrapT = map.wrapR = THREE.RepeatWrapping;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.unpackAlignment = 1;
  map.needsUpdate = true;
  GRAINS.grains.value = map;
}
