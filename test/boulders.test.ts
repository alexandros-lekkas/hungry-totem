/** The camera beside boulders that lie on their side in a slope: never in the stone as it is drawn, or the picture is black. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { Eye } from '../src/render/camera';
import { lay } from '../src/render/lie';
import { boulder } from '../src/render/plants';
import type { World } from '../src/sim/game';
import { EDGE, GRID, HEIGHTS, SOLIDS, SPOTS, buildIsland, inlandAt, landHeight, sizeFor } from '../src/sim/island';
import { addDecor } from '../src/sim/site';

/** Open ground, nine metres round. */
function free(): { x: number; z: number } {
  for (let x = -60; x < 60; x += 3) for (let z = -60; z < 60; z += 3) {
    if (inlandAt(x, z) > 20 && !SOLIDS.some((o) => Math.hypot(o.x - x, o.z - z) < 9 + o.r + (o.hx ?? 0) + (o.hz ?? 0)) && !SPOTS.some((o) => Math.hypot(o.x - x, o.z - z) < 25)) return { x, z };
  }
  throw new Error('nowhere');
}

it('stays out of boulders that lie in a slope', () => {
  const stone = new THREE.Mesh(boulder(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const [ray, up] = [new THREE.Raycaster(), new THREE.Vector3(0, 1, 0)];
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150);
  // How the ground falls, the boulder, where the killer stands beside it and looks. All seen on real islands, whose stones move with every new place.
  for (const [falls, scale, turn, x, z, yaw] of [[2.108, 0.687, 0.8737, 0.93, 1.834, 5.5], [2.108, 0.687, 0.8737, 0, 2.044, 5.5], [0.853, 1.1753, 1.1325, 0, 4.07, 0]]) {
    buildIsland(89, sizeFor(3));
    const at = free();
    for (let i = -12; i <= 12; i++) for (let k = -12; k <= 12; k++) HEIGHTS[(at.z + k + EDGE) * GRID + at.x + i + EDGE] = Math.max(0.2, 5 - k * falls);
    lay('boulder', addDecor('boulder', at.x, at.z, scale, turn, 5), stone, 0.05);
    stone.updateMatrixWorld();
    // It does lie on its side.
    if (falls > 1) expect(up.clone().applyQuaternion(stone.quaternion).y).toBeLessThan(0.9);
    const eye = new Eye(cam);
    eye.begin();
    const here = { x: at.x + x, y: landHeight(at.x + x, at.z + z), z: at.z + z };
    const world = { players: [{ id: 0, ...here, vx: 0, vy: 0, vz: 0, yaw, aim: yaw, speed: 0, grounded: true, role: 'killer', status: 'up', hiding: -1, limp: 0, pose: 0, emote: 0, heldBy: -1 }], items: [], killerLook: 'clown' } as unknown as World;
    for (let i = 0; i < 12; i++) eye.update(world, 0, { yaw, pitch: 0.05, first: false }, undefined, 0, 1 / 8, i / 8);
    ray.set(cam.position, up);
    expect(ray.intersectObject(stone).length % 2, `${falls} ${x} ${z}`).toBe(0);
  }
});
