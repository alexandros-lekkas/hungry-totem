/**
 * The finished shapes (people, hands, things) as small files, without changing a single number. Triangles are told as a
 * walk from neighbour to neighbour, and each point only by how far it is off from what the points around it promise.
 * The steps go in lists of their own, which deflate squeezes well and every browser unpacks by itself, fast.
 * Written by tools/lighten.mjs during the build, read by pack.ts and thingfile.ts. One function does both ways, so they cannot
 * drift apart. Only sums and square roots, which are the same in every browser.
 */

/** What a list of numbers per point says, which decides how it is foretold. */
export type Kind = 'place' | 'way' | 'paint' | 'plain' | 'pull';
export interface Column { kind: Kind; wide: number; bits: 8 | 16; signed: boolean; data: Int32Array }
export interface Shape { count: number; index: Uint32Array; columns: Column[] }

/** The first bytes of such a file. The files in src are the older, plainer kind. */
const SIGN = [72, 84, 80, 49];
export const isPressed = (file: Uint8Array): boolean => SIGN.every((v, i) => file[i] === v);
export const HEAD = SIGN.length;
export const joined = (parts: ArrayLike<number>[]): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(HEAD + parts.reduce((n, p) => n + p.length, 0));
  out.set(SIGN);
  parts.reduce((at, p) => (out.set(p, at), at + p.length), HEAD);
  return out;
};

const KINDS: Kind[] = ['place', 'way', 'paint', 'plain', 'pull'];
const [NEW, LEFT, RIGHT, FAR, NONE] = [0, 1, 2, 3, 4];

/** Puts triangles in the order of a walk over the surface, and points in the order the walk meets them. */
export function walk({ count, index, columns }: Shape): Shape {
  const by = new Map<number, number[]>();
  const corner = (t: number, k: number) => index[t * 3 + (k % 3)];
  const tris = index.length / 3;
  for (let t = 0; t < tris; t++) for (let k = 0; k < 3; k++) {
    const edge = corner(t, k) * count + corner(t, k + 1);
    const l = by.get(edge);
    if (l) l.push(t * 3 + k);
    else by.set(edge, [t * 3 + k]);
  }
  const done = new Uint8Array(tris);
  const order: number[] = [];
  const gates: [number, number][] = [];
  const take = (t: number, k: number) => {
    done[t] = 1;
    const [a, b, c] = [corner(t, k), corner(t, k + 1), corner(t, k + 2)];
    order.push(a, b, c);
    gates.push([a, c], [c, b]);
  };
  for (let from = 0; from < tris; from++) {
    if (done[from]) continue;
    gates.push([corner(from, 1), corner(from, 0)]);
    take(from, 0);
    while (gates.length) {
      const [x, y] = gates.pop()!;
      const next = by.get(x * count + y)?.find((h) => !done[Math.floor(h / 3)]);
      if (next !== undefined) take(Math.floor(next / 3), next % 3);
    }
  }
  const now = new Int32Array(count).fill(-1);
  const old: number[] = [];
  const list = Uint32Array.from(order, (v) => {
    if (now[v] < 0) now[v] = old.push(v) - 1;
    return now[v];
  });
  return { count: old.length, index: list, columns: columns.map((c) => ({ ...c, data: Int32Array.from({ length: old.length * c.wide }, (_, i) => c.data[old[Math.floor(i / c.wide)] * c.wide + (i % c.wide)]) })) };
}

/** Tells (`back` false) or hears the triangles of a walk. `about` gets, for each point, the two it was met beside and the one across from them. */
function triangles(steps: number[] | Uint8Array, jumps: number[] | Uint32Array, corners: number, index: Uint32Array, about: Int32Array, count: number, back: boolean): void {
  /** Edges that still wait for a neighbour: from, to, and the point on this side. The newest is last. */
  const gates = new Int32Array((corners + 6) * 3);
  let open = 0;
  /** Which waiting edge leaves a point, and which comes in, the newest. */
  const leaves = new Int32Array(count).fill(-1), enters = new Int32Array(count).fill(-1);
  let top = 0, at = 0, step = 0, jump = 0;
  const gate = (a: number, b: number, o: number) => {
    gates[open++] = a; gates[open++] = b; gates[open++] = o;
    leaves[a] = b;
    enters[b] = a;
  };
  /** A point by how long ago it was new. */
  const far = (v: number) => {
    if (!back) (jumps as number[]).push(top - v);
    else v = top - jumps[jump++];
    if (v === top) top++;
    return v;
  };
  while (at < corners) {
    if (!open) {
      // Somewhere new.
      for (let k = 0; k < 3; k++) {
        const fresh = top;
        const v = far(index[at + k]);
        if (v === fresh) about[v * 3] = k ? index[at + k - 1] : v - 1;
        index[at + k] = v;
      }
      const [x, y, z] = [index[at], index[at + 1], index[at + 2]];
      at += 3;
      gate(y, x, z);
      gate(x, z, y);
      gate(z, y, x);
      continue;
    }
    const o = gates[--open], b = gates[--open], a = gates[--open];
    if (leaves[a] === b) leaves[a] = -1;
    if (enters[b] === a) enters[b] = -1;
    const left = enters[a], right = leaves[b];
    let what: number;
    if (back) what = steps[step++];
    else {
      const c = index[at + 2];
      what = index[at] !== a || index[at + 1] !== b ? NONE : c === top ? NEW : c === right ? RIGHT : c === left ? LEFT : FAR;
      (steps as number[]).push(what);
    }
    if (what === NONE) continue;
    const v = what === NEW ? top++ : what === LEFT ? left : what === RIGHT ? right : far(index[at + 2]);
    if (what === NEW) { about[v * 3] = a; about[v * 3 + 1] = b; about[v * 3 + 2] = o; }
    index[at++] = a;
    index[at++] = b;
    index[at++] = v;
    gate(a, v, b);
    gate(v, b, a);
  }
}

/** Which way a smooth surface would face at each point, from its triangles alone. */
function faces({ count, index }: Shape, p: Int32Array, unit: number): Float64Array {
  const flat = new Float64Array(count * 3);
  for (let t = 0; t < index.length; t += 3) {
    const i = index[t] * 3, j = index[t + 1] * 3, k = index[t + 2] * 3;
    const ux = p[j] - p[i], uy = p[j + 1] - p[i + 1], uz = p[j + 2] - p[i + 2];
    const vx = p[k] - p[i], vy = p[k + 1] - p[i + 1], vz = p[k + 2] - p[i + 2];
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const l = Math.sqrt(Math.sqrt(x * x + y * y + z * z)) || 1;
    x /= l; y /= l; z /= l;
    flat[i] += x; flat[i + 1] += y; flat[i + 2] += z;
    flat[j] += x; flat[j + 1] += y; flat[j + 2] += z;
    flat[k] += x; flat[k + 1] += y; flat[k + 2] += z;
  }
  for (let i = 0; i < flat.length; i += 3) {
    const l = unit / (Math.sqrt(flat[i] * flat[i] + flat[i + 1] * flat[i + 1] + flat[i + 2] * flat[i + 2]) || 1);
    flat[i] *= l; flat[i + 1] *= l; flat[i + 2] *= l;
  }
  return flat;
}

/** Turns numbers into how far each is off what was expected (`back` false), or back. `off` holds the steps, column after column. */
function points(shape: Shape, about: Int32Array, off: Int32Array, back: boolean): void {
  const { count, columns } = shape;
  let start = 0;
  for (const { kind, wide, bits, signed, data } of columns) {
    const cut = 32 - bits;
    const unit = bits === 8 ? 127 : 1000;
    const flat = kind === 'way' ? faces(shape, columns[0].data, unit) : undefined;
    for (let v = 0; v < count; v++) {
      const a = about[v * 3], b = about[v * 3 + 1], o = about[v * 3 + 2];
      for (let k = 0; k < wide; k++) {
        const at = v * wide + k;
        let guess = 0;
        if (a >= 0) {
          guess = data[a * wide + k];
          if (b >= 0) {
            const other = data[b * wide + k];
            if (flat) guess = Math.round(flat[at] + (guess - flat[a * wide + k] + other - flat[b * wide + k]) * 0.35);
            else if (kind === 'place') guess += other - data[o * wide + k];
            else if (kind === 'paint') guess = (guess + other) >> 1;
          }
        }
        if (flat && k === 2) {
          // It is one long, so two parts of it tell the third.
          const x = data[at - 2], y = data[at - 1];
          const z = Math.sqrt(Math.max(0, unit * unit - x * x - y * y));
          if (z > unit * 0.12) guess = Math.round(guess < 0 ? -z : z);
        } else if (kind === 'pull' && k === wide - 1) guess = 255 - data[at - 1] - data[at - 2] - data[at - 3];
        const i = start + k * count + v;
        if (back) data[at] = signed ? ((guess + off[i]) << cut) >> cut : ((guess + off[i]) << cut) >>> cut;
        else off[i] = ((data[at] - guess) << cut) >> cut;
      }
    }
    start += wide * count;
  }
}

const zig = (v: number) => (v < 0 ? -2 * v - 1 : 2 * v);

/** One shape as bytes, still to be deflated. */
export function press(shape: Shape): Uint8Array<ArrayBuffer> {
  const { count, columns } = shape;
  const about = new Int32Array(count * 3).fill(-1);
  const steps: number[] = [], jumps: number[] = [];
  triangles(steps, jumps, shape.index.length, Uint32Array.from(shape.index), about, count, false);
  const off = new Int32Array(columns.reduce((n, c) => n + c.wide * count, 0));
  points(shape, about, off, false);
  const out: number[] = [];
  const u32 = (v: number) => out.push(v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24);
  [count, shape.index.length, steps.length, jumps.length].forEach(u32);
  out.push(columns.length);
  for (const c of columns) out.push(KINDS.indexOf(c.kind) | (c.signed ? 16 : 0) | (c.bits === 16 ? 32 : 0), c.wide);
  for (const s of steps) out.push(s);
  for (const shift of [0, 8]) for (const j of jumps) out.push((j >> shift) & 255);
  let start = 0;
  for (const { bits, wide } of columns) for (let k = 0; k < wide; k++, start += count) {
    for (let shift = bits - 8; shift >= 0; shift -= 8) for (let i = 0; i < count; i++) out.push((zig(off[start + i]) >> shift) & 255);
  }
  return new Uint8Array(out);
}

/** Reads one shape from `at`, and says where the next begins. */
export function unpress(file: Uint8Array, at = 0): [Shape, number] {
  const u32 = () => (file[at++] | (file[at++] << 8) | (file[at++] << 16) | (file[at++] << 24)) >>> 0;
  const [count, corners, walked, jumped] = [u32(), u32(), u32(), u32()];
  const columns: Column[] = [];
  for (let n = file[at++]; n > 0; n--) {
    const [how, wide] = [file[at++], file[at++]];
    columns.push({ kind: KINDS[how & 15], signed: !!(how & 16), bits: how & 32 ? 16 : 8, wide, data: new Int32Array(count * wide) });
  }
  const steps = file.subarray(at, (at += walked));
  const jumps = Uint32Array.from({ length: jumped }, (_, i) => file[at + i] | (file[at + jumped + i] << 8));
  at += jumped * 2;
  const off = new Int32Array(columns.reduce((n, c) => n + c.wide * count, 0));
  let start = 0;
  for (const { bits, wide } of columns) for (let k = 0; k < wide; k++, start += count) {
    const high = bits === 16 ? at : -1;
    if (bits === 16) at += count;
    for (let i = 0; i < count; i++) {
      const z = high < 0 ? file[at + i] : file[at + i] | (file[high + i] << 8);
      off[start + i] = (z >>> 1) ^ -(z & 1);
    }
    at += count;
  }
  const shape: Shape = { count, index: new Uint32Array(corners), columns };
  const about = new Int32Array(count * 3).fill(-1);
  triangles(steps, jumps, corners, shape.index, about, count, true);
  points(shape, about, off, true);
  return [shape, at];
}
