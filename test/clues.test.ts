/** The marks that lead to boat parts: the same for everybody, on every island, and true. */
import { beforeAll, beforeEach, expect, test } from 'vitest';
import { physicsReady } from '../src/sim/physics';
import { Game, ON_GROUND, isPart } from '../src/sim/game';
import { buildIsland, dist, isBlocked } from '../src/sim/island';
import { firstNests, marksOf } from '../src/sim/clues';
import { STANDS } from '../src/sim/prizes';
import { LONG, people, run, started } from './play';

beforeAll(() => physicsReady);
beforeEach(() => buildIsland(1, 200));

/** Both read off the same islands, so each is built once. The marks lie on the island that stands. */
const bare: string[] = [], far: string[] = [];
let read = 0;
beforeAll(() => {
  for (let seed = 1; seed <= (LONG ? 60 : 12); seed++) {
    const { world, parts, physics } = new Game(people(6), seed);
    const all = world.nests.flatMap(marksOf);
    // One of them wakes beside a prize instead.
    const lucky = world.players.find((p) => STANDS.some((s) => (s.kind === 'hive' || s.kind === 'umbrella') && dist(s, p) < 3.4));
    for (const p of world.players.filter((o) => o.role !== 'killer' && o !== lucky)) {
      const near = Math.min(...all.map((m) => dist(m, p)));
      if (near > 9 || parts.some((o) => dist(o, p) < 30)) far.push(`island ${world.map} player ${p.id}: ${near.toFixed(0)} m to a mark`);
    }
    for (const nest of firstNests(world)) {
      const marks = marksOf(nest);
      const last = Math.min(...marks.map((m) => dist(m, nest)));
      const far = Math.max(...marks.map((m) => m.left));
      const apart = marks.some((m) => ![m.x, m.y, m.z].every(Number.isFinite));
      if (marks.length < 12 || last > 4 || far < 24 || apart) bare.push(`island ${world.map} ${nest.kind}: ${marks.length} marks, last ${last.toFixed(1)} m, from ${far.toFixed(0)} m`);
    }
    physics.free();
    read++;
  }
});

test('on every island, every part can be found by marks that end at it', () => {
  expect(read).toBeGreaterThan(11);
  expect(bare).toEqual([]);
});

test('a guest who gets the nests as text draws the same marks', () => {
  const { world } = started(4, 3);
  const mine = world.nests.map(marksOf);
  const text = JSON.stringify(world.nests);
  buildIsland(9, world.size);
  buildIsland(world.map, world.size);
  expect((JSON.parse(text) as typeof world.nests).map(marksOf)).toEqual(mine);
});

test('a part that is carried off leaves footprints its way, and marks lead to where it is put down', () => {
  const game = started(4, 3);
  const { world } = game;
  const part = world.items.find(isPart)!;
  const nest = world.nests.find((n) => n.item === part.id)!;
  expect(nest.went).toBeUndefined();
  const place = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => ({ x: nest.x + Math.sin(k * 0.785) * 20, z: nest.z + Math.cos(k * 0.785) * 20 })).find((p) => !isBlocked(p.x, p.z))!;
  part.holder = 1;
  Object.assign(part, place);
  // Straight to the clockwork: the item would follow its carrier.
  const nests = (game as unknown as { nests: { step(w: typeof world, dt: number): void } }).nests;
  nests.step(world, 0.3);
  const old = world.nests.find((n) => n.item === part.id)!;
  expect(old.went).toBeCloseTo(Math.atan2(place.x - nest.x, place.z - nest.z), 1);
  part.holder = ON_GROUND;
  for (let i = 0; i < 20; i++) nests.step(world, 0.3);
  const now = world.nests.filter((n) => n.item === part.id);
  expect(now.length).toBe(2);
  expect(dist(now[1], place)).toBeLessThan(1);
  expect(now[1].went).toBeUndefined();
});

test('everybody but the killer begins in sight of a mark, apart from each other', () => {
  expect(far).toEqual([]);
});

test('the nests say nothing about anybody', () => {
  const game = started(5, 4);
  run(game, 2);
  for (const nest of game.world.nests) expect(Object.keys(nest).filter((k) => !['item', 'kind', 'x', 'y', 'z', 'went'].includes(k))).toEqual([]);
});
