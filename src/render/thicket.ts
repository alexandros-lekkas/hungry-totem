/** The Hermit among plants: one more bush, with two eyes in it, that flies apart when he comes out of it. One draw. */
import * as THREE from 'three';
import { landHeight } from '../sim/island';
import { PLAIN } from './surface';

const LEAVES = PLAIN ? 30 : 64;
/** Seconds the torn leaves fly and lie. */
const LIES = 7;
const GREEN = ['#2f5130', '#3a6236', '#27452b', '#49703a', '#5b6f35'].map((c) => new THREE.Color(c));

interface Leaf { at: THREE.Vector3; turn: THREE.Quaternion; long: number; v: THREE.Vector3; spin: THREE.Vector3; now: THREE.Vector3; tilt: THREE.Euler; down: boolean }

/** A pointed leaf along +z, folded a little along the middle and hanging at the tip. */
function blade(): THREE.BufferGeometry {
  const rows: [z: number, wide: number, y: number][] = [[0, 0.02, 0], [0.3, 0.13, 0.05], [0.65, 0.11, 0.03], [1, 0, -0.1]];
  const at: number[] = [];
  const index: number[] = [];
  rows.forEach(([z, w, y], i) => {
    at.push(-w, y + w * 0.35, z, 0, y, z, w, y + w * 0.35, z);
    if (i) for (const c of [0, 1]) { const a = (i - 1) * 3 + c; index.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export class Thicket {
  readonly root: THREE.InstancedMesh;
  private leaves: Leaf[];
  private grown = 0;
  private flown = 99;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();

  constructor() {
    this.root = new THREE.InstancedMesh(blade(), new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide, emissive: '#16240f', emissiveIntensity: 0.5 }), LEAVES);
    this.root.frustumCulled = false;
    const out = new THREE.Vector3();
    this.leaves = Array.from({ length: LEAVES }, (_, i) => {
      const h = (i + 0.5) / LEAVES;
      const a = i * 2.4;
      // Round like a bush: widest at the knee, closed over his head.
      const wide = 0.62 * Math.cos(h * 1.35);
      out.set(Math.sin(a), 0.9 - 1.1 * (1 - h), Math.cos(a)).normalize();
      this.root.setColorAt(i, GREEN[i % GREEN.length]);
      return {
        at: new THREE.Vector3(Math.sin(a) * wide, 0.12 + h * 1.7, Math.cos(a) * wide),
        turn: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(out, new THREE.Vector3(), new THREE.Vector3(0, 1, 0))),
        long: 0.55 + ((i * 7) % 5) * 0.07, v: new THREE.Vector3(), spin: new THREE.Vector3(), now: new THREE.Vector3(), tilt: new THREE.Euler(), down: false,
      };
    });
    this.clear();
  }

  clear(): void {
    this.grown = 0;
    this.flown = 99;
    this.root.visible = false;
  }

  /** `there`: he stands among plants, unseen, and this screen may show the bush he makes. */
  update(there: boolean, mine: boolean, x: number, y: number, z: number, dt: number, time: number, low = false): void {
    const { m, q, s } = this;
    if (there) {
      if (this.flown < 99) this.clear();
      this.root.position.set(x, y, z);
      // He himself looks over the top of it, or he would see leaves and nobody coming.
      if (low) this.root.scale.set(1.45, 0.5, 1.45); else this.root.scale.setScalar(1);
      (this.root.material as THREE.MeshStandardMaterial).emissiveIntensity = low ? 3.2 : 0.5;
      this.grown = Math.min(1, this.grown + dt * 2.5);
    } else if (this.grown > 0.3) {
      this.grown = 0;
      this.flown = 0;
      this.root.scale.setScalar(1);
      for (const o of this.leaves) {
        const push = 1.6 + Math.random() * 3.4;
        const flat = Math.hypot(o.at.x, o.at.z) || 1;
        o.now.copy(o.at);
        o.v.set((o.at.x / flat) * push, 1.2 + Math.random() * 3.2, (o.at.z / flat) * push);
        o.spin.set(Math.random() * 10 - 5, Math.random() * 6 - 3, Math.random() * 10 - 5);
        o.tilt.setFromQuaternion(o.turn);
        o.down = false;
      }
    } else if (this.flown >= 99) this.grown = 0;
    if (!there && this.flown < 99) this.flown += dt;
    // From his own eyes he sees it only when it flies apart.
    this.root.visible = (this.grown > 0 && !mine) || this.flown < LIES;
    if (!this.root.visible) return;
    const flies = this.flown < 99;
    this.leaves.forEach((o, i) => {
      if (!flies) {
        // It never stands quite still. That is the sign.
        const shake = 0.05 * Math.sin(time * 2.1 + i) + (Math.sin(time * 0.8) > 0.72 ? 0.07 * Math.sin(time * 31 + i * 2) : 0);
        this.root.setMatrixAt(i, m.compose(o.at, q.setFromEuler(new THREE.Euler(shake, shake, 0)).premultiply(o.turn), s.setScalar(Math.max(0.0001, o.long * this.grown))));
        return;
      }
      if (!o.down) {
        o.v.y = Math.max(-1.3, o.v.y - 8 * dt);
        o.v.x *= 1 - 1.9 * dt;
        o.v.z *= 1 - 1.9 * dt;
        o.now.addScaledVector(o.v, dt);
        o.tilt.x += o.spin.x * dt;
        o.tilt.y += o.spin.y * dt;
        o.tilt.z += o.spin.z * dt;
        const { position: p } = this.root;
        const ground = Math.max(landHeight(p.x + o.now.x, p.z + o.now.z), p.y - 0.4) - p.y + 0.04;
        if (o.now.y < ground && o.v.y < 0) {
          o.now.y = ground;
          o.tilt.set(0, i, 0);
          o.down = true;
        }
      }
      this.root.setMatrixAt(i, m.compose(o.now, q.setFromEuler(o.tilt), s.setScalar(Math.max(0.0001, o.long * 0.8 * Math.min(1, (LIES - this.flown) / 1.5)))));
    });
    this.root.instanceMatrix.needsUpdate = true;
  }
}
