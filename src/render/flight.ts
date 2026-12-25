/**
 * The flock that goes up where the killer has run (sim/flock.ts). Some of it turns over that place, and the rest flees from it in all
 * directions: some of those come over your own head, wherever you stand. Leaves hide most of the sky, so you hear them first (audio.ts),
 * and then they come past from the side he is on.
 */
import * as THREE from 'three';
import { landHeight, type Vec2 } from '../sim/island';
import { rand } from './kit';

const { sin, cos, min, max, hypot, atan2, PI } = Math;
const TURNING = 9;
const FLEEING = 13;
const BIRDS = TURNING + FLEEING;
/** Seconds those over the place stay, and metres a second of those that flee. */
const STAY = 11;
export const SPEED = 17;
/** Nobody further off than this has any of them overhead. */
export const FAR = 150;
/** Nothing is drawn further away than this, so what is further is drawn here and smaller. */
const DRAWN = 105;
const SIZE = 0.62;
const smooth = (n: number) => { const t = min(1, max(0, n)); return t * t * (3 - 2 * t); };

/** One wing with a bend in it, the shoulder at 0. */
function wing(side: 1 | -1): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.42, 0, 0, -0.34, 0.95 * side, 0.2, 0.5, 0.95 * side, 0.2, -0.3, 2 * side, 0, -0.5], 3));
  g.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]);
  return g;
}
const body = (): THREE.BufferGeometry => {
  const g = new THREE.SphereGeometry(0.24, 6, 4).scale(1, 0.85, 3);
  // A tail behind.
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getZ(i) < -0.4) p.setX(i, p.getX(i) * 2.2);
  return g;
};

export class Flight {
  readonly root = new THREE.Group();
  private stuff = new THREE.MeshBasicMaterial({ color: '#b4bfc2', side: THREE.DoubleSide, fog: false });
  private parts = [body(), wing(1), wing(-1)].map((g) => new THREE.InstancedMesh(g, this.stuff, BIRDS));
  private o = new THREE.Object3D();
  private flap = new THREE.Object3D();
  private m = new THREE.Matrix4();
  /** Where from, when, and where I stood. */
  private now?: { from: THREE.Vector3; at: number; me: Vec2; near: boolean };

  constructor() {
    for (const m of this.parts) {
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.root.add(m);
    }
    this.o.rotation.order = 'YXZ';
    this.root.visible = false;
  }

  rise(at: Vec2, eye: Vec2, time: number): void {
    const d = hypot(at.x - eye.x, at.z - eye.z);
    this.now = { from: new THREE.Vector3(at.x, max(0, landHeight(at.x, at.z)) + 6, at.z), at: time, me: { x: eye.x, z: eye.z }, near: d < 30 || d > FAR };
  }

  update(camera: THREE.Camera, time: number): void {
    const { now, o } = this;
    const t = now ? time - now.at : 99;
    this.root.visible = !!now && t >= 0 && t < 16;
    if (!now || !this.root.visible) { if (t > 16) this.now = undefined; return; }
    const { from, me } = now;
    const [ex, ey, ez] = camera.position.toArray();
    const line = atan2(me.x - from.x, me.z - from.z);
    const long = hypot(me.x - from.x, me.z - from.z);
    for (let i = 0; i < BIRDS; i++) {
      const [a, b, c] = [rand(i + 1), rand(i + 41), rand(i + 81)];
      const own = t - a * 0.9;
      let [x, y, z, way, much] = [0, 0, 0, 0, smooth(own * 3)];
      if (i < TURNING) {
        // Up in a cloud and round and round over the leaves.
        const turn = own * (0.9 + b * 0.35) * (i % 4 ? 1 : -1) + (i / TURNING) * PI * 2;
        const wide = 2 + smooth(own / 2.5) * (6 + c * 6);
        [x, y, z] = [from.x + sin(turn) * wide, from.y + smooth(own / 2.6) * (17 + b * 8), from.z + cos(turn) * wide];
        way = turn + (i % 4 ? PI / 2 : -PI / 2);
        much *= 1 - smooth((own - STAY + 2 + c * 2) / 2);
      } else {
        // Spread over a street as wide as a road and its trees, a few metres over whoever stands there. With nobody to pass: every way.
        const k = i - TURNING;
        const aside = ((k + 0.5) / FLEEING - 0.5) * 26 + (b - 0.5) * 4;
        way = now.near ? (k / FLEEING) * PI * 2 + a : line;
        const gone = max(0, own) * SPEED * (0.86 + c * 0.28);
        const open = smooth(gone / max(20, long * 0.7)) * (now.near ? 0 : aside) + sin(own * 1.3 + i) * 0.8;
        [x, z] = [from.x + sin(way) * gone + cos(way) * open, from.z + cos(way) * gone - sin(way) * open];
        const over = now.near ? 9 + b * 6 + gone * 0.12 : 6.5 + b * 4.5 + 9 * sin(PI * min(1, gone / max(1, long))) + max(0, gone - long) * 0.1;
        y = max(0, landHeight(x, z)) + (from.y - max(0, landHeight(from.x, from.z))) * (1 - smooth(gone / 18)) + over * smooth(gone / 18);
        much *= 1 - smooth((gone - (now.near ? 45 : long + 42)) / 14);
      }
      const far = hypot(x - ex, y - ey, z - ez);
      // Right before your eyes they would be a flash of white.
      much *= smooth((far - 4) / 5);
      const near = min(1, DRAWN / far);
      o.position.set(ex + (x - ex) * near, ey + (y - ey) * near, ez + (z - ez) * near);
      o.rotation.set(i < TURNING ? -0.1 : 0, way, i < TURNING ? (i % 4 ? -0.35 : 0.35) : sin(own * 2 + i) * 0.15);
      o.scale.setScalar(max(0.0001, much * SIZE * near * (0.85 + b * 0.35) * (1 + min(1, far / 90))));
      o.updateMatrix();
      const beat = sin(time * (13 + c * 3) + i * 2) * 0.75 + 0.12;
      this.parts.forEach((mesh, side) => {
        if (!side) return void mesh.setMatrixAt(i, o.matrix);
        this.flap.rotation.set(0, 0, side === 1 ? beat : -beat);
        this.flap.updateMatrix();
        mesh.setMatrixAt(i, this.m.multiplyMatrices(o.matrix, this.flap.matrix));
      });
    }
    for (const m of this.parts) m.instanceMatrix.needsUpdate = true;
  }
}
