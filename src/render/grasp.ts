/**
 * Where the stone they climb really is. For the rules a boulder is a few round posts, wider and steeper than what is drawn,
 * so hands and feet ask the drawn shape: it is cut once, as they take hold of it, straight ahead of the body and of each hand.
 */
import * as THREE from 'three';
import { DECOR, type Decor, type DecorKind } from '../sim/island';
import type { Player } from '../sim/game';
import { lay } from './lie';
import { finest } from './thrift';

const { abs, atan2, ceil, cos, floor, hypot, max, min, sin } = Math;
/** Every so many metres of height from LOW under the edge the cut says how far ahead the stone begins. */
const [STEP, LOW, ROWS] = [0.08, 2.6, 40];
const AWAY = 99;
const ROUND: Partial<Record<DecorKind, number>> = { boulder: 2.9, rock: 1.4 };

/** The shape a thing is drawn with: land.ts brings it, for the body must not wait for all of the land. */
let drawn: ((kind: DecorKind) => THREE.BufferGeometry) | undefined;
export const drawnBy = (shape: typeof drawn): void => { drawn = shape; };

export interface Hold { y: number; z: number }
export class Grasp {
  /** Middle, left hand, right hand: how far ahead the stone is, from the lowest row to the highest. */
  private cuts: Float32Array[] = [];
  /** What each hand holds, in metres over the edge of the rules and ahead of where they took hold. */
  holds: [Hold, Hold] = [{ y: 0, z: 0 }, { y: 0, z: 0 }];
  private from = { x: 0, z: 0, ledge: NaN, yaw: 0 };
  private there = false;

  /** How much lower than the edge of the rules the hands are. */
  down = 0;
  /** Whether they climb a stone. `side`: how far apart the hands are, `room`: how much lower the body can hang. */
  on(p: Player, side: number, room: number): boolean {
    const { from } = this;
    if (p.ledge === from.ledge && abs(p.yaw - from.yaw) < 0.01 && hypot(p.x - from.x, p.z - from.z) < 3) return this.there;
    Object.assign(from, { x: p.x, z: p.z, ledge: p.ledge, yaw: p.yaw });
    const at = { x: p.x + sin(p.yaw) * 0.9, z: p.z + cos(p.yaw) * 0.9 };
    let stone: Decor | undefined, near = 0;
    for (const o of DECOR) {
      const r = (ROUND[o.kind] ?? 0) * o.scale - hypot(o.x - at.x, o.z - at.z);
      if (r > near && abs(o.y - p.ledge) < 5) [stone, near] = [o, r];
    }
    this.there = !!stone && !!drawn && this.cut(stone, drawn(stone.kind), side);
    if (!this.there) return false;
    for (const s of [0, 1]) this.take(s);
    this.down = min(max(-(this.holds[0].y + this.holds[1].y) / 2, -0.1), max(0, room));
    return true;
  }
  /** Where the body belongs, metres ahead of where the rules have it: at the stone with its hips at `y`, and `over` (0 to 1) the edge it holds. */
  ahead(p: Player, y: number, room: number, over: number): number {
    const edge = (this.holds[0].z + this.holds[1].z) / 2;
    return max(0, min(this.front(y), this.front(y - 0.4), edge + 0.1 + 0.2 * over) - room * (1 - over) - this.come(p));
  }

  /** How far ahead of where they took hold the stone is, so high over the edge. */
  front(y: number, cut = 0): number {
    const at = min(max((y + LOW) / STEP, 0), ROWS - 1.001), i = floor(at), row = this.cuts[cut];
    return row[i] + (row[i + 1] - row[i]) * (at - i);
  }
  /** How far they have come since. */
  come(p: Player): number { return (p.x - this.from.x) * sin(p.yaw) + (p.z - this.from.z) * cos(p.yaw); }

  private cut(o: Decor, g: THREE.BufferGeometry, side: number): boolean {
    const { x, z, ledge, yaw } = this.from;
    const { position } = g.attributes, index = g.index;
    if (!position || !index) return false;
    lay(o.kind, o, M, o.kind === 'boulder' ? 0.05 : 0);
    M.updateMatrix();
    // Into the climber's own space: x to the left, y from the edge, z ahead.
    WAY.makeRotationY(-yaw).multiply(MOVE.makeTranslation(-x, -ledge, -z)).multiply(M.matrix);
    // Only the few triangles that a cut goes through need more than their x.
    const own = finest(g), of = index.array, e = WAY.elements;
    const across = new Float32Array(position.count);
    for (let i = 0; i < position.count; i++) across[i] = e[0] * position.getX(i) + e[4] * position.getY(i) + e[8] * position.getZ(i) + e[12];
    this.cuts = [0, side, -side].map((at) => {
      const row = new Float32Array(ROWS).fill(AWAY);
      for (let i = own.from; i < own.from + own.count; i += 3) {
        const first = across[of[i]] < at;
        if (first === across[of[i + 1]] < at && first === across[of[i + 2]] < at) continue;
        // The two sides of the triangle that cross the cut.
        const ends: number[] = [];
        for (let c = 0; c < 3; c++) {
          const a = of[i + c], b = of[i + (c + 1) % 3];
          if (across[a] < at === across[b] < at) continue;
          V.fromBufferAttribute(position, a).lerp(U.fromBufferAttribute(position, b), (at - across[a]) / (across[b] - across[a])).applyMatrix4(WAY);
          ends.push(V.y, V.z);
        }
        let [y0, z0, y1, z1] = ends;
        if (y0 > y1) [y0, z0, y1, z1] = [y1, z1, y0, z0];
        if (max(z0, z1) < 0) continue;
        for (let r = max(0, ceil((y0 + LOW) / STEP)); r < ROWS && r * STEP - LOW <= y1; r++) {
          const far = z0 + (z1 - z0) * ((r * STEP - LOW - y0) / (y1 - y0 || 1));
          if (far > -0.3) row[r] = min(row[r], far);
        }
      }
      return row;
    });
    // Over its top, and in the ground under it, it goes on as it ended.
    for (const row of this.cuts) {
      const first = row.findIndex((v) => v < AWAY);
      if (first < 0) return false;
      row.fill(row[first], 0, first);
      for (let r = first + 1; r < ROWS; r++) if (row[r] === AWAY) row[r] = row[r - 1] + STEP * 3;
    }
    // Something else is what they climb.
    return this.front(-0.9) < 1.6 && this.front(-1.5) < 1.4;
  }

  /** The top of its slope as seen from the body. */
  private take(s: number): void {
    let top = 0;
    for (let y = 0.12, best = -99; y > -1.2; y -= 0.04) {
      const worth = y - 0.9 * this.front(y, s + 1);
      if (worth > best && this.front(y, s + 1) < this.front(-0.9, s + 1) + 0.8) [best, top] = [worth, y];
    }
    this.holds[s] = { y: top, z: this.front(top, s + 1) };
  }

  /** How the stone leans away there, from 0, a wall, on. */
  slope(y: number, cut = 0): number { return atan2(this.front(y + 0.15, cut) - this.front(y - 0.15, cut), 0.3); }
}
const M = new THREE.Object3D(), WAY = new THREE.Matrix4(), MOVE = new THREE.Matrix4(), V = new THREE.Vector3(), U = new THREE.Vector3();
