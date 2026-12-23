/** Whether anything really stands between two points, asked of the shapes as they are drawn: posts, lamps, leaves, roofs. */
import * as THREE from 'three';
import type { Piece } from '../render/quilt';

export type V = [number, number, number];
export type Sight = (from: V, to: V) => boolean;
export type Around = (x: number, z: number, r: number, pause: () => Promise<void> | void) => Promise<Sight>;

/** The triangles near one place, sorted into squares of a metre, so that a line only meets those on its way. */
class Near {
  private corner: number[] = [];
  private next: number[] = [];
  private tri: number[] = [];
  private head: Int32Array;
  private n: number;

  constructor(private x: number, private z: number, private r: number) {
    this.n = Math.ceil(r * 2);
    this.head = new Int32Array(this.n * this.n).fill(-1);
  }
  private cell(v: number): number {
    return Math.max(0, Math.min(this.n - 1, Math.floor(v)));
  }
  add(g: THREE.BufferGeometry, m: THREE.Matrix4, piece?: Piece): void {
    const at = g.attributes.position;
    const list = piece?.lists[0];
    const first = piece?.first ?? 0;
    const index = g.index;
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const [x0, z0] = [this.x - this.r, this.z - this.r];
    const start = list ? 0 : g.drawRange.start;
    const end = list ? list.length : Math.min(index ? index.count : at.count, start + g.drawRange.count);
    for (let i = start; i + 2 < end; i += 3) {
      [a, b, c].forEach((v, k) => v.fromBufferAttribute(at, list ? list[i + k] + first : index ? index.getX(i + k) : i + k).applyMatrix4(m));
      const [l, h] = [Math.min(a.x, b.x, c.x) - x0, Math.max(a.x, b.x, c.x) - x0];
      const [f, e] = [Math.min(a.z, b.z, c.z) - z0, Math.max(a.z, b.z, c.z) - z0];
      if (h < 0 || e < 0 || l >= this.n || f >= this.n) continue;
      const id = this.corner.length;
      this.corner.push(a.x, a.y, a.z, b.x - a.x, b.y - a.y, b.z - a.z, c.x - a.x, c.y - a.y, c.z - a.z);
      for (let j = this.cell(f); j <= this.cell(e); j++) for (let k = this.cell(l); k <= this.cell(h); k++) {
        this.next.push(this.head[j * this.n + k]);
        this.head[j * this.n + k] = this.tri.length;
        this.tri.push(id);
      }
    }
  }
  /** Möller and Trumbore, for every triangle in the squares under the line. */
  readonly sees: Sight = (from, to) => {
    const [dx, dy, dz] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    // Not the body itself, nor the ground under it.
    const far = 1 - 0.5 / Math.max(0.6, Math.hypot(dx, dy, dz));
    const { corner: q, n } = this;
    const [x, z] = [from[0] - this.x + this.r, from[2] - this.z + this.r];
    const steps = Math.ceil(Math.hypot(dx, dz) * far * 3) + 1;
    let old = -1;
    for (let s = 0; s <= steps; s++) {
      const [i, j] = [Math.floor(x + (dx * far * s) / steps), Math.floor(z + (dz * far * s) / steps)];
      if (i < 0 || j < 0 || i >= n || j >= n || j * n + i === old) continue;
      old = j * n + i;
      for (let e = this.head[old]; e >= 0; e = this.next[e]) {
        const o = this.tri[e];
        const [ux, uy, uz, vx, vy, vz] = [q[o + 3], q[o + 4], q[o + 5], q[o + 6], q[o + 7], q[o + 8]];
        const [px, py, pz] = [dy * vz - dz * vy, dz * vx - dx * vz, dx * vy - dy * vx];
        const det = ux * px + uy * py + uz * pz;
        if (Math.abs(det) < 1e-9) continue;
        const [tx, ty, tz] = [from[0] - q[o], from[1] - q[o + 1], from[2] - q[o + 2]];
        const u = (tx * px + ty * py + tz * pz) / det;
        if (u < 0 || u > 1) continue;
        const [cx, cy, cz] = [ty * uz - tz * uy, tz * ux - tx * uz, tx * uy - ty * ux];
        const v = (dx * cx + dy * cy + dz * cz) / det;
        if (v < 0 || u + v > 1) continue;
        const t = (vx * cx + vy * cy + vz * cz) / det;
        if (t > 0 && t < far) return false;
      }
    }
    return true;
  };
}

export function around(root: THREE.Object3D): Around {
  const solid: THREE.Mesh[] = [];
  /** Plants and houses are only in their shapes while they are in view. Whoever keeps them all says so in `userData`. */
  const every = (o: THREE.Mesh) => o.userData as { all?: Float32Array; pieces?: readonly Piece[] };
  root.updateMatrixWorld();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !(o.visible || every(o).all || every(o).pieces)) return;
    const material = (Array.isArray(o.material) ? o.material[0] : o.material) as THREE.Material;
    // Grass, light and smoke may be in the way.
    if (material.transparent || !material.depthWrite || material instanceof THREE.ShaderMaterial || o.name === 'grass') return;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    solid.push(o);
  });
  return async (x, z, r, pause) => {
    const near = new Near(x, z, r);
    const ball = new THREE.Sphere();
    const m = new THREE.Matrix4();
    const add = async (o: THREE.Mesh, m0 = m) => {
      ball.copy(o.geometry.boundingSphere!).applyMatrix4(m0);
      if (Math.hypot(ball.center.x - x, ball.center.z - z) > ball.radius + r * 1.42) return;
      near.add(o.geometry, m0);
      await pause();
    };
    for (const o of solid) {
      const { all, pieces } = every(o);
      if (all) {
        for (let i = 0; i < all.length; i += 16) await add(o, m.fromArray(all, i));
      } else if (pieces) {
        m.copy(o.matrixWorld);
        for (const p of pieces) {
          const { min, max } = p.box;
          if (max.x < x - r || min.x > x + r || max.z < z - r || min.z > z + r) continue;
          near.add(o.geometry, m, p);
          await pause();
        }
      } else if (o instanceof THREE.InstancedMesh) {
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, m);
          m.premultiply(o.matrixWorld);
          await add(o);
        }
      } else {
        m.copy(o.matrixWorld);
        await add(o);
      }
    }
    return near.sees;
  };
}
