/** The energy drink as it is seen: at the mouth, in the hand while one runs, and the hiccups after it. */
import * as THREE from 'three';
import { numberOf } from '../sim/gadgets';
import type { GameEvent, World } from '../sim/game';
import type { OnBelt } from './belt';
import type { Stage } from './effects';
import { join, shape, smooth, tube } from './kit';
import { Shape, look, type Particles } from './particles';
import type { V } from './sculpt';
import { SMOOTH } from './patterns';
import { PLAIN } from './surface';
import { inFist } from './toyhand';
import { holds } from './toyholds';

const { sin, cos, random, PI, min, max } = Math;
const rnd = (a: number, b: number) => a + random() * (b - a);
const MANY = PLAIN ? 0.5 : 1;
const [R, HIGH] = [0.056, 0.2];
const GULP = 1.05;

let whole: THREE.BufferGeometry | undefined;
function geometry(): THREE.BufferGeometry {
  if (whole) return whole;
  const [TEAL, TIN, HOT, DARK] = ['#1fb5a6', '#c9d2d6', '#ffe14d', '#123c44'];
  const band = (r: number, h: number) => new THREE.CylinderGeometry(r, r, h, 16, 1, true);
  const lip = [[R, 0.175], [0.045, 0.19], [0.048, 0.194], [0.048, HIGH], [0.041, HIGH], [0.04, 0.195], [0, 0.195]];
  const parts = [
    shape(band(R, 0.15), TEAL, SMOOTH, { at: [0, HIGH / 2, 0] }),
    shape(new THREE.LatheGeometry(lip.map(([x, y]) => new THREE.Vector2(x, y)), 16), TIN, SMOOTH),
    shape(tube(R, R * 0.8, 0.018, 16), TIN, SMOOTH, { at: [0, 0.016, 0] }),
    shape(tube(0.014, 0.014, 0.002, 8), DARK, SMOOTH, { at: [0, 0.195, -0.02] }),
    shape(new THREE.TorusGeometry(0.011, 0.004, 3, 10), '#eef8ff', SMOOTH, { at: [0, HIGH, 0.009], turn: [1.32, 0, 0], size: [1, 1.45, 1] }),
    shape(band(R + 0.001, 0.014), DARK, SMOOTH, { at: [0, 0.042, 0] }),
    shape(band(R + 0.001, 0.008), DARK, SMOOTH, { at: [0, HIGH - 0.038, 0] }),
  ];
  // A flash of lightning on either side, bent round the can.
  for (const face of [0, PI]) {
    const bolt = new THREE.Shape([[0.012, 0.05], [-0.026, -0.006], [-0.004, -0.004], [-0.014, -0.05], [0.026, 0.01], [0.004, 0.008]].map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(bolt, { depth: 0.004, bevelEnabled: false });
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const [x, z] = [p.getX(i), p.getZ(i)]; const a = x / R; p.setX(i, sin(a) * (R + 0.001 + z)); p.setZ(i, cos(a) * (R + 0.001 + z)); }
    g.computeVertexNormals();
    parts.push(shape(g.rotateY(face), HOT, SMOOTH, { at: [0, HIGH / 2, 0] }));
  }
  return (whole = join(parts).translate(0, -0.007, 0));
}
const make = (): THREE.Object3D => {
  const mesh = new THREE.Mesh(geometry(), smooth);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
};

/** How far the can is at the mouth, 0 to 1. */
const sips = (since: number) => min(1, since / 0.22) * (1 - min(1, max(0, (since - GULP) / 0.25)));
const mixed = (a: readonly number[], b: readonly number[], k: number): [number, number, number] => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/** The mouth, from the neck. The Captain's head is bigger, and his beard is in the way below it. */
const mouth = (p: { look: number }): V => (p.look % 8 === 7 ? [0.05, 0.27, 0.235] : [0.05, 0.17, 0.215]);

holds('drink', {
  // At the mouth, and then low before the hip, where the arm swings a little as they run.
  hand: (p, t, since) => mixed([0.27, -0.3 + 0.03 * sin(t * 11) * min(1, p.speed / 5), 0.25], mouth(p), sips(since)),
  elbow: 0.85,
  own: (_p, _t, since) => mixed([0.27, -0.2, 0.62], [0.05, -0.2, 0.36], sips(since)),
  grip: [0, HIGH * 0.42, 0], size: 1, ownSize: 0.72,
  turn: (_p, _t, since) => [-1.75 * sips(since), 0, 0],
  // The rim goes past under your eyes.
  ownTurn: (_p, _t, since) => [-0.6 * sips(since), 0, 0],
});
const spouts = new Map<number, THREE.Vector3>();
export const DRINK_WORN: OnBelt = {
  make, belt: 0.8,
  place(thing, person, p, _dt, time) {
    inFist('drink', thing, person, p, time);
    spouts.set(p.id, (spouts.get(p.id) ?? new THREE.Vector3()).set(0, HIGH, 0).multiply(thing.scale).applyQuaternion(thing.quaternion).add(thing.position));
  },
};

const FIZZ = look(Shape.bubble, '#8ff5e6', { bright: 1.3, life: [0.3, 0.6], size: [0.018, 0.034], drag: 2, gravity: -0.4, glow: 0.8, lit: 0.3 });
const DASH = look(Shape.line, '#6df0df', { bright: 1.3, alpha: 0.8, life: [0.16, 0.3], size: [0.012, 0.02], drag: 1, stretch: 0.12, glow: 1, lit: 0 });
const HIC = look(Shape.bubble, '#a8fff2', { bright: 1.2, life: [0.7, 1.3], size: [0.03, 0.065], drag: 2.4, gravity: -0.9, glow: 0.6, lit: 0.4 });

export class DrinkPlay {
  private due = 0;
  constructor(private dots: Particles) {}

  update(world: World, { camera, people }: Stage, dt: number): void {
    const on = numberOf('drink');
    this.due += dt * 22 * MANY;
    const now = Math.floor(this.due);
    this.due -= now;
    for (const p of world.players) {
      if (p.using !== on) { spouts.delete(p.id); continue; }
      const at = spouts.get(p.id);
      if (!at || Math.hypot(camera.position.x - p.x, camera.position.z - p.z) > 50) continue;
      for (let n = 0; n < now; n++) {
        this.dots.spawn(FIZZ, at.x, at.y, at.z, rnd(-0.3, 0.3) + p.vx * 0.5, rnd(0.2, 0.7), rnd(-0.3, 0.3) + p.vz * 0.5, people[p.id]?.first ? 0.5 : 1);
        // Their heels leave stripes.
        if (p.speed > 5.6 && p.grounded && !people[p.id]?.first) this.dots.spawn(DASH, p.x + rnd(-0.25, 0.25), p.y + rnd(0.1, 1.1), p.z + rnd(-0.25, 0.25), p.vx * 0.35, 0, p.vz * 0.35);
      }
    }
  }

  event(e: GameEvent, world: World, stage: Stage): void {
    if (e.type !== 'sound' || e.name !== 'hiccup') return;
    const p = world.players.find((q) => q.status === 'up' && Math.hypot(q.x - e.x, q.z - e.z) < 1.5);
    if (!p || Math.hypot(stage.camera.position.x - e.x, stage.camera.position.z - e.z) > 60) return;
    const person = stage.people[p.id] as Stage['people'][number] & { takes?(x: number, z: number): void };
    const [fx, fz] = [sin(p.yaw), cos(p.yaw)];
    // Whoever hides is heard, and not seen.
    if (p.hiding >= 0) return;
    person?.takes?.(-fx * 0.9, -fz * 0.9);
    const y = p.y + 1.28;
    for (let n = 0; n < 4 * MANY; n++) this.dots.spawn(HIC, p.x + fx * 0.34, y, p.z + fz * 0.34, fx * rnd(0.3, 1.1) + rnd(-0.3, 0.3), rnd(0.1, 0.8), fz * rnd(0.3, 1.1) + rnd(-0.3, 0.3), person?.first ? 0.5 : 1);
  }
}
