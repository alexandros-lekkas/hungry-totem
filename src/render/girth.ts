/** How far out a body reaches, measured once on its finished shape, so that hands and lanterns stay outside it. */
import type * as THREE from 'three';
import type { Frame } from './outfits';

const ROWS = 9;
const known = new WeakMap<THREE.BufferGeometry, Girth>();

export class Girth {
  /** For each height: half the width, and the depth to the front and to the back. */
  private wide = new Float32Array(ROWS);
  private front = new Float32Array(ROWS);
  private back = new Float32Array(ROWS);
  private from: number;
  private to: number;
  private skull: number;
  private neck: number;
  private waist: number;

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
    this.skull = face * 1.05;
    const [at, bone, much] = [g.getAttribute('position'), g.getAttribute('skinIndex'), g.getAttribute('skinWeight')];
    const seen: number[][][] = Array.from({ length: ROWS }, () => [[], [], []]);
    for (let i = 0; i < at.count; i++) {
      // Trunk, thighs and what hangs from them.
      let trunk = 0;
      for (let k = 0; k < 4; k++) { const b = bone.getComponent(i, k); if (b < 2 || b === 7 || b === 8 || b === 13 || b === 20 || b === 21) trunk += much.getComponent(i, k); }
      const row = Math.floor(((at.getY(i) - this.from) / (this.to - this.from)) * ROWS);
      if (trunk < 0.7 || row < 0 || row >= ROWS) continue;
      seen[row][0].push(Math.abs(at.getX(i)));
      seen[row][at.getZ(i) > 0 ? 1 : 2].push(Math.abs(at.getZ(i)));
    }
    const most = (l: number[]) => (l.length ? l.sort((a, b) => a - b)[Math.floor(l.length * 0.96)] : 0.1);
    seen.forEach(([x, a, b], i) => { this.wide[i] = most(x); this.front[i] = most(a); this.back[i] = most(b); });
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

  head(p: THREE.Vector3, room: number): boolean {
    const y = p.y - this.neck - 0.18;
    const far = Math.hypot(p.x, y, p.z);
    const r = this.skull + room;
    if (far >= r || far < 0.01) return false;
    p.x *= r / far;
    p.z *= r / far;
    p.y = this.neck + 0.18 + y * (r / far);
    return true;
  }
}
