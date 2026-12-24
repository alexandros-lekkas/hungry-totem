/**
 * Feels straight up or down for the surface of meshes. The same answer as THREE.Raycaster, but it sorts
 * the triangles of a mesh into squares once and then looks only at the few over that spot.
 */
import * as THREE from 'three';

/** Squares along the longer side. */
const MOST = 64;
/** After so many triangles the page may draw. */
const STEP = 12000;

interface Squares {
  x: number;
  z: number;
  /** Squares per metre. */
  k: number;
  wide: number;
  deep: number;
  /** Where each square's triangles start in `list`. */
  start: Uint32Array;
  list: Uint32Array;
}

function* sorting({ index, attributes: { position }, drawRange }: THREE.BufferGeometry, { min, max }: THREE.Box3): Generator<void, Squares> {
  const from = Math.max(0, drawRange.start);
  const to = Math.min((index ?? position).count, drawRange.start + drawRange.count);
  const n = Math.max(0, Math.floor((to - from) / 3));
  const corners = index?.array;
  const { array, itemSize } = position;
  // The ground and all the houses are one mesh each, as wide as the island.
  const k = (n > 40000 ? 240 : MOST) / (Math.max(max.x - min.x, max.z - min.z) + 0.01);
  const wide = Math.floor((max.x - min.x) * k) + 1;
  const deep = Math.floor((max.z - min.z) * k) + 1;
  // First and last column and row of each triangle, looked up a hair wider than it is.
  const spans = new Uint8Array(n * 4);
  const start = new Uint32Array(wide * deep + 1);
  const hair = 1e-3;
  for (let t = 0; t < n; t++) {
    if (t % STEP === STEP - 1) yield;
    const at = from + t * 3;
    const a = (corners ? corners[at] : at) * itemSize;
    const b = (corners ? corners[at + 1] : at + 1) * itemSize;
    const c = (corners ? corners[at + 2] : at + 2) * itemSize;
    const ax = array[a], bx = array[b], cx = array[c], az = array[a + 2], bz = array[b + 2], cz = array[c + 2];
    const i0 = (spans[t * 4] = Math.max(0, (Math.min(ax, bx, cx) - hair - min.x) * k));
    const i1 = (spans[t * 4 + 1] = Math.min(wide - 1, (Math.max(ax, bx, cx) + hair - min.x) * k));
    const j0 = (spans[t * 4 + 2] = Math.max(0, (Math.min(az, bz, cz) - hair - min.z) * k));
    const j1 = (spans[t * 4 + 3] = Math.min(deep - 1, (Math.max(az, bz, cz) + hair - min.z) * k));
    for (let j = Math.floor(j0); j <= j1; j++) for (let i = Math.floor(i0); i <= i1; i++) start[j * wide + i]++;
  }
  yield;
  // Filled from the back, so each square lists its triangles in order.
  for (let i = 1; i < start.length; i++) start[i] += start[i - 1];
  const list = new Uint32Array(start[start.length - 1]);
  for (let t = n - 1; t >= 0; t--) {
    if (t % STEP === STEP - 1) yield;
    for (let j = spans[t * 4 + 2]; j <= spans[t * 4 + 3]; j++) {
      for (let i = spans[t * 4]; i <= spans[t * 4 + 1]; i++) list[--start[j * wide + i]] = from + t * 3;
    }
  }
  return { x: min.x, z: min.z, k, wide, deep, start, list };
}

function atOnce<T>(steps: Generator<void, T>): T {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}

const [A, B, C, AT] = Array.from({ length: 4 }, () => new THREE.Vector3());
const RAY = new THREE.Ray();
const BACK = new THREE.Matrix4();

/** Make one, ask it many things, let it go. The meshes may not change meanwhile, and stand upright. */
export class Probe {
  private known = new Map<THREE.BufferGeometry, Squares>();

  /** Sorts the large meshes ahead, in steps, so that no single question has to wait for it. */
  *learn(meshes: readonly THREE.Mesh[]): Generator<void, void> {
    for (const { geometry: g } of meshes) {
      if (this.known.has(g) || Math.min((g.index ?? g.attributes.position).count, g.drawRange.count) < STEP * 3) continue;
      if (!g.boundingBox) g.computeBoundingBox();
      yield;
      this.known.set(g, yield* sorting(g, g.boundingBox!));
      yield;
    }
  }

  /** The first thing met going straight up or down from a point. */
  hit(meshes: readonly THREE.Mesh[], from: THREE.Vector3, up = false): THREE.Vector3 | undefined {
    let best: THREE.Vector3 | undefined;
    let least = Infinity;
    for (const mesh of meshes) {
      const { geometry: g, matrixWorld } = mesh;
      if (!g.boundingBox) g.computeBoundingBox();
      const box = g.boundingBox!;
      RAY.origin.copy(from);
      RAY.direction.set(0, up ? 1 : -1, 0);
      RAY.applyMatrix4(BACK.copy(matrixWorld).invert());
      const { x, z } = RAY.origin;
      if (x < box.min.x || x > box.max.x || z < box.min.z || z > box.max.z) continue;
      let s = this.known.get(g);
      if (!s) this.known.set(g, (s = atOnce(sorting(g, box))));
      const i = Math.floor((x - s.x) * s.k);
      const j = Math.floor((z - s.z) * s.k);
      const { index, attributes: { position } } = g;
      const { side } = mesh.material as THREE.Material;
      for (let n = s.start[j * s.wide + i], end = s.start[j * s.wide + i + 1]; n < end; n++) {
        const t = s.list[n];
        A.fromBufferAttribute(position, index ? index.getX(t) : t);
        B.fromBufferAttribute(position, index ? index.getX(t + 1) : t + 1);
        C.fromBufferAttribute(position, index ? index.getX(t + 2) : t + 2);
        if (!(side === THREE.BackSide ? RAY.intersectTriangle(C, B, A, true, AT) : RAY.intersectTriangle(A, B, C, side === THREE.FrontSide, AT))) continue;
        const d = from.distanceTo(AT.applyMatrix4(matrixWorld));
        if (d >= least) continue;
        least = d;
        best = (best ?? new THREE.Vector3()).copy(AT);
      }
    }
    return best;
  }
}
