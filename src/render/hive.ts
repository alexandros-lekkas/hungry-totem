/** The bees' nest as it is seen. Nest and bees are one mesh: each picture every bee is put where it flies. Far away they rest. */
import * as THREE from 'three';
import { SWARM, swarming } from '../sim/hive';
import { running } from '../sim/gadgets';
import type { World } from '../sim/game';
import type { OnBelt } from './belt';
import type { Stage } from './effects';
import { join, shape, smooth, tube } from './kit';
import { Shape, look, type Particles } from './particles';
import { SMOOTH, WORN } from './patterns';
import { PLAIN } from './surface';
import { inFist } from './toyhand';
import { holds } from './toyholds';

const { sin, cos, random, PI, min } = Math;
const rnd = (a: number, b: number) => a + random() * (b - a);
/** How many there are, and how many of them show while they are still at home. */
const ALL = PLAIN ? 22 : 36;
const HOME = 5;
const [WIDE, HIGH] = [0.135, 0.36];

/** One bee: a yellow front, a dark back, two wings. */
function bee(): THREE.BufferGeometry {
  const wing = (s: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.2, 0.1, s * 0.68, 0.5, 0.12, s * 0.62, 0.42, -0.3], 3));
    g.setIndex([0, 1, 2, 0, 2, 1]);
    g.computeVertexNormals();
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 2));
    return g;
  };
  const front = new THREE.OctahedronGeometry(0.42, 0).scale(0.85, 0.85, 1).translate(0, 0, 0.28);
  const back = new THREE.OctahedronGeometry(0.44, 0).scale(0.8, 0.8, 1.35).translate(0, 0, -0.35);
  return join([shape(front, '#ffb800', SMOOTH), shape(back, '#2a1a0c', SMOOTH), shape(wing(1), '#aebfc8', SMOOTH), shape(wing(-1), '#aebfc8', SMOOTH)]);
}

let one: Float32Array;
let nestLong = 0;
let whole: THREE.BufferGeometry | undefined;
function geometry(): THREE.BufferGeometry {
  if (whole) return whole;
  const [PAPER, PALE, DARK] = ['#ce8435', '#e7aa50', '#321b12'];
  // Each coil rolls into the next. Only the exposed edges need triangles.
  const rolls = [0.065, 0.103, 0.128, WIDE, 0.119, 0.085];
  const parts = rolls.map((r, n) => {
    const seam = (i: number) => Math.max(0, Math.min(rolls[i] ?? 0, rolls[i + 1] ?? 0) - 0.012);
    const profile = [[seam(n - 1), 0], [r - 0.007, 0.012], [r, 0.03], [r - 0.006, 0.047], [seam(n), 0.06]];
    const g = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 15);
    return shape(g, n % 2 ? PALE : PAPER, WORN, { at: [0, n * 0.06, 0] });
  });
  // A dark passage right through, with a rolled wax lip on both sides.
  for (const s of [-1, 1]) parts.push(
    shape(tube(0.034, 0.034, 0.014, 10), DARK, SMOOTH, { at: [0, 0.155, s * 0.125], turn: [PI / 2, 0, 0] }),
    shape(new THREE.TorusGeometry(0.038, 0.01, 4, 10), '#af6324', WORN, { at: [0, 0.155, s * 0.128] }),
  );
  parts.push(
    // The twig it hung from: one holds it by that.
    shape(tube(0.013, 0.017, 0.2, 6), '#5b4028', WORN, { at: [0, HIGH + 0.035, 0], turn: [0, 0, PI / 2 - 0.12] }),
    shape(tube(0.02, 0.034, 0.05, 7), PAPER, WORN, { at: [0, HIGH - 0.005, 0] }),
  );
  const nest = join(parts);
  nestLong = nest.attributes.position.count;
  const b = bee();
  one = (b.attributes.position.array as Float32Array).slice();
  whole = join([nest, ...Array.from({ length: ALL }, () => b.clone())]);
  return whole;
}

holds('hive', {
  // As far from the face as an arm goes, by its twig.
  hand: [0.34, 0.02, 0.44], elbow: 0.9, own: [0.3, -0.06, 0.82], grip: [0, HIGH + 0.035, 0], size: 0.9, ownSize: 0.8, throws: true, hangs: true,
  turn: (p, t) => [0.07 * sin(t * 4.1) - 0.015 * p.speed, 0, 0.06 * sin(t * 3.3 + 1)],
});
const EYE = new THREE.Vector3();
/** Each its own way round. */
const seed = (n: number, k: number) => { const v = sin(n * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };

/** `out`: 0 all at home, 1 the nest is gone and they are a cloud. */
function fly(mesh: THREE.Mesh, time: number, out: number, thin: number): void {
  const p = mesh.geometry.attributes.position as THREE.BufferAttribute;
  const at = p.array as Float32Array;
  const full = (mesh.userData.nest ??= at.slice(0, nestLong * 3)) as Float32Array;
  if (mesh.userData.gone !== out) {
    mesh.userData.gone = out;
    if (out) at.fill(0, 0, nestLong * 3); else at.set(full);
  }
  for (let n = 0; n < ALL; n++) {
    const from = (nestLong + (n * one.length) / 3) * 3;
    const [a, b, c, d] = [seed(n, 1), seed(n, 2), seed(n, 3), seed(n, 4)];
    const there = out ? n < ALL * thin : n < HOME;
    if (!there) { at.fill(0, from, from + one.length); continue; }
    // A bent ring round the middle that never comes back the same.
    const way = (t: number, v: number[]) => {
      const w = (3.4 + 4.2 * a) * (n % 2 ? 1 : -1);
      const r = out ? 0.28 + 0.62 * b : 0.19 + 0.09 * b;
      v[0] = cos(t * w + d * 6.3) * r + 0.13 * out * sin(t * 13 * (0.7 + c) + n);
      v[1] = (out ? (c - 0.5) * 1.25 : 0.05 + 0.25 * c) + (out ? 0.24 : 0.05) * sin(t * (5 + 3 * d) + n);
      v[2] = sin(t * w + d * 6.3) * r + 0.13 * out * cos(t * 11 * (0.7 + a) + n);
      return v;
    };
    const [x, y, z] = way(time, P);
    const [x1, , z1] = way(time + 0.02, Q);
    const l = Math.hypot(x1 - x, z1 - z) || 1;
    const [fx, fz] = [(x1 - x) / l, (z1 - z) / l];
    const size = (out ? 0.074 : 0.03) * (0.85 + 0.3 * c);
    const flap = sin(time * 90 + n * 2) * 0.5;
    for (let i = 0; i < one.length; i += 3) {
      const [bx, bz] = [one[i], one[i + 2]];
      const by = one[i + 1] * (Math.abs(bx) > 0.6 ? flap : 1);
      at[from + i] = x + (bx * fz + bz * fx) * size;
      at[from + i + 1] = y + by * size;
      at[from + i + 2] = z + (-bx * fx + bz * fz) * size;
    }
  }
  p.needsUpdate = true;
}
const [P, Q]: number[][] = [[0, 0, 0], [0, 0, 0]];

/** The world's own clock: also in a pocket somebody else draws. */
let now = 0;
const make = (): THREE.Object3D => {
  const mesh = new THREE.Mesh(geometry().clone(), smooth);
  mesh.castShadow = true;
  // The bees leave the box it was measured with.
  mesh.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.15, 0), 1.6);
  mesh.geometry.boundingBox = new THREE.Box3(new THREE.Vector3(-WIDE, 0, -WIDE), new THREE.Vector3(WIDE, HIGH, WIDE));
  fly(mesh, 0, 0, 1);
  return mesh;
};
export const HIVE_WORN: OnBelt = {
  make, belt: 0.62,
  place(thing, person, p, _dt, time) {
    inFist('hive', thing, person, p, time);
  },
  play(i, thing, _dots, camera, _dt, time) {
    const mesh = thing as THREE.Mesh;
    const on = swarming(i);
    mesh.castShadow = !on;
    if (on) {
      // They do not lean with the nest.
      thing.quaternion.identity();
      thing.scale.setScalar(1);
    }
    if (EYE.copy(camera.position).distanceTo(thing.position) > (on ? 90 : 25)) return;
    // The last ones go one by one.
    fly(mesh, time, on ? 1 : 0, on ? min(1, i.stuck / 0.9) : 1);
  },
};

const BITS = look(Shape.chip, '#b98a4c', { life: [0.7, 1.3], size: [0.03, 0.07], gravity: 9, drag: 1.2, spin: 12 });
const DUST = look(Shape.puff, '#d9b273', { alpha: 0.7, life: [0.3, 0.6], size: [0.2, 0.34], grow: 2.2, drag: 3, lit: 0.8 });

export class HivePlay {
  private broke = new Set<number>();
  constructor(private dots: Particles) {}

  update(world: World, { items, camera }: Stage, _dt: number): void {
    now = world.time;
    for (const p of world.players) {
      const i = world.items[p.gadget];
      const thing = i?.kind === 'hive' ? (items[i.id] as THREE.Mesh | undefined) : undefined;
      if (thing?.visible && EYE.copy(camera.position).distanceTo(thing.position) < 25) fly(thing, now, 0, 1);
    }
    for (const i of world.items) {
      if (i.kind !== 'hive') continue;
      if (!swarming(i)) { if (!running(i)) this.broke.delete(i.id); continue; }
      if (this.broke.has(i.id)) continue;
      this.broke.add(i.id);
      if (i.stuck < SWARM - 1) continue;
      for (let n = 0; n < (PLAIN ? 10 : 20); n++) { const a = rnd(0, PI * 2), v = rnd(1, 4.5); this.dots.spawn(BITS, i.x, i.y + 0.1, i.z, cos(a) * v, rnd(1, 4), sin(a) * v, 1, i.y - 0.25); }
      for (let n = 0; n < 5; n++) this.dots.spawn(DUST, i.x + rnd(-0.2, 0.2), i.y + 0.15, i.z + rnd(-0.2, 0.2), rnd(-1, 1), rnd(0.2, 1), rnd(-1, 1));
    }
  }
}
