/**
 * Many pieces that never move and share a material, drawn in one call. All their points lie in one shape. The list of
 * triangles is put together from the pieces in view, each as fine as its distance asks for, and only when that changes.
 */
import * as THREE from 'three';

export interface Piece {
  /** The room it takes. */
  box: THREE.Box3;
  /** Its triangles from fine to coarse, as numbers of its own points. */
  lists: readonly ArrayLike<number>[];
  /** Where its points start in the shape. */
  first: number;
}

const frustum = new THREE.Frustum();
const both = new THREE.Matrix4();
const wide = new THREE.Box3();

export class Quilt {
  readonly mesh: THREE.Mesh;
  /** Which list of each piece is in the shape now, or -1. */
  private now: Int8Array;
  private want: Int8Array;

  constructor(g: THREE.BufferGeometry, material: THREE.Material, readonly pieces: Piece[]) {
    this.now = new Int8Array(pieces.length).fill(-1);
    this.want = new Int8Array(pieces.length);
    const most = pieces.reduce((n, p) => n + p.lists[0].length, 0);
    const index = new Uint32Array(most);
    let at = 0;
    // All of it to begin with, for whoever feels for the ground before it is drawn.
    for (const { lists: [list], first } of pieces) for (let k = 0; k < list.length; k++) index[at++] = list[k] + first;
    g.setIndex(new THREE.BufferAttribute(index, 1).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.userData.pieces = pieces;
    // Its pieces are looked at one by one.
    this.mesh.frustumCulled = false;
  }

  /** `pick`: which list a piece should use now. */
  update(camera: THREE.Camera, pick: (piece: Piece, i: number) => number): void {
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(both.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const { now, want, pieces } = this;
    let changed = false;
    pieces.forEach((p, i) => {
      want[i] = pick(p, i);
      // What is in view must be there, and right. What just left may stay a moment.
      if (now[i] !== want[i] && (now[i] >= 0 || frustum.intersectsBox(p.box))) changed = true;
    });
    if (!changed) return;
    const { geometry: g } = this.mesh;
    const index = g.index!;
    let at = 0;
    pieces.forEach((p, i) => {
      // A little more than can be seen, so not every small turn does this again.
      now[i] = frustum.intersectsBox(wide.copy(p.box).expandByScalar(5)) ? want[i] : -1;
      if (now[i] < 0) return;
      const list = p.lists[now[i]];
      for (let k = 0; k < list.length; k++) index.array[at + k] = list[k] + p.first;
      at += list.length;
    });
    index.clearUpdateRanges();
    index.addUpdateRange(0, at);
    index.needsUpdate = true;
    g.setDrawRange(0, at);
  }
}
