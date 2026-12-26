/** The swap coin as it is seen: held up it glints, in the air it spins, and where two people change places there is a puff. */
import * as THREE from 'three';
import { aimsAt, flips } from '../sim/coin';
import { numberOf } from '../sim/gadgets';
import type { GameEvent, World } from '../sim/game';
import { landHeight } from '../sim/island';
import type { OnBelt } from './belt';
import type { Stage } from './effects';
import { join, shape, smooth, tube } from './kit';
import { Shape, look, type Particles } from './particles';
import { SMOOTH, WORN } from './patterns';
import { PLAIN } from './surface';
import { inFist } from './toyhand';
import { holds } from './toyholds';

const { sin, cos, random, PI, abs } = Math;
const rnd = (a: number, b: number) => a + random() * (b - a);
const MANY = PLAIN ? 0.5 : 1;
/** Its middle, over the edge one holds it by. */
const R = 0.115;

let whole: THREE.BufferGeometry | undefined;
function geometry(): THREE.BufferGeometry {
  if (whole) return whole;
  const [GOLD, DARK, PALE] = ['#e2a83c', '#7c4f1c', '#ffd876'];
  const parts = [
    shape(tube(R, R, 0.02, 28), GOLD, WORN, { at: [0, R, 0], turn: [PI / 2, 0, 0] }),
    shape(new THREE.TorusGeometry(R - 0.006, 0.0125, 6, 28), PALE, SMOOTH, { at: [0, R, 0] }),
  ];
  // On either side two little people, one on their feet and one on their head, and a line between them.
  for (const face of [1, -1]) {
    const z = face * 0.012;
    parts.push(shape(new THREE.BoxGeometry(0.008, 0.15, 0.008), DARK, SMOOTH, { at: [0, R, z], turn: [0, 0, -0.5] }));
    for (const up of [1, -1]) {
      const [x, y] = [-0.04 * up, R + 0.012 * up];
      parts.push(
        shape(new THREE.CylinderGeometry(0.0165, 0.0165, 0.012, 10), DARK, SMOOTH, { at: [x, y + 0.034 * up, z], turn: [PI / 2, 0, 0] }),
        shape(new THREE.CylinderGeometry(0.012, 0.024, 0.05, 6), DARK, SMOOTH, { at: [x, y - 0.012 * up, z], turn: [0, 0, up > 0 ? 0 : PI], size: 1 }),
      );
    }
  }
  return (whole = join(parts));
}
const make = (): THREE.Object3D => {
  const mesh = new THREE.Mesh(geometry(), smooth);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
};

holds('coin', {
  // Up beside the head, clear of any brim, and it turns between the fingers.
  hand: [0.36, 0.1, 0.36], elbow: 1.05, own: [0.26, -0.1, 0.62], grip: [0, 0.012, 0], size: 1, ownSize: 0.72, throws: true,
  turn: (_p, t) => [0, 0.55 * sin(t * 3.1), 0],
});
const held = new Map<number, THREE.Vector3>();
const TURN = new THREE.Quaternion();
const UP = new THREE.Vector3(1, 0, 0);
export const COIN_WORN: OnBelt = {
  make, belt: 0.72,
  place(thing, person, p, _dt, time) {
    inFist('coin', thing, person, p, time);
    held.set(p.id, (held.get(p.id) ?? new THREE.Vector3()).set(0, R, 0.02).multiply(thing.scale).applyQuaternion(thing.quaternion).add(thing.position));
  },
  play(i, thing, _dots, _camera, _dt, time) {
    if (!flips(i)) return;
    // Head over heels, about its middle.
    TURN.setFromAxisAngle(UP, time * 23);
    thing.quaternion.copy(TURN);
    thing.position.y += R;
    thing.position.sub(AT.set(0, R, 0).applyQuaternion(TURN));
  },
};
const AT = new THREE.Vector3();

const GLINT = look(Shape.glow, '#ffe08a', { bright: 1.5, life: [0.08, 0.14], size: [0.05, 0.09], grow: 0.4, glow: 1, lit: 0 });
const MOTE = look(Shape.glow, '#ffc64a', { bright: 1.5, life: [0.25, 0.5], size: [0.018, 0.034], grow: 0.2, drag: 1.5, gravity: 0.6, glow: 1, lit: 0 });
const CLOUD = look(Shape.puff, '#b4bfd8', { alpha: 0.8, life: [0.35, 0.75], size: [0.3, 0.5], grow: 2.6, drag: 3.4, gravity: -0.5, glow: 0.12, lit: 0.6 });
const RING = look(Shape.ring, '#ffcf5a', { bright: 1.3, alpha: 0.9, life: [0.3, 0.4], size: [0.4, 0.5], grow: 5, glow: 1, lit: 0 });

export class CoinPlay {
  private due = 0;
  constructor(private dots: Particles) {}

  update(world: World, { items, camera, people }: Stage, dt: number): void {
    const on = numberOf('coin');
    this.due += dt * 26 * MANY;
    const now = Math.floor(this.due);
    this.due -= now;
    for (const p of world.players) {
      const at = p.using === on ? held.get(p.id) : undefined;
      if (p.using !== on) held.delete(p.id);
      if (!at || Math.hypot(camera.position.x - at.x, camera.position.z - at.z) > 60) continue;
      // It catches the light each time it faces you. He sees that too, and has a moment to get behind something.
      const shine = abs(sin(world.time * 3.1)) ** 8;
      if (shine > 0.05) this.dots.pin(GLINT, at.x, at.y, at.z, people[p.id]?.first ? 0.7 * shine : 1.6 * shine, 1, world.time);
      if (!people[p.id]?.first) continue;
      // Only you see whom it would take: a few sparks go round them.
      camera.getWorldDirection(AT);
      const q = aimsAt(world, p, -Math.asin(AT.y));
      if (!q) continue;
      const tall = q.status === 'down' ? 0.4 : people[q.id] && q.role === 'killer' ? 1.3 : 1;
      for (let n = 0; n < 5; n++) {
        const a = world.time * 5 + (n * PI * 2) / 5;
        this.dots.pin(GLINT, q.x + cos(a) * 0.62, q.y + tall + 0.15 * sin(a * 2 + n), q.z + sin(a) * 0.62, 1.5);
      }
    }
    for (const i of world.items) {
      const thing = flips(i) ? items[i.id] : undefined;
      if (!thing) continue;
      for (let n = 0; n < now; n++) this.dots.spawn(MOTE, thing.position.x, thing.position.y, thing.position.z, rnd(-0.4, 0.4), rnd(-0.2, 0.5), rnd(-0.4, 0.4));
      this.dots.pin(GLINT, thing.position.x, thing.position.y, thing.position.z, 1.6);
    }
  }

  event(e: GameEvent, world: World, stage: Stage): void {
    if (e.type !== 'sound' || e.name !== 'coinswap') return;
    const who = world.players.reduce<{ d: number; y: number; id: number }>((a, p) => { const d = Math.hypot(p.x - e.x, p.z - e.z); return d < a.d ? { d, y: p.y, id: p.id } : a; }, { d: 3, y: landHeight(e.x, e.z), id: -1 });
    const c = stage.camera.position;
    if (Math.hypot(c.x - e.x, c.z - e.z) > 90) return;
    const own = !!stage.people[who.id]?.first;
    const { dots } = this;
    dots.spawn(RING, e.x, who.y + 0.9, e.z);
    // Before your own eyes thinner, or you would not see where you are.
    for (let n = 0; n < (own ? 7 : 20) * MANY; n++) {
      const a = rnd(0, PI * 2), v = rnd(0.5, 2.6), out = own ? 0.9 : 0.15;
      dots.spawn(CLOUD, e.x + cos(a) * out, who.y + rnd(0.1, 1.7), e.z + sin(a) * out, cos(a) * v, rnd(-0.2, 0.9), sin(a) * v, 1, -1e3, 0, own ? 0.5 : 1);
    }
    for (let n = 0; n < 16 * MANY; n++) { const a = rnd(0, PI * 2); dots.spawn(MOTE, e.x + cos(a) * 0.3, who.y + rnd(0.2, 1.6), e.z + sin(a) * 0.3, cos(a) * rnd(1, 4), rnd(0, 2.6), sin(a) * rnd(1, 4), 1.4); }
  }
}
