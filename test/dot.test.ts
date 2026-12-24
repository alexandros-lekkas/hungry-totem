/** The killer from behind, played by a hand that keeps the dot on somebody: his body has to face them, or his blow goes past. */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { Eye } from '../src/render/camera';
import type { Player, World } from '../src/sim/game';
import { ROADS, buildIsland, clearLine, floorAt, landHeight, sizeFor } from '../src/sim/island';

const stand = (id: number, x: number, z: number, role: string) => ({ id, x, y: floorAt(x, z, landHeight(x, z) + 0.2, 0.3).y, z, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, speed: 5, grounded: true, role, status: 'up', hiding: -1, limp: 0, pose: 0, emote: 0, heldBy: -1, guise: -1, windup: 0 }) as unknown as Player;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

it.each([['clown', 1.6], ['clown', 2], ['hermit', 1.6], ['hermit', 2], ['fisherman', 2]] as const)('the %s faces whom the dot is on, %s m away', (killerLook, near) => {
  buildIsland(7, sizeFor(5));
  let seen = 0;
  for (const [n, s] of ROADS.flatMap((r) => r.slice(4, -4)).filter((_, i) => i % 40 === 0).entries()) {
    const way = n * 2.4, prey = stand(1, s.x, s.z, 'survivor');
    const from = (d: number) => stand(0, s.x - Math.sin(way) * d, s.z - Math.cos(way) * d, 'killer');
    if (!clearLine(from(6), prey)) continue;
    const eye = new Eye(new THREE.PerspectiveCamera(48, 16 / 9, 0.06, 150));
    eye.begin();
    const at = (eye as unknown as { eye: THREE.Vector3 }).eye;
    let yaw = way;
    for (let t = 0; t < 150; t++) {
      const world = { players: [from(Math.max(near, 7 - t * 0.09)), prey], items: [], killerLook } as unknown as World;
      eye.update(world, 0, { yaw, pitch: 0.12, first: false }, undefined, 0, 1 / 60, t / 60);
      yaw += Math.max(-0.1, Math.min(0.1, wrap(Math.atan2(prey.x - at.x, prey.z - at.z) - yaw) * 0.3));
    }
    seen++;
    expect(Math.abs(wrap(yaw + eye.lead.yaw - way))).toBeLessThan(0.7);
  }
  expect(seen).toBeGreaterThan(5);
});
