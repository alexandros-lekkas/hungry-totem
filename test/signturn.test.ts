/** Everybody opens their hands in the same picture, as in a dance. Making their bodies ready for it may not all fall into that one. */
import * as THREE from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { Signs, type Sign } from '../src/render/signs';

const node = 'node:fs';
const { readFileSync } = await import(/* @vite-ignore */ node);

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/** Two arms of a few corners each. */
function body(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const at = [-1, 1].flatMap((k) => [[0.3, 1.2, 0], [0.32, 1.1, 0], [0.3, 1, 0.02], [0.3, 0.8, 0], [0.32, 0.7, 0], [0.3, 0.7, 0.02]].map(([x, y, z]) => [x * k, y, z]));
  const all = (n: number, f: (i: number) => number[]) => new THREE.BufferAttribute(new Float32Array(at.flatMap((_, i) => f(i))), n);
  g.setAttribute('position', all(3, (i) => at[i]));
  g.setAttribute('normal', all(3, () => [0, 0, 1]));
  g.setAttribute('color', all(4, () => [0.5, 0.4, 0.3, 1]));
  g.setAttribute('skinIndex', all(4, (i) => [i < 6 ? 6 : 5, 0, 0, 0]));
  g.setAttribute('skinWeight', all(4, () => [1, 0, 0, 0]));
  g.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  return g;
}

it('cuts one body a picture, and has them all after a few', async () => {
  const file = readFileSync('src/hands/signs.bin');
  vi.stubGlobal('fetch', async () => new Response(file));
  const frame = { hand: [0.3, 0.8, 0], elbow: [0.3, 1.2, 0] } as unknown as ConstructorParameters<typeof Signs>[3];
  const crew = Array.from({ length: 8 }, (_, i) => {
    const [g, group] = [body(), new THREE.Group()];
    const mesh = new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial());
    group.add(mesh);
    return { g, mesh, signs: new Signs(String(i), g, mesh, frame) };
  });
  const bones = Array.from({ length: 20 }, () => new THREE.Bone());
  const tips = [new THREE.Vector3(-0.3, 0.8, 0), new THREE.Vector3(0.3, 0.8, 0)];
  const open: Sign = { kind: 'open', ahead: new THREE.Vector3(0, 0, 1), back: new THREE.Vector3(0, 1, 0), curl: 0, much: 1 };
  const picture = async () => { await Promise.resolve(); for (const { signs } of crew) signs.update([open, open], true, bones, tips, new THREE.Quaternion()); return crew.filter(({ g, mesh }) => mesh.geometry !== g).length; };
  await picture();
  // The hands are fetched the first time.
  await vi.waitFor(async () => expect(await picture()).toBeGreaterThan(0));
  const first = crew.filter(({ g, mesh }) => mesh.geometry !== g).length;
  expect(first).toBe(1);
  expect(await picture()).toBe(2);
  for (let i = 0; i < 6; i++) await picture();
  expect(await picture()).toBe(8);
});
