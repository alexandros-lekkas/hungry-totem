/** Finished things as small files. Written by tools/things.mjs, read by things.ts. */
export interface ThingMesh {
  position: Float32Array;
  normal: Float32Array;
  /** Red, green, blue and what it is made of (see patterns.ts). */
  color: Float32Array;
  /** How rough it is, how much of the thing's own light falls on it, and which moving part it belongs to. */
  extra: Uint8Array;
  index: Uint32Array;
}

/** Each number is kept as the step from the one before it in its column, which squeezes well. */
export function packThing(m: ThingMesh): Uint8Array<ArrayBuffer> {
  const count = m.position.length / 3;
  let far = 0;
  for (const v of m.position) far = Math.max(far, Math.abs(v));
  const head = new DataView(new ArrayBuffer(12));
  head.setUint32(0, count, true);
  head.setUint32(4, m.index.length, true);
  head.setFloat32(8, far, true);
  const out: number[] = [...new Uint8Array(head.buffer)];
  const column = (values: number[], bytes: number) => {
    let was = 0;
    const steps = values.map((v) => { const s = v - was; was = v; return s; });
    for (let b = 0; b < bytes; b++) for (const s of steps) out.push((s >> (8 * b)) & 255);
  };
  const pick = (a: ArrayLike<number>, wide: number, c: number, f: (v: number) => number) => Array.from({ length: count }, (_, i) => Math.round(f(a[i * wide + c])));
  for (let c = 0; c < 3; c++) column(pick(m.position, 3, c, (v) => (v / far) * 32767), 2);
  for (let c = 0; c < 3; c++) column(pick(m.normal, 3, c, (v) => v * 127), 1);
  // Square roots keep the dark colours smooth.
  for (let c = 0; c < 3; c++) column(pick(m.color, 4, c, (v) => Math.sqrt(Math.min(1, v)) * 255), 1);
  column(pick(m.color, 4, 3, (v) => v), 1);
  for (let c = 0; c < 3; c++) column(pick(m.extra, 3, c, (v) => v), 1);
  let top = 0;
  const steps = Array.from(m.index, (i) => { const s = top - i; if (!s) top++; return s; });
  for (const shift of [0, 8]) for (const s of steps) out.push((s >> shift) & 255);
  return new Uint8Array(out);
}

export function unpackThing(file: Uint8Array): ThingMesh {
  const head = new DataView(file.buffer, file.byteOffset);
  const [count, corners, far] = [head.getUint32(0, true), head.getUint32(4, true), head.getFloat32(8, true)];
  let at = 12;
  const column = (to: Float32Array | Uint8Array, wide: number, c: number, bytes: 1 | 2, signed: boolean, f: (v: number) => number) => {
    let was = 0;
    for (let i = 0; i < count; i++) {
      was += bytes === 1 ? file[at + i] : file[at + i] | (file[at + count + i] << 8);
      const v = bytes === 1 ? (signed ? (was << 24) >> 24 : was & 255) : (was << 16) >> 16;
      to[i * wide + c] = f(v);
    }
    at += count * bytes;
  };
  const m: ThingMesh = { position: new Float32Array(count * 3), normal: new Float32Array(count * 3), color: new Float32Array(count * 4), extra: new Uint8Array(count * 3), index: new Uint32Array(corners) };
  for (let c = 0; c < 3; c++) column(m.position, 3, c, 2, true, (v) => (v / 32767) * far);
  for (let c = 0; c < 3; c++) column(m.normal, 3, c, 1, true, (v) => v / 127);
  for (let c = 0; c < 3; c++) column(m.color, 4, c, 1, false, (v) => (v / 255) ** 2);
  column(m.color, 4, 3, 1, false, (v) => v);
  for (let c = 0; c < 3; c++) column(m.extra, 3, c, 1, false, (v) => v);
  let top = 0;
  for (let i = 0; i < corners; i++) {
    const s = file[at + i] | (file[at + corners + i] << 8);
    m.index[i] = top - s;
    if (!s) top++;
  }
  return m;
}
