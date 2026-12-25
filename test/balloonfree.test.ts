/** After the night the balloon gives the graphics card everything back, and keeps what the next island needs. */
import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { Game } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { people } from './play';

// The glow is painted once, when its file is read.
const pen = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
vi.stubGlobal('document', { addEventListener() {}, createElement: () => ({ getContext: () => pen }) });
const { BalloonScene } = await import('../src/render/balloon');
const { surface } = await import('../src/render/kit');
const { GLOW_MAP } = await import('../src/render/sky');

it('frees every shape and every material that is its own', async () => {
  await physicsReady;
  const { world } = new Game(people(5), 1, undefined, undefined, undefined, 'balloon');
  const out = world.out!;
  const scene = new BalloonScene(out);
  // It stands on the ground: then there are the ropes too.
  Object.assign(out, { comes: 1, air: 1 });
  world.time = 500;
  scene.update(world, new THREE.PerspectiveCamera(), 0.02, 1);
  expect(scene.root.children.length).toBe(7);
  const made = new Set<THREE.BufferGeometry | THREE.Material>();
  const freed = new Set<unknown>();
  scene.root.traverse((o) => {
    if (o instanceof THREE.Mesh) made.add(o.geometry as THREE.BufferGeometry);
    if (o instanceof THREE.Mesh || o instanceof THREE.Sprite) made.add(o.material as THREE.Material);
  });
  for (const thing of made) (thing as THREE.Material).addEventListener('dispose', () => freed.add(thing));
  GLOW_MAP.addEventListener('dispose', () => freed.add(GLOW_MAP));
  scene.dispose();
  expect(made.size).toBeGreaterThan(24);
  expect([...made].filter((thing) => !freed.has(thing))).toEqual([surface]);
  expect(freed.has(GLOW_MAP)).toBe(false);
});
