/** The small boat: aground, pushed out, and rowed away. It has a lantern at its bow, so one sees it from afar, and long after. */
import * as THREE from 'three';
import type { World } from '../../sim/game';
import { landHeight } from '../../sim/island';
import { outAt, spotOf } from '../../sim/twists/rowboat';
import { clayed } from '../clay';
import { MADE } from '../landmarks';
import { shape, solid, surface, tube, ball } from '../kit';
import { IRON, SMOOTH, WOOD_Z } from '../patterns';
import { swell } from '../sea';
import { GLOW_MAP, uncut } from '../sky';
import type { Night, Spark } from './index';

const WARM = new THREE.Color('#ffb45a');
/** How deep it lies in the water: its middle is this far above the root of the model. */
const DRAUGHT = 0.2;

export class RowScene implements Night {
  readonly root = new THREE.Group();
  spark?: Spark;
  private boat = new THREE.Group();
  private oars: THREE.Object3D[] = [];
  private glow = new THREE.Sprite(uncut(new THREE.SpriteMaterial({ map: GLOW_MAP, color: WARM, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 0.6));
  private out = NaN;

  constructor() {
    const hull = new THREE.Mesh(MADE.rowboat(), clayed);
    hull.castShadow = hull.receiveShadow = true;
    // The model leans on its side, as boats on a beach do.
    this.boat.add(hull);
    for (const side of [-1, 1]) {
      const oar = solid([shape(tube(0.035, 0.035, 2.3, 7), '#a9794a', WOOD_Z, { at: [side * 0.75, 0, 0], turn: [0, 0, Math.PI / 2] }), shape(ball(0.14, 10), '#a9794a', WOOD_Z, { at: [side * 1.95, 0, 0], size: [1.7, 0.16, 0.9] })], surface);
      oar.position.set(side * 0.72, 1.02, -0.15);
      this.oars.push(oar);
      this.boat.add(oar);
    }
    // Bow first out to sea; the lamp stands at the bow, out of the way of whoever pushes.
    const lamp = solid([shape(tube(0.03, 0.035, 0.75, 7), '#3c4148', IRON, { at: [0, 1.3, 1.6] }), shape(ball(0.12, 12), '#ffcf7a', SMOOTH, { at: [0, 1.72, 1.6] })], surface);
    this.glow.position.set(0, 1.72, 1.6);
    this.boat.add(lamp, this.glow);
    this.root.add(this.boat);
    this.boat.visible = false;
  }

  update(world: World, camera: THREE.Camera, dt: number, time: number): void {
    const t = world.twist?.name === 'rowboat' ? world.twist : undefined;
    this.boat.visible = !!t?.at;
    if (!t?.at) return void (this.spark = undefined);
    const wish = outAt(t, world.time);
    // Every shove is a jerk that dies away.
    this.out = Number.isNaN(this.out) || Math.abs(wish - this.out) > 4 ? wish : this.out + (wish - this.out) * (1 - Math.exp(-7 * dt));
    const s = this.out - wish;
    const p = spotOf(t, world.time)!;
    const [x, z] = [p.x + Math.sin(t.yaw) * s, p.z + Math.cos(t.yaw) * s];
    const at = (d: number) => landHeight(x + Math.sin(t.yaw) * d, z + Math.cos(t.yaw) * d);
    const [bow, stern] = [at(1.3), at(-1.3)];
    const float = -DRAUGHT + swell(x, z, time);
    const y = Math.max((bow + stern) / 2, float);
    const wet = Math.min(1, Math.max(0, (float - (bow + stern) / 2) / 0.25));
    this.boat.position.set(x, y - 0.06 * (1 - wet), z);
    this.boat.rotation.set(-Math.atan2(Math.max(bow, float) - Math.max(stern, float), 2.6) + Math.sin(time * 0.9) * 0.02 * wet, t.yaw, -0.09 * wet + Math.sin(time * 1.2) * 0.035 * wet, 'YXZ');
    const rows = t.left && t.rower >= 0;
    const beat = rows ? (world.time - t.left) * (Math.PI * 2) / 1.7 : 0;
    this.oars.forEach((o, i) => {
      const side = i ? 1 : -1;
      // Shipped along the sides until somebody takes them.
      o.rotation.set(0, rows ? side * Math.sin(beat) * 0.55 : side * 1.35, side * (rows ? -0.28 - Math.cos(beat) * 0.16 : 0.02), 'YXZ');
    });
    const d = camera.position.distanceTo(this.boat.position);
    this.glow.scale.setScalar(Math.min(7, 0.7 + d * 0.035));
    this.spark = { x: x + Math.sin(t.yaw) * 1.7, y: y + 1.9, z: z + Math.cos(t.yaw) * 1.7, power: 6 + Math.sin(time * 7) * 0.4, color: WARM };
  }
}
