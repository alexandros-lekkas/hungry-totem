import { expect, it } from 'vitest';
import { EDGE, GRID, HEIGHTS, buildIsland, sizeFor } from '../src/sim/island';
import { Shallows } from '../src/render/shallows';

it('finds the same water as asking every wet square', () => {
  buildIsland(7, sizeFor(5));
  const wet: [number, number][] = [];
  for (let j = 0; j < GRID; j += 8) for (let i = 0; i < GRID; i += 8) {
    let low = 9;
    for (let b = j; b <= j + 8; b++) for (let a = i; a <= i + 8; a++) low = Math.min(low, HEIGHTS[Math.min(GRID - 1, b) * GRID + Math.min(GRID - 1, a)]);
    if (low < 0.7) wet.push([i - EDGE + 4, j - EDGE + 4]);
  }
  const shallows = new Shallows(HEIGHTS, GRID, EDGE);
  let yes = 0, all = 0;
  // Every place a square of the sheet can have, also outside the island.
  for (const r of [4, 8, 12]) for (let z = -EDGE - 40; z <= EDGE + 40; z += 4) for (let x = -EDGE - 40; x <= EDGE + 40; x += 4) {
    const old = wet.some((w) => Math.abs(w[0] - x) < r + 8 && Math.abs(w[1] - z) < r + 8);
    if (shallows.near(x, z, r + 8) !== old) expect.fail(`${x} ${z} ${r}`);
    all++;
    if (old) yes++;
  }
  expect(yes).toBeGreaterThan(all * 0.1);
  expect(yes).toBeLessThan(all * 0.95);
});
