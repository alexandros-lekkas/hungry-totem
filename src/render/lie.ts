/** How rocks lie in the ground, for whoever draws them and for the camera, which must stay out of them. */
import * as THREE from 'three';
import { DECOR, landHeight, type Decor } from '../sim/island';

const { hypot, max, min } = Math;
const out = new THREE.Vector3();
const tip = new THREE.Quaternion();

/** Puts `m` where the thing is drawn, `deep` metres lower. Rocks sit in a slope, not on its lower edge. */
export function lay(kind: string, o: { x: number; y: number; z: number; turn: number; scale: number }, m: THREE.Object3D, deep: number): void {
  const r = kind === 'boulder' ? 1.7 * o.scale : kind === 'rock' ? 0.8 * o.scale : 0;
  const low = r && o.y > 0 ? min(...[0, 1.57, 3.14, 4.71].map((a) => landHeight(o.x + Math.sin(a) * r, o.z + Math.cos(a) * r))) : o.y;
  m.position.set(o.x, o.y - min(max((o.y - low) * 0.6, 0), r * 0.45) - deep, o.z);
  m.rotation.set(0, o.turn, 0);
  m.scale.setScalar(o.scale);
  // High in a cliff there is nothing to stand on: it lies on its side in the wall and sticks out of it.
  if (kind === 'boulder' && o.y - low > r * 1.1) {
    const at = (a: number) => landHeight(o.x + Math.sin(a) * r, o.z + Math.cos(a) * r);
    out.set(at(4.71) - at(1.57), 0, at(3.14) - at(0));
    const steep = out.length() / (r * 2);
    out.normalize();
    for (let i = 0; i < 12 && landHeight(m.position.x, m.position.z) < m.position.y + 0.3; i++) m.position.addScaledVector(out, -0.12);
    m.quaternion.premultiply(tip.setFromAxisAngle(out.set(out.z, 0, -out.x), 1.2 * min(1, steep)));
  }
}

/** A boulder as the camera meets it: the way into its own space, where it stands upright and is not scaled. */
export interface Stone { x: number; y: number; z: number; scale: number; back: THREE.Matrix4 }
const m = new THREE.Object3D();
export const stonesNear = (x: number, z: number, r: number): Stone[] => DECOR.filter((d: Decor) => d.kind === 'boulder' && Math.abs(d.x - x) < r && Math.abs(d.z - z) < r).map((d) => {
  lay('boulder', d, m, 0.05);
  m.updateMatrix();
  return { x: m.position.x, y: m.position.y, z: m.position.z, scale: d.scale, back: m.matrix.clone().invert() };
});

const p = new THREE.Vector3();
/** Metres to its stone: one tall lump and two low ones at its foot, as `boulder` in plants.ts carves them. */
export function stoneGap(s: Stone, x: number, y: number, z: number): number {
  const far = hypot(x - s.x, y - s.y, z - s.z) - 3 * s.scale;
  if (far > 0.5) return far;
  p.set(x, y, z).applyMatrix4(s.back);
  const r = hypot(p.x, p.z);
  const tall = max(r - 1.95, (r - 1.95 + (p.y - 1.55) * 0.95) * 0.72, p.y - 2.7);
  const foot = (cx: number, cz: number, w: number) => max(hypot(p.x - cx, p.z - cz) - w, p.y - 1.1);
  return min(tall, foot(1.5, 1.2, 0.85), foot(-1.6, 1.4, 0.65)) * s.scale;
}
