/** How far out a body reaches, measured once on its finished shape, so that hands and lanterns stay outside it. */
import * as THREE from 'three';
import { heldBy } from './locks';
import type { Frame } from './outfits';

const ROWS = 9;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const known = new WeakMap<THREE.BufferGeometry, Girth>();

export class Girth {
  /** For each height: half the width, and the depth to the front and to the back. */
  private wide = new Float32Array(ROWS);
  private front = new Float32Array(ROWS);
  private back = new Float32Array(ROWS);
  private from: number;
  private to: number;
  /** The middle of each fist, from its elbow, with the arm at rest. */
  readonly fists: [number, number, number][];
  readonly skull: number;
  /** The edge of a hat that is wide all round: how far out, and how high. */
  private brim = 0;
  private edge = 0;
  /** How much higher the edge is for each metre to the front. */
  private tilt = 0;
  private neck: number;
  private waist: number;
  /** How far the belly comes out to the front, and half the thickness of a fist. */
  readonly belly: number;
  readonly fist: number;
  /** From the ankle to the tip of the shoe. */
  readonly toe: number;
  /** How far back a bag on the back reaches, and its lower edge. */
  readonly bag?: { back: number; low: number };
  /** What sticks up from a bag behind the head, as [height, depth, half its length], its lower edge, and the middle of the head. */
  readonly load?: { top: [number, number, number]; foot: [number, number]; head: number; free: number };

  static of(g: THREE.BufferGeometry, f: Frame, face: number): Girth {
    let made = known.get(g);
    if (!made) known.set(g, (made = new Girth(g, f, face)));
    return made;
  }

  private constructor(g: THREE.BufferGeometry, f: Frame, face: number) {
    this.from = f.knee[1];
    this.to = f.neck;
    this.neck = f.neck;
    this.waist = f.waist;
    const skull: number[] = [];
    const [at, bone, much] = [g.getAttribute('position'), g.getAttribute('skinIndex'), g.getAttribute('skinWeight')];
    const seen: number[][][] = Array.from({ length: ROWS }, () => [[], [], []]);
    for (let i = 0; i < at.count; i++) {
      // Trunk, thighs and what hangs from them.
      let trunk = 0;
      for (let k = 0; k < 4; k++) { const b = heldBy(bone.getComponent(i, k)); if (b < 2 || b === 7 || b === 8 || b === 13 || b === 20 || b === 21) trunk += much.getComponent(i, k); }
      let head = 0;
      for (let k = 0; k < 4; k++) if (heldBy(bone.getComponent(i, k)) === 2) head += much.getComponent(i, k);
      if (head > 0.7 && at.getY(i) > f.neck + 0.05 && at.getY(i) < f.neck + 0.4) skull.push(Math.hypot(at.getX(i), at.getY(i) - f.neck - 0.18, at.getZ(i)));
      const row = Math.floor(((at.getY(i) - this.from) / (this.to - this.from)) * ROWS);
      if (trunk < 0.7 || row < 0 || row >= ROWS) continue;
      seen[row][0].push(Math.abs(at.getX(i)));
      seen[row][at.getZ(i) > 0 ? 1 : 2].push(Math.abs(at.getZ(i)));
    }
    const [bag, crown] = [new THREE.Box3(), new THREE.Box3()];
    const roll = new THREE.Box3();
    const V = new THREE.Vector3();
    // Most people carry none.
    if (bone.array.includes(15)) for (let i = 0; i < at.count; i++) {
      const has = (b: number) => [0, 1, 2, 3].reduce((sum, k) => sum + (heldBy(bone.getComponent(i, k)) === b ? much.getComponent(i, k) : 0), 0) > 0.5;
      V.fromBufferAttribute(at, i);
      if (has(2)) crown.expandByPoint(V);
      if (!has(15)) continue;
      bag.expandByPoint(V);
      if (V.y > f.neck + 0.08) roll.expandByPoint(V);
    }
    if (!bag.isEmpty()) this.bag = { back: -bag.min.z, low: bag.min.y };
    if (!roll.isEmpty()) {
      const [z, head] = [(roll.min.z + roll.max.z) / 2, (crown.min.y + crown.max.y) / 2];
      const y = roll.max.y - (roll.max.z - roll.min.z) / 2;
      this.load = { top: [y, z, roll.max.x * 0.8], foot: [bag.min.y, bag.max.z], head, free: Math.hypot(head - y, z) };
    }
    // Hair and hats count, the end of a brim does not.
    this.skull = Math.max(face * 1.05, skull.sort((a, b) => a - b)[Math.floor(skull.length * 0.7)] ?? 0);
    // Only what is wide at the sides counts, not the peak of a cap.
    const rim: number[][] = [];
    for (let i = 0; i < at.count; i++) {
      let head = 0;
      for (let k = 0; k < 4; k++) if (heldBy(bone.getComponent(i, k)) === 2) head += much.getComponent(i, k);
      if (head > 0.7 && Math.hypot(at.getX(i), at.getZ(i)) > this.skull * 1.35 && at.getY(i) > f.neck - 0.1) rim.push([Math.abs(at.getX(i)), at.getY(i), at.getZ(i)]);
    }
    const sides = rim.filter((q) => q[0] > this.skull * 1.35);
    if (sides.length > 30) {
      const mean = (k: number) => rim.reduce((sum, q) => sum + q[k], 0) / rim.length;
      const [y, z] = [mean(1), mean(2)];
      this.tilt = rim.reduce((sum, q) => sum + (q[1] - y) * (q[2] - z), 0) / rim.reduce((sum, q) => sum + (q[2] - z) ** 2, 0);
      this.edge = y - this.tilt * z;
      // A brim lies about level. A wide beard does not.
      if (Math.abs(this.tilt) < 0.45) this.brim = Math.max(...sides.map((q) => q[0]));
    }
    this.fists = [0, 1].map((s) => {
      const k = s ? -1 : 1;
      const [ex, ey, ez] = [k * f.elbow[0], f.elbow[1], f.elbow[2]];
      const [dx, dy, dz] = [k * f.hand[0] - ex, f.hand[1] - ey, f.hand[2] - ez];
      const long = Math.hypot(dx, dy, dz);
      const [low, high] = [[9, 9, 9], [-9, -9, -9]];
      for (let i = 0; i < at.count; i++) {
        let fore = 0;
        for (let j = 0; j < 4; j++) if (bone.getComponent(i, j) === 5 + s) fore += much.getComponent(i, j);
        const v = [at.getX(i) - ex, at.getY(i) - ey, at.getZ(i) - ez];
        if (fore < 0.9 || (v[0] * dx + v[1] * dy + v[2] * dz) / long < long) continue;
        for (let j = 0; j < 3; j++) { low[j] = Math.min(low[j], v[j]); high[j] = Math.max(high[j], v[j]); }
      }
      if (low[0] > 8) return [dx, dy, dz];
      return [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2];
    });
    let thick = 0;
    for (let i = 0; i < at.count; i++) if (bone.getComponent(i, 0) === 5 && much.getComponent(i, 0) > 0.9 && at.getY(i) < f.hand[1] + 0.03) thick = Math.max(thick, Math.abs(at.getZ(i) - this.fists[0][2] - f.elbow[2]));
    this.fist = clamp(thick, 0.05, 0.16);
    let toe = 0;
    for (let i = 0; i < at.count; i++) if (bone.getComponent(i, 0) === 11 && much.getComponent(i, 0) > 0.9) toe = Math.max(toe, at.getZ(i) - f.ankle[2]);
    this.toe = clamp(toe, 0.1, 0.3);
    const most = (l: number[]) => (l.length ? l.sort((a, b) => a - b)[Math.floor(l.length * 0.96)] : 0.1);
    seen.forEach(([x, a, b], i) => { this.wide[i] = most(x); this.front[i] = most(a); this.back[i] = most(b); });
    this.belly = (this.front[2] + this.front[3] + this.front[4]) / 3;
  }

  /** How far out the trunk, and the coat round it, come between two heights, towards (x, z), which is 1 long. */
  out(low: number, high: number, x: number, z: number): number {
    let far = 0;
    for (let i = 0; i < ROWS; i++) {
      const y = this.from + ((i + 0.5) / ROWS) * (this.to - this.from);
      if (Math.abs(y - (low + high) / 2) > (high - low) / 2 + (this.to - this.from) / ROWS) continue;
      far = Math.max(far, 1 / Math.hypot(x / this.wide[i], z / (z > 0 ? this.front : this.back)[i]));
    }
    return far;
  }

  /** Moves a point, given on the resting body, straight out of the trunk. Says whether it had to. */
  trunk(p: THREE.Vector3, room: number, below: boolean, side: number): boolean {
    if (p.y > this.to - 0.02 || p.y < this.from || p.y < this.waist !== below) return false;
    const r = Math.max(0, Math.min(ROWS - 1.001, ((p.y - this.from) / (this.to - this.from)) * ROWS - 0.5));
    const i = Math.floor(r);
    const mix = (l: Float32Array) => l[i] + (l[i + 1] - l[i]) * (r - i) + room;
    const [a, b] = [mix(this.wide), mix(p.z > 0 ? this.front : this.back)];
    const e = Math.sqrt((p.x / a) ** 2 + (p.z / b) ** 2);
    if (e >= 1) return false;
    if (e < 0.2) p.x += side * a * 0.3;
    const out = 1 / Math.max(0.2, Math.sqrt((p.x / a) ** 2 + (p.z / b) ** 2));
    p.x *= out;
    p.z *= out;
    return true;
  }

  /** How far an elbow is up in the brim of a hat, in metres. */
  over(p: THREE.Vector3): number {
    if (!this.brim) return 0;
    return Math.max(0, p.y - this.edge - this.tilt * p.z + 0.09) * Math.max(0, Math.min(1, (this.brim + 0.06 - Math.hypot(p.x, p.z)) / 0.1));
  }

  head(p: THREE.Vector3, room: number, hand: boolean): boolean {
    const y = p.y - this.neck - 0.18;
    let round = false;
    if (hand && this.brim) {
      // From below the hand comes out in time; above it stays out far enough for the forearm to miss the brim too.
      const [out, up] = [Math.max(0.01, Math.hypot(p.x, p.z)), p.y - this.edge - this.tilt * p.z];
      const near = Math.max(0, Math.min(1, up < 0 ? 1 + up / 0.22 : 1.6 - up / 0.5));
      const most = (this.brim + 0.03 + 0.6 * Math.max(0, up)) * near * near * (3 - 2 * near);
      if (out < most) { p.x *= most / out; p.z *= most / out; round = true; }
    }
    const far = Math.hypot(p.x, y, p.z);
    const r = this.skull + room;
    if (far >= r || far < 0.01) return round;
    p.x *= r / far;
    p.z *= r / far;
    p.y = this.neck + 0.18 + y * (r / far);
    return true;
  }
}
