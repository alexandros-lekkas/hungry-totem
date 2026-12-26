/** Nothing hangs before the middle of the picture: leaves of crowns are lifted out of it, plants with long leaves lie down. Runs the shader's own sums. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import './measure';
import { buildIsland, landHeight, sizeFor } from '../src/sim/island';

Object.assign(globalThis, { addEventListener() {} });
const { Land } = await import('../src/render/land');
const { surface } = await import('../src/render/kit');
const plants = await import('../src/render/plants');

const step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const { vertexShader } = (() => {
  const s = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  surface.onBeforeCompile(s as never, undefined as never);
  return s;
})();
const sums = /float lifted\(float side, float up, float deep\) \{([\s\S]*?)\n {2}\}/.exec(vertexShader)?.[1];
const from = /smoothstep\((1\.\d), (2\.\d), high\)/.exec(vertexShader);
/** How far a leaf goes up; nothing while the shader does not lift. */
const lifted = (sums ? new Function('smoothstep', 'max', 'abs', 'side', 'up', 'deep', sums.replace(/float /g, 'const ')).bind(0, step, Math.max, Math.abs) : () => 0) as (side: number, up: number, deep: number) => number;
const lifts = (high: number) => (from ? step(+from[1], +from[2], high) : 0);

/** The share of the middle of the picture that leaves cover nearer than 1.5 m, with the eye at `at` looking along `yaw`. The plant stands at 0. */
function covered(g: THREE.BufferGeometry, at: THREE.Vector3, yaw: number): number {
  const { position: p, color: c } = g.attributes;
  const eye = new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150);
  eye.position.copy(at);
  eye.lookAt(at.x + Math.sin(yaw) * 5, at.y - 0.7, at.z + Math.cos(yaw) * 5);
  eye.updateMatrixWorld();
  const seen = Array.from({ length: p.count }, (_, i) => {
    const v = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(eye.matrixWorldInverse);
    if (c.getW(i) > 13.9 && c.getW(i) < 15) v.y += lifts(p.getY(i)) * lifted(v.x, v.y, -v.z);
    return v;
  });
  const ray = new THREE.Ray();
  const hit = new THREE.Vector3();
  let n = 0;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    ray.direction.set(i * 0.1, j * 0.057, -1).normalize();
    const order = g.index?.array;
    for (let k = 0; k < (order?.length ?? p.count); k += 3) {
      const [q, r, s] = [0, 1, 2].map((m) => (order ? order[k + m] : k + m));
      if (c.getW(q) < 13.9 || c.getW(q) > 15 || Math.min(-seen[q].z, -seen[r].z, -seen[s].z) > 1.5) continue;
      if (ray.intersectTriangle(seen[q], seen[r], seen[s], false, hit) && hit.z < -0.06 && hit.z > -1.5) { n++; break; }
    }
  }
  return n / 25;
}

it.each(['tree', 'palm', 'jungle'] as const)('leaves the middle of the picture free when the camera is in the crown of a %s', (kind) => {
  const g = plants[kind]();
  g.computeBoundingBox();
  const top = g.boundingBox!.max.y;
  let worst = 0;
  for (let i = 0; i < 36; i++) worst = Math.max(worst, covered(g, new THREE.Vector3(Math.sin(i * 2.4) * (1 + (i % 4) * 0.6), top * (0.5 + 0.07 * (i % 7)), Math.cos(i * 2.4) * (1 + (i % 4) * 0.6)), i * 1.7));
  expect(worst).toBeLessThan(0.1);
});

it('glides, and lets a bush hide as well as ever', () => {
  // A step of a runner in one picture: 0.2 m.
  for (let deep = -2; deep < 4; deep += 0.2) for (let side = -2.4; side < 2.4; side += 0.2) for (let up = -1; up < 1; up += 0.25) {
    expect(Math.abs(lifted(side, up, deep + 0.2) - lifted(side, up, deep))).toBeLessThan(0.65);
    expect(Math.abs(lifted(side + 0.2, up, deep) - lifted(side, up, deep))).toBeLessThan(0.65);
  }
  const bush = plants.bush();
  bush.computeBoundingBox();
  // The largest bush on any island is 1.35 times as big.
  expect(lifts(bush.boundingBox!.max.y * 1.35)).toBe(0);
});

it('lays a plant with long leaves down as you come near, a little in every picture', () => {
  buildIsland(7, sizeFor(5));
  const land = new Land();
  for (const _ of land.raise());
  // Only the nearby tree meshes have a window through bark and leaves.
  const windowed = (name: string) => {
    const mesh = land.root.getObjectByName(name) as THREE.InstancedMesh;
    return Object.hasOwn((mesh.material as THREE.MeshStandardMaterial).defines ?? {}, 'TREE');
  };
  expect(windowed('jungle')).toBe(true);
  expect(windowed('jungle far1')).toBe(false);
  expect(windowed('bush')).toBe(false);
  const crowd = (land as unknown as { crowds: { kind: string; list: { x: number; z: number; scale: number }[]; meshes: THREE.InstancedMesh[] }[] }).crowds.find((c) => c.kind === 'thick')!;
  const one = crowd.list[0];
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150);
  const tall: number[] = [];
  for (let off = 6; off >= -6; off -= 0.15) {
    camera.position.set(one.x + off, landHeight(one.x + off, one.z) + 1.6, one.z);
    camera.updateMatrixWorld();
    land.update(camera, camera.position, 0);
    const { count, instanceMatrix: { array } } = crowd.meshes[0];
    for (let i = 0; i < count * 16; i += 16) if (Math.hypot(array[i + 12] - one.x, array[i + 14] - one.z) < 0.01) tall.push(array[i + 5] / one.scale);
  }
  expect(tall.length).toBeGreaterThan(40);
  expect(Math.min(...tall)).toBeLessThan(0.35);
  expect(tall[0]).toBeCloseTo(1, 3);
  expect(tall.at(-1)).toBeCloseTo(1, 3);
  expect(Math.max(...tall.slice(1).map((v, i) => Math.abs(v - tall[i])))).toBeLessThan(0.12);
});
