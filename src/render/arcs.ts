/** Sparks that jump between the poles of a battery, so that it is seen through bars and from the door. */
import * as THREE from 'three';

const KINDS = 5;
const STEPS = 7;
const luck = (i: number) => ((Math.sin(i * 91.7 + 4.3) * 43758.5453) % 1 + 1) % 1;

export class Arcs {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

  constructor() {
    const [at, index]: number[][] = [[], []];
    for (let k = 0; k < KINDS; k++) for (const [wide, high] of [[0.27, 0.62 + 0.3 * luck(k)], [0.22, 0.28 + 0.16 * luck(k + 9)]]) {
      const first = at.length / 3;
      for (let i = 0; i <= STEPS; i++) {
        const t = i / STEPS, off = i && i < STEPS ? 0.15 : 0;
        const [x, y] = [(t * 2 - 1) * wide + (luck(i + k * 17 + high) - 0.5) * off, Math.sin(t * Math.PI) * high + (luck(i * 3 + k * 11 + high) - 0.5) * off * 1.6];
        // Thick in the middle, thin at the poles.
        const thick = 0.014 + 0.024 * Math.sin(t * Math.PI);
        at.push(x - thick, y - thick, 0, x + thick, y + thick, 0);
        if (i < STEPS) { const a = first + i * 2; index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setIndex(index);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color('#8fd4ff').multiplyScalar(3), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    this.mesh.visible = false;
  }

  /** Turned to you, another one some ten times a second, with short rests. Gives how bright it is, 0 to 1. */
  crackle(o: { x: number; z: number }, y: number, camera: THREE.Camera, time: number): number {
    const beat = Math.floor(time * 11);
    const on = luck(Math.floor(time * 2.3) + 0.5) < 0.88 ? 0.55 + 0.45 * luck(beat + 0.7) : 0;
    this.mesh.visible = on > 0;
    const one = this.mesh.geometry.index!.count / KINDS;
    this.mesh.geometry.setDrawRange(Math.floor(luck(beat) * KINDS) * one, one);
    this.mesh.position.set(o.x, y + 0.3, o.z);
    this.mesh.rotation.y = Math.atan2(camera.position.x - o.x, camera.position.z - o.z);
    this.mesh.material.opacity = on;
    return on;
  }
}
