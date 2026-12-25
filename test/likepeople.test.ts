/** Computer friends do not stand and stare where a person would not. */
import { beforeAll, expect, it } from 'vitest';
import { Bots } from '../src/sim/bots';
import { IN_BOAT } from '../src/sim/game';
import { BOAT, HIDING_SPOTS, dist, pierPoint } from '../src/sim/island';
import { open } from '../src/sim/path';
import { physicsReady } from '../src/sim/physics';
import { moveTo, run, started } from './play';

beforeAll(() => physicsReady);

type Mind = { job?: { do: string }; mood: string; dozy: number; followNext: number; social: number };

/** A person in a hiding place, a computer friend who walked with them, and him either far off or near enough to hear. */
function tucked(near: boolean) {
  const game = started(4);
  const [killer, me, bot, other] = game.world.players;
  const n = HIDING_SPOTS.findIndex((h, i) => dist(h, BOAT) > 40 && open({ x: h.x + 3, z: h.z }) && open({ x: h.x + 1.6, z: h.z })
    && HIDING_SPOTS.some((q, j) => j !== i && dist(q, h) < 9));
  const h = HIDING_SPOTS[n];
  moveTo(killer, near ? h.x + 17 : -h.x, near ? h.z : -h.z);
  moveTo(other, -h.x, -h.z);
  killer.stun = 1e5;
  moveTo(me, h.x + 1.6, h.z);
  moveTo(bot, h.x + 3, h.z);
  bot.bot = true;
  const bots = new Bots(game, 3);
  const live = (seconds: number, each?: () => void) => run(game, seconds, (id) => (id === bot.id ? (each?.(), bots.think(bot)) : {}));
  live(0.1);
  const mind = bots.mind(bot.id) as unknown as Mind;
  Object.assign(mind, { dozy: 0, job: { do: 'follow', who: me.id, until: game.world.time + 40, side: 0, still: 0 } });
  live(0.3);
  me.hiding = n;
  return { game, bots, me, bot, live, h, mind };
}

it('nobody stands in front of the barrel a friend is in', () => {
  const { bot, live, h } = tucked(false);
  live(4);
  let beside = 0;
  let ticks = 0;
  live(9, () => {
    ticks++;
    if (bot.hiding < 0 && dist(bot, h) < 3 && bot.speed < 0.3) beside++;
  });
  expect(beside / ticks).toBeLessThan(0.1);
});

it('with a heart that beats it hides as well, in a place of its own', () => {
  const { me, bot, live } = tucked(true);
  let hid = -1;
  live(9, () => (hid = Math.max(hid, bot.hiding)));
  expect(hid).toBeGreaterThanOrEqual(0);
  expect(hid).not.toBe(me.hiding);
});

it('on the pier it walks a few steps now and then, and is there when the boat leaves', () => {
  const game = started(4);
  const [killer, me, a, b] = game.world.players;
  game.parts.forEach((i) => (i.holder = IN_BOAT));
  const at = pierPoint(18);
  [a, b].forEach((p, i) => moveTo(p, at.x + i * 0.9, at.z, 2));
  // Somebody is still on the way, or it would leave at once.
  const late = pierPoint(-25);
  moveTo(me, late.x, late.z);
  moveTo(killer, -BOAT.x, -BOAT.z);
  killer.stun = 1e5;
  a.bot = b.bot = true;
  const bots = new Bots(game, 1);
  game.world.sailing = 40;
  const longest = [0, 0];
  const stood = [0, 0];
  run(game, 34, (id) => {
    const i = id - a.id;
    if (i < 0) return {};
    const p = game.world.players[id];
    stood[i] = p.speed < 0.3 ? stood[i] + 1 / 60 : 0;
    longest[i] = Math.max(longest[i], stood[i]);
    return bots.think(p);
  });
  expect(Math.max(...longest)).toBeLessThan(10);
  run(game, 8, (id) => (id >= a.id ? bots.think(game.world.players[id]) : {}));
  expect([a.status, b.status]).toEqual(['escaped', 'escaped']);
});

it('looks round while it walks on, and stops only at some places', () => {
  const game = started(4);
  const [killer, , bot] = game.world.players;
  killer.stun = 1e5;
  bot.bot = true;
  const bots = new Bots(game, 1);
  const { x, z } = bot;
  const spots = Array.from({ length: 16 }, (_, i) => ({ x: x + Math.sin(i) * 0.2, z: z + Math.cos(i) * 0.2 }));
  run(game, 0.1, (id) => (id === bot.id ? bots.think(bot) : {}));
  const mind = bots.mind(bot.id) as unknown as { explore(job: unknown): boolean };
  const job = { do: 'explore', haunt: { name: 'here', x, z, points: spots }, route: spots, pause: 0 };
  let walked = 0;
  for (let i = 0; i < 400 && job.route.length > 1; i++) {
    const before = job.route.length;
    game.world.time += 0.1;
    const paused = job.pause > 0;
    mind.explore(job);
    if (job.route.length < before && !paused) walked++;
  }
  expect(walked).toBeGreaterThan(6);
  expect(walked).toBeLessThan(15);
});
