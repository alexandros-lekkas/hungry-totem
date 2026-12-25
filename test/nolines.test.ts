/** No line on the ground leads to a boat part, but in somebody's first match here. A light stands over it, and that is all. */
import type * as THREE from 'three';
import { beforeAll, expect, it } from 'vitest';
import { Clues } from '../src/render/clues';
import { Bots } from '../src/sim/bots';
import type { Body } from '../src/sim/botbody';
import { clues } from '../src/sim/clues';
import { dist } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { Tracker } from '../src/sim/trackerbot';
import { moveTo, started } from './play';

beforeAll(() => physicsReady);

const spots = (c: Clues, layer: number) => {
  const g = (c.root.children[layer] as THREE.Mesh).geometry as THREE.InstancedBufferGeometry;
  const at = g.getAttribute('spot');
  return Array.from({ length: g.instanceCount }, (_, i) => ({ x: at.getX(i), z: at.getZ(i) }));
};

it('nothing is drawn but where the parts lie, also after somebody carried one off', () => {
  const { world } = started(5, 3);
  const drawn = new Clues();
  for (const went of [undefined, 1]) {
    world.nests[0].went = went;
    drawn.update(world, 1);
    expect(spots(drawn, 0)).toHaveLength(world.nests.length);
    for (const s of [...spots(drawn, 0), ...spots(drawn, 1)]) expect(Math.min(...world.nests.map((n) => dist(n, s)))).toBeLessThan(0.1);
    for (const n of world.nests) expect(spots(drawn, 1).some((s) => dist(n, s) < 0.1)).toBe(true);
  }
  drawn.update(world, 2, true);
  expect(spots(drawn, 0).length).toBeGreaterThan(40);
});

it('computer friends do not follow what nobody can see', () => {
  const game = started(3, 5);
  const bots = new Bots(game, 5);
  const p = game.world.players[1];
  let tried = 0;
  for (const n of game.world.nests) for (const m of clues(n)) {
    if (m.way > 7 || game.world.nests.some((o) => dist(o, m) < 50)) continue;
    moveTo(p, m.x - Math.sin(m.yaw) * 3, m.z - Math.cos(m.yaw) * 3);
    p.aim = p.yaw = m.yaw;
    for (let i = 0; i < 20; i++) expect(new Tracker(bots, p, { orders: {} } as Body, new Map()).look()).toBeUndefined();
    tried++;
  }
  expect(tried).toBeGreaterThan(10);
});
