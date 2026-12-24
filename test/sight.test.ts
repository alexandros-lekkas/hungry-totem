/** What the killer sees of whom he strikes, past his own back and his own hammer. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import './measure';
import { HIMSELF } from '../src/sim/gimmick';
import type { Player, World } from '../src/sim/game';
import { buildIsland, landHeight, sizeFor } from '../src/sim/island';
import { meadow } from './play';

Object.assign(globalThis, { addEventListener() {} });
const { View } = await import('../src/render/view');
const skin = await import('../src/render/skin');

/** The camera stands `aside` metres to the right of the killer, who strikes at somebody `off` metres to the right of straight ahead. */
function look(aside: number, off: number, windup: number, killerLook = 'clown') {
  buildIsland(7, sizeFor(5));
  const m = meadow();
  const y = landHeight(m.x, m.z);
  const stand = (id: number, x: number, z: number, role: string) => ({ id, x, y, z, aim: 0, yaw: 0, speed: 5, role, status: 'up', hiding: -1, guise: HIMSELF, under: 0, limp: 0, windup: 0 }) as unknown as Player;
  // Ahead is +z, so his right is -x.
  const world = { players: [{ ...stand(0, m.x, m.z, 'killer'), windup }, stand(1, m.x - off, m.z + 2.2, 'survivor')], killerLook } as unknown as World;
  const camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.06, 150);
  camera.position.set(m.x - aside, y + 2.2, m.z - 3.6);
  camera.lookAt(m.x - aside, y + 1.6, m.z + 4);
  skin.HOLE.value.set(0, 0, 0, 0);
  const view = Object.assign(Object.create(View.prototype), { camera, eye: { inside: false, pressed: 0 }, finale: { on: false }, tempter: {}, people: [], blow: 0, open: false, right: true });
  for (let t = 0; t < 60; t++) view.face(world, 0, 1 / 60);
  return { window: skin.HOLE.value.w, thin: (skin as { VEIL?: { value: number } }).VEIL?.value ?? 0 };
}

it('has a window in his back only where his back is in the way', () => {
  expect(look(0, 0, 0).window).toBeGreaterThan(0.8);
  expect(look(1.3, 1.2, 0).window).toBe(0);
});

it('makes the lifted hammer thin while somebody is behind it, and nothing else', () => {
  expect(look(0, 0.3, 0.3).thin).toBeGreaterThan(0.4);
  expect(look(0, 0.3, 0).thin).toBe(0);
  expect(look(0, -0.3, 0.3).thin).toBe(0);
  expect(look(0, 0.3, 0.3, 'hermit').thin).toBe(0);
});
