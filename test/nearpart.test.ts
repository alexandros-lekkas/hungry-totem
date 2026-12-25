import { beforeAll, expect, it, vi } from 'vitest';
import { Bots } from '../src/sim/bots';
import { Game, IN_BOAT, ON_GROUND, TICK, idleInput, isPart, type Player } from '../src/sim/game';
import { LOCKS, withLock } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { SurvivorBrain } from '../src/sim/survivorbot';
import { BOARDS, fromHouse, inCage } from '../src/sim/vaulthouse';

beforeAll(() => physicsReady);

/** One computer friend beside the house with the cage, its boards out and its gate shut. The others stand far off. */
function begin(seed: number) {
  const game = new Game(Array.from({ length: 3 }, (_, i) => ({ name: `P${i}`, bot: true, look: i, wants: i === 1 ? 'killer' as const : 'survivor' as const })), seed, withLock(seed));
  const { world } = game;
  world.players.forEach((p) => (p.here = true));
  world.phase = 'play';
  world.killerWait = 9999;
  world.time = 25;
  const [l, v] = [LOCKS[0], world.vaults![0]];
  for (let i = 0; i < 4; i++) (game.vaults as unknown as { plank(a: typeof v, b: typeof l): void }).plank(v, l);
  const put = (p: Player, x: number, z: number) => Object.assign(p, fromHouse(l, x, z), { y: l.y, vx: 0, vy: 0, vz: 0 });
  const bots = new Bots(game, 5);
  const friend = world.players[0];
  put(world.players[1], 40, 40);
  put(world.players[2], 44, 40);
  put(friend, BOARDS.x + 2.5, BOARDS.z);
  const part = world.items[v.item];
  const tick = () => {
    for (const p of world.players) game.drive(p, p === friend ? bots.think(p) : idleInput(p.aim));
    game.step();
  };
  tick();
  const brain = bots.mind(friend.id) as SurvivorBrain;
  (brain as unknown as { dozy: number }).dozy = 0;
  (brain as unknown as { known: Map<number, object> }).known.set(part.id, { x: part.x, y: part.y, z: part.z });
  return { game, l, v, friend, part, brain, tick, put };
}

it('a computer friend takes the part out of a cage whose boards are out, wherever in there it lies', () => {
  for (const seed of [3, 7]) {
    const { game, l, v, friend, part, brain, tick } = begin(seed);
    // Behind the shelf, too far in for a hand through the boards.
    const { x, z } = fromHouse(l, 2.56, -3.06);
    game.physics.placeItem(part.id, x, l.y + 0.1, z);
    tick();
    (brain as unknown as { known: Map<number, object> }).known.set(part.id, { x: part.x, y: part.y, z: part.z });
    for (let t = 0; t < 25 && part.holder === ON_GROUND; t += TICK) tick();
    expect([v.boards, v.open, part.holder], `island ${seed}`).toEqual([0, false, friend.id]);
    for (let t = 0; t < 8; t += TICK) tick();
    expect(inCage(l, friend), `island ${seed}, out again`).toBe(false);
  }
});

it('a computer friend kept from a part beside it looks for another way, then leaves it to somebody else', () => {
  const { friend, part, brain, tick, put } = begin(3);
  expect(isPart(part)).toBe(true);
  const again = vi.spyOn((brain as unknown as { body: { again(): void } }).body, 'again');
  const at = (): number | undefined => (brain.job?.do === 'fetch' ? brain.job.item : undefined);
  let since = 0;
  let asked = 0;
  let left = 0;
  for (let t = 0; t < 40 && !left; t += TICK) {
    // Whatever it is that leads it up and down there.
    put(friend, BOARDS.x + 1 + Math.sin(t * 3) * 0.6, BOARDS.z);
    (brain as unknown as { body: { lost: boolean } }).body.lost = false;
    tick();
    if (!since && at() === part.id) since = t || TICK;
    if (!asked && again.mock.calls.length) asked = t;
    if (since && at() !== part.id) left = t;
  }
  expect(since).toBeGreaterThan(0);
  expect(asked - since).toBeGreaterThan(8);
  expect(asked - since).toBeLessThan(12);
  expect(left - since).toBeGreaterThan(18);
  expect(left - since).toBeLessThan(23);
});

it('computer friends also open the cage for a part that is not the one of its lock', () => {
  const game = new Game(Array.from({ length: 4 }, (_, i) => ({ name: `P${i}`, bot: true, look: i, wants: i === 1 ? 'killer' as const : 'survivor' as const })), 7, withLock(7));
  const { world } = game;
  world.players.forEach((p) => (p.here = true));
  world.phase = 'play';
  world.killerWait = 9999;
  world.time = 25;
  const [l, v] = [LOCKS[0], world.vaults![0]];
  const own = world.items[v.item];
  const other = world.items.find((i) => isPart(i) && i !== own)!;
  own.holder = IN_BOAT;
  game.physics.placeItem(other.id, own.x, own.y, own.z);
  game.step();
  const bots = new Bots(game, 5);
  const friends = world.players.filter((p) => p.role !== 'killer');
  friends.forEach((p, i) => Object.assign(p, fromHouse(l, 0.4 + i, 1), { y: l.y }));
  for (const p of world.players) game.drive(p, bots.think(p));
  for (const p of friends) (bots.mind(p.id) as unknown as { known: Map<number, object> }).known.set(other.id, { x: other.x, y: other.y, z: other.z });
  for (let t = 0; t < 120 && other.holder === ON_GROUND; t += TICK) {
    for (const p of world.players) game.drive(p, p.role === 'killer' ? idleInput(p.aim) : bots.think(p));
    game.step();
  }
  expect(v.open).toBe(true);
  expect(other.holder).not.toBe(ON_GROUND);
});
