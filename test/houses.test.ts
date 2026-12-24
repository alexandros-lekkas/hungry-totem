/** The film's camera (sight.ts) finds the walls of every house where they are drawn. */
import * as THREE from 'three';
import { expect, test } from 'vitest';
import { Houses } from '../src/render/houses';

test('every block lies where its own points are', () => {
  const houses = new Houses(110);
  const box = (x: number) => {
    const g = new THREE.BoxGeometry(2, 2, 2).translate(x, 0, 0);
    const n = g.attributes.position.count;
    g.deleteAttribute('uv');
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 4), 4));
    g.setAttribute('rest', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
    return g;
  };
  for (const x of [0, 50, 100]) { const g = box(x); houses.add(g, g.index!.count, g.index!.count); }
  const mesh = houses.build(new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial());
  const at = mesh.geometry.attributes.position;
  const pieces = mesh.userData.pieces as { box: THREE.Box3; first: number; lists: ArrayLike<number>[] }[];
  expect(pieces.length).toBeGreaterThan(2);
  const index = mesh.geometry.index!;
  let k = 0;
  for (const { box: room, first, lists: [list] } of pieces) for (let i = 0; i < list.length; i++) {
    // As sight.ts reads them, and as the card does.
    expect(room.containsPoint(new THREE.Vector3().fromBufferAttribute(at, list[i] + first))).toBe(true);
    expect(index.getX(k++)).toBe(list[i] + first);
  }
  expect(mesh.geometry.drawRange.count).toBe(k);
});
