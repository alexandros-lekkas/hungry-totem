/**
 * Turns formulas for soft shapes into meshes. A part is a function that says how far a point is
 * from the surface; parts can melt into each other, be cut with ragged edges and so on.
 */
import * as THREE from 'three';

/** The same numbers every time. */
export const rand = (i: number) => {
  const s = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Pulls a colour towards the concept art: olive greens and reddish wood. Bright things keep their colour. */
export function tone(color: THREE.ColorRepresentation): THREE.Color {
  const c = new THREE.Color(color);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl, THREE.SRGBColorSpace);
  const hue = hsl.h * 360;
  if (hsl.l > 0.45 || hsl.s > 0.5 || hsl.s < 0.06) return c;
  if (hue > 72 && hue < 150) return c.setHSL((68 + (hue - 72) * 0.3) / 360, hsl.s * 0.92, hsl.l, THREE.SRGBColorSpace);
  if (hue > 20 && hue < 42) return c.setHSL((hue - 10) / 360, hsl.s, hsl.l, THREE.SRGBColorSpace);
  return c;
}

export type V = readonly [x: number, y: number, z: number];
export type Shape = (x: number, y: number, z: number) => number;

const { min, max, abs, hypot, sqrt } = Math;

export const egg = ([cx, cy, cz]: V, [rx, ry, rz]: V): Shape => {
  const s = min(rx, ry, rz);
  return (x, y, z) => {
    const a = (x - cx) / rx;
    const b = (y - cy) / ry;
    const c = (z - cz) / rz;
    const k = sqrt(a * a + b * b + c * c);
    // Close to true distance near the surface, never too large far away.
    const g = sqrt((a / rx) ** 2 + (b / ry) ** 2 + (c / rz) ** 2);
    // Inside a flat egg nothing is further from the surface than its half thickness.
    return g < 1e-6 ? -s : max(-s, (k * (k - 1)) / g);
  };
};
export const orb = (c: V, r: number): Shape => (x, y, z) => hypot(x - c[0], y - c[1], z - c[2]) - r;

/** A sausage whose thickness changes from one end to the other. */
export const limb = (a: V, b: V, ra: number, rb = ra): Shape => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const l2 = dx * dx + dy * dy + dz * dz || 1e-9;
  return (x, y, z) => {
    const px = x - a[0];
    const py = y - a[1];
    const pz = z - a[2];
    const t = max(0, min(1, (px * dx + py * dy + pz * dz) / l2));
    return hypot(px - dx * t, py - dy * t, pz - dz * t) - (ra + (rb - ra) * t);
  };
};
export const brick = (c: V, h: V, r = 0.01): Shape => (x, y, z) => {
  const a = abs(x - c[0]) - h[0] + r;
  const b = abs(y - c[1]) - h[1] + r;
  const d = abs(z - c[2]) - h[2] + r;
  return hypot(max(a, 0), max(b, 0), max(d, 0)) + min(max(a, b, d), 0) - r;
};
/** An upright drum, oval if wanted, that may widen towards one end. */
export const drum = (c: V, h: number, bottom: number, top: number, flat = 1, r = 0.01): Shape => (x, y, z) => {
  const t = max(0, min(1, (y - c[1] + h) / (2 * h)));
  const a = hypot(x - c[0], (z - c[2]) / flat) * min(1, flat) - ((bottom + (top - bottom) * t) * min(1, flat)) + r;
  const b = abs(y - c[1]) - h + r;
  return hypot(max(a, 0), max(b, 0)) + min(max(a, b), 0) - r;
};
/** A ring lying flat. */
export const ring = (c: V, big: number, small: number, flat = 1): Shape => (x, y, z) =>
  hypot(hypot(x - c[0], (z - c[2]) / flat) - big, y - c[1]) - small;

export const join = (...s: Shape[]): Shape => (x, y, z) => {
  let d = 1e9;
  for (const f of s) d = min(d, f(x, y, z));
  return d;
};
/** Joins shapes as if they were clay. */
export const melt = (k: number, ...s: Shape[]): Shape => (x, y, z) => {
  let d = s[0](x, y, z);
  for (let i = 1; i < s.length; i++) {
    const e = s[i](x, y, z);
    const h = max(k - abs(d - e), 0) / k;
    d = min(d, e) - h * h * k * 0.25;
  }
  return d;
};
/** The larger of two distances with the edge between them rounded off. Sharp edges come out jagged. */
const soft = (a: number, b: number): number => {
  const h = max(0.016 - abs(a - b), 0);
  return max(a, b) + h * h * 15.6;
};
export const cut = (a: Shape, b: Shape): Shape => (x, y, z) => soft(a(x, y, z), -b(x, y, z));
export const both = (a: Shape, b: Shape): Shape => (x, y, z) => soft(a(x, y, z), b(x, y, z));
export const above = (a: Shape, h: number): Shape => (x, y, z) => soft(a(x, y, z), h - y);
export const below = (a: Shape, h: number): Shape => (x, y, z) => soft(a(x, y, z), y - h);
export const mirror = (a: Shape): Shape => (x, y, z) => a(abs(x), y, z);
export const grow = (a: Shape, by: number | Shape): Shape =>
  typeof by === 'number' ? (x, y, z) => a(x, y, z) - by : (x, y, z) => a(x, y, z) - by(x, y, z);
/** Moves and turns a shape. */
export const put = (a: Shape, at: V, turn: V = [0, 0, 0], size = 1): Shape => {
  const e = new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(size, size, size)).invert().elements;
  return (x, y, z) => size * a(
    e[0] * x + e[4] * y + e[8] * z + e[12],
    e[1] * x + e[5] * y + e[9] * z + e[13],
    e[2] * x + e[6] * y + e[10] * z + e[14],
  );
};

/** Uneven teeth around the body, for torn hems. */
export const ragged = (n: number, deep: number, seed = 0) => (x: number, z: number): number => {
  const a = (Math.atan2(z, x) / (Math.PI * 2) + 0.5) * n;
  const i = Math.floor(a);
  const f = a - i;
  const h = (k: number) => (abs(Math.sin((((k % n) + n) % n) * 91.7 + seed * 17.3)) * 43.1) % 1;
  return deep * (f < 0.5 ? h(i) + (h(i + 0.5) - h(i)) * f * 2 : h(i + 0.5) + (h(i + 1) - h(i + 0.5)) * (f * 2 - 1));
};
export const torn = (a: Shape, y0: number, teeth: (x: number, z: number) => number): Shape => (x, y, z) => max(a(x, y, z), (y0 + teeth(x, z) - y) * 0.7);

// --- From formula to mesh -------------------------------------------------------------------

export interface Mesh3 {
  /** Three corners after each other. */
  position: Float32Array;
  normal: Float32Array;
  index: Uint32Array;
}

const BLOCK = 5;

/** Surface nets: one point per cell the surface passes through, joined to its neighbours. */
export function polygonize(shape: Shape, lo: V, hi: V, cell: number): Mesh3 {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / cell / BLOCK) * BLOCK + 1);
  const [nx, ny, nz] = n;
  const field = new Float32Array(nx * ny * nz).fill(1);
  const at = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
  const near = BLOCK * cell * 0.87 * 1.7;
  const blocks: V[] = [];
  for (let k = 0; k < nz - 1; k += BLOCK) {
    for (let j = 0; j < ny - 1; j += BLOCK) {
      for (let i = 0; i < nx - 1; i += BLOCK) {
        const h = BLOCK / 2;
        const d = shape(lo[0] + (i + h) * cell, lo[1] + (j + h) * cell, lo[2] + (k + h) * cell);
        if (abs(d) > near) {
          if (d < 0) for (let c = 0; c <= BLOCK; c++) for (let b = 0; b <= BLOCK; b++) for (let a = 0; a <= BLOCK; a++) { const q = at(i + a, j + b, k + c); if (field[q] === 1) field[q] = -1; }
          continue;
        }
        blocks.push([i, j, k]);
      }
    }
  }
  for (const [i, j, k] of blocks) {
    for (let c = 0; c <= BLOCK; c++) {
      for (let b = 0; b <= BLOCK; b++) {
        for (let a = 0; a <= BLOCK; a++) {
          const q = at(i + a, j + b, k + c);
          if (abs(field[q]) === 1) field[q] = shape(lo[0] + (i + a) * cell, lo[1] + (j + b) * cell, lo[2] + (k + c) * cell);
        }
      }
    }
  }
  const verts: number[] = [];
  const which = new Int32Array(field.length).fill(-1);
  const faces: number[] = [];
  const corner = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1];
  const edges = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  for (const [bi, bj, bk] of blocks) {
    for (let k = bk; k < bk + BLOCK; k++) {
      for (let j = bj; j < bj + BLOCK; j++) {
        for (let i = bi; i < bi + BLOCK; i++) {
          const q = at(i, j, k);
          let mask = 0;
          for (let c = 0; c < 8; c++) if (field[q + corner[c]] < 0) mask |= 1 << c;
          if (mask === 0 || mask === 255) continue;
          let sx = 0;
          let sy = 0;
          let sz = 0;
          let count = 0;
          for (const [a, b] of edges) {
            const da = field[q + corner[a]];
            const db = field[q + corner[b]];
            if (da < 0 === db < 0) continue;
            const t = da / (da - db);
            sx += (a & 1) + ((b & 1) - (a & 1)) * t;
            sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
            sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t;
            count++;
          }
          which[q] = verts.length / 3;
          verts.push(lo[0] + (i + sx / count) * cell, lo[1] + (j + sy / count) * cell, lo[2] + (k + sz / count) * cell);
        }
      }
    }
  }
  const step = [1, nx, nx * ny];
  for (const [bi, bj, bk] of blocks) {
    for (let k = bk; k < bk + BLOCK; k++) {
      for (let j = bj; j < bj + BLOCK; j++) {
        for (let i = bi; i < bi + BLOCK; i++) {
          const q = at(i, j, k);
          for (let axis = 0; axis < 3; axis++) {
            const inside = field[q] < 0;
            if (inside === field[q + step[axis]] < 0) continue;
            const u = step[(axis + 1) % 3];
            const v = step[(axis + 2) % 3];
            if (q - u - v < 0) continue;
            const [a, b, c, d] = [which[q], which[q - u], which[q - u - v], which[q - v]];
            if (a < 0 || b < 0 || c < 0 || d < 0) continue;
            if (inside) faces.push(a, b, c, a, c, d);
            else faces.push(a, c, b, a, d, c);
          }
        }
      }
    }
  }
  const position = new Float32Array(verts);
  const normal = new Float32Array(verts.length);
  const e = cell * 0.45;
  for (let i = 0; i < position.length; i += 3) {
    const [x, y, z] = [position[i], position[i + 1], position[i + 2]];
    const gx = shape(x + e, y, z) - shape(x - e, y, z);
    const gy = shape(x, y + e, z) - shape(x, y - e, z);
    const gz = shape(x, y, z + e) - shape(x, y, z - e);
    const l = hypot(gx, gy, gz) || 1;
    normal.set([gx / l, gy / l, gz / l], i);
  }
  return { position, normal, index: new Uint32Array(faces) };
}

/** A plain model from coloured parts, darkened where they crowd each other. */
export function sculpt(parts: { shape: Shape; color: THREE.ColorRepresentation; worn?: number; shade?: (x: number, y: number, z: number) => number }[], lo: V, hi: V, cell: number, crowd = 0.12): THREE.BufferGeometry {
  const all = join(...parts.map((p) => p.shape));
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  for (const part of parts) {
    const m = polygonize(part.shape, lo, hi, cell);
    const base = pos.length / 3;
    const paint = tone(part.color);
    for (let i = 0; i < m.position.length; i += 3) {
      const [x, y, z] = [m.position[i], m.position[i + 1], m.position[i + 2]];
      const [a, b, d] = [m.normal[i], m.normal[i + 1], m.normal[i + 2]];
      const open = max(0, min(1, all(x + a * crowd, y + b * crowd, z + d * crowd) / crowd));
      c.copy(paint).multiplyScalar((0.45 + 0.55 * open) * (part.shade?.(x, y, z) ?? 1));
      pos.push(x, y, z);
      nor.push(a, b, d);
      col.push(c.r, c.g, c.b, part.worn ?? 1);
    }
    for (const i of m.index) idx.push(base + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  return g;
}
