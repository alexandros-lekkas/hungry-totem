import { beforeAll, describe, expect, it } from 'vitest';
import { ELBOW_ROOM, roomy, viewFrom } from '../src/sim/arrive';
import { Game } from '../src/sim/game';
import { BOAT, CAMP, DECOR, DOCK, EDGE, HELM, HIDING_SPOTS, PIER_SIZE, PLACES, buildIsland, dist, floorAt, inRavine, isBlocked, landHeight, pierPoint, sizeFor } from '../src/sim/island';
import { findPath } from '../src/sim/path';
import { physicsReady } from '../src/sim/physics';
import { LONG, people, run } from './play';

beforeAll(() => physicsReady);

const docks = new Set<number>(), sets = new Set<string>();
/** Dry places, room between them, a pier out to a floating boat, and a way from the campfire to all of it. */
function fair(map: number): void {
  const free = (x: number, z: number) => !isBlocked(x, z);
  docks.add(Math.floor((Math.atan2(DOCK.z, DOCK.x) / Math.PI + 1) * 2));
  sets.add(PLACES.map((p) => p.name).sort().join());
  for (const p of [...PLACES, HELM]) {
    let near = false;
    for (let r = 0; r < 7 && !near; r += 0.5) for (let a = 0; a < 6.3 && !near; a += 0.4) near = free(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r);
    expect(near, `map ${map} ${'name' in p ? p.name : 'helm'}`).toBe(true);
  }
  expect(findPath(CAMP, HELM).length, `map ${map}`).toBeGreaterThan(0);
  for (const p of PLACES) {
    if (p.name !== 'Swamp') expect(landHeight(p.x, p.z), `map ${map} ${p.name}`).toBeGreaterThan(0.5);
    for (const q of PLACES) if (p !== q) expect(dist(p, q), `map ${map} ${p.name}, ${q.name}`).toBeGreaterThan(24);
  }
  for (let out = 0.1; out < PIER_SIZE.length; out += 0.5) {
    const p = pierPoint(out);
    expect(floorAt(p.x, p.z, 1.3, 0.3).y, `map ${map}`).toBeGreaterThan(0.9);
  }
  expect(landHeight(BOAT.x, BOAT.z), `map ${map}`).toBeLessThan(-0.5);
  expect(HIDING_SPOTS.length, `map ${map}`).toBeGreaterThan(40);
  expect(HIDING_SPOTS.every((h) => Math.abs(h.x) < EDGE && Math.abs(h.z) < EDGE)).toBe(true);
  expect(DECOR.length, `map ${map}`).toBeGreaterThan(900);
}

/** Building an island is most of the work, so everything that is asked of every island is asked here, and each is built once. */
describe('every island', () => {
  const maps = Array.from({ length: LONG ? 240 : 40 }, (_, i) => i + 1);
  const faults: string[] = [], unfair: string[] = [];
  let moons = 0;

  beforeAll(() => {
    for (const map of maps) {
      buildIsland(map, sizeFor(5));
      try { fair(map); } catch (e) { unfair.push((e as Error).message); }
      const game = new Game(people(5), map, map);
      const { world } = game;
      const look = (when: string, far: number, share?: number) => {
        for (const p of world.players.slice(1)) {
          const view = viewFrom(p, p.aim);
          if (inRavine(p) || !roomy(p, share) || view < far) faults.push(`map ${map} ${when} ${p.id}: ${inRavine(p) ? 'ravine ' : ''}sees ${view.toFixed(1)} m`);
        }
      };
      // At the start they look at the first mark of a trail, which may stand before a bush or a slope.
      look('start', ELBOW_ROOM, 0.2);
      Object.assign(world, { phase: 'play', killerWait: 0 });
      for (const p of world.players.slice(1)) Object.assign(p, { status: 'ghost', hp: 0 });
      // One has to be alive, or the match is over.
      Object.assign(world.players[1], { status: 'up', hp: 3 });
      world.hunger = 100;
      run(game, 0.02);
      if (world.bloodMoon) moons++;
      world.players.splice(1, 1);
      look('back', 9);
      game.physics.free();
    }
  });

  /** Bug 30: three of ten came back in the Waterfall gorge or with their nose to a rock, and saw only black. */
  it('puts nobody down in the ravine or at a wall, at the start or when they come back, and all of them look at open ground', () => {
    expect(moons).toBe(maps.length);
    expect(faults).toEqual([]);
  });

  it('is fair: dry places, room between them, a pier out to a floating boat, and a way from the campfire to all of it', () => {
    expect(unfair).toEqual([]);
    // The pier can be on any side, and the places are not always the same ones.
    expect(docks.size).toBe(4);
    expect(sets.size).toBeGreaterThan(5);
  });
});
