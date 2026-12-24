/** Materials of a match that is over are let go, and none that is still drawn. */
import { expect, test } from 'vitest';
import * as THREE from 'three';
import { Worn } from '../src/render/worn';

test('lets go of what has left the scene, once, and keeps what is shared', () => {
  const gone: string[] = [];
  const thing = (name: string) => {
    const m = new THREE.ShaderMaterial({ name });
    m.addEventListener('dispose', () => gone.push(name));
    return m;
  };
  const [shared, old, fresh] = ['shared', 'old', 'fresh'].map(thing);
  const plain = new THREE.MeshBasicMaterial();
  plain.addEventListener('dispose', () => gone.push('plain'));
  const g = new THREE.BufferGeometry();
  const [scene, match] = [new THREE.Scene(), new THREE.Group()];
  scene.add(match);
  match.add(new THREE.Mesh(g, shared), new THREE.Mesh(g, old), new THREE.Mesh(g, plain));
  const worn = new Worn();
  worn.note(scene);
  match.clear();
  match.add(new THREE.Mesh(g, shared), new THREE.Mesh(g, fresh));
  expect(gone).toEqual([]);
  expect(worn.free(scene)).toBe(1);
  expect(worn.free(scene)).toBe(0);
  expect(gone).toEqual(['old']);
});
