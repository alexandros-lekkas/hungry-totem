import { describe, expect, it } from 'vitest';
import { CAMP, DOCK, PLACES, buildIsland, isBlocked, landHeight, prepareIsland, sizeFor } from '../src/sim/island';
import { findPath } from '../src/sim/path';

// Numbers that once broke: floods that left the grid, and a volcano with no road.
const MAPS: [map: number, players: number][] = [[122, 8], [141, 8], [196, 8], [258, 8], [135, 4], [11, 6], [2, 4], [7, 2]];

/** A number for all the ground and places of the island that stands now. */
function mark(): string {
  let sum = 0;
  for (let x = -200; x <= 200; x += 7) for (let z = -200; z <= 200; z += 7) sum += landHeight(x, z) * (x * 3 + z * 7 + 5000);
  return `${sum} ${PLACES.map((p) => `${p.name} ${p.x} ${p.z}`).join()}`;
}

describe('the island', () => {
  it.each(MAPS)('map %i for %i people can be walked from the camp to the dock and every place', (map, players) => {
    buildIsland(map, sizeFor(players));
    // Nobody walks through the fire, but beside it one can.
    expect(isBlocked(CAMP.x, CAMP.z)).toBe(true);
    const from = [[3, 0], [-3, 0], [0, 3], [0, -3]].map(([x, z]) => ({ x: CAMP.x + x, z: CAMP.z + z })).find((p) => !isBlocked(p.x, p.z))!;
    for (const to of [DOCK, ...PLACES]) expect(findPath(from, to).length, 'name' in to ? String(to.name) : 'dock').toBeGreaterThan(0);
  });

  it('is the same for the same number, whatever stood before', () => {
    buildIsland(42, sizeFor(5));
    const first = mark();
    buildIsland(43, sizeFor(8));
    expect(mark()).not.toBe(first);
    buildIsland(42, sizeFor(5));
    expect(mark()).toBe(first);
  });
});

it('is built in many small pieces, so that the page never stands still', async () => {
  buildIsland(71, sizeFor(8));
  const whole = mark();
  buildIsland(3, sizeFor(5));
  let pauses = 0;
  await prepareIsland(71, sizeFor(8), () => void pauses++);
  expect(mark()).toBe(whole);
  expect(pauses).toBeGreaterThan(350);
});
