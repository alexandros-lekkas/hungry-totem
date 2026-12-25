/** The two houses with an upstairs: the tall one in the fishing village and the hospital. */
import { beforeAll, describe, expect, it } from 'vitest';
import { Body } from '../src/sim/botbody';
import { Bots } from '../src/sim/bots';
import { Game, IN_BOAT, TICK, idleInput, isPart, type Player } from '../src/sim/game';
import { SPOTS, buildIsland, clearLine, dist, fits, floorHeight, landHeight, overhead, pierPoint, sizeFor, storey, type Spot, type Vec2 } from '../src/sim/island';
import { Planner, walkable, type Step } from '../src/sim/path';
import { physicsReady } from '../src/sim/physics';

beforeAll(() => physicsReady);

/** An island with both. */
const MAP = 4;
const KILLER = [0.58, 2.45] as const;
const PERSON = [0.41, 1.5] as const;
const at = (s: Spot, x: number, z: number): Vec2 => ({ x: s.x + x * Math.cos(s.turn) + z * Math.sin(s.turn), z: s.z - x * Math.sin(s.turn) + z * Math.cos(s.turn) });
const HOUSES = [
  { kind: 'Fishing Village', up: 3.54, front: [2.3, 7], below: [-2.4, 0.4], above: [-2.4, 0.4], hole: [3, 0.5], room: [-3.4, 0] },
  { kind: 'Hospital', up: 3.85, front: [-4, 10], below: [-3, 4.4], above: [-3, 4.4], hole: [-5.2, -4.4], room: [0.6, 4.6] },
] as const;
const house = (kind: string) => SPOTS.find((s) => s.kind === kind && s.loft)!;
const floor = (s: Spot, [x, z]: readonly [number, number], up: number) => { const p = at(s, x, z); return { ...p, y: floorHeight(p.x, p.z, s.y + up + 0.4, 0.3) }; };

function way(a: Vec2 & { y: number }, b: Vec2 & { y: number }, [radius, tall]: readonly [number, number]): Step[] {
  const planner = new Planner();
  let out: Step[] | undefined;
  planner.ask(1, { a, b, close: true, radius, tall, urgent: true, done: (p) => (out = p) } as Parameters<Planner['ask']>[1]);
  for (let i = 0; i < 1000 && !out; i++) planner.tick();
  return out ?? [];
}

describe.each(HOUSES)('$kind', ({ kind, up, front, below, above, hole, room }) => {
  it('lets the biggest killer and everybody else up and down again', () => {
    buildIsland(MAP, sizeFor(5));
    const s = house(kind);
    const [out, loft] = [floor(s, front, 0), floor(s, room, up)];
    expect(loft.y).toBeCloseTo(s.y + up, 1);
    for (const body of [KILLER, PERSON]) {
      expect(fits(loft, body[0], body[1])).toBe(true);
      const end = way(out, loft, body).at(-1)!;
      expect(dist(end, loft)).toBeLessThan(0.7);
      expect(Math.abs(end.y! - loft.y)).toBeLessThan(1);
      // Down is wherever the ground is: from there the squares know the way.
      expect(way(loft, out, body).at(-1)!.y!).toBeLessThan(s.y + 1);
      // The second way down: through the hole.
      const fell = way(loft, floor(s, hole, 0), body);
      expect(Math.max(...fell.slice(1).map((p, i) => fell[i].y! - p.y!))).toBeGreaterThan(2);
    }
  });

  it('hides whoever is on the other floor, but not through the hole', () => {
    buildIsland(MAP, sizeFor(5));
    const s = house(kind);
    const [me, over] = [floor(s, below, 0), floor(s, above, up)];
    expect(storey(over)).toBeDefined();
    expect(storey(me)).toBeUndefined();
    expect(overhead(me, over)).toBeDefined();
    expect(overhead(over, me)).toBeUndefined();
    expect(clearLine(me, over)).toBe(false);
    expect(clearLine(over, me)).toBe(false);
    const [low, high] = [floor(s, hole, 0), floor(s, [hole[0] - 1.4, hole[1]], up)];
    expect(high.y - low.y).toBeGreaterThan(3);
    expect(clearLine(low, high)).toBe(true);
  });

  it('is climbed and left by computer players', () => {
    const game = new Game([0, 1, 2, 3, 4].map((i) => ({ name: `p${i}`, bot: true, look: i })), 7, MAP, undefined, sizeFor(5));
    const w = game.world;
    Object.assign(w, { phase: 'play', time: 200, killerWait: 60 });
    const s = house(kind);
    // What lies there was put there, and is no extra thing.
    for (const l of s.loft!) expect(w.items.some((i) => i.kind === l.kind && dist(i, l) < 0.6 && Math.abs(i.y - l.y) < 0.8)).toBe(true);
    const bots = new Bots(game, 1);
    const q = w.players.find((p) => p.role === 'survivor')!;
    const walk = (p: Player, from: Vec2 & { y: number }, to: Vec2 & { y: number }, most = 40) => {
      Object.assign(p, from, { vx: 0, vy: 0, vz: 0, grounded: true });
      const body = new Body(game, bots.planner, () => 0.5, p, 1);
      for (let t = 0; t < most; t += TICK) {
        body.orders.to = to;
        body.orders.stop = 1;
        bots.planner.tick();
        game.drive(p, body.drive());
        game.step();
        if (dist(p, to) < 1.3 && Math.abs(p.y - to.y) < 1) return true;
      }
      return false;
    };
    const [out, loft] = [floor(s, front, 0), floor(s, room, up)];
    expect(walk(q, out, loft)).toBe(true);
    // From right under it as well.
    expect(walk(q, floor(s, below, 0), loft)).toBe(true);
    expect(walk(q, loft, out)).toBe(true);
    // To a place nobody can stand on, and of which only the spot on the map is known: down all the same, not for ever at the edge.
    walk(q, loft, { ...at(s, kind === 'Hospital' ? 4.9 : 10.6, kind === 'Hospital' ? 10.9 : 5.6) } as Vec2 & { y: number }, 12);
    expect(q.y).toBeLessThan(s.y + 1.5);
  });

  it('is no safe place: he comes up after whoever runs about there', () => {
    const game = new Game([0, 1, 2, 3, 4].map((i) => ({ name: `p${i}`, bot: true, look: i })), 7, MAP, undefined, sizeFor(5));
    const w = game.world;
    Object.assign(w, { phase: 'play', time: 200, killerWait: 0 });
    const s = house(kind);
    const bots = new Bots(game, 1);
    const [k, q] = [w.players.find((p) => p.role === 'killer')!, w.players.find((p) => p.role === 'survivor')!];
    for (const p of w.players) if (p !== k && p !== q) Object.assign(p, { status: 'escaped', y: -60 });
    Object.assign(k, floor(s, front, 0), { grounded: true });
    Object.assign(q, floor(s, room, up), { grounded: true, bot: false });
    const line = [[room[0], room[1]], [kind === 'Hospital' ? -7.4 : 0.8, room[1]]];
    let [turn, met] = [1, 0];
    for (let t = 0; t < 40 && !met; t += TICK) {
      const to = at(s, line[turn][0], line[turn][1]);
      if (dist(q, to) < 0.5) turn = 1 - turn;
      const yaw = Math.atan2(to.x - q.x, to.z - q.z);
      q.stamina = 100;
      game.drive(q, { ...idleInput(yaw), mx: Math.sin(yaw), mz: Math.cos(yaw), sprint: true });
      game.drive(k, bots.think(k));
      game.step();
      for (const e of game.events.splice(0)) bots.hear(e);
      if (q.hp < 3 && k.y > s.y + 2.5) met = t;
    }
    expect(met).toBeGreaterThan(0);
  });
});

it('has a boat part upstairs now and then, one at most, and a computer friend brings it down', () => {
  const upon = (game: Game) => game.world.items.filter((i) => isPart(i) && SPOTS.some((s) => s.loft && dist(i, s.loft[0]) < 0.5 && i.y > s.y + 3));
  const seats = [0, 1, 2, 3, 4].map((i) => ({ name: `p${i}`, bot: true, look: i }));
  // Two islands with the houses and no part up there, and one with.
  for (const seed of [1, 3]) expect(upon(new Game(seats, seed)).length).toBe(0);
  const game = new Game(seats, 813);
  const [part, ...more] = upon(game);
  expect(part).toBeDefined();
  expect(more.length).toBe(0);
  game.killer!.status = 'ghost';
  const bots = new Bots(game, 813);
  while (part.holder !== IN_BOAT && game.world.time < 240) {
    for (const p of game.world.players) game.drive(p, bots.think(p));
    game.step();
    for (const e of game.events.splice(0)) bots.hear(e);
  }
  expect(part.holder).toBe(IN_BOAT);
});

it('changes nothing out in the open: uphill he walks straight on, without asking for a way', () => {
  const game = new Game([{ name: 'K', bot: true, look: 0, wants: 'killer' }, { name: 'P', bot: true, look: 1, wants: 'survivor' }], 1, MAP);
  const bots = new Bots(game, 1), p = game.world.players.find((q) => q.role === 'survivor')!;
  Object.assign(game.world, { phase: 'play', time: 10 });
  let hills = 0;
  for (let i = 0; i < 4000 && hills < 20; i++) {
    const a = { x: (i * 37) % 200 - 100, z: (i * 61) % 200 - 100 }, b = { x: a.x + 12 * Math.cos(i), z: a.z + 12 * Math.sin(i) };
    const [low, high] = [{ ...a, y: landHeight(a.x, a.z) }, { ...b, y: landHeight(b.x, b.z) }];
    if (low.y < 1 || high.y - low.y < 2 || !walkable(low, high, 0.6, 2.5)) continue;
    hills++;
    Object.assign(p, low, { speed: 0 });
    const body = new Body(game, bots.planner, () => 0.5, p, 1);
    body.orders.to = high;
    body.drive();
    expect(bots.planner.busy(p.id)).toBe(false);
  }
  expect(hills).toBe(20);
  game.physics.free();
});

it('takes no pier for an upstairs, though there is a drop under it', () => {
  buildIsland(MAP, sizeFor(5));
  let boards = 0;
  for (let i = 2; i < 24; i++) {
    const p = pierPoint(i), y = floorHeight(p.x, p.z, 2, 0.2);
    if (y - landHeight(p.x, p.z) > 2) boards++;
    expect(storey({ ...p, y })).toBeUndefined();
  }
  expect(boards).toBeGreaterThan(3);
});
