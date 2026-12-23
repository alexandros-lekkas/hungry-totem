/** The camera beside walls, trunks and slopes, turned all the way round. Whole matches are in tools/eyes.mjs. */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { Eye } from '../src/render/camera';
import type { Player, World } from '../src/sim/game';
import { BLOCKS, DECOR, buildIsland, floorAt, landHeight, makeRng, sizeFor, solidsAt, type Solid } from '../src/sim/island';

const gap = (o: Solid, x: number, y: number, z: number) => {
  const [dx, dz] = [x - o.x, z - o.z];
  const flat = o.r ? Math.hypot(dx, dz) - o.r : Math.max(Math.abs(dx * o.cos - dz * o.sin) - o.hx, Math.abs(dx * o.sin + dz * o.cos) - o.hz);
  return Math.max(flat, o.y0 - y, y - o.y1);
};
const stand = (x: number, z: number, y: number, role = 'survivor') => ({ id: 0, x, y, z, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: 0, grounded: true, role, status: 'up', hiding: -1, limp: 0, pose: 0, emote: 0, heldBy: -1 }) as unknown as Player;

describe.each([3, 8])('island %i', (map) => {
  const rng = makeRng(map);
  const free = (x: number, y: number, z: number, room: number) => landHeight(x, z) > 0.4 && [0.4, 1, 1.6].every((h) => solidsAt(x, z).every((o) => gap(o, x, y + h, z) > room));
  const spots: [number, number, number][] = [];
  // Every browser holds one island at a time.
  beforeAll(() => {
    buildIsland(map, sizeFor(5));
    for (let i = 0; i < 4000 && spots.length < 40; i++) {
      const o = i % 2 ? BLOCKS[Math.floor(rng() * BLOCKS.length)] : DECOR[Math.floor(rng() * DECOR.length)];
      const [x, z] = [o.x + (rng() - 0.5) * 5, o.z + (rng() - 0.5) * 5];
      const y = floorAt(x, z, landHeight(x, z) + 0.2, 0.3).y;
      if (free(x, y, z, 0.35)) spots.push([x, y, z]);
    }
  });
  it.each([['first person', true, -1], ['third person', false, -1], ['third person with a musket', false, 0]] as const)('stays in the open, %s', (_, first, carry) => {
    expect(spots.length).toBe(40);
    const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150);
    const eye = new Eye(cam);
    for (const [x, y, z] of spots) {
      const world = { players: [{ ...stand(x, z, y), carry }], items: [{ kind: 'musket' }] } as unknown as World;
      eye.begin();
      for (let i = 0; i < 120; i++) {
        const pose = { yaw: (i / 120) * Math.PI * 2, pitch: Math.sin(i / 9) * 0.5, first };
        eye.update(world, 0, pose, undefined, 0, 1 / 30, i / 30);
        const c = cam.position;
        for (const o of solidsAt(c.x, c.z)) expect(gap(o, c.x, c.y, c.z)).toBeGreaterThan(0.08);
        expect(c.y).toBeGreaterThan(landHeight(c.x, c.z) + 0.1);
        // Straight at what the mouse points at.
        const to = cam.getWorldDirection(new THREE.Vector3());
        expect(Math.atan2(to.x, to.z)).toBeCloseTo(Math.atan2(Math.sin(pose.yaw), Math.cos(pose.yaw)), 1);
      }
    }
  });
});
