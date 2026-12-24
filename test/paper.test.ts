/** The map's paper, coloured on another thread, must show the island as it is. */
import { expect, test } from 'vitest';
import { FINE, colourPaper } from '../src/paper';
import { EDGE, GRID, HEIGHTS, buildIsland, landHeight } from '../src/sim/island';

test('the paper of the map has its shore where the island has it', () => {
  buildIsland(7, 200);
  const work = colourPaper({ edge: EDGE, grid: GRID, heights: HEIGHTS });
  let step = work.next();
  while (!step.done) step = work.next();
  const size = Math.ceil(EDGE * 2 * FINE);
  expect(step.value.length).toBe(size * size * 4);
  let [sea, land, wrong] = [0, 0, 0];
  for (let z = 3; z < size; z += 9) for (let x = 3; x < size; x += 9) {
    const h = landHeight(x / FINE - EDGE, z / FINE - EDGE);
    const at = (z * size + x) * 4;
    // Shallow water is blue, dry land is brown or green: more red than blue.
    if (h < -0.3 && h > -0.5) (sea++, step.value[at] - step.value[at + 2] > 40 && wrong++);
    else if (h > 0.4) (land++, step.value[at] - step.value[at + 2] < 15 && wrong++);
  }
  expect(sea).toBeGreaterThan(20);
  expect(land).toBeGreaterThan(1000);
  expect(wrong / (sea + land)).toBeLessThan(0.02);
});
