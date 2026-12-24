/** The camera beside boulders that lie on their side in a slope: never in the stone as it is drawn, or the picture is black. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { Eye } from '../src/render/camera';
import { lay } from '../src/render/lie';
import { boulder } from '../src/render/plants';
import type { World } from '../src/sim/game';
import { DECOR, buildIsland, sizeFor } from '../src/sim/island';

it('stays out of boulders that lie in a slope', () => {
  const stone = new THREE.Mesh(boulder(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const [ray, up] = [new THREE.Raycaster(), new THREE.Vector3(0, 1, 0)];
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150);
  // Island, the boulder, where the killer stands beside it and looks.
  for (const [map, bx, bz, x, y, z, yaw] of [[2, -97.7, 116.8, -96.79, 1.73, 118.61, 5.5], [2, -97.7, 116.8, -97.72, 1.71, 118.82, 5.5], [3, 44.3, 112.4, 44.28, 1.02, 115.44, 0], [3, 44.3, 112.4, 44.28, 0.39, 116.44, 0]]) {
    buildIsland(map, sizeFor(5));
    const o = DECOR.find((d) => d.kind === 'boulder' && Math.hypot(d.x - bx, d.z - bz) < 0.1)!;
    lay('boulder', o, stone, 0.05);
    stone.updateMatrixWorld();
    // It does lie on its side.
    expect(up.clone().applyQuaternion(stone.quaternion).y).toBeLessThan(0.9);
    const eye = new Eye(cam);
    eye.begin();
    const world = { players: [{ id: 0, x, y, z, vx: 0, vy: 0, vz: 0, yaw, aim: yaw, speed: 0, grounded: true, role: 'killer', status: 'up', hiding: -1, limp: 0, pose: 0, emote: 0, heldBy: -1 }], items: [], killerLook: 'clown' } as unknown as World;
    for (let i = 0; i < 12; i++) eye.update(world, 0, { yaw, pitch: 0.05, first: false }, undefined, 0, 1 / 8, i / 8);
    ray.set(cam.position, up);
    expect(ray.intersectObject(stone).length % 2, `island ${map}, ${x} ${z}`).toBe(0);
  }
});
