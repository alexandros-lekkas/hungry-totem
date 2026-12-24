/** Whoever is knocked down in the sea floats, where friends can see them. */
import { beforeAll, expect, it } from 'vitest';
import { Game, TICK, idleInput } from '../src/sim/game';
import { landHeight, type Vec2 } from '../src/sim/island';
import { Pose } from '../src/sim/move';
import { physicsReady } from '../src/sim/physics';

beforeAll(() => physicsReady);

/** Somebody down where the sea is about this deep, after 3 s. */
function down(deep: number) {
  const game = new Game([0, 1, 2].map((i) => ({ name: `P${i}`, bot: false, look: i, wants: i ? 'survivor' as const : 'killer' as const })), 12);
  Object.assign(game.world, { phase: 'play', killerWait: 0, time: 30 });
  const p = game.world.players[1];
  let best: Vec2 = { x: 0, z: 0 };
  let off = 9;
  for (let a = 0; a < 6.28; a += 0.05) for (let r = 60; r < 220; r += 0.5) {
    const at = { x: Math.cos(a) * r, z: Math.sin(a) * r };
    const d = Math.abs(landHeight(at.x, at.z) + deep);
    if (d < off) [best, off] = [at, d];
  }
  const y = Math.max(-1.05, landHeight(best.x, best.z));
  Object.assign(p, { ...best, y, vx: 0, vy: 0, vz: 0, pose: deep > 1 ? Pose.swim : Pose.stand, grounded: true, status: 'down', hp: 0, bleed: 30 });
  const drive = (seconds: number) => {
    for (let t = 0; t < seconds; t += TICK) {
      for (const q of game.world.players) game.drive(q, idleInput(q.aim));
      game.step();
    }
  };
  drive(3);
  return { p, drive };
}

it.each([2, 0.7])('down in %s m of water they float', (deep) => {
  const { p } = down(deep);
  expect(p.status).toBe('down');
  expect(p.y).toBeGreaterThan(-0.5);
  expect(p.y).toBeLessThan(0.05);
});

it('helped up, they swim again', () => {
  const { p, drive } = down(2);
  Object.assign(p, { status: 'up', hp: 1 });
  drive(2);
  expect(p.pose).toBe(Pose.swim);
  expect(p.y).toBeCloseTo(-1.05, 1);
});
