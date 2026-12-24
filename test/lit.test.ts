/** The light over a boat part: where the part lies, also a moment after somebody dropped it. */
import type * as THREE from 'three';
import { beforeAll, expect, it } from 'vitest';
import { IN_BOAT, ON_GROUND, isPart, type Game } from '../src/sim/game';
import { dist } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { Clues, litParts } from '../src/render/clues';
import { meadow, run, started } from './play';

beforeAll(() => physicsReady);

const put = (game: Game, item: number, x: number, z: number) => {
  const i = game.world.items[item];
  Object.assign(i, { holder: ON_GROUND, hot: 0, lost: 0, stuck: 0, x, z });
  game.physics.placeItem(item, x, i.y, z);
};

it('stands over a dropped part at once, and over one that lies a few steps from its old place', () => {
  const game = started(3, 3);
  const { world } = game;
  const part = world.items.find(isPart)!;
  const nest = world.nests.find((n) => n.item === part.id)!;
  const light = () => litParts(world).filter((l) => l.item === part.id);
  expect(light()).toMatchObject([{ x: nest.x, z: nest.z, strayed: false }]);

  // Somebody has it: no light at all.
  Object.assign(part, { holder: 1, x: nest.x + 20 });
  nest.went = 1;
  expect(light()).toEqual([]);

  // Dropped far away: there, before any marks lead to it. In the air still nothing.
  Object.assign(part, { holder: ON_GROUND, hot: 1 });
  expect(light()).toEqual([]);
  part.hot = 0;
  expect(light()).toHaveLength(1);
  expect(dist(light()[0], part)).toBeLessThan(0.5);

  // A few steps from its old place, where the marks lead again: over the part, not over the empty bed.
  delete nest.went;
  part.x = nest.x + 8;
  expect(light()).toHaveLength(1);
  expect(dist(light()[0], part)).toBeLessThan(0.5);

  // On the water it rocks, and the light is not drawn anew each time.
  const calm = new Clues();
  calm.update(world, 1);
  const drawnOnce = calm.root.children.map((m) => (m as THREE.Mesh).geometry);
  part.y += 0.3;
  calm.update(world, 2);
  expect(calm.root.children.every((m, i) => (m as THREE.Mesh).geometry === drawnOnce[i])).toBe(true);
  part.x += 2;
  calm.update(world, 3);
  expect((calm.root.children[1] as THREE.Mesh).geometry === drawnOnce[1]).toBe(false);
  part.x -= 2;

  // The glow in the mist goes with it, and gone is gone.
  const drawn = new Clues();
  drawn.update(world, 1);
  const cam = { x: part.x + 10, y: part.y + 2, z: part.z };
  expect(drawn.glows(cam, 1).slice(1).some((g) => dist(g, part) < 0.6)).toBe(true);
  expect(drawn.glows(cam, 1).slice(1).some((g) => dist(g, nest) < 0.6)).toBe(false);
  part.holder = IN_BOAT;
  nest.went = 1;
  expect(light()).toEqual([]);
  game.physics.free();
});

it('stays one light when the marks have found the part again', () => {
  const game = started(3, 3);
  const { world } = game;
  const part = world.items.find(isPart)!;
  const to = meadow();
  world.nests.find((n) => n.item === part.id)!.went = 1;
  put(game, part.id, to.x, to.z);
  run(game, 8);
  expect(world.nests.filter((n) => n.item === part.id)).toHaveLength(2);
  const lit = litParts(world).filter((l) => l.item === part.id);
  expect(lit).toHaveLength(1);
  expect(lit[0].strayed).toBe(false);
  expect(dist(lit[0], part)).toBeLessThan(1.6);
  game.physics.free();
});
