/** Every prize sits on its stand: nothing hovers over the mat, nothing sinks into it. */
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { STAND } from '../src/sim/prizes';
import { unpackThing } from '../src/render/thingfile';

// What is drawn needs a page. The baked shapes are read from their files instead of loaded.
vi.mock('../src/render/sky', async () => {
  const { Texture, Vector3 } = await import('three');
  return { GLOW_MAP: new Texture(), veil: { deep: { value: null }, reach: { value: new Vector3() } }, uncut: (m: unknown) => m };
});
vi.mock('../src/render/toyhand', () => ({ inFist: () => undefined }));
const [zip, node] = ['node:zlib', 'node:fs'];
const { inflateRawSync } = await import(/* @vite-ignore */ zip);
const { readFileSync } = await import(/* @vite-ignore */ node);
vi.mock('../src/render/things', async () => {
  const { BufferAttribute, BufferGeometry, Mesh } = await import('three');
  return {
    solid: (name: string) => {
      const m = unpackThing(new Uint8Array(inflateRawSync(readFileSync(`src/things/${name}.bin`))));
      return new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(m.position, 3)));
    },
  };
});
const { stand } = await import('../src/render/stands');
const { onBelt } = await import('../src/render/belt');

/** Every corner of a thing as it lies there. */
function corners(kind: string): THREE.Vector3[] {
  const thing = onBelt(kind)!.make();
  thing.updateMatrixWorld(true);
  const all: THREE.Vector3[] = [];
  thing.traverse((o) => {
    const at = (o as THREE.Mesh).geometry?.attributes.position;
    for (let i = 0; at && i < at.count; i++) all.push(new THREE.Vector3().fromBufferAttribute(at as THREE.BufferAttribute, i).applyMatrix4(o.matrixWorld));
  });
  return all;
}
const low = (all: THREE.Vector3[]) => Math.min(...all.map((v) => v.y));

describe('prizes on their stands', () => {
  // Things come to rest at STAND.h, and that is where the mat has to be.
  const post = stand();
  post.computeBoundingBox();
  const mat = post.boundingBox!.max.y;

  it('the mat is where things lie', () => expect(Math.abs(mat - STAND.h)).toBeLessThan(0.002));
  it.each(['flare', 'monkey', 'walkie', 'umbrella', 'crackers', 'drink', 'coin', 'hive'])('%s neither hovers nor sinks in', (kind) => {
    expect(Math.abs(STAND.h + low(corners(kind)) - mat)).toBeLessThan(0.01);
  });
  it('the monkey sits: its feet and its seat are both down', () => {
    const all = corners('monkey');
    for (const part of [all.filter((v) => v.z > 0.17 && v.y < 0.1), all.filter((v) => Math.abs(v.z) < 0.05)]) expect(Math.abs(STAND.h + low(part) - mat)).toBeLessThan(0.01);
  });
});
