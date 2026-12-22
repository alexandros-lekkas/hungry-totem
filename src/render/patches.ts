/**
 * A wide sheet that moves along with the camera, drawn only where it is needed: its triangles are sorted into squares,
 * and the list of triangles holds only the squares that somebody could see. It never changes what is on the screen.
 */
import * as THREE from 'three';

interface Patch { x: number; z: number; /** Half its width. */ r: number; list: Uint32Array; needed: boolean }

const frustum = new THREE.Frustum();
const both = new THREE.Matrix4();
const box = new THREE.Box3();
/** Metres a square may reach past its edge: waves lean over, and small turns of the head need no new list. */
const SPARE = 5;

export class Patches {
  private patches: Patch[] = [];
  private at = new THREE.Vector2(1e9, 0);
  private look = new THREE.Vector3();
  private eye = new THREE.Vector3(1e9, 0, 0);
  private lens = 0;

  /** `needed`: whether there is anything to see of the sheet in this square of the world. Asked again after every `renew`. */
  constructor(private mesh: THREE.Mesh, private needed: (x: number, z: number, r: number) => boolean) {
    const { geometry: g } = mesh;
    const p = g.attributes.position;
    const index = g.index!;
    const lists = new Map<string, { x: number; z: number; r: number; list: number[] }>();
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      const x = (p.getX(a) + p.getX(b) + p.getX(c)) / 3;
      const z = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3;
      const far = Math.max(Math.abs(x), Math.abs(z));
      const wide = far < 24 ? 8 : far < 48 ? 16 : 24;
      const [mx, mz] = [(Math.floor(x / wide) + 0.5) * wide, (Math.floor(z / wide) + 0.5) * wide];
      const key = `${mx},${mz},${wide}`;
      const patch = lists.get(key) ?? { x: mx, z: mz, r: wide / 2, list: [] };
      patch.list.push(a, b, c);
      lists.set(key, patch);
    }
    this.patches = [...lists.values()].map((o) => ({ ...o, list: Uint32Array.from(o.list), needed: true }));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(index.count), 1).setUsage(THREE.DynamicDrawUsage));
    mesh.onBeforeRender = (_r, _s, camera) => this.update(camera as THREE.PerspectiveCamera);
  }

  /** The world under the sheet is another one. */
  renew(): void {
    this.at.x = 1e9;
  }

  private update(camera: THREE.PerspectiveCamera): void {
    const { x, z } = this.mesh.position;
    const e = camera.matrixWorld.elements;
    const lens = camera.projectionMatrix.elements[0] + camera.projectionMatrix.elements[5] * 7;
    const moved = this.at.x !== x || this.at.y !== z;
    if (!moved && lens === this.lens && -(e[8] * this.look.x + e[9] * this.look.y + e[10] * this.look.z) > 0.9997 && Math.hypot(e[12] - this.eye.x, e[13] - this.eye.y, e[14] - this.eye.z) < 0.8) return;
    this.lens = lens;
    this.look.set(-e[8], -e[9], -e[10]);
    this.eye.set(e[12], e[13], e[14]);
    if (moved) {
      this.at.set(x, z);
      for (const p of this.patches) p.needed = this.needed(p.x + x, p.z + z, p.r);
    }
    frustum.setFromProjectionMatrix(both.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const { geometry: g } = this.mesh;
    const index = g.index!;
    let n = 0;
    for (const p of this.patches) {
      if (!p.needed) continue;
      const r = p.r + SPARE;
      box.min.set(p.x + x - r, -SPARE, p.z + z - r);
      box.max.set(p.x + x + r, SPARE, p.z + z + r);
      if (!frustum.intersectsBox(box)) continue;
      (index.array as Uint32Array).set(p.list, n);
      n += p.list.length;
    }
    index.clearUpdateRanges();
    index.addUpdateRange(0, n);
    index.needsUpdate = true;
    g.setDrawRange(0, n);
  }
}
