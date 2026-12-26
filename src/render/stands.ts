/** The stand a place's prize lies on, and the soft light over it that one sees from the door. */
import * as THREE from 'three';
import { STANDS, stocked } from '../sim/prizes';
import type { World } from '../sim/game';
import { Clay } from './clay';
import { CANVAS, PLANKS } from './patterns';

/** A cut-off post with a carved face to the front, a rope round it and a pale mat on top. */
export const stand = (): THREE.BufferGeometry => {
  const c = new Clay(61);
  c.lathe([0, -0.12, 0], [[0.33, 0], [0.33, 0.17], [0.27, 0.22], [0.24, 0.44], [0.325, 0.5], [0.33, 0.587], [0.3, 0.607], [0, 0.607]], 12, { color: '#73442e', pattern: PLANKS });
  c.lathe([0, 0.12, 0], [[0.27, 0], [0.305, 0.025], [0.305, 0.05], [0.27, 0.075]], 12, { color: '#b88142', pattern: CANVAS });
  // Its top is where things lie (STAND.h).
  c.lathe([0, 0.484, 0], [[0.27, 0], [0.26, 0.016], [0, 0.016]], 12, { color: '#d9b36a', pattern: CANVAS });
  for (const s of [-1, 1]) c.box([s * 0.102, 0.295, 0.229], [0.125, 0.06, 0.055], { turn: [0, s * 0.4, s * 0.27], color: '#ffc354', pattern: CANVAS, bevel: 0.015 });
  c.box([0, 0.258, 0.255], [0.061, 0.124, 0.082], { color: '#ba7138', pattern: PLANKS, bevel: 0.02, taper: 0.55 });
  return c.geometry();
};

const WARM = new THREE.Color('#ffc873');

/** Their halos are drawn with those of the lamps (land.ts). One goes out when the thing is gone. */
export class Stands {
  private lit = STANDS.map(() => 1);
  private was = -1;

  /** `halos`: the colours of all, the stands' own at the end. */
  constructor(private halos: THREE.BufferAttribute) {}

  update(world: World, time: number, eye: THREE.Vector3): void {
    if (!STANDS.length) return;
    const first = this.halos.count - STANDS.length;
    const dt = this.was < 0 ? 9 : Math.max(0, time - this.was);
    this.was = time;
    STANDS.forEach((s, i) => {
      this.lit[i] += ((stocked(world, s) ? 1 : 0) - this.lit[i]) * (1 - Math.exp(-dt * 3));
      const k = this.lit[i] * (0.5 + 0.09 * Math.sin(time * 1.7 + i * 2.1));
      // From the door it calls; before it, one wants to see the thing itself.
      const near = 0.25 + 0.75 * THREE.MathUtils.smoothstep(Math.hypot(eye.x - s.x, eye.y - s.y, eye.z - s.z), 1.5, 5);
      this.halos.setXYZW(first + i, WARM.r * k * near, WARM.g * k * near, WARM.b * k * near, 1);
    });
    this.halos.needsUpdate = true;
  }
}
