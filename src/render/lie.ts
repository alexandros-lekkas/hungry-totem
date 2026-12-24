/** What is drawn otherwise than it is solid, for the camera, which must stay out of it: rocks that lie in the ground, the wood of the pier. */
import * as THREE from 'three';
import { DECOR, PIER_SIZE, landHeight, pierPoint, type Decor, type Solid } from '../sim/island';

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

/** Posts, lamps and the crane of the pier as `makePier` in landmarks.ts draws them. People walk past them, only the camera goes round. */
export function pierWood(): Solid[] {
  const { length, top } = PIER_SIZE;
  const list: Solid[] = [];
  const put = (side: number, along: number, y0: number, y1: number, r: number) => list.push({ ...pierPoint(along, side), y0: top + y0, y1: top + y1, r, hx: 0, hz: 0, sin: 0, cos: 1, bounce: 0 });
  for (let z = 0.6, i = 0; z <= length; z += 3.6, i++) {
    for (const s of [-1, 1]) put(s * 1.98, z, -3, 1.05, 0.3);
    if (i % 2) { put(1.98, z, 1, 1.8, 0.08); put(1.98, z + 0.34, 1.05, 1.95, 0.26); }
  }
  const z = length - 1.1;
  put(-2.02, z, -3, 3.9, 0.23);
  // Its arm, a step at a time, the net with the floats, and the lamp.
  for (const k of [0.15, 0.4, 0.65, 0.9]) put(-2.1 - 1.9 * k, z + 0.05 + 0.45 * k, 3.55 + 0.65 * k, 3.85 + 0.65 * k, 0.25);
  put(-3.95, z + 0.48, 1.55, 3, 0.55);
  put(-1.65, z + 0.05, 2.35, 3.15, 0.26);
  return list;
}
