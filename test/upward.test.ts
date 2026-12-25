/** The computer killer comes up after people, by whatever way his body can really take, and waits below when there is none. */
import { beforeAll, describe, expect, it } from 'vitest';
import { Bots } from '../src/sim/bots';
import { SOLIDS, dist, even, floorHeight, indexSolids, landHeight, type Solid } from '../src/sim/island';
import { Planner, type Step } from '../src/sim/path';
import { physicsReady } from '../src/sim/physics';
import { meadow, moveTo, run, started } from './play';

beforeAll(() => physicsReady);

const box = (x: number, z: number, hx: number, hz: number, up: number): Solid => {
  const y = landHeight(x, z);
  return even({ x, z, y0: y - 1, y1: y + up, r: 0, hx, hz, sin: 0, cos: 1, bounce: 0 });
};

/** Somebody stands on the first of these boxes, and he has just seen them. */
function siege(boxes: [number, number, number, number, number][], seconds: number) {
  const game = started(3, 3);
  const m = meadow();
  const mine = boxes.map(([x, z, hx, hz, up]) => box(m.x + x, m.z + z, hx, hz, up));
  SOLIDS.push(...mine);
  indexSolids();
  const [killer, me, other] = game.world.players;
  game.world.killerLook = 'hermit';
  moveTo(other, 0, 0);
  other.status = 'ghost';
  moveTo(killer, m.x - 6, m.z - 5);
  moveTo(me, m.x, m.z, mine[0].y1 + 0.1);
  killer.bot = true;
  killer.aim = killer.yaw = Math.atan2(6, 5);
  const bots = new Bots(game, 1);
  bots.think(killer);
  const mind = bots.mind(0) as unknown as { mood: string; target: number; known(q: object): object; chaseFrom: number; since: number };
  Object.assign(mind.known(me), { notice: 1.4, seen: game.world.time, x: me.x, y: me.y, z: me.z });
  Object.assign(mind, { mood: 'chase', target: 1, chaseFrom: game.world.time, since: game.world.time });
  const moods = new Set<string>();
  let hit = false;
  let laid = false;
  run(game, seconds, (id) => {
    hit ||= me.hp < 3;
    moods.add(mind.mood);
    laid ||= game.world.items.some((i) => i.kind === 'snare' && i.holder === -1 && dist(i, me) < 8);
    return id === 0 && !hit ? bots.think(killer) : {};
  });
  const there = { hit, moods, laid, far: dist(killer, me), floor: floorHeight(killer.x, killer.z, killer.y, 0.3) };
  SOLIDS.splice(SOLIDS.length - mine.length, mine.length);
  indexSolids();
  game.physics.free();
  return there;
}

it('pulls himself up onto a container', () => expect(siege([[0, 0, 1.5, 3, 2.7]], 9).hit).toBe(true));

it('takes the lower box first where the edge is too high for him', () => expect(siege([[0, 0, 2, 2, 4.4], [3, 0, 1, 1, 2]], 14).hit).toBe(true));

it('where there is no way up he leaves something below and waits near by', () => {
  const s = siege([[0, 0, 1.5, 1.5, 5]], 14);
  expect(s.hit).toBe(false);
  expect(s.moods).toContain('siege');
  expect(s.laid).toBe(true);
  expect(s.far).toBeLessThan(16);
});

it('looks for whoever he lost up there where they were, not on the ground below', () => {
  const game = started(3, 3);
  const m = meadow();
  SOLIDS.push(box(m.x, m.z, 1.5, 1.5, 2.7));
  indexSolids();
  const [killer, me] = game.world.players;
  moveTo(killer, m.x - 6, m.z - 5);
  moveTo(me, m.x, m.z, landHeight(m.x, m.z) + 2.8);
  const bots = new Bots(game, 1);
  bots.think(killer);
  const mind = bots.mind(0) as unknown as { target: number; checks: { at: { x: number; y?: number } }[]; known(q: object): object; lose(): void };
  Object.assign(mind.known(me), { notice: 1.4, seen: game.world.time, x: me.x, y: me.y, z: me.z, vx: 3, vz: 0 });
  mind.target = 1;
  mind.lose();
  const { at } = mind.checks[0];
  SOLIDS.pop();
  indexSolids();
  game.physics.free();
  expect(at.y).toBeCloseTo(me.y);
});

it('goes on from where he is when the way up is found, not back to where he asked', () => {
  const game = started(3, 3);
  const m = meadow();
  const mine = [box(m.x, m.z, 2, 2, 4.4), box(m.x + 3, m.z, 1, 1, 2)];
  SOLIDS.push(...mine);
  indexSolids();
  const [killer, me] = game.world.players;
  moveTo(killer, m.x - 6, m.z - 5);
  moveTo(me, m.x, m.z, mine[0].y1 + 0.1);
  const bots = new Bots(game, 1);
  bots.think(killer);
  const { body } = bots.mind(0) as unknown as { body: { path: { x: number; z: number; climb?: boolean }[]; planner: { tick(steps?: number): void; busy(id: number): boolean }; ask(to: object): void } };
  const settle = () => { for (let i = 0; i < 5000 && body.planner.busy(0); i++) body.planner.tick(); };
  settle();
  body.path = [{ x: killer.x, z: killer.z }];
  body.ask({ x: me.x, y: me.y, z: me.z });
  // By the time it is found he stands somewhere else.
  moveTo(killer, m.x + 6, m.z - 5);
  settle();
  const { path } = body;
  SOLIDS.splice(SOLIDS.length - 2, 2);
  indexSolids();
  game.physics.free();
  expect(path.some((s) => s.climb)).toBe(true);
  expect(dist(path[0], killer)).toBeLessThan(1.6);
});

describe('the search for a way up', () => {
  const ask = (planner: Planner, id: number, a: Goal, b: Goal) => {
    let path: Step[] | undefined;
    planner.ask(id, { a, b, close: false, radius: 0.52, tall: 2.45, big: true, urgent: true, done: (p) => void (path = p) });
    return () => path;
  };
  type Goal = { x: number; y: number; z: number };
  const ground = (x: number, z: number) => ({ x, y: landHeight(x, z), z });

  it('comes to an end though another one runs at the same time', () => {
    const game = started(3, 3);
    const m = meadow();
    const [one, two] = [new Planner(), new Planner()];
    const far = game.world.players[1];
    const [a, b] = [ground(m.x, m.z), ground(far.x, far.z)];
    const [first, second] = [ask(one, 0, a, b), ask(two, 0, b, a)];
    for (let i = 0; i < 50; i++) {
      one.tick(60);
      two.tick(60);
    }
    game.physics.free();
    expect(first()?.length).toBeGreaterThan(0);
    expect(second()?.length).toBeGreaterThan(0);
  });
});
