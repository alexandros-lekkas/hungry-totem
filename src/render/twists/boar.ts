/** The boar, in chunky clay like the rest: a body, a head that nods, four legs, a tail. Far too large, with small angry eyes. */
import * as THREE from 'three';
import { ball, shape, solid, surface } from '../kit';
import { HAIR, SMOOTH } from '../patterns';
import { egg, limb, melt, mirror, put, sculpt, type Shape } from '../sculpt';

const FUR = '#54403a';
const DARK = '#2f2526';
const SNOUT = '#a87468';
const BONE = '#eadfc0';

export interface BoarModel {
  /** Moves up and down; stands on y = 0. */
  root: THREE.Group;
  body: THREE.Object3D;
  head: THREE.Object3D;
  ears: THREE.Object3D[];
  legs: THREE.Object3D[];
  tail: THREE.Object3D;
  eyes: THREE.Mesh[];
}
const made = (parts: Parameters<typeof sculpt>[0], lo: [number, number, number], hi: [number, number, number], cell: number) => {
  const mesh = new THREE.Mesh(sculpt(parts, lo, hi, cell), surface);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
};

export function makeBoar(): BoarModel {
  const root = new THREE.Group();
  // Heavy shoulders, small behind. A ragged comb of bristles from the neck to the back.
  const trunk: Shape = melt(0.3, egg([0, 1.12, 0.42], [0.72, 0.74, 0.78]), egg([0, 1.0, -0.55], [0.6, 0.6, 0.78]));
  const comb: Shape = melt(0.05, ...Array.from({ length: 8 }, (_, i) => limb([0, 1.5 - i * 0.012 - (i > 5 ? 0.08 : 0), 0.9 - i * 0.24], [0, 1.98 - Math.abs(i - 1.6) * 0.055, 0.74 - i * 0.24], 0.13, 0.03)));
  const body = made([{ shape: trunk, color: FUR, worn: HAIR, shade: (_x, y) => 0.72 + 0.36 * Math.min(1, y / 1.5) }, { shape: comb, color: DARK, worn: HAIR }], [-0.9, 0.2, -1.5], [0.9, 2.2, 1.35], 0.105);
  root.add(body);

  const head = new THREE.Group();
  head.position.set(0, 1.12, 0.98);
  const skull: Shape = melt(0.18, egg([0, 0.05, 0.12], [0.5, 0.5, 0.46]), limb([0, -0.05, 0.4], [0, -0.17, 0.92], 0.33, 0.2), mirror(egg([0.27, -0.12, 0.3], [0.2, 0.24, 0.26])));
  const brow: Shape = mirror(limb([0.08, 0.2, 0.55], [0.36, 0.33, 0.42], 0.075, 0.06));
  const nose: Shape = put(egg([0, 0, 0], [0.235, 0.21, 0.1]), [0, -0.16, 1.06]);
  head.add(
    made([{ shape: skull, color: FUR, worn: HAIR }, { shape: brow, color: DARK, worn: HAIR }, { shape: nose, color: SNOUT, worn: SMOOTH }], [-0.62, -0.6, -0.45], [0.62, 0.7, 1.25], 0.075),
    solid([
      ...[-1, 1].map((s) => shape(ball(0.045, 10), DARK, SMOOTH, { at: [s * 0.085, -0.15, 1.155], size: [0.8, 1.15, 0.4] })),
      // Two pairs of tusks, the lower ones huge.
      ...[-1, 1].flatMap((s) => {
        const curve = new THREE.CatmullRomCurve3([[s * 0.17, -0.32, 0.72], [s * 0.34, -0.3, 0.86], [s * 0.42, -0.08, 0.92], [s * 0.36, 0.14, 0.86]].map((v) => new THREE.Vector3(...(v as [number, number, number]))));
        const tusk = new THREE.TubeGeometry(curve, 9, 0.085, 7);
        const at = tusk.attributes.position as THREE.BufferAttribute;
        const v = new THREE.Vector3();
        for (let i = 0; i < at.count; i++) {
          const k = Math.floor(i / 8) / 9;
          const mid = curve.getPointAt(k);
          v.fromBufferAttribute(at, i).sub(mid).multiplyScalar(1 - k * 0.85).add(mid);
          at.setXYZ(i, v.x, v.y, v.z);
        }
        return shape(tusk, BONE, SMOOTH);
      }),
    ], surface),
  );
  const ears = [-1, 1].map((s) => {
    const ear = made([{ shape: melt(0.05, limb([0, 0, 0], [s * 0.2, 0.26, -0.05], 0.12, 0.03)), color: DARK, worn: HAIR }], [-0.4, -0.2, -0.25], [0.4, 0.45, 0.25], 0.06);
    ear.position.set(s * 0.33, 0.4, -0.02);
    head.add(ear);
    ear.castShadow = false;
    return ear;
  });
  const eyes = [-1, 1].map((s) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), new THREE.MeshBasicMaterial({ color: '#ffb03a' }));
    eye.position.set(s * 0.235, 0.165, 0.53);
    head.add(eye);
    return eye;
  });
  root.add(head);

  const [fore, hind] = [true, false].map((front) => made([
      { shape: melt(0.08, limb([0, 0.05, 0], [0, -0.42, front ? 0.03 : -0.08], front ? 0.25 : 0.27, 0.15), limb([0, -0.42, front ? 0.03 : -0.08], [0, -0.68, 0], 0.13, 0.11)), color: FUR, worn: HAIR },
      { shape: egg([0, -0.75, 0.03], [0.14, 0.1, 0.16]), color: DARK, worn: SMOOTH },
    ], [-0.4, -0.95, -0.45], [0.4, 0.4, 0.45], 0.08));
  const legs = [[0.4, 0.62], [-0.4, 0.62], [0.36, -0.86], [-0.36, -0.86]].map(([x, z], i) => {
    const leg = (i < 2 ? fore : hind).clone();
    leg.position.set(x, 0.84, z);
    root.add(leg);
    return leg;
  });
  const tail = made([{ shape: melt(0.04, limb([0, 0, 0], [0, -0.3, -0.12], 0.05, 0.03), egg([0, -0.38, -0.14], [0.07, 0.12, 0.07])), color: DARK, worn: HAIR }], [-0.2, -0.6, -0.35], [0.2, 0.15, 0.15], 0.04);
  tail.position.set(0, 1.22, -1.24);
  root.add(tail);
  return { root, body, head, ears, legs, tail, eyes };
}
