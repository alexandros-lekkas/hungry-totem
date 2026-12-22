/**
 * Used by vite.config.ts: the finished people and things have more triangles than anyone can see. The build takes out those
 * that change a shape by less than about a millimetre, so they download faster. The files in src stay as they are.
 */
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { pack, unpack } from '../src/render/pack.ts';
import { packThing, unpackThing } from '../src/render/thingfile.ts';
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

export async function lighten(file, person, name) {
  // Killers are bigger and never as close as friends.
  const error = !person ? 0.001 : /^\d/.test(name) ? 0.0008 : 0.0012;
  await MeshoptSimplifier.ready;
  const raw = new Uint8Array(inflateRawSync(file));
  let next;
  if (person) {
    const parts = unpack(raw);
    for (const name of Object.keys(parts)) parts[name] = fewer(parts[name], error);
    next = pack(parts);
  } else next = packThing(fewer(unpackThing(raw), error));
  const small = deflateRawSync(next, { level: 9 });
  return small.length < file.length ? small : file;
}
