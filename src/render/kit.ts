/** Tools for building models in code, shared by plants.ts and models.ts. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SMOOTH, WORN } from './patterns';
import { grow, rand, tone, type Shape, type V } from './sculpt';
import { rimmed } from './surface';


export type Vec3 = [number, number, number];
export interface Place {
  at?: Vec3;
  turn?: Vec3;
  size?: Vec3 | number;
}

export function shape(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, worn = WORN, { at = [0, 0, 0], turn = [0, 0, 0], size = 1 }: Place = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const s = typeof size === 'number' ? new THREE.Vector3(size, size, size) : new THREE.Vector3(...size);
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), s));
  const c = tone(color);
  const colors = new Float32Array(g.attributes.position.count * 4);
  for (let i = 0; i < colors.length; i += 4) colors.set([c.r, c.g, c.b, worn], i);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  return g;
}

export const ball = (r = 0.5, detail = 14) => new THREE.SphereGeometry(r, detail, Math.ceil(detail * 0.7));
export const tube = (top: number, bottom: number, h: number, sides = 10) => new THREE.CylinderGeometry(top, bottom, h, sides);
export const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);

/** Scenery and things all share this. */
export const surface = rimmed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }), 0.12);
/** With both sides like the rest, or it would need a shader of its own. Its shadow comes from the back, as of anything closed. */
export const smooth = rimmed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide, shadowSide: THREE.BackSide }), 0.25);

export const join = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!;
export const solid = (parts: THREE.BufferGeometry[], material: THREE.Material = smooth) => {
  const mesh = new THREE.Mesh(join(parts), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
};
export { rand };
export const lumpy = (a: Shape, deep: number, size: number): Shape =>
  grow(a, (x, y, z) => deep * (Math.sin(x * size + y) * Math.sin(y * size * 1.1 + z) * Math.sin(z * size * 0.9 + x) + 0.5 * Math.sin(x * size * 2.3) * Math.sin(y * size * 2.1) * Math.sin(z * size * 2.2)));

/** A leaf or a frond: a ribbon along some points, folded down the middle, with a cut edge. */
export function blade(points: V[], width: (t: number) => number, color: string, { fold = 0.35, cuts = 0, tip = '' } = {}): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const [a, b] = [tone(color), tone(tip || color)];
  const n = points.length - 1;
  const steps = Math.max(n, cuts ? cuts * 2 : n);
  const at = (t: number) => {
    const f = Math.min(n - 1e-6, t * n);
    const i = Math.floor(f);
    return new THREE.Vector3(...points[i]).lerp(new THREE.Vector3(...points[i + 1]), f - i);
  };
  const edge = (t: number, side: number, k: number) => {
    const here = at(t);
    const way = at(Math.min(1, t + 0.05)).sub(at(Math.max(0, t - 0.05))).normalize();
    const out = new THREE.Vector3(way.z, 0, -way.x).normalize();
    const w = width(t) * (cuts && k % 2 ? 0.55 : 1);
    return here.addScaledVector(out, side * w).add(new THREE.Vector3(0, -Math.abs(w) * fold, 0)).addScaledVector(way, cuts && k % 2 === 0 ? w * 0.35 : 0);
  };
  const push = (v: THREE.Vector3, t: number, dim: number) => {
    pos.push(v.x, v.y, v.z);
    const c = a.clone().lerp(b, t).multiplyScalar(dim);
    col.push(c.r, c.g, c.b, SMOOTH);
  };
  for (let k = 0; k < steps; k++) {
    const [t0, t1] = [k / steps, (k + 1) / steps];
    const [m0, m1] = [at(t0), at(t1)];
    for (const side of [-1, 1]) {
      const [e0, e1] = [edge(t0, side, k), edge(t1, side, k + 1)];
      for (const [v, t, dim] of side > 0 ? [[m0, t0, 0.75], [e0, t0, 1.1], [e1, t1, 1.1], [m0, t0, 0.75], [e1, t1, 1.1], [m1, t1, 0.75]] as const
        : [[m0, t0, 0.75], [e1, t1, 1.1], [e0, t0, 1.1], [m0, t0, 0.75], [m1, t1, 0.75], [e1, t1, 1.1]] as const) push(v, t, dim);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.computeVertexNormals();
  // Lean the normals upwards, so leaves catch the light together.
  const normal = g.attributes.normal;
  for (let i = 0; i < normal.count; i++) {
    const v = new THREE.Vector3(normal.getX(i), Math.abs(normal.getY(i)) + 0.7, normal.getZ(i)).normalize();
    normal.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

/** A leaf stalk that rises and then hangs over. */
export const arch = (a: number, out: number, up: number, drop: number, from: V = [0, 0, 0], n = 5): V[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return [from[0] + Math.sin(a) * out * t, from[1] + up * Math.sin(t * Math.PI * 0.75) - drop * t * t, from[2] + Math.cos(a) * out * t] as V;
  });
export const pointed = (w: number) => (t: number) => w * Math.sin(Math.min(1, t * 1.15 + 0.12) * Math.PI) ** 0.7 + 0.004;

export const BARK = '#4a382a';
export const PALE = '#7a6248';
export const MOSS = '#3c4f26';
export const GREENS = ['#2c4a26', '#35552a', '#274326', '#3f5c2c'];

export const hewn = (a: Shape, seed: number, r: number): Shape => {
  // A few flat faces cut into a lump.
  const planes = Array.from({ length: 9 }, (_, i) => new THREE.Vector3(rand(i + seed) - 0.5, rand(i + seed + 20) * 0.7 - 0.1, rand(i + seed + 40) - 0.5).normalize());
  return (x, y, z) => planes.reduce((d, n) => Math.max(d, n.x * x + n.y * y + n.z * z - r), a(x, y, z));
};
