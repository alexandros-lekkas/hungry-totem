/** The files the build sends out hold the same numbers as the plain ones, in another order. */
import { readFileSync } from 'node:fs';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { pack, pressed, unpack } from '../src/render/pack';
import { packThing, pressedThing, unpackThing } from '../src/render/thingfile';
import { opened } from '../src/render/shapes.worker';
import { lighten, squeezed } from '../tools/lighten.mjs';

const raw = (path) => new Uint8Array(inflateRawSync(readFileSync(`src/${path}.bin`)));
/** Every triangle with everything its corners know, whatever order they come in and whichever corner is first. */
function told(m) {
  const { index, ...lists } = m;
  const count = m.position.length / 3;
  const points = Array.from({ length: count }, (_, i) => Object.entries(lists).filter(([, a]) => a).map(([name, a]) => {
    const wide = a.length / count;
    return `${name}${Array.from({ length: wide }, (_, k) => a[i * wide + k] + 0)}`;
  }).join(' '));
  const seen = new Map();
  const ids = points.map((p) => seen.get(p) ?? (seen.set(p, seen.size), seen.size - 1));
  const keys = [...seen.keys()];
  const names = keys.toSorted();
  const place = new Map(names.map((n, i) => [n, i]));
  const at = ids.map((id) => place.get(keys[id]));
  const out = [...names];
  for (let t = 0; t < index.length; t += 3) {
    const c = [at[index[t]], at[index[t + 1]], at[index[t + 2]]];
    const low = c.indexOf(Math.min(...c));
    out.push(`${c[low]},${c[(low + 1) % 3]},${c[(low + 2) % 3]}`);
  }
  return out.sort();
}

describe('pressed files', () => {
  it('hands: nothing changes but the order', () => {
    const before = unpack(raw('hands/3'));
    const after = unpack(pressed(before));
    expect(Object.keys(after)).toEqual(Object.keys(before));
    for (const name of Object.keys(before)) expect(told(after[name])).toEqual(told(before[name]));
  });
  it('things: nothing changes but the order', () => {
    for (const name of ['musket', 'cock', 'note']) expect(told(unpackThing(pressedThing(raw(`things/${name}`))))).toEqual(told(unpackThing(raw(`things/${name}`))));
  });
  it('loose, folded and shared triangles come through', () => {
    // Two triangles that touch in a point, one lying on another the wrong way round, and three on one edge.
    const index = Uint32Array.from([0, 1, 2, 2, 3, 4, 0, 2, 1, 0, 1, 5, 1, 0, 3, 6, 7, 8]);
    const count = 9;
    const position = Float32Array.from({ length: count * 3 }, (_, i) => Math.round(Math.sin(i * 7) * 16000) / 16000);
    const mesh = { position, normal: new Float32Array(count * 3).fill(0.5), color: new Float32Array(count * 4).fill(0.25), index };
    const plain = unpack(pack({ body: mesh }));
    expect(told(unpack(pressed(plain)).body)).toEqual(told(plain.body));
  });
  it('is what the build sends, smaller, and the worker opens it', async () => {
    const file = readFileSync('src/things/note.bin');
    const small = await lighten(file, 'things', 'note.bin');
    expect(small.length).toBeLessThan(file.length * 0.85);
    const m = await opened('thing', new Uint8Array(small).buffer);
    expect(m.position.length).toBeGreaterThan(300);
    expect(packThing(m).length).toBeGreaterThan(small.length);
  });
  it('squeezed in pieces it is smaller, and a browser unpacks the very same bytes', async () => {
    const file = pressed(unpack(raw('hands/3')));
    const small = squeezed(file);
    expect(small.length).toBeLessThan(deflateRawSync(file, { level: 9, memLevel: 9 }).length * 0.98);
    for (const data of [file, file.subarray(0, 8192), file.subarray(0, 8193), file.subarray(0, 0)]) {
      const back = new Response(new Blob([squeezed(data)]).stream().pipeThrough(new DecompressionStream('deflate-raw')));
      expect(Buffer.compare(Buffer.from(await back.arrayBuffer()), Buffer.from(data))).toBe(0);
    }
  });
});
