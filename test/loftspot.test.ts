import { beforeAll, expect, it } from 'vitest';
import { Game } from '../src/sim/game';
import { SPOTS, dist } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';

beforeAll(() => physicsReady);

it('no two things wait on the same spot upstairs', () => {
  for (const map of [4, 813]) {
    const { world } = new Game(Array.from({ length: 5 }, (_, i) => ({ name: `P${i}`, bot: true, look: i })), map, map);
    const there = SPOTS.flatMap((s) => s.loft ?? []).map((l) => world.items.filter((i) => dist(i, l) < 0.3 && Math.abs(i.y - l.y) < 1).length);
    expect(there.length, `island ${map}`).toBeGreaterThan(0);
    expect(Math.max(...there), `island ${map}`).toBe(1);
  }
});
