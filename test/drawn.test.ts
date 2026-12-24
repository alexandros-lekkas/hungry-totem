/** Wood that is only drawn must not stand between the camera and you: the posts, lamps and crane of the pier, and the roof of a hut. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { makeBuildings } from '../src/render/buildings';
import { Eye } from '../src/render/camera';
import { CUTS } from '../src/render/cut';
import { placedPier } from '../src/render/landmarks';
import type { World } from '../src/sim/game';
import { PIER, PIER_SIZE, buildIsland, pierPoint, sizeFor } from '../src/sim/island';

type Pose = { x: number; y: number; z: number; yaw: number; pitch: number; role: string };
const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150);
const ray = new THREE.Raycaster();
/** Standing there until the camera rests: how many of five points of the body are behind the wood? */
const hidden = (wood: THREE.Object3D, { x, y, z, yaw, pitch, role }: Pose) => {
  const eye = new Eye(cam);
  eye.begin();
  const world = { players: [{ id: 0, x, y, z, vx: 0, vy: 0, vz: 0, yaw, aim: yaw, speed: 0, grounded: true, role, status: 'up', hiding: -1, limp: 0, pose: 0, emote: 0, heldBy: -1 }], items: [], killerLook: 'fisherman' } as unknown as World;
  let last = 0;
  for (let i = 0; i < 34; i++) {
    const was = cam.position.clone();
    eye.update(world, 0, { yaw, pitch, first: false }, undefined, 0, 1 / 15, i / 15);
    last = cam.position.distanceTo(was);
  }
  // Beside a house it did not always come to rest before this either.
  if (y === PIER_SIZE.top) expect(last).toBeLessThan(0.01);
  const big = role === 'killer', wide = big ? 0.4 : 0.2;
  return (big ? [[2.3, 0], [1.8, 1], [1.8, -1], [1.3, 0], [0.9, 0]] : [[1.6, 0], [1.25, 1], [1.25, -1], [0.95, 0], [0.6, 0]]).filter(([h, s]) => {
    const to = new THREE.Vector3(x - Math.cos(yaw) * wide * s, y + h, z + Math.sin(yaw) * wide * s).sub(cam.position);
    ray.far = to.length() * 0.97;
    ray.set(cam.position, to.normalize());
    return ray.intersectObject(wood).length > 0;
  }).length;
};
const walls = CUTS.most;
const asPlayed = (test: () => void) => () => { CUTS.most = 0; try { test(); } finally { CUTS.most = walls; } };

it('at the boat no post, lamp or crane stands before you', asPlayed(() => {
  buildIsland(2, sizeFor(5));
  const pier = placedPier();
  pier.updateMatrixWorld();
  for (const [role, out, side, look, pitch] of [['survivor', 18.9, 0.5, 4.45, 0.05], ['survivor', 20.1, 1.2, 5.5, 0.05], ['survivor', 21.9, -1.3, 2.36, 0.05], ['survivor', 23.1, 0.5, 1.31, 0.05], ['survivor', 23.1, -0.4, 1.31, 0.35], ['killer', 18.9, -0.4, 2.36, 0.05], ['killer', 19.5, 0.5, 2.09, 0.05]] as const) {
    expect(hidden(pier, { ...pierPoint(out, side), y: PIER_SIZE.top, yaw: PIER.yaw + look, pitch, role }), `${role} ${out} m out`).toBeLessThan(3);
  }
}));

it('beside a hut the killer is not behind its roof', asPlayed(() => {
  buildIsland(2, sizeFor(5));
  const making = makeBuildings();
  let made = making.next();
  while (!made.done) made = making.next();
  const [houses] = made.value;
  houses.updateMatrixWorld();
  for (const [x, y, z, yaw] of [[87.71, 1.93, 21.28, 1.57], [81.96, 1.94, 27.1, 0], [-26.17, 3.66, -82.35, 4.71]]) {
    expect(hidden(houses, { x, y, z, yaw, pitch: 0.1, role: 'killer' }), `${x} ${z}`).toBeLessThan(3);
  }
}));
