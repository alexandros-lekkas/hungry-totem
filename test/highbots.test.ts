/** Computer players in a house with an upstairs. */
import { beforeAll, describe, expect, it } from 'vitest';
import { Bots } from '../src/sim/bots';
import { Game, TICK, idleInput, isPart, type Input, type Player } from '../src/sim/game';
import { SPOTS, buildIsland, dist, floorHeight, sizeFor, type Spot, type Vec2 } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';

beforeAll(() => physicsReady);

const HOUSES = [
  { kind: 'Fishing Village', up: 3.54, front: [2.3, 7], both: [-2.4, 0.4], room: [-3.4, 0] },
  { kind: 'Hospital', up: 3.85, front: [-4, 10], both: [-3, 4.4], room: [0.6, 4.6] },
] as const;

/** The first island that has this house: which one that is changes with every new place. */
const maps = new Map<string, number>();
function mapWith(kind: string): number {
  for (let map = maps.get(kind) ?? 1; map < 60; map++) {
    buildIsland(map, sizeFor(5));
    if (!SPOTS.some((o) => o.kind === kind && o.loft)) continue;
    maps.set(kind, map);
    return map;
  }
  throw new Error(`no island with an upstairs: ${kind}`);
}

/** An island with this house. P0 is the killer, P1 plays for real, P2 is a computer friend, the rest are gone. */
function stage(kind: string, luck = 1) {
  const game = new Game([0, 1, 2, 3, 4].map((i) => ({ name: `P${i}`, bot: i !== 1, look: i, wants: i ? 'survivor' as const : 'killer' as const })), 7, mapWith(kind), undefined, sizeFor(5));
  const { world } = game;
  Object.assign(world, { phase: 'play', time: 200, killerWait: 0 });
  const s: Spot = SPOTS.find((o) => o.kind === kind && o.loft)!;
  const bots = new Bots(game, luck);
  const [killer, me, friend, ...rest] = world.players;
  for (const p of rest) Object.assign(p, { status: 'escaped', y: -60 });
  const at = ([x, z]: readonly [number, number], up: number) => {
    const p: Vec2 = { x: s.x + x * Math.cos(s.turn) + z * Math.sin(s.turn), z: s.z - x * Math.sin(s.turn) + z * Math.cos(s.turn) };
    return { ...p, y: floorHeight(p.x, p.z, s.y + up + 0.4, 0.3) };
  };
  const put = (p: Player, to: Vec2 & { y: number }) => void Object.assign(p, to, { vx: 0, vy: 0, vz: 0, grounded: true });
  /** Until it says so, or not at all. */
  const run = (seconds: number, done: () => boolean, keys: Partial<Input> = {}) => {
    for (let t = 0; t < seconds; t += TICK) {
      for (const p of world.players) if (p.status === 'up' || p.status === 'down') game.drive(p, p.bot ? bots.think(p) : { ...idleInput(p.aim), ...keys });
      game.step();
      for (const e of game.events.splice(0)) bots.hear(e);
      if (done()) return true;
    }
    return false;
  };
  return { game, world, bots, s, killer, me, friend, at, put, run };
}
type Mind = { threat?: unknown; known: Map<number, unknown>; job?: unknown; choose: () => unknown };
const away = { x: 0, z: 0, y: 3 };

describe.each(HOUSES)('$kind', ({ kind, up, front, both, room }) => {
  it('a computer friend sees neither him nor a part through the floor', () => {
    const { world, bots, killer, me, friend, at, put, run } = stage(kind);
    put(me, away);
    put(friend, at(both, 0));
    put(killer, at(both, up));
    killer.bot = false;
    const part = world.items.find(isPart)!;
    Object.assign(part, at(both, up));
    run(1.5, () => false);
    // They may walk off meanwhile, but never far enough to look up the stairs.
    const mind = bots.mind(friend.id) as unknown as Mind;
    expect.soft(mind.threat).toBeUndefined();
    expect.soft(mind.known.has(part.id)).toBe(false);
  });

  it('a computer friend who comes along comes upstairs, and down again', () => {
    const { bots, killer, me, friend, at, put, run } = stage(kind);
    put(killer, away);
    killer.stun = 1e5;
    put(friend, at(front, 0));
    put(me, at(room, up));
    run(0.3, () => false);
    const mind = bots.mind(friend.id) as unknown as Mind;
    mind.choose = () => undefined;
    const along = () => (mind.job = { do: 'follow', who: me.id, until: 1e5, side: 0, still: 0 });
    const beside = () => dist(friend, me) < 3 && Math.abs(friend.y - me.y) < 1;
    along();
    expect(run(20, beside)).toBe(true);
    put(me, at(both, 0));
    along();
    // Down here they keep the distance they keep anywhere. Without turning round at the top of the stairs.
    expect(run(9, () => dist(friend, me) < 6.5 && Math.abs(friend.y - me.y) < 1)).toBe(true);
  });

  it('whoever lies upstairs is helped up', () => {
    const { killer, me, friend, at, put, run } = stage(kind);
    put(killer, away);
    killer.stun = 1e5;
    put(friend, at(front, 0));
    put(me, at(room, up));
    Object.assign(me, { status: 'down', hp: 0, bleed: 39 });
    expect(run(38, () => me.status === 'up')).toBe(true);
  });

  it('he finds whoever only stands up there', () => {
    let found = 0;
    for (const luck of [1, 2, 3]) {
      const { killer, me, friend, s, at, put, run } = stage(kind, luck);
      Object.assign(friend, { status: 'escaped', y: -60 });
      const d = Math.hypot(s.x, s.z);
      put(killer, { x: s.x - (s.x / d) * 45, z: s.z - (s.z / d) * 45, y: 9 });
      put(me, at(both, up));
      if (run(110, () => me.hp < 3)) found++;
    }
    expect(found).toBeGreaterThan(1);
  }, 120_000);

  it('a computer friend carries a part down from there', () => {
    const { game, world, killer, me, friend, at, put, run } = stage(kind);
    Object.assign(me, { status: 'escaped', y: -60 });
    put(killer, away);
    killer.stun = 1e5;
    put(friend, at(room, up));
    const part = world.items.find(isPart)!;
    game.physics.takeItem(part.id);
    part.holder = friend.id;
    friend.carry = part.id;
    const from = { x: friend.x, z: friend.z };
    expect(run(40, () => dist(friend, from) > 25)).toBe(true);
    expect(part.holder).toBe(friend.id);
  });

  it('no throw goes through the floor', () => {
    const { killer, me, friend, at, put, run } = stage(kind);
    put(me, at(both, 0));
    put(friend, away);
    put(killer, at(both, up));
    killer.bot = false;
    for (const pitch of [-1.5, -1.2, -0.9]) {
      me.food = 1;
      run(TICK, () => true, { feed: true, pitch });
      expect(run(2, () => killer.limp > 0 || killer.stun > 0)).toBe(false);
    }
  });
});

it('they look upstairs too', () => {
  const { bots } = stage('Hospital');
  const high = bots.haunts.flatMap((h) => h.points as (Vec2 & { y?: number })[]).filter((q) => q.y !== undefined);
  expect(high.length).toBe(SPOTS.filter((s) => s.loft).length);
  expect(high.length).toBeGreaterThan(0);
});
