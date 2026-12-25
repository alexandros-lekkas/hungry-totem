/** A part put down somewhere new gets its trail without one long picture: it is worked out in small steps while the part lies still. */
import type * as THREE from 'three';
import { beforeAll, expect, it } from 'vitest';
import { ON_GROUND, isPart, type Game } from '../src/sim/game';
import { dist, isBlocked, landHeight } from '../src/sim/island';
import { clues, marksOf, nestOf, seek, type Nest } from '../src/sim/clues';
import { physicsReady } from '../src/sim/physics';
import { Clues } from '../src/render/clues';
import { started } from './play';

beforeAll(() => physicsReady);

/** Somebody carried the first part some 20 m and put it down. */
function dropped(game: Game) {
  const { world } = game;
  const part = world.items.find(isPart)!;
  const nest = world.nests.find((n) => n.item === part.id)!;
  const at = [...Array(16).keys()].map((k) => ({ x: nest.x + Math.sin(k * 0.39) * 20, z: nest.z + Math.cos(k * 0.39) * 20 })).find((p) => !isBlocked(p.x, p.z) && landHeight(p.x, p.z) > 0.5)!;
  Object.assign(part, at, { y: landHeight(at.x, at.z), holder: ON_GROUND, hot: 0, lost: 0 });
  nest.went = 1;
  return part;
}
/** So many marks lie on the ground in the picture. */
const drawn = (c: Clues) => ((c.root.children[0] as THREE.Mesh).geometry as THREE.InstancedBufferGeometry).instanceCount;
const clock = (game: Game) => (game as unknown as { nests: { step(w: Game['world'], dt: number): void } }).nests;

it('finds the same marks in small steps, also while somebody asks for others in between', () => {
  for (const seed of [3, 4]) {
    const { world } = started(4, seed);
    for (const n of world.nests) {
      const next: Nest = { ...n, x: n.x + 0.3 };
      let steps = 1;
      for (; !seek(next); steps++) if (steps % 3 === 0) marksOf(n);
      expect(steps).toBeGreaterThan(8);
      expect(clues(next)).toEqual(marksOf(next));
    }
  }
});

it('knows the trail before the part has lain long enough to get one', () => {
  const game = started(3, 5);
  const { world } = game;
  const part = dropped(game);
  const draw = new Clues();
  draw.update(world, 0, true);
  const next = nestOf(world, part.id)!;
  // A slow page shows 20 pictures a second, and a part lies five seconds.
  for (let i = 1; i < 100; i++) draw.update(world, i / 20, true);
  for (let i = 0; i < 20; i++) clock(game).step(world, 0.3);
  const nest = world.nests.findLast((n) => n.item === part.id)!;
  expect(dist(nest, part)).toBeLessThan(0.2);
  expect({ ...nest, went: undefined }).toEqual(next);
  expect(seek(nest)).toBe(true);
  const was = drawn(draw);
  draw.update(world, 6, true);
  expect(drawn(draw)).toBeGreaterThan(was);
});

it('does not stop a picture for a trail nobody could work out ahead, and shows it a moment later', () => {
  const game = started(3, 6);
  const { world } = game;
  const draw = new Clues();
  draw.update(world, 0, true);
  const before = drawn(draw);
  dropped(game);
  for (let i = 0; i < 20; i++) clock(game).step(world, 0.3);
  let pictures = 0;
  while (drawn(draw) <= before && pictures < 200) draw.update(world, ++pictures / 60, true);
  expect(pictures).toBeGreaterThan(5);
  expect(pictures).toBeLessThan(90);
});
