/** Open stairs: everybody walks on thick blocks, but what is drawn has thin treads, beams at the sides and posts down to the ground. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { Clay } from '../src/render/clay';
import { flights, plain } from '../src/render/nooks';
import { SPOTS, buildIsland, sizeFor, type Block } from '../src/sim/island';

buildIsland(2174973281, sizeFor(5));
const open = (kind: string) => flights(SPOTS.find((s) => s.kind === kind)!.blocks.filter((b) => b.plain)).steps;
const drawn = (f: Block[]) => {
  const c = new Clay(1);
  plain(c, f);
  return new THREE.Mesh(c.geometry(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
};

for (const kind of ['Campground', 'Hospital']) it(`the stairs of the ${kind} stand on something`, () => {
  const [f, more] = open(kind);
  expect(f.length).toBeGreaterThan(10);
  expect(more).toBeUndefined();
  const mesh = drawn(f), ray = new THREE.Raycaster();
  const way = new THREE.Vector3(f[1].x - f[0].x, 0, f[1].z - f[0].z).normalize();
  const hits = (x: number, y: number, z: number, d: THREE.Vector3) => { ray.set(new THREE.Vector3(x, y, z), d); return ray.intersectObject(mesh); };
  for (const b of f) {
    const top = b.y + b.hy, [hit, under] = hits(b.x, top + 0.5, b.z, new THREE.Vector3(0, -1, 0));
    // You stand where the wood is, and the wood is a board, not a block.
    expect(Math.abs(hit.point.y - top)).toBeLessThan(0.03);
    expect(hit.point.y - under.point.y).toBeLessThan(0.13);
  }
  // Seen from the side one beam goes all the way up, without a gap between two steps.
  for (let i = 0; i < f.length - 1; i++) {
    const [a, b] = [f[i], f[i + 1]], y = (a.y + a.hy + b.y + b.hy) / 2 - 0.08;
    expect(hits((a.x + b.x) / 2 - way.z * 3, y, (a.z + b.z) / 2 + way.x * 3, new THREE.Vector3(way.z, 0, -way.x)).length, `between ${i} and ${i + 1}`).toBeGreaterThan(0);
  }
  // Posts reach the ground.
  expect(new THREE.Box3().setFromObject(mesh).min.y).toBeLessThan(0.02);
});

it('takes nothing but stairs for stairs', () => {
  for (const s of SPOTS) {
    const all = s.blocks.filter((b) => b.plain), { steps, blocks } = flights(all);
    expect(steps.flat().length + blocks.length).toBe(all.length);
    expect(steps.length, s.kind).toBe(['Campground', 'Hospital', 'Old Hotel'].includes(s.kind!) ? 1 : 0);
  }
});
