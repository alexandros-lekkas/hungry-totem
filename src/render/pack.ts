/** Meshes as small files. Written by tools/people.mjs, read by bodies.ts. */
import type { Mould } from './mould';
import { HEAD, isPressed, joined, press, unpress, walk, type Column } from './press';

/** How each list of numbers is stored: numbers per point, bytes per number, and what one step is worth. */
type Field = readonly [name: 'position' | 'normal' | 'color' | 'uv' | 'skinIndex' | 'skinWeight', wide: number, bytes: number, step: number];
const OLD: readonly Field[] = [
  ['position', 3, 2, 1 / 16000], ['normal', 3, 1, 1 / 127], ['color', 4, 1, 1 / 255], ['uv', 2, 2, 1 / 32000], ['skinIndex', 4, 1, 1], ['skinWeight', 4, 1, 1 / 255],
];
/** Directions and shade need finer steps than a byte has, or smooth skin shows streaks and patches. */
const FIELDS: readonly Field[] = OLD.map((f) => (f[0] === 'normal' ? ['normal', 3, 2, 1 / 1000] : f[0] === 'color' ? ['color', 4, 2, 1 / 255] : f));
/** What a surface is made of goes up to 13, so it has steps of its own. */
const FINISH = 256;
/** Added to the first byte of a file with the finer steps. */
const FINE = 100;

/** Each byte is stored as the difference from the one before it in the same column, which squeezes well. */
export function pack(moulds: Record<string, Mould | undefined>): Uint8Array<ArrayBuffer> {
  const names = Object.keys(moulds).filter((n) => moulds[n]);
  const out: number[] = [];
  const u32 = (v: number) => out.push(v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255);
  const columns = (values: number[], wide: number, bytes: number) => {
    for (let c = 0; c < wide; c++) {
      let was = 0;
      const steps: number[] = [];
      for (let i = c; i < values.length; i += wide) {
        steps.push((values[i] - was) & (bytes === 1 ? 255 : 65535));
        was = values[i];
      }
      for (let b = 0; b < bytes; b++) for (const s of steps) out.push((s >> (8 * b)) & 255);
    }
  };
  out.push(names.length + FINE);
  for (const name of names) {
    const m = moulds[name]!;
    out.push(name.length, ...[...name].map((c) => c.charCodeAt(0)));
    const count = m.position.length / 3;
    u32(count);
    u32(m.index.length);
    out.push(m.uv ? 1 : 0);
    for (const [field, wide, bytes, step] of FIELDS) {
      const data = m[field];
      if (!data) continue;
      columns(Array.from(data, (v, i) => Math.round(field === 'color' ? (i % 4 === 3 ? v * FINISH : Math.min(1, v) * 255) : v / step)), wide, bytes);
    }
    // Corners as steps back from the newest point so far.
    let top = 0;
    const steps = Array.from(m.index, (i) => {
      const s = top - i;
      if (i === top) top++;
      return s;
    });
    for (const shift of [0, 8]) for (const s of steps) out.push((s >> shift) & 255);
  }
  return new Uint8Array(out);
}

/** What the build sends out: the same numbers in a third less room (press.ts). */
export function pressed(moulds: Record<string, Mould | undefined>): Uint8Array<ArrayBuffer> {
  const parts: ArrayLike<number>[] = [];
  for (const [name, m] of Object.entries(moulds)) {
    if (!m) continue;
    const count = m.position.length / 3;
    const steps = (data: ArrayLike<number>, wide: number, step: number, from = 0, all = wide) => Int32Array.from({ length: count * wide }, (_, i) => Math.round(data[Math.floor(i / wide) * all + (i % wide) + from] / step));
    const columns: Column[] = [
      { kind: 'place', wide: 3, bits: 16, signed: true, data: steps(m.position, 3, 1 / 16000) },
      { kind: 'way', wide: 3, bits: 16, signed: true, data: steps(m.normal, 3, 1 / 1000) },
      { kind: 'paint', wide: 3, bits: 8, signed: false, data: steps(m.color, 3, 1 / 255, 0, 4) },
      { kind: 'plain', wide: 1, bits: 16, signed: false, data: steps(m.color, 1, 1 / FINISH, 3, 4) },
    ];
    if (m.uv) columns.push(
      { kind: 'plain', wide: 2, bits: 16, signed: false, data: steps(m.uv, 2, 1 / 32000) },
      { kind: 'plain', wide: 4, bits: 8, signed: false, data: steps(m.skinIndex!, 4, 1) },
      { kind: 'pull', wide: 4, bits: 8, signed: false, data: steps(m.skinWeight!, 4, 1 / 255) },
    );
    parts.push([name.length, ...[...name].map((c) => c.charCodeAt(0))], press(walk({ count, index: m.index, columns })));
  }
  return joined(parts);
}
function unpressed(file: Uint8Array): Record<string, Mould> {
  const result: Record<string, Mould> = {};
  for (let at = HEAD; at < file.length; ) {
    const length = file[at++];
    const name = String.fromCharCode(...file.subarray(at, (at += length)));
    const [{ count, index, columns }, end] = unpress(file, at);
    at = end;
    const floats = ({ data }: Column, step: number) => {
      const out = new Float32Array(data.length);
      for (let i = 0; i < out.length; i++) out[i] = data[i] * step;
      return out;
    };
    const [place, way, paint, finish, uv, bones, pull] = columns;
    const color = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 3; k++) color[i * 4 + k] = paint.data[i * 3 + k] * (1 / 255);
      color[i * 4 + 3] = finish.data[i] / FINISH;
    }
    result[name] = {
      position: floats(place, 1 / 16000), normal: floats(way, 1 / 1000), color, index,
      ...(uv && { uv: floats(uv, 1 / 32000), skinIndex: Uint16Array.from(bones.data), skinWeight: floats(pull, 1 / 255) }),
    };
  }
  return result;
}

export function unpack(file: Uint8Array): Record<string, Mould> {
  if (isPressed(file)) return unpressed(file);
  let at = 0;
  const u32 = () => file[at++] | (file[at++] << 8) | (file[at++] << 16) | (file[at++] << 24);
  const result: Record<string, Mould> = {};
  const fine = file[at] > FINE;
  const [fields, finish] = fine ? [FIELDS, FINISH] : [OLD, 16];
  for (let n = file[at++] - (fine ? FINE : 0); n > 0; n--) {
    let name = '';
    for (let l = file[at++]; l > 0; l--) name += String.fromCharCode(file[at++]);
    const count = u32();
    const corners = u32();
    const body = file[at++];
    const m: Partial<Record<Field[0], Float32Array | Uint16Array>> = {};
    for (const [field, wide, bytes, step] of fields) {
      if (!body && FIELDS.findIndex((f) => f[0] === field) > 2) continue;
      const data = field === 'skinIndex' ? new Uint16Array(count * wide) : new Float32Array(count * wide);
      for (let c = 0; c < wide; c++) {
        let was = 0;
        for (let i = 0; i < count; i++) {
          was += bytes === 1 ? file[at + i] : file[at + i] | (file[at + count + i] << 8);
          const signed = field === 'position' || field === 'normal';
          const v = bytes === 1 ? (signed ? (was << 24) >> 24 : was & 255) : signed ? (was << 16) >> 16 : was & 65535;
          data[i * wide + c] = field === 'color' && c === 3 ? v / finish : v * step;
        }
        at += count * bytes;
      }
      m[field] = data;
    }
    const index = new Uint32Array(corners);
    let top = 0;
    for (let i = 0; i < corners; i++) {
      const s = file[at + i] | (file[at + corners + i] << 8);
      index[i] = top - s;
      if (s === 0) top++;
    }
    at += corners * 2;
    result[name] = { ...m, index } as Mould;
  }
  return result;
}
