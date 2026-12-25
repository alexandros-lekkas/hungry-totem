/** Whoever swims has the head above the water that is drawn, on every wave, and lies in it, not on it. */
import * as THREE from 'three';
import { beforeAll, expect, it } from 'vitest';
import { buildIsland, inlandAt, landHeight } from '../src/sim/island';
import { swell } from '../src/render/sea';
import { layOnWave } from '../src/render/swimmer';
import { drawn, ready } from './drawn';

beforeAll(() => { buildIsland(7, 200); ready(); });

/** Places from the first deep water to where one turns back, at all times and ways, the same every run. */
function spots(n: number): { x: number; z: number; time: number; yaw: number }[] {
  let s = 5;
  const luck = () => ((s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
  const list = [];
  while (list.length < n) {
    const [x, z] = [(luck() - 0.5) * 330, (luck() - 0.5) * 330];
    if (landHeight(x, z) < -1.1 && inlandAt(x, z) < 0 && inlandAt(x, z) > -28) list.push({ x, z, time: 30 + luck() * 300, yaw: luck() * 6.283 });
  }
  return list;
}

it('the wave height is that of the drawn wave', () => {
  const off = spots(400).map(({ x, z, time }) => drawn(x, z, time) - swell(x, z, time)).sort((a, b) => a - b);
  console.info('off', off[4], off[200], off[380], off[396]);
  expect(off[380]).toBeLessThan(0.06);
  expect(off[20]).toBeGreaterThan(-0.12);
});

/** Where the neck of a body of normal size is, treading water and swimming. */
it.each([[0, new THREE.Vector3(0, 1.2, 0.03)], [1, new THREE.Vector3(0, 0.95, 0.42)]])('the neck stays out (lying %s)', (prone, neck) => {
  const root = new THREE.Object3D();
  const highs = spots(400).map(({ x, z, time, yaw }) => {
    root.position.set(x, -1.05, z);
    root.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    layOnWave(root, neck, 1.05, yaw, prone, 1, time);
    const at = neck.clone().applyQuaternion(root.quaternion).add(root.position);
    return at.y - drawn(at.x, at.z, time);
  }).sort((a, b) => a - b);
  console.info('neck', prone, highs[0], highs[4], highs[200], highs[396]);
  expect(highs[4]).toBeGreaterThan(-0.03);
  expect(highs[200]).toBeLessThan(0.3);
});
