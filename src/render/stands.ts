/** The stand a place's prize lies on, and the soft light over it that one sees from the door. */
import * as THREE from 'three';
import { STANDS, stocked } from '../sim/prizes';
import type { World } from '../sim/game';
import { Clay } from './clay';
import { CANVAS, PLANKS } from './patterns';
import { GLOW_MAP, uncut } from './sky';

/** A cut-off post with a carved face to the front, a rope round it and a pale mat on top. */
export const stand = (): THREE.BufferGeometry => {
  const c = new Clay(61);
  c.lathe([0, -0.12, 0], [[0.33, 0], [0.33, 0.17], [0.27, 0.22], [0.26, 0.46], [0.32, 0.5], [0.33, 0.6], [0.3, 0.62], [0, 0.62]], 12, { color: '#6b4c33', pattern: PLANKS });
  c.lathe([0, 0.12, 0], [[0.27, 0], [0.305, 0.025], [0.305, 0.05], [0.27, 0.075]], 12, { color: '#a08a5e', pattern: CANVAS });
  c.lathe([0, 0.497, 0], [[0.27, 0], [0.26, 0.016], [0, 0.016]], 12, { color: '#d9b36a', pattern: CANVAS });
  for (const s of [-1, 1]) c.box([s * 0.1, 0.33, 0.255], [0.09, 0.05, 0.05], { color: '#e0b04c', pattern: CANVAS, bevel: 0.015 });
  return c.geometry();
};

const WARM = new THREE.Color('#ffc873');

/** One drawing for all of them. It goes out when the thing is gone. */
export class Stands {
  readonly root = new THREE.Group();
  private lit = STANDS.map(() => 1);
  private color?: THREE.BufferAttribute;
  private was = -1;

  constructor() {
    if (!STANDS.length) return;
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(STANDS.flatMap((s) => [s.x, s.y + 0.22, s.z]), 3));
    g.setAttribute('color', (this.color = new THREE.Float32BufferAttribute(STANDS.length * 3, 3)));
    const halo = new THREE.Points(g, uncut(new THREE.PointsMaterial({ map: GLOW_MAP, vertexColors: true, size: 2.6, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), 0.6));
    halo.frustumCulled = false;
    // After the sea, or the water would paint over it.
    halo.renderOrder = 4;
    this.root.add(halo);
  }

  update(world: World, time: number, eye: THREE.Vector3): void {
    if (!this.color) return;
    const dt = this.was < 0 ? 9 : Math.max(0, time - this.was);
    this.was = time;
    STANDS.forEach((s, i) => {
      this.lit[i] += ((stocked(world, s) ? 1 : 0) - this.lit[i]) * (1 - Math.exp(-dt * 3));
      const k = this.lit[i] * (0.5 + 0.09 * Math.sin(time * 1.7 + i * 2.1));
      // From the door it calls; before it, one wants to see the thing itself.
      const near = 0.25 + 0.75 * THREE.MathUtils.smoothstep(Math.hypot(eye.x - s.x, eye.y - s.y, eye.z - s.z), 1.5, 5);
      this.color!.setXYZ(i, WARM.r * k * near, WARM.g * k * near, WARM.b * k * near);
    });
    this.color.needsUpdate = true;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.traverse((o) => { if (o instanceof THREE.Points) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
  }
}
