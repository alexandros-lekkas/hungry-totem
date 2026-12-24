/** Whoever stands still and holds the mouse still has a still picture: the camera must not go to and fro between two places. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import type { World } from '../src/sim/game';
import { DECOR, buildIsland, floorAt, isBlocked, landHeight, sizeFor } from '../src/sim/island';
import { Eye } from '../src/render/camera';
import { CUTS } from '../src/render/cut';

/** Beside huts of island 2, where it used to: x, y, z and the way you look. */
const SHAKY = {
  killer: [
    [79.23, 1.94, 21.34, 3.925], [-24.36, 3.66, -81.04, 3.925], [42.64, 2.77, -22.98, 4.71], [52.43, 2.77, -16.66, 0], [41.24, 2.77, -21.74, 5.495],
    [39.66, 0.48, -139.73, 1.57], [60.02, 1.31, -199.7, 1.57], [66.41, 1.31, -201.17, 1.57], [62.7, 1.31, -192.77, 5.495], [-16.03, 3.66, -80.88, 1.57],
  ],
  survivor: [
    [81.44, 1.93, 16.8, 2.355], [42.12, 2.77, -22.37, 5.495], [67.32, 1.31, -200.77, 3.14], [62.19, 1.31, -194.09, 4.71],
    [84.11, 1.93, 15.1, 3.14], [59.61, 1.31, -198.78, 5.495], [62.75, 1.31, -202.79, 2.355], [-53.23, 6.01, 197.53, 5.495],
  ],
};

it.each(['killer', 'survivor'] as const)('rests when you do: %s', (role) => {
  const most = CUTS.most;
  CUTS.most = 0;
  buildIsland(2, sizeFor(5));
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150);
  const moved: string[] = [];
  for (const [x, y, z, yaw] of SHAKY[role]) {
    const me = { id: 0, x, y, z, vx: 0, vy: 0, vz: 0, yaw, aim: yaw, speed: 0, grounded: true, role, status: 'up', hiding: -1, limp: 0, pose: 0, emote: 0, heldBy: -1 };
    const world = { players: [me], items: [], killerLook: 'fisherman' } as unknown as World;
    const eye = new Eye(camera);
    eye.begin();
    const look = (from: number, to: number) => { for (let i = from; i < to; i++) eye.update(world, 0, { yaw, pitch: 0.1, first: false }, undefined, 0, 1 / 30, i / 30); };
    look(0, 180);
    const [low, high, turned] = [camera.position.clone(), camera.position.clone(), camera.quaternion.clone()];
    let turn = 0;
    for (let i = 180; i < 225; i++) {
      look(i, i + 1);
      low.min(camera.position);
      high.max(camera.position);
      turn = Math.max(turn, turned.angleTo(camera.quaternion));
    }
    if (low.distanceTo(high) > 0.001 || turn > 0.001) moved.push(`${x}, ${z}: ${low.distanceTo(high).toFixed(3)} m, ${turn.toFixed(4)}`);
  }
  CUTS.most = most;
  expect(moved).toEqual([]);
});

/** Straight on past every fifth jungle tree, with it at your right shoulder: at how many of them does the picture jump, by more than 0.12 m on top of your own way? */
function passes(role: string): { jumps: number; all: number } {
  let [jumps, all] = [0, 0];
  const camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.06, 150), at = new THREE.Vector3(), step = new THREE.Vector3(), last = new THREE.Vector3();
  DECOR.filter((d) => d.kind === 'jungle').filter((_, i) => i % 5 === 0).forEach((tree, n) => {
    const yaw = n * 2.4, [fx, fz] = [Math.sin(yaw), Math.cos(yaw)], aside = 1.2 + (n % 4) * 0.35;
    const spot = (d: number) => ({ x: tree.x + fx * d + fz * aside, z: tree.z + fz * d - fx * aside });
    for (let d = -5; d <= 6; d += 0.5) { const { x, z } = spot(d); if (landHeight(x, z) < 0.4 || isBlocked(x, z)) return; }
    all++;
    const eye = new Eye(camera);
    eye.begin();
    let jumped = false;
    for (let t = 0; t < 100; t++) {
      const { x, z } = spot(-5 + t * 0.11), y = floorAt(x, z, landHeight(x, z) + 0.2, 0.3).y;
      const me = { id: 0, x, y, z, vx: 0, vy: 0, vz: 0, yaw, aim: yaw, speed: 6.6, grounded: true, role, status: 'up', hiding: -1, limp: 0, pose: 0, emote: 0, heldBy: -1 };
      eye.update({ players: [me], items: [], killerLook: 'fisherman' } as unknown as World, 0, { yaw, pitch: 0.05, first: false }, undefined, 0, 1 / 60, t / 60);
      step.copy(camera.position).sub(at);
      if (t > 2 && step.distanceTo(last) > 0.12) jumped = true;
      last.copy(step);
      at.copy(camera.position);
    }
    if (jumped) jumps++;
  });
  return { jumps, all };
}

// The killer's camera is so far out to the side that some trees truly stand in its way.
it.each([['killer', 0.45], ['survivor', 0.1]] as const)('does not rush in as you run past a tree: %s', (role, most) => {
  const cuts = CUTS.most;
  CUTS.most = 0;
  buildIsland(7, sizeFor(5));
  const { jumps, all } = passes(role);
  CUTS.most = cuts;
  expect(all).toBeGreaterThan(25);
  expect(jumps / all).toBeLessThan(most);
});
