import { expect, test } from 'vitest';
import { BRIDGES, EDGE, ROADS, TRAILS, buildIsland, landHeight, sizeFor, slopeAt } from '../src/sim/island';
import { Pose, idleInput, movePlayer, type Mover } from '../src/sim/move';

const swimmer = (x: number, z: number): Mover => ({
  x, z, y: -1.05, vx: 0, vy: 0, vz: 0, yaw: 0, aim: 0, stamina: 100, tired: false, rest: 0, speed: 0, stun: 0, status: 'up', role: 'survivor',
  hiding: -1, carry: -1, grip: -1, heldBy: -1, grounded: true, coyote: 0, buffer: 0, jumpHeld: false, face: 0, pose: Pose.swim, poseTime: 0, ledge: 0, limp: 0, q: [0, 0, 0, 1], fuse: 0,
});

test('no pool is left as a pit where the ground was raised around it', () => {
  // The Old Hotel stands beside three pools here. One was a hole 3 to 7 m deep.
  buildIsland(8407086858, sizeFor(5));
  for (const [x, z] of [[66, -19], [65, -21]]) {
    const rim = Math.min(...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => landHeight(x + Math.sin(k * 0.785) * 7, z + Math.cos(k * 0.785) * 7)));
    expect(landHeight(x, z)).toBeGreaterThan(rim - 0.5);
  }
});

test('no trail runs over the edge of a cliff', () => {
  // At the Lookout of the first and into the ravine of the second one did. The bridges are not on the ground.
  for (const [map, players] of [[6038731882, 3], [5571840282, 8]]) {
    buildIsland(map, sizeFor(players));
    for (const line of [...ROADS, ...TRAILS]) for (const p of line.slice(3, -3)) {
      if (!BRIDGES.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < b.half + 3)) expect(slopeAt(p.x, p.z)).toBeLessThan(1.15);
    }
  }
});

test('the sea ends, also where the map stops close to the coast', () => {
  buildIsland(8350584200, sizeFor(5));
  for (let k = 0; k < 24; k++) {
    const a = k * 0.2618;
    // The current does not carry the killer: the way back from the edge itself. Whoever it does carry still gets away from it when fresh.
    for (const [role, back] of [['killer', 7], ['survivor', 2]] as const) {
      const p = { ...swimmer(Math.sin(a) * (EDGE - 12), Math.cos(a) * (EDGE - 12)), role };
      for (let t = 0; t < 1500; t++) movePlayer(p, { ...idleInput(a), mx: Math.sin(a), mz: Math.cos(a) }, 1 / 60, false, false);
      expect(Math.max(Math.abs(p.x), Math.abs(p.z))).toBeLessThan(EDGE + 25);
      const { x, z } = p;
      Object.assign(p, { stamina: 100, tired: false });
      for (let t = 0; t < 400; t++) movePlayer(p, { ...idleInput(a), mx: -Math.sin(a), mz: -Math.cos(a) }, 1 / 60, false, false);
      expect((x - p.x) * Math.sin(a) + (z - p.z) * Math.cos(a)).toBeGreaterThan(back);
    }
  }
});
