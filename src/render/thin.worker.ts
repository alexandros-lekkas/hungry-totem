/** Makes simpler versions of shapes for thrift.ts, off to the side, so the page never waits. */
import { follows } from './follows';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';

export interface Task {
  id: number;
  position: Float32Array;
  /** For each point its way out (3), its colour with what it is made of (4), and for bodies the bones it follows (3, see follows.ts). */
  extra: Float32Array;
  wide: 7 | 10;
  index: Uint32Array;
  /** What `extra` is made of, when the page left that to here. */
  lists?: { normal: Float32Array; color: Float32Array; bones?: Uint16Array; pull?: Float32Array };
  /** Which part of the triangles, and how far the result may stray from it, in metres. */
  cuts: { from: number; count: number; error: number }[];
}
export interface Done { id: number; lists: Uint32Array[] }

type Flags = Parameters<typeof MeshoptSimplifier.simplifyWithAttributes>[9];
/** How far a point would be off if it followed the wrong bone, in metres. */
const BEND = 0.12;
/** Sunglasses and watches are thin pieces of their own: with more error than this (metres) they fold flat and are gone. */
const GLOSS = 7;
const PIECE = 0.006;
/** From here on (metres of error, over 30 m away) nobody can tell. */
const GONE = 0.05;

function lined({ normal, color, bones, pull }: NonNullable<Task['lists']>, count: number, wide: number): Float32Array {
  const extra = new Float32Array(count * wide);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) extra[i * wide + k] = normal[i * 3 + k];
    for (let k = 0; k < 4; k++) extra[i * wide + 3 + k] = color[i * 4 + k];
    if (bones) follows(extra, i * wide + 7, bones, pull!, i);
  }
  return extra;
}

export function thin({ id, position, extra: given, wide, index, cuts, lists: raw }: Task): Done {
  const extra = raw ? lined(raw, position.length / 3, wide) : given;
  const lists: Uint32Array[] = [];
  const glossy = (t: number, l: Uint32Array) => (extra[l[t] * wide + 6] >> 1) === GLOSS;
  let pieces: Uint32Array | undefined;
  cuts.forEach(({ from, count, error }, i) => {
    // Each version starts from the one before it, where they come from the same triangles.
    // The shadow's version comes after the coarsest and must not start from that, or people throw the shadow of a lump.
    const last = i && cuts[i - 1].from === from && cuts[i - 1].count === count && (wide === 7 || cuts[i - 1].error <= error) ? lists[i - 1] : index.slice(from, from + count);
    const [n, c] = [error * 0.8, error * 2.5];
    const weights = [n, n, n, c, c, c, 0.05, BEND, BEND, BEND].slice(0, wide);
    const flags = (error > 0.006 ? ['ErrorAbsolute', 'Sparse', 'Prune', 'Permissive'] : ['ErrorAbsolute', 'Sparse']) as Flags;
    const simple = (l: Uint32Array) => MeshoptSimplifier.simplifyWithAttributes(l, position, 3, extra, wide, weights, null, 0, error, flags)[0];
    if (wide === 7 || error <= PIECE || error > GONE) return void lists.push(simple(last));
    // The pieces as they were at the finest of these, the rest simpler and simpler.
    const [rest, own]: number[][] = [[], []];
    for (let t = 0; t < last.length; t += 3) (glossy(t, last) ? own : rest).push(last[t], last[t + 1], last[t + 2]);
    pieces ??= Uint32Array.from(own);
    const less = simple(Uint32Array.from(rest));
    const both = new Uint32Array(less.length + pieces.length);
    both.set(less);
    both.set(pieces, less.length);
    lists.push(both);
  });
  return { id, lists };
}

if (typeof self !== 'undefined' && 'postMessage' in self) self.onmessage = async ({ data }: MessageEvent<Task>) => {
  await MeshoptSimplifier.ready;
  const done = thin(data);
  (self as unknown as Worker).postMessage(done, done.lists.map((l) => l.buffer as ArrayBuffer));
};
