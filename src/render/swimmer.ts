/** Lays whoever swims onto the wave that is drawn: up, down and tipping with it, shoulders out. The rules know nothing of it. */
import * as THREE from 'three';
import { swell } from './sea';

const [TIP, AT, NOSE] = [new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3()];
const SIDE = new THREE.Vector3(1, 0, 0);
/** How far the neck stays above the water, for somebody of normal size. */
export const CLEAR = 0.12;
/** Swimming, the chest is lifted and the legs hang a little, or the whole back would lie on the water. */
const CHEST_UP = 0.28;

/**
 * `root` stands where the rules have the feet, `deep` metres under a flat sea, turned to `yaw` and nothing else. `neck` is where
 * the neck is, seen from the root. `prone`: 1 lying flat and swimming, 0 upright and treading water.
 */
export function layOnWave(root: THREE.Object3D, neck: THREE.Vector3, deep: number, yaw: number, prone: number, size: number, time: number): void {
  const [x, z] = [root.position.x, root.position.z];
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
  const half = 0.6 * size;
  // Asking for the wave is dear, so whoever treads water asks once and whoever swims twice.
  const swims = prone > 0.02;
  const ahead = swims ? swell(x + s * half, z + c * half, time) : 0;
  const behind = swims ? swell(x - s * half, z - c * half, time) : 0;
  const mid = prone > 0.98 ? (ahead + behind) / 2 : swell(x, z, time);
  // Lying down, a body tips with the water under it. The middle of it stays where it is.
  const tip = -(Math.max(-0.5, Math.min(0.5, Math.atan2(ahead - behind, 2 * half))) * 0.85 + CHEST_UP) * prone;
  root.quaternion.multiply(TIP.setFromAxisAngle(SIDE, tip));
  AT.set(0, deep, 0).applyQuaternion(root.quaternion);
  root.position.set(x - AT.x, mid + (ahead + behind - 2 * mid) * 0.25 * prone - AT.y, z - AT.z);
  // Never the face under, whatever the wave does between here and there.
  NOSE.copy(neck).multiplyScalar(size).applyQuaternion(root.quaternion).add(root.position);
  root.position.y += Math.max(0, swell(NOSE.x, NOSE.z, time) + CLEAR * size - NOSE.y);
}
