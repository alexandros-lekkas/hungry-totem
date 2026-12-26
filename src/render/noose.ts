/**
 * The rope loops on the roads (sim/noose.ts): a young tree bent down to each, and whoever hangs from it. The tree is bent here point by
 * point while it moves, and not at all while it rests. The body is only drawn up there: the rules have it on the ground.
 */
import * as THREE from 'three';
import type { Player, World } from '../sim/game';
import { TREE, nooseOf, sprung, type Noose } from '../sim/noose';
import { Clay, clayed, shadowy, type P3 } from './clay';
import { MOSSY, TRUNK } from './patterns';

const { min, max, sin, cos } = Math;
const LONG = 4.8;
/** How far it is bent: tied down, with somebody on it, and free. */
const [TIED, LADEN, FREE] = [2.62, 1.36, 0.42];
const ROPE = '#b39d6c';
const FAR = 75;
/** Seconds from the rope to the ground, and until they are over their back and on their feet. */
const [DOWN, ROLLED] = [0.3, 0.66];
const UP = new THREE.Vector3(0, 1, 0);

/** Its tip, from the foot of the tree: how far over the road and how high. */
const tip = (bend: number): [number, number] => [(LONG * (1 - cos(bend))) / bend, (LONG * sin(bend)) / bend];

const mesh = (c: Clay): THREE.Mesh => {
  const m = new THREE.Mesh(c.geometry(), clayed);
  m.castShadow = m.receiveShadow = true;
  m.customDepthMaterial = shadowy;
  return m;
};

/** Standing straight. x is the way it will bend. */
function sapling(c: Clay): void {
  c.tube([[0, -0.25, 0], [0.02, LONG * 0.3, 0.03], [-0.02, LONG * 0.65, -0.03], [0, LONG, 0]], (t) => 0.075 - 0.05 * t, { color: '#5b4a35', pattern: TRUNK, sides: 7, steps: 16 });
  for (let i = 0; i < 9; i++) {
    const y = LONG * (0.34 + i * 0.07);
    const a = i * 2.4;
    const l = c.rand(0.45, 0.8) * (1.15 - y / LONG / 1.6);
    const at = (t: number): P3 => [cos(a) * l * t, y + 0.32 * l * t, sin(a) * l * t];
    c.tube([at(0), at(0.5), at(1)], (t) => 0.02 - 0.012 * t, { color: '#5b4a35', pattern: TRUNK, sides: 4, steps: 3 });
    c.ivy(() => { const p = at(c.rand(0.3, 1.1)); return { p: [p[0] + c.rand(-0.09, 0.09), p[1] + c.rand(-0.05, 0.12), p[2] + c.rand(-0.09, 0.09)], n: [cos(a) * 0.5 + c.rand(-0.4, 0.4), 0.8, sin(a) * 0.5 + c.rand(-0.4, 0.4)] }; }, 7, 0.24);
  }
  c.blob([0, -0.02, 0], [0.3, 0.12, 0.28], { color: '#4b5a2c', pattern: MOSSY, fine: 8 });
}

const ring = (c: Clay, r: number, y: number, thick: number): Clay =>
  c.tube(Array.from({ length: 13 }, (_, i) => [cos((i / 12) * 6.2832) * r, y + 0.02 * sin(i * 2.1), sin((i / 12) * 6.2832) * r] as P3), thick, { color: ROPE, sides: 5, steps: 24 });

/** The loop itself, half under leaves that lie too close together to have fallen there. */
function loop(c: Clay): void {
  ring(c, 0.4, 0.035, 0.022);
  c.beam([-0.48, -0.1, 0], [-0.44, 0.17, 0.02], 0.055, 0.05, { color: '#7a6040' });
  c.ivy(() => { const [a, r] = [c.rand(0, 6.28), Math.sqrt(c.rand()) * 0.62]; return { p: [cos(a) * r, 0.03 + c.rand(0, 0.05), sin(a) * r], n: [c.rand(-0.3, 0.3), 1, c.rand(-0.3, 0.3)] }; }, 46, 0.2);
  // Two turns around the stake show which end is tied.
  for (const y of [0.066, 0.105]) c.tube([[-0.4, y, -0.06], [-0.49, y, -0.04], [-0.51, y, 0.04], [-0.4, y, 0.08]], 0.023, { color: ROPE, sides: 5, steps: 6 });
}

class Bent {
  readonly root = new THREE.Group();
  private tree: THREE.Mesh;
  readonly set: THREE.Mesh;
  private cord: THREE.Mesh;
  private knot: THREE.Mesh;
  private stands: Float32Array;
  private faces: Float32Array;
  private bend = -1;
  /** Where the rope ends, in the world. */
  readonly end = new THREE.Vector3();
  readonly top = new THREE.Vector3();

  constructor(private n: Noose, seed: number, ground: (x: number, z: number) => number) {
    const c = new Clay(700 + seed);
    sapling(c);
    this.tree = mesh(c);
    const foot = { x: n.x + sin(n.turn) * TREE, z: n.z + cos(n.turn) * TREE };
    this.tree.position.set(foot.x, ground(foot.x, foot.z), foot.z);
    this.tree.rotation.y = n.turn + Math.PI / 2;
    this.stands = (this.tree.geometry.getAttribute('position').array as Float32Array).slice();
    this.faces = (this.tree.geometry.getAttribute('normal').array as Float32Array).slice();
    // Everywhere it can bend to.
    this.tree.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(1.4, 2, 0), 4.2);
    const l = new Clay(720 + seed);
    loop(l);
    this.set = mesh(l);
    this.set.position.set(n.x, n.y, n.z);
    this.set.rotation.y = n.turn + Math.PI / 2;
    this.set.castShadow = false;
    this.cord = mesh(new Clay(740).tube([[0, 0, 0], [0, 0.5, 0], [0, 1, 0]], 0.018, { color: ROPE, sides: 5 }));
    this.knot = mesh(ring(new Clay(741), 0.075, 0, 0.022));
    this.root.add(this.tree, this.set, this.cord, this.knot);
  }

  /** Guests get a new list whenever one goes off. */
  take(n: Noose): void { this.n = n; }

  private shape(bend: number): void {
    if (Math.abs(bend - this.bend) < 0.002) return;
    this.bend = bend;
    const { stands, faces } = this;
    const at = this.tree.geometry.getAttribute('position') as THREE.BufferAttribute;
    const to = this.tree.geometry.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < at.count; i++) {
      const [x, y, z] = [stands[i * 3], stands[i * 3 + 1], stands[i * 3 + 2]];
      const a = bend * max(0, y / LONG);
      const [s, c] = [sin(a), cos(a)];
      const [cx, cy] = y > 0 ? [(LONG * (1 - c)) / bend, (LONG * s) / bend] : [0, y];
      at.setXYZ(i, cx + x * c, cy - x * s, z);
      const [nx, ny] = [faces[i * 3], faces[i * 3 + 1]];
      to.setXYZ(i, nx * c + ny * s, ny * c - nx * s, faces[i * 3 + 2]);
    }
    at.needsUpdate = to.needsUpdate = true;
  }

  /** `ankle`: where the rope holds somebody. */
  update(time: number, eye: THREE.Vector3, ankle: THREE.Vector3 | undefined): void {
    const { n, top, end, tree } = this;
    this.root.visible = Math.hypot(eye.x - n.x, eye.z - n.z) < FAR;
    if (!this.root.visible) return;
    const up = sprung(n, time);
    const rest = n.off && !ankle ? FREE : LADEN;
    // Freed of the weight it goes up the rest of the way by itself.
    this.eased = n.off ? this.eased + (rest - this.eased) * (1 - Math.exp(-7 * min(0.1, max(0, time - this.last)))) : LADEN;
    this.last = time;
    this.shape(n.off ? TIED + (this.eased - TIED) * up + (ankle ? 0.05 * sin(time * 2.3) : 0) : TIED);
    const [out, high] = tip(this.bend);
    top.set(tree.position.x - sin(n.turn) * out, tree.position.y + high, tree.position.z - cos(n.turn) * out);
    if (ankle) end.copy(ankle);
    else if (n.off) end.set(top.x + 0.12 * sin(time * 1.3), top.y - 0.75, top.z + 0.1 * sin(time * 1.7));
    else end.set(n.x + sin(n.turn) * 0.44, n.y + 0.12, n.z + cos(n.turn) * 0.44);
    this.cord.position.copy(end);
    this.cord.scale.set(1, max(0.05, WAY.copy(top).sub(end).length()), 1);
    this.cord.quaternion.setFromUnitVectors(UP, WAY.normalize());
    this.knot.visible = !!n.off;
    this.knot.position.copy(end);
    // The leaves fly off with whoever stood on them: a bare road is what stays.
    this.set.visible = !n.off;
  }
  private eased = LADEN;
  private last = 0;
}
const WAY = new THREE.Vector3();
const [FLIP, SWAY, SPIN, BACK] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
const [FROM, TO, OFF] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

export class NooseScene {
  readonly root = new THREE.Group();
  private list: Bent[];
  /** Who hangs or is coming down: how high, how fast it falls, and since when. */
  private hung = new Map<number, { up: number; fall: number; n: Noose; at: THREE.Vector3; mid: THREE.Vector3 }>();

  constructor(world: World, ground: (x: number, z: number) => number) {
    this.list = (world.nooses ?? []).map((n, i) => new Bent(n, i, ground));
    for (const b of this.list) this.root.add(b.root);
  }

  /** The loop on the ground, to be lit when it can be undone. */
  thing(id: number): THREE.Object3D | undefined { return this.list[id]?.set; }

  /** As `p`, but told to motion.ts that it hangs. */
  pose(world: World, p: Player): Player {
    const n = nooseOf(world, p);
    const h = n ? undefined : this.hung.get(p.id);
    if (h && p.limp <= 0 && p.status === 'up') return { ...p, hung: world.time - h.n.off, tucked: min(1, h.fall / DOWN) } as Player;
    return n && world.time - n.off > 0.05 ? { ...p, hung: world.time - n.off } as Player : p;
  }

  /** After the body has its pose: up by one foot, and round. `hand` is where the lantern hangs. */
  lift(world: World, p: Player, root: THREE.Object3D, hand: THREE.Vector3, size: number, dt: number, time: number): void {
    const n = nooseOf(world, p);
    let h = this.hung.get(p.id);
    if (!n && !h) return;
    if (!h) this.hung.set(p.id, (h = { up: 0, fall: 0, n: n!, at: new THREE.Vector3(), mid: new THREE.Vector3() }));
    if (n) Object.assign(h, { n, up: sprung(n, world.time), fall: 0 });
    else {
      h.fall += dt;
      // Knocked out of it, physics has the body.
      if (h.fall >= ROLLED || p.limp > 0 || p.status !== 'up') return void this.hung.delete(p.id);
      return this.roll(h, root, hand, size, world.time);
    }
    const { up, at } = h;
    // The ankle, on the ground and up there.
    OFF.set(0.1, 0.1, 0).multiplyScalar(size);
    FROM.copy(OFF).applyQuaternion(root.quaternion).add(root.position);
    const [out, high] = tip(LADEN);
    TO.set(h.n.x + sin(h.n.turn) * (TREE - out), h.n.y + min(high - 0.35, 1.8 * size + 0.75), h.n.z + cos(h.n.turn) * (TREE - out));
    TO.y = FROM.y + (TO.y - FROM.y) * up;
    const go = min(1, up);
    TO.x = FROM.x + (TO.x - FROM.x) * go;
    TO.z = FROM.z + (TO.z - FROM.z) * go;
    const t = max(0, world.time - h.n.off);
    const wild = 0.09 + 0.4 * Math.exp(-t * 0.7);
    FLIP.setFromAxisAngle(OFF.set(1, 0, 0), -Math.PI * go);
    SWAY.setFromEuler(EULER.set(wild * sin(time * 2.6) * go, 0, wild * 0.8 * sin(time * 2.1 + 1) * go));
    SPIN.setFromAxisAngle(UP, (0.75 * sin(t * 0.8) + 0.25 * sin(t * 2.1)) * go);
    BACK.copy(root.quaternion).invert();
    const turn = SWAY.multiply(SPIN).multiply(root.quaternion.clone()).multiply(FLIP);
    // The hand goes round with the rest.
    hand.sub(root.position).applyQuaternion(BACK).applyQuaternion(turn);
    root.quaternion.copy(turn);
    root.position.copy(OFF.set(0.1, 0.1, 0).multiplyScalar(size)).applyQuaternion(turn).negate().add(TO);
    hand.add(root.position);
    at.copy(TO);
    h.mid.copy(MIDDLE).multiplyScalar(size).applyQuaternion(turn).add(root.position);
  }

  /** Down on the hands, over the back and into a crouch: turned about the middle of the body, not about the ankle. */
  private roll(h: { fall: number; n: Noose; at: THREE.Vector3; mid: THREE.Vector3 }, root: THREE.Object3D, hand: THREE.Vector3, size: number, time: number): void {
    const [down, over] = [min(1, h.fall / DOWN), max(0, (h.fall - DOWN) / (ROLLED - DOWN))];
    const soft = (k: number) => k * k * (3 - 2 * k);
    const t = max(0, time - h.n.off), left = 1 - soft(min(1, h.fall / ROLLED));
    FLIP.setFromAxisAngle(OFF.set(1, 0, 0), -Math.PI * (1 - 0.22 * down * down - 0.78 * (1 - (1 - over) ** 1.7)));
    SPIN.setFromAxisAngle(UP, (0.75 * sin(t * 0.8) + 0.25 * sin(t * 2.1)) * left);
    BACK.copy(root.quaternion).invert();
    const turn = SPIN.multiply(root.quaternion.clone()).multiply(FLIP);
    // Where the middle is: falling from where it hung, low while the back is on the ground, then over the feet.
    const end = OFF.copy(MIDDLE).multiplyScalar(size).applyQuaternion(root.quaternion).add(root.position);
    const low = root.position.y + 0.4 * size;
    const y = down < 1 ? h.mid.y + (low - h.mid.y) * down * (0.35 + 0.65 * down) : low + (end.y - low) * soft(over);
    TO.set(end.x + (h.mid.x - end.x) * left, y, end.z + (h.mid.z - end.z) * left);
    hand.sub(root.position).applyQuaternion(BACK).applyQuaternion(turn);
    root.quaternion.copy(turn);
    root.position.copy(MIDDLE).multiplyScalar(size).applyQuaternion(turn).negate().add(TO);
    hand.add(root.position);
  }

  update(world: World, eye: THREE.Vector3): void {
    this.list.forEach((b, i) => {
      const n = world.nooses?.[i];
      if (!n) return;
      b.take(n);
      const h = n.who >= 0 && nooseOf(world, world.players[n.who]) ? this.hung.get(n.who) : undefined;
      b.update(world.time, eye, h?.at);
    });
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }
}
const EULER = new THREE.Euler();
/** Of a body rolled up, from the ground under its feet. */
const MIDDLE = new THREE.Vector3(0, 0.5, 0.08);
