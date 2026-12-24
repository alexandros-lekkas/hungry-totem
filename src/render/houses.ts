/**
 * Every building on the island in one call, and all their shadows in another. The walls and boards are sorted into blocks
 * of a few metres. The list of triangles holds the blocks in view, each as fine as its distance asks for, and behind them
 * the simple versions of the blocks the moon throws into view. It is put together again only when that changes.
 */
import * as THREE from 'three';
import { indoors } from './clay';
import { roomAt } from '../sim/island';
import { PLAIN, quality } from './quality';
import { stow } from './stow';
import { type Cut, fits, slim, zoomed } from './thrift';

interface Block {
  box: THREE.Box3;
  first: number;
  /** From fine to coarse, and how far each strays from the first, in metres. */
  lists: { list: Uint32Array; error: number }[];
  shade: Uint32Array;
  now: number;
  want: number;
  lit: boolean;
  away: number;
}

const WIDE = 9;
const NAMES = ['position', 'normal', 'color', 'rest'] as const;
const frustum = new THREE.Frustum();
const moon = new THREE.Frustum();
const both = new THREE.Matrix4();
const wide = new THREE.Box3();
const eye = new THREE.Vector3();

export class Houses {
  private blocks: Block[] = [];
  private shapes: THREE.BufferGeometry[] = [];
  private points = 0;
  private seen = 0;
  private dark = 0;
  private stale = true;
  private view = new Float64Array(11);
  private mesh?: THREE.Mesh;

  /** `reach`: from how many metres on the mist hides all of it, at the best quality. */
  constructor(private reach = Infinity) {}

  /** `cast` and `far`: how many numbers of the list of triangles throw shadows, and how many count from further off. */
  add(g: THREE.BufferGeometry, cast: number, far: number): void {
    for (const _ of this.adding(g, cast, far));
  }

  /** The same in steps, so that the page can draw in between. */
  *adding(g: THREE.BufferGeometry, cast: number, far: number): Generator<void, void> {
    const { position: p } = g.attributes;
    const index = g.index!.array;
    // Points that hang together stay together, so no wall opens where two blocks meet.
    const root = new Uint32Array(p.count);
    for (let i = 0; i < root.length; i++) root[i] = i;
    const top = (i: number) => {
      while (root[i] !== i) i = root[i] = root[root[i]];
      return i;
    };
    for (let i = 0; i < index.length; i += 3) for (let k = 1; k < 3; k++) {
      const a = top(index[i]);
      const b = top(index[i + k]);
      if (a < b) root[b] = a;
      else if (b < a) root[a] = b;
    }
    yield;
    const parts = new Map<number, { list: number[]; cast: number; far: number }>();
    for (let i = 0; i < index.length; i += 3) {
      const at = top(index[i]);
      const key = Math.floor(p.array[at * 3] / WIDE) * 4096 + Math.floor(p.array[at * 3 + 2] / WIDE);
      let part = parts.get(key);
      if (!part) parts.set(key, (part = { list: [], cast: 0, far: 0 }));
      part.list.push(index[i], index[i + 1], index[i + 2]);
      if (i < cast) part.cast += 3;
      if (i < far) part.far += 3;
    }
    // No point is in two parts, so one list of new numbers does for all of them.
    const to = new Int32Array(p.count).fill(-1);
    for (const part of parts.values()) {
      yield;
      const old: number[] = [];
      const list = new Uint32Array(part.list.length);
      for (let i = 0; i < list.length; i++) {
        const was = part.list[i];
        if (to[was] < 0) to[was] = old.push(was) - 1;
        list[i] = to[was];
      }
      const own = new THREE.BufferGeometry();
      for (const name of NAMES) {
        const a = g.attributes[name] as THREE.BufferAttribute;
        const { array, itemSize: size } = a;
        const data = new Float32Array(old.length * size);
        for (let n = 0; n < old.length; n++) for (let k = 0; k < size; k++) data[n * size + k] = array[old[n] * size + k];
        own.setAttribute(name, new THREE.BufferAttribute(data, size));
      }
      own.setIndex(new THREE.BufferAttribute(list, 1));
      const ready = shifted(list, this.points);
      const block: Block = { box: new THREE.Box3().setFromBufferAttribute(own.attributes.position as THREE.BufferAttribute), first: this.points, lists: [{ list: ready, error: 0 }], shade: ready.subarray(0, part.cast), now: -1, want: 0, lit: false, away: 0 };
      slim(own, { far: part.far, cast: part.cast, done: (cuts, plain) => {
        // Not the full list, which is here already.
        const part = (c: Cut) => shifted(plain.subarray(c.from, c.from + c.count), block.first);
        for (const c of cuts.seen) block.lists.push({ list: part(c), error: c.error });
        if (cuts.shade) block.shade = part(cuts.shade);
        this.stale = true;
      } });
      this.points += old.length;
      this.blocks.push(block);
      this.shapes.push(own);
    }
  }

  /** The same thing in many places, a little way into the ground. */
  spread(g: THREE.BufferGeometry, list: readonly { x: number; y: number; z: number; turn: number; scale: number }[], sink: number): void {
    const at = new THREE.Object3D();
    for (const o of list) {
      at.position.set(o.x, o.y - sink, o.z);
      at.rotation.y = o.turn;
      at.scale.setScalar(o.scale);
      at.updateMatrix();
      const own = g.clone().applyMatrix4(at.matrix);
      own.setIndex(new THREE.BufferAttribute(g.index!.array.slice(g.drawRange.start, Math.min(g.index!.count, g.drawRange.start + g.drawRange.count)), 1));
      own.setDrawRange(0, Infinity);
      // No two stones have the same moss: as in surface.ts for things drawn in a crowd.
      const { rest, color } = own.attributes as Record<string, THREE.BufferAttribute>;
      const v = (o.x + o.z) * 0.37;
      const odd = (v - Math.floor(v)) * 23;
      for (let k = 0; k < rest.count; k++) if (color.getW(k) > 5.5 && color.getW(k) < 6.5) rest.setXYZ(k, rest.getX(k) + odd, rest.getY(k) + odd, rest.getZ(k) + odd);
      // The wardrobe in a dark room is dark as well.
      const dark = indoors(roomAt(o.x, o.y, o.z));
      if (dark) for (let k = 0; k < color.count; k++) color.setW(k, color.getW(k) + dark);
      this.add(own, own.index!.count, own.index!.count);
    }
  }

  /** Once everything is added. */
  build(material: THREE.Material, depth: THREE.Material): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    for (const name of NAMES) {
      const size = this.shapes[0]?.attributes[name].itemSize ?? 3;
      const data = new Float32Array(this.points * size);
      this.shapes.forEach((s, i) => data.set(s.attributes[name].array, this.blocks[i].first * size));
      g.setAttribute(name, new THREE.BufferAttribute(data, size));
    }
    this.shapes = [];
    // All of it to begin with: animals look for a place to sit before anything is drawn.
    const most = this.blocks.reduce((n, b) => n + b.lists[0].list.length, 0);
    // Behind them what throws shadows, which only ever gets less.
    const index = new Uint32Array(most + this.blocks.reduce((n, b) => n + b.shade.length, 0));
    let at = 0;
    for (const b of this.blocks) at = put(index, at, b.lists[0].list);
    g.setIndex(new THREE.BufferAttribute(index, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, at);
    this.seen = at;
    const mesh = (this.mesh = new THREE.Mesh(g, material));
    mesh.name = 'houses';
    // These lists count among all points already, so nothing is to be added to them.
    mesh.userData.pieces = this.blocks.map(({ box, lists }) => ({ box, first: 0, lists: [lists[0].list] }));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.customDepthMaterial = depth;
    // Its blocks are looked at one by one.
    mesh.frustumCulled = false;
    mesh.onBeforeRender = (_r, _s, camera) => {
      this.update(camera);
      g.setDrawRange(0, this.seen);
    };
    mesh.onBeforeShadow = (_r, _o, camera, light) => {
      this.update(camera, light);
      g.setDrawRange(this.seen, this.dark);
    };
    mesh.onAfterShadow = () => g.setDrawRange(0, this.seen);
    stow(mesh, ['normal', 'color', 'rest']);
    return mesh;
  }

  private update(camera: THREE.Camera, light?: THREE.Camera): void {
    const e = camera.matrixWorld.elements;
    const p = camera.projectionMatrix.elements;
    const { view } = this;
    // Less than a step or two degrees: the spare metres below cover it.
    const still = !this.stale && Math.hypot(e[12] - view[0], e[13] - view[1], e[14] - view[2]) < 0.8 && e[8] * view[3] + e[9] * view[4] + e[10] * view[5] > (PLAIN ? 0.996 : 0.9993) && p[0] === view[6] && p[5] === view[7];
    const l = light?.matrixWorld.elements;
    const lit = !l || (!this.stale && Math.hypot(l[12] - view[8], l[13] - view[9], l[14] - view[10]) < 2);
    if (still && lit) return;
    view.set([e[12], e[13], e[14], e[8], e[9], e[10], p[0], p[5]]);
    if (l) view.set([l[12], l[13], l[14]], 8);
    frustum.setFromProjectionMatrix(both.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    if (light) moon.setFromProjectionMatrix(both.multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse));
    eye.set(e[12], e[13], e[14]);
    const lens = zoomed(camera);
    let changed = this.stale;
    for (const b of this.blocks) {
      const away = (b.away = b.box.distanceToPoint(eye) / lens);
      const miss = fits(away);
      const { lists } = b;
      b.want = 0;
      for (let i = 1; i < lists.length; i++) if (lists[i].error <= miss) b.want = i;
      wide.copy(b.box).expandByScalar(PLAIN ? 4 + away * 0.1 : 4);
      if (away > this.reach * quality.now.reach || !frustum.intersectsBox(wide)) b.want = -1;
      // What just left may stay for a moment.
      if (b.want !== b.now && b.want >= 0) changed = true;
      if (light) {
        // Further off the mist hides what is in the shade and what is not.
        const now = away < 45 * quality.now.reach && moon.intersectsBox(wide);
        if (now && !b.lit) changed = true;
        b.lit = now;
      }
    }
    // What is near is drawn first, here and among the plants, so the card does not colour what is then covered.
    this.mesh!.renderOrder = Math.min(this.blocks.reduce((n, b) => (b.want >= 0 ? Math.min(n, b.away) : n), 110), 110) / 110 - 2;
    if (!changed) return;
    this.stale = false;
    const g = this.mesh!.geometry;
    const index = g.index!;
    let at = 0;
    for (const b of [...this.blocks].sort((a, b) => a.away - b.away)) {
      b.now = b.want;
      if (b.now >= 0) at = put(index.array as Uint32Array, at, b.lists[b.now].list);
    }
    this.seen = at;
    for (const b of this.blocks) if (b.lit) at = put(index.array as Uint32Array, at, b.shade);
    this.dark = at - this.seen;
    index.clearUpdateRanges();
    index.addUpdateRange(0, at);
    index.needsUpdate = true;
  }
}

/** The same triangles, counted from where the block's points stand among all of them. */
const shifted = (list: ArrayLike<number>, first: number) => {
  const out = new Uint32Array(list.length);
  for (let k = 0; k < out.length; k++) out[k] = list[k] + first;
  return out;
};
function put(to: Uint32Array, at: number, list: Uint32Array): number {
  to.set(list, at);
  return at + list.length;
}
