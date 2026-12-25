/** The painting on the floor of the back room is read by whoever comes in there. */
import { expect, it } from 'vitest';
import { LOCKS, buildIsland, sizeFor, withLock } from '../src/sim/island';
import { COVERS, fromHouse, toHouse } from '../src/sim/vaulthouse';

it('is the right way up from the door of its house, in both houses', () => {
  const houses = new Set<string>();
  for (let map = 1; map < 12 && houses.size < 2; map++) {
    buildIsland(withLock(map), sizeFor(5));
    const l = LOCKS[0];
    if (houses.has(l.house!)) continue;
    houses.add(l.house!);
    const mat = COVERS[2];
    const [middle, foot] = [0, 1].map((step) => toHouse(l, fromHouse(l.covers[2], mat.x, mat.z + step)));
    // The front door is at +z. The back room of the post office has only the one at -z.
    expect(Math.round(foot.z - middle.z), l.house).toBe(l.house === 'post office' ? -1 : 1);
  }
  expect(houses.size).toBe(2);
});
