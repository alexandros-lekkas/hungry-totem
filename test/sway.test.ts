/** The camera behind a runner makes way for trunks and walls before they are there, and never in one leap. */
import * as THREE from 'three';
import { beforeAll, expect, it } from 'vitest';
import { Eye } from '../src/render/camera';
import { idleInput, type Player, type World } from '../src/sim/game';
import { buildIsland, floorAt, landHeight, sizeFor, solidsAt } from '../src/sim/island';
import { movePlayer } from '../src/sim/move';
import { started } from './play';

const DT = 1 / 60;
let someone: Player;
beforeAll(() => { someone = started(2).world.players[1]; buildIsland(8, sizeFor(5)); });

/** Runs straight on. The widest step sideways from one picture to the next and within a tenth of a second, and the least room round the camera. */
function run(role: 'survivor' | 'killer', x: number, z: number, yaw: number) {
  const p: Player = { ...structuredClone(someone), id: 0, role, x, z, y: floorAt(x, z, landHeight(x, z) + 0.4, 0.3).y, yaw, aim: yaw, vx: 0, vy: 0, vz: 0 };
  const eye = new Eye(new THREE.PerspectiveCamera(60, 16 / 9, 0.06, 150));
  const { camera } = eye as unknown as { camera: THREE.Camera };
  const world = { players: [p], items: [] } as unknown as World;
  const offs: number[] = [];
  let room = 9;
  eye.begin();
  for (let t = 0; t < 300; t++) {
    const go = t > 20 ? 1 : 0;
    p.stamina = 100;
    movePlayer(p, { ...idleInput(yaw), mx: Math.sin(yaw) * go, mz: Math.cos(yaw) * go, sprint: true }, DT, false, false);
    eye.update(world, 0, { yaw, pitch: 0.05, first: false }, undefined, 0, DT, t * DT);
    const c = camera.position;
    offs.push((c.x - p.x) * Math.cos(yaw) - (c.z - p.z) * Math.sin(yaw));
    for (const o of solidsAt(c.x, c.z)) {
      const [dx, dz] = [c.x - o.x, c.z - o.z];
      const flat = o.r ? Math.hypot(dx, dz) - o.r : Math.max(Math.abs(dx * o.cos - dz * o.sin) - o.hx, Math.abs(dx * o.sin + dz * o.cos) - o.hz);
      room = Math.min(room, Math.max(flat, o.y0 - c.y, c.y - o.y1));
    }
  }
  const most = (n: number) => Math.max(...offs.slice(45 + n).map((o, i) => Math.abs(o - offs[45 + i])));
  return { leap: most(1), step: most(6), room, far: Math.hypot(p.x - x, p.z - z) };
}

it.each([
  // It was 0.85 and 1.2 m.
  ['killer', 105.95, 72.33, 4.308, 0.12, 0.6],
  // And 0.09 and 0.43 m, where they bump into something.
  ['survivor', 112.67, 54.64, 4.226, 0.06, 0.35],
] as const)('goes softly aside behind a %s who runs past something', (role, x, z, yaw, leap, step) => {
  const got = run(role, x, z, yaw);
  expect(got.far).toBeGreaterThan(20);
  expect(got.leap).toBeLessThan(leap);
  expect(got.step).toBeLessThan(step);
  expect(got.room).toBeGreaterThan(0.08);
});
