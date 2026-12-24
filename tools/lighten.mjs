/**
 * Used by vite.config.ts: the finished people and things have more triangles than anyone can see. The build takes out those
 * that change a shape by less than about a millimetre, so they download faster. The files in src stay as they are.
 */
import { constants, deflateRawSync, inflateRawSync } from 'node:zlib';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { pressed, unpack } from '../src/render/pack.ts';
import { packThing, pressedThing, unpackThing } from '../src/render/thingfile.ts';
import { follows } from '../src/render/follows.ts';
import { thin } from '../src/render/thin.worker.ts';

function fewer(m, error) {
  const wide = m.skinIndex ? 10 : 7;
  const count = m.position.length / 3;
  const extra = new Float32Array(count * wide);
  for (let i = 0; i < count; i++) {
    extra.set(m.normal.subarray(i * 3, i * 3 + 3), i * wide);
    extra.set(m.color.subarray(i * 4, i * 4 + 4), i * wide + 3);
    if (m.skinIndex) follows(extra, i * wide + 7, m.skinIndex, m.skinWeight, i);
  }
  const { lists: [index] } = thin({ id: 0, position: m.position.slice(), extra, wide, index: m.index, cuts: [{ from: 0, count: m.index.length, error }] });
  // Only the points still in use, in the order they are first needed, as the files like them.
  const now = new Map();
  for (const i of index) if (!now.has(i)) now.set(i, now.size);
  const out = { ...m, index: Uint32Array.from(index, (i) => now.get(i)) };
  for (const [key, data] of Object.entries(m)) {
    if (key === 'index' || !data) continue;
    const wide = data.length / count;
    out[key] = new data.constructor(now.size * wide);
    for (const [from, to] of now) for (let k = 0; k < wide; k++) out[key][to * wide + k] = data[from * wide + k];
  }
  return out;
}

/** `kind`: the folder it comes from. Your own hands fill the lens, so they keep every triangle. */
export async function lighten(file, kind, name) {
  // Killers are bigger and never as close as friends.
  const error = kind === 'things' ? 0.001 : /^\d/.test(name) ? 0.00084 : 0.0012;
  await MeshoptSimplifier.ready;
  const raw = new Uint8Array(inflateRawSync(file));
  if (kind === 'things') {
    const less = packThing(fewer(unpackThing(raw), error));
    return squeezed(pressedThing(less.length < raw.length ? less : raw));
  }
  const parts = unpack(raw);
  if (kind === 'people') for (const part of Object.keys(parts)) parts[part] = fewer(parts[part], error);
  return squeezed(pressed(parts));
}

const PIECE = 8192;
/**
 * Each column of a file has its own kind of numbers, so what squeezes one best is not best for the next: every piece is
 * tried in three ways and the smallest stays. Together they are one stream, which browsers unpack as any other.
 */
export function squeezed(data) {
  const out = [];
  for (let at = 0; at === 0 || at < data.length; at += PIECE) {
    const tries = [constants.Z_DEFAULT_STRATEGY, constants.Z_FILTERED, constants.Z_RLE].map((strategy) => deflateRawSync(data.subarray(at, at + PIECE), {
      level: 9, memLevel: 6, strategy,
      finishFlush: at + PIECE >= data.length ? constants.Z_FINISH : constants.Z_SYNC_FLUSH,
      // What came before may be pointed back to.
      ...(at && { dictionary: data.subarray(Math.max(0, at - 32768), at) }),
    }));
    out.push(tries.reduce((a, b) => (b.length < a.length ? b : a)));
  }
  return Buffer.concat(out);
}
