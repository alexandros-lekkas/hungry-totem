import { beforeAll, describe, expect, it } from 'vitest';
import { SOLIDS, buildIsland, indexSolids, inlandAt, landHeight, setMovable, type Solid } from '../src/sim/island';
import { idleInput, movePlayer, type Mover, type Role } from '../src/sim/move';

/** Running must never snag: how many metres somebody loses who runs at something on bare flat ground, `off` metres beside its middle. */
let c = { x: 0, z: 0, h: 0 };
const box = (hx: number, hz: number, up: number, r = 0, x = 0): Solid => ({ x: c.x + x, z: c.z, y0: c.h - 1, y1: c.h + up, r, hx, hz, sin: 0, cos: 1, bounce: 0 });

function lost(role: Role, off: number, ...things: Solid[]): number {
  SOLIDS.length = 0;
  SOLIDS.push(...things);
  indexSolids();
  const top = role === 'killer' ? 6.6 : 7;
  const p: Mover = {
    x: c.x + off, z: c.z - 4, y: c.h, vx: 0, vy: 0, vz: top, yaw: 0, aim: 0, stamina: 100, tired: false, rest: 0, speed: top, stun: 0, status: 'up', role, hiding: -1, carry: -1,
    grip: -1, heldBy: -1, grounded: true, coyote: 0, buffer: 0, jumpHeld: false, face: 0, pose: 0, poseTime: 0, ledge: 0, limp: 0, q: [0, 0, 0, 1], fuse: 0,
  };
  let n = 0;
  for (; p.z < c.z + 3 && n < 180; n++) movePlayer(p, { ...idleInput(0), mz: 1, sprint: true }, 1 / 60, false, false);
  return n < 180 ? (n / 60) * top - 7 : Infinity;
}

beforeAll(() => {
  buildIsland(4001, 181);
  setMovable([]);
  const flat = (x: number, z: number) => {
    for (let a = -6; a <= 6; a++) for (let b = -2; b <= 2; b++) if (Math.abs(landHeight(x + b, z + a) - landHeight(x, z)) > 0.1) return false;
    return inlandAt(x, z) > 12;
  };
  for (let x = -100; x < 100; x++) for (let z = -100; z < 100; z++) if (flat(x, z)) return void (c = { x, z, h: landHeight(x, z) });
  throw new Error('no flat ground');
});

describe.each(['survivor', 'killer'] as const)('a running %s', (role) => {
  it('goes round a trunk, a post and the end of a rail', () => {
    for (const off of [0.25, 0.35, 0.5]) for (const o of [box(0, 0, 3, 0.3), box(0.2, 0.2, 3), box(0.08, 3, 1)]) expect(lost(role, off, o)).toBeLessThan(0.9);
    expect(lost(role, 0.35, box(0, 0, 3, 0.6))).toBeLessThan(1);
  });
  it('hardly slows on a stump or the edge of a deck', () => {
    expect(lost(role, 0.1, box(0, 0, 0.6, 0.5))).toBeLessThan(0.6);
    expect(lost(role, 0.1, box(3, 0.5, 0.5))).toBeLessThan(0.6);
  });
  it('is still stopped by a wall, and still gets through a door', () => {
    expect(lost(role, 0.3, box(8, 0.15, 3))).toBe(Infinity);
    for (const off of [0, 0.2, 0.4, 0.6]) expect(lost(role, off, box(2, 0.14, 3, 0, -2.65), box(2, 0.14, 3, 0, 2.65))).toBeLessThan(1.2);
  });
});
