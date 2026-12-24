/** Dead, pale trees, and a flock of parrots in one of them: they sit, repeat what they heard, and all fly up at once. */
import * as THREE from 'three';
import type { World } from '../../sim/game';
import { landHeight } from '../../sim/island';
import { flight, type Parrots } from '../../sim/twists/parrots';
import { makeBeast } from '../beasts';
import { hide } from '../hide';
import { rand, surface } from '../kit';
import { TRUNK as BARK } from '../patterns';
import { limb, melt, sculpt, type V } from '../sculpt';
import type { Night, Spark } from './index';

const { sin, cos, abs, max, min, PI } = Math;
const BIRDS = 11;
const BIG = 1.4;
/** Brighter than the shy ones on the roofs: one has to see from afar what sits there. */
const COATS = ['#ff6a4a', '#ffb23c', '#ff5a48', '#7fd06a', '#ff7c40'].map((c) => new THREE.Color(c).multiplyScalar(3.2).lerp(new THREE.Color(2, 2, 2), 0.35));
const FORK: V = [0.12, 2.7, 0.05];
/** Each from where it leaves the trunk to its tip, thick and thin. */
const BRANCHES: [V, V, number, number][] = [
  [FORK, [-1.5, 4.3, 0.5], 0.17, 0.07],
  [FORK, [1.55, 4.5, -0.35], 0.18, 0.07],
  [FORK, [0.35, 5.6, 0.3], 0.2, 0.07],
  [[0.2, 4, 0.1], [0.5, 4.8, 1.6], 0.12, 0.055],
  [[0.17, 3.4, 0.08], [-0.45, 4.9, -1.5], 0.13, 0.055],
  [[0.9, 3.6, -0.15], [2.1, 3.75, 0.6], 0.09, 0.05],
];
/** Branch, how far along, and which way it likes to look. */
const SEATS = [[0, 0.96], [0, 0.62], [1, 0.97], [1, 0.6], [2, 0.99], [2, 0.6], [3, 0.95], [3, 0.5], [4, 0.95], [4, 0.55], [5, 0.92]].map(([b, k], i) => {
  const [from, to, thick, thin] = BRANCHES[b];
  const at = (n: number) => from[n] + (to[n] - from[n]) * k;
  return { x: at(0), y: at(1) + (thick + (thin - thick) * k) * 0.8, z: at(2), yaw: (rand(i + 3) - 0.5) * 2.4 };
});

const dead = () => sculpt([{
  shape: melt(0.14, limb([0, -0.4, 0], [-0.06, 1.3, 0], 0.4, 0.27), limb([-0.06, 1.3, 0], FORK, 0.27, 0.22), ...[0, 2.2, 4.1].map((a) => limb([0, 0.25, 0], [sin(a) * 0.75, -0.2, cos(a) * 0.75], 0.2, 0.08)),
    ...BRANCHES.map(([a, b, r, s]) => limb(a, b, r, s))),
  color: '#8d8478', worn: BARK,
}], [-1.8, -0.45, -1.8], [2.4, 5.9, 1.9], 0.15);

export class ParrotScene implements Night {
  readonly root = new THREE.Group();
  spark?: Spark;
  private trees = new THREE.InstancedMesh(dead(), surface, 8);
  private birds: THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>;
  private a = new THREE.InstancedBufferAttribute(new Float32Array(BIRDS * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private b = new THREE.InstancedBufferAttribute(new Float32Array(BIRDS * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private o = new THREE.Object3D();
  private which = '';

  constructor() {
    const g = makeBeast('parrot', true, false);
    g.setAttribute('turnA', this.a).setAttribute('turnB', this.b);
    this.birds = new THREE.InstancedMesh(g, hide as THREE.Material, BIRDS);
    for (let i = 0; i < BIRDS; i++) this.birds.setColorAt(i, COATS[i % COATS.length]);
    this.birds.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.birds.frustumCulled = this.trees.frustumCulled = false;
    this.trees.castShadow = this.trees.receiveShadow = true;
    this.trees.count = 0;
    this.o.rotation.order = 'YXZ';
    this.root.add(this.trees, this.birds);
    this.root.visible = false;
  }

  /** Where this one sits in that tree. */
  private seat(t: Parrots, tree: number, i: number) {
    const { x, z, yaw } = t.trees[tree];
    const s = SEATS[i];
    const [n, c] = [sin(yaw), cos(yaw)];
    return { x: x + s.x * c + s.z * n, y: landHeight(x, z) + s.y, z: z - s.x * n + s.z * c, yaw: yaw + s.yaw };
  }

  update(world: World, camera: THREE.Camera, _dt: number, time: number): void {
    const t = world.twist?.name === 'parrots' ? world.twist : undefined;
    this.root.visible = !!t?.trees.length;
    if (!t?.trees.length) return;
    const { o } = this;
    // Only those the mist lets through.
    const seen = t.trees.filter((p) => Math.hypot(camera.position.x - p.x, camera.position.z - p.z) < 90);
    const which = seen.map((p) => p.x).join();
    if (this.which !== which) {
      this.which = which;
      this.trees.count = seen.length;
      seen.forEach(({ x, z, yaw }, i) => {
        o.position.set(x, landHeight(x, z), z);
        o.rotation.set(0, yaw, 0);
        o.scale.setScalar(1);
        o.updateMatrix();
        this.trees.setMatrixAt(i, o.matrix);
      });
      this.trees.instanceMatrix.needsUpdate = true;
    }
    const all = flight(t);
    const past = world.time - t.since;
    const said = t.says ? world.time - (t.said ?? -9) : 9;
    // Too far to see: the mist has them, flying or not.
    const near = [t.trees[t.on], t.trees[t.from]].some((p) => Math.hypot(camera.position.x - p.x, camera.position.z - p.z) < 95);
    this.birds.visible = near || past < all;
    if (!this.birds.visible) return;
    for (let i = 0; i < BIRDS; i++) {
      const late = rand(i + 40) * 0.8;
      const [from, to] = [this.seat(t, t.from, i), this.seat(t, t.on, i)];
      const k = all ? min(1, max(0, (past - late) / (all - 0.9))) : 1;
      const wing = time * (15 + rand(i + 9) * 4) + i;
      let [turn, nod, lift, tail] = [sin(time * 0.35 + i * 7) * 0.8, 0.1, 0, sin(time * 0.9 + i * 3) * 0.1];
      if (k > 0 && k < 1) {
        // Up in a cloud, each on its own way, and down again onto its branch.
        const up = sin(k * PI) ** 0.6;
        const wide = up * (2 + rand(i + 20) * 3.5);
        const round = time * 1.3 + (i / BIRDS) * PI * 2;
        const ease = k * k * (3 - 2 * k);
        const [dx, dz] = [to.x - from.x, to.z - from.z];
        o.position.set(from.x + dx * ease + sin(round) * wide, from.y + (to.y - from.y) * ease + up * (6 + rand(i + 30) * 5) + sin(wing) * 0.08, from.z + dz * ease + cos(round) * wide);
        o.rotation.set(0.75, Math.atan2(dx, dz) + cos(round) * 0.5, sin(round) * 0.3);
        [turn, nod, lift, tail] = [0, -0.5, 1.35 + sin(wing) * 0.85, 0.9];
      } else {
        const at = k > 0 ? to : from;
        // It looks at you now and then, and all of them bow and beat their wings when they speak.
        const speak = said < 1.7 ? abs(sin(min(1, said / 1.7) * PI * 3 + rand(i) * 0.9)) : 0;
        const settle = k >= 1 && all && past < all + 0.8 ? 1 - (past - all) / 0.8 : 0;
        // While they speak they all turn to you, lean over and open their wings.
        const face = Math.atan2(camera.position.x - at.x, camera.position.z - at.z);
        const talk = said < 2 ? min(1, said * 5, (2 - said) * 4) : 0;
        o.position.set(at.x, at.y + speak * 0.1, at.z);
        o.rotation.set(talk * 0.3 + speak * 0.2, at.yaw + Math.atan2(sin(face - at.yaw), cos(face - at.yaw)) * talk, 0);
        turn *= 1 - talk;
        [nod, lift] = [0.1 - talk * 0.5 + speak * 0.35, talk * 0.5 + speak * 0.8 + max(0, min(1, settle)) * (0.8 + sin(wing) * 0.5)];
      }
      o.scale.setScalar(BIG * (0.9 + rand(i + 60) * 0.22));
      o.updateMatrix();
      this.birds.setMatrixAt(i, o.matrix);
      this.a.setXYZW(i, turn, nod, lift, 0);
      this.b.setXYZW(i, 0, tail, 0, sin(time * 0.6 + i * 5) > 0.985 ? 1 : 0);
    }
    this.birds.instanceMatrix.needsUpdate = this.a.needsUpdate = this.b.needsUpdate = true;
  }
}
