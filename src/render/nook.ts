/** The one place that glints for the Junkman (sim/nook.ts): a pool of light on the ground and a spark over it. On nobody else's screen. */
import * as THREE from 'three';
import type { World } from '../sim/game';
import { landHeight } from '../sim/island';
import { Nook } from '../sim/nook';

const soft = (inner: number): THREE.CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const light = g.createRadialGradient(32, 32, inner, 32, 32, 31);
  light.addColorStop(0, '#fff');
  light.addColorStop(0.5, '#ffffff55');
  light.addColorStop(1, '#fff0');
  g.fillStyle = light;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
};

/** The colour his button has while he lies there: no lamp and no fire has it. */
const GREEN = '#8fe05a';

export class NookGlint {
  readonly root = new THREE.Group();
  private nook = new Nook();
  private pool = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: GREEN, transparent: true, depthWrite: false, depthTest: false, fog: false, blending: THREE.AdditiveBlending }));
  private spark = new THREE.Sprite(new THREE.SpriteMaterial({ color: GREEN, transparent: true, depthWrite: false, depthTest: false, fog: false, blending: THREE.AdditiveBlending }));
  private shown = 0;

  constructor() {
    this.root.add(this.pool, this.spark);
    this.root.visible = false;
  }

  /** `real`: the match itself. Whoever is not the killer is shown nothing, whatever it says. */
  update(real: World, me: number, dt: number, time: number): void {
    const k = real.players[me];
    const at = k?.role === 'killer' ? this.nook.update(real, k) : undefined;
    this.shown = Math.max(0, Math.min(1, this.shown + (at ? dt : -dt * 2) / 0.6));
    if (k?.role !== 'killer') this.shown = 0;
    this.root.visible = this.shown > 0;
    if (!this.root.visible) return;
    this.pool.material.map ??= soft(4);
    this.spark.material.map ??= soft(0);
    // It moves only while nobody sees it.
    if (at && (at.x !== this.root.position.x || at.z !== this.root.position.z)) {
      this.root.position.set(at.x, landHeight(at.x, at.z) + 0.06, at.z);
      this.shown = Math.min(this.shown, 0.05);
    }
    const beat = 0.75 + 0.25 * Math.sin(time * 2.2);
    this.pool.material.opacity = 0.75 * this.shown * beat;
    this.spark.material.opacity = this.shown * beat;
    this.spark.position.y = 0.5 + 0.12 * Math.sin(time * 1.3);
    // As big from afar as a star, so it can be found between the trees.
    this.spark.scale.setScalar(0.7 + Math.hypot(k.x - this.root.position.x, k.z - this.root.position.z) * 0.05);
  }
}
