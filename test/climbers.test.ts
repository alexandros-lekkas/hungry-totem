/** Computer players and the trees with boards on them. */
import { beforeAll, expect, it } from 'vitest';
import { Bots } from '../src/sim/bots';
import { BOAT, HIDING_SPOTS, clearLine, dist } from '../src/sim/island';
import { open } from '../src/sim/path';
import { physicsReady } from '../src/sim/physics';
import { trunkOf } from '../src/sim/trees';
import { moveTo, run, started } from './play';

beforeAll(() => physicsReady);

const around = (h: { x: number; z: number }, far: number) => Array.from({ length: 24 }, (_, i) => ({ x: h.x + Math.sin(i * 0.2618) * far, z: h.z + Math.cos(i * 0.2618) * far })).filter((o) => open(o));

type Scene = { game: ReturnType<typeof started>; bot: ReturnType<typeof started>['world']['players'][number]; spot: number; live(seconds: number, each: () => void): void };

/** A friend on the run eight metres from a tree. He is where he sees the tree, or where he does not. */
function hunted(watched: boolean, island = 5): Scene {
  const game = started(4, island);
  const [killer, bot, ...rest] = game.world.players;
  for (const p of rest) moveTo(p, BOAT.x, BOAT.z, 3);
  let spot = -1;
  let from: { x: number; z: number } | undefined;
  HIDING_SPOTS.forEach((h, i) => {
    // A bush beside the tree would do as well, and they would be right to take it.
    if (h.kind !== 'perch' || from || HIDING_SPOTS.some((o) => o !== h && dist(o, h) < 12)) return;
    const at = around(h, 8)[0];
    if (!at) return;
    const way = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => ({ x: at.x + (h.x - at.x) * t, z: at.z + (h.z - at.z) * t }));
    const his = (watched ? [18, 21, 24] : [28, 34, 40, 46]).flatMap((far) => around(h, far)).find((o) => dist(o, at) > 14 && way.every((q) => clearLine(o, q) === watched));
    if (!his) return;
    [spot, from] = [i, his];
    moveTo(bot, at.x, at.z);
  });
  // No such tree on this island: the next one.
  if (!from) return hunted(watched, island + 1);
  moveTo(killer, from!.x, from!.z);
  killer.stun = 1e5;
  const bots = new Bots(game, 2);
  (bots as unknown as { rng: () => number }).rng = () => 0.5;
  const live = (seconds: number, each: () => void) => run(game, seconds, (id) => (id === bot.id ? (each(), bots.think(bot)) : {}));
  live(0.1, () => undefined);
  const mind = bots.mind(bot.id) as unknown as { dozy: number; fleeing: boolean; threat: object };
  Object.assign(mind, { dozy: 0, fleeing: true, threat: { x: killer.x, z: killer.z, y: killer.y, vx: 0, vz: 0, aim: 0, seen: game.world.time - 0.7 } });
  return { game, bot, spot, live };
}

it('a hunted friend goes up a tree close by, once he is out of sight', () => {
  const { bot, spot, live } = hunted(false);
  let up = -1;
  live(6, () => (up = Math.max(up, bot.hiding)));
  expect(up).toBe(spot);
});

it('but not while he can see the tree', () => {
  const { bot, spot, live } = hunted(true);
  let up = false;
  live(4, () => (up ||= bot.hiding === spot));
  expect(up).toBe(false);
});

it('the killer who lost somebody beside a tree hits the trunk, and down they come', () => {
  const game = started(4, 5);
  const [killer, up, ...rest] = game.world.players;
  for (const p of rest) moveTo(p, BOAT.x, BOAT.z, 3);
  const spot = HIDING_SPOTS.findIndex((h) => h.kind === 'perch' && around(h, 6).length > 0);
  const h = HIDING_SPOTS[spot];
  const at = around(h, 6)[0];
  moveTo(killer, at.x, at.z);
  moveTo(up, h.x, h.z);
  up.hiding = spot;
  const bots = new Bots(game, 2);
  (bots as unknown as { rng: () => number }).rng = () => 0.45;
  run(game, 0.1, (id) => (id === killer.id ? bots.think(killer) : {}));
  const mind = bots.mind(killer.id) as unknown as { target: number; known(q: object): object; lose(): void };
  mind.target = up.id;
  Object.assign(mind.known(up), { x: h.x, z: h.z, y: h.y, seen: game.world.time - 1, vx: 0, vz: 0 });
  mind.lose();
  let near = 99;
  run(game, 9, (id) => {
    near = Math.min(near, dist(killer, trunkOf(h)));
    return id === killer.id ? bots.think(killer) : {};
  });
  expect(near).toBeLessThan(2.3);
  expect(up.hiding).toBe(-1);
});
