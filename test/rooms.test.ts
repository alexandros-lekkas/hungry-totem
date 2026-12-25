import { expect, it } from 'vitest';
import { Game, TICK, idleInput } from '../src/sim/game';
import { SPOTS, buildIsland, isBlocked, sizeFor } from '../src/sim/island';
import { Pose, movePlayer } from '../src/sim/move';
import { findPath } from '../src/sim/path';
import { physicsReady } from '../src/sim/physics';

const KINDS = ['Old Hotel', 'Hospital', 'Chapel', 'Temple'];

// Rooms that a killer cannot get into would be a place to sit out the match.
it.each(KINDS)('a killer fits through every door of the %s', async (kind) => {
  await physicsReady;
  let map = 0;
  // The first island that has one: which one that is changes with every new place.
  while (buildIsland(map, sizeFor(5)), !SPOTS.some((s) => s.kind === kind)) if (++map > 60) throw new Error(`no ${kind} on 60 islands`);
  const game = new Game(Array.from({ length: 5 }, (_, i) => ({ name: `p${i}`, bot: true })) as ConstructorParameters<typeof Game>[0], map, map);
  const p = game.world.players[0];
  p.role = 'killer';
  const seen = new Set<string>();
  for (const s of SPOTS) if (s.kind === kind) {
    seen.add(s.kind);
    const [sin, cos] = [Math.sin(s.turn), Math.cos(s.turn)];
    const at = (x: number, z: number) => ({ x: s.x + x * cos + z * sin, z: s.z - x * sin + z * cos });
    for (const g of s.gaps) {
      if (g.y0 > 0.3 || g.y1 < 2) continue;
      for (const way of [1, -1]) {
        const [a, b] = [-1.3, 1.3].map((k) => (g.side ? at(g.x + way * k, g.z) : at(g.x, g.z + way * k)));
        const aim = Math.atan2(b.x - a.x, b.z - a.z);
        Object.assign(p, a, { y: s.y + 0.2, vx: 0, vy: 0, vz: 0, grounded: true, pose: Pose.stand, status: 'up' });
        for (let i = 0; i < 120; i++) movePlayer(p, { ...idleInput(aim), mx: Math.sin(aim), mz: Math.cos(aim) }, TICK, false, false);
        expect((p.x - a.x) * Math.sin(aim) + (p.z - a.z) * Math.cos(aim), `${s.kind}, door at ${g.x}, ${g.z}`).toBeGreaterThan(1.8);
      }
    }
    if (s.corner) {
      expect(isBlocked(s.corner.x, s.corner.z), `${s.kind}: the corner kept for a cage`).toBe(false);
      expect(findPath(at(0, 11), s.corner).length, `${s.kind}: a way to it`).toBeGreaterThan(0);
    }
  }
  expect(seen.size).toBe(1);
  game.physics.free();
});
