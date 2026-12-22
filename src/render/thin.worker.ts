/** Makes simpler versions of shapes for thrift.ts, off to the side, so the page never waits. */
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';

export interface Task {
  id: number;
  position: Float32Array;
  /** For each point its way out (3), its colour with what it is made of (4), and for bodies the bones it follows (3, see follows.ts). */
  extra: Float32Array;
  wide: 7 | 10;
  index: Uint32Array;
  /** Which part of the triangles, and how far the result may stray from it, in metres. */
  cuts: { from: number; count: number; error: number }[];
}
export interface Done { id: number; lists: Uint32Array[] }

type Flags = Parameters<typeof MeshoptSimplifier.simplifyWithAttributes>[9];
/** How far a point would be off if it followed the wrong bone, in metres. */
const BEND = 0.12;

export function thin({ id, position, extra, wide, index, cuts }: Task): Done {
  const lists: Uint32Array[] = [];
  cuts.forEach(({ from, count, error }, i) => {
    // Each version starts from the one before it, where they come from the same triangles.
    const last = i && cuts[i - 1].from === from && cuts[i - 1].count === count ? lists[i - 1] : index.slice(from, from + count);
    const [n, c] = [error * 0.8, error * 2.5];
    const weights = [n, n, n, c, c, c, 0.05, BEND, BEND, BEND].slice(0, wide);
    const flags = (error > 0.006 ? ['ErrorAbsolute', 'Sparse', 'Prune', 'Permissive'] : ['ErrorAbsolute', 'Sparse']) as Flags;
    lists.push(MeshoptSimplifier.simplifyWithAttributes(last, position, 3, extra, wide, weights, null, 0, error, flags)[0]);
  });
  return { id, lists };
}

if (typeof self !== 'undefined' && 'postMessage' in self) self.onmessage = async ({ data }: MessageEvent<Task>) => {
  await MeshoptSimplifier.ready;
  const done = thin(data);
  (self as unknown as Worker).postMessage(done, done.lists.map((l) => l.buffer as ArrayBuffer));
};
