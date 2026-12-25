/** Strange situations: two things at once, leaving at the worst moment, odd places. */
import { beforeAll, describe, expect, it } from 'vitest';
import { IN_BOAT, ON_GROUND, PERSON, TICK, Game, type Player } from '../src/sim/game';
import { HELM, HIDING_SPOTS, PIER, PIER_SIZE, SOLIDS, dist, fits, landHeight, pierPoint } from '../src/sim/island';
import { Pose, canTouch } from '../src/sim/move';
import { physicsReady } from '../src/sim/physics';
import { LONG, meadow, moveTo, people, run, started } from './play';
import { joined } from '../src/sim/stranded';
import { gettable, storm } from './storm';

beforeAll(() => physicsReady);

const board = (p: Player) => moveTo(p, HELM.x, HELM.z, PIER_SIZE.top + 0.3);
const give = (game: Game, p: Player, kind = 'battery') => {
  const item = game.world.items.find((i) => i.kind === kind)!;
  game.physics.takeItem(item.id);
  Object.assign(item, { holder: p.id, stuck: 0 });
  p.carry = item.id;
  return item;
};
const whole = (game: Game) => game.parts.forEach((i) => {
  game.physics.takeItem(i.id);
  i.holder = IN_BOAT;
});

describe('two at once', () => {
  it('a part goes to one of the two who reach for it in the same tick', () => {
    const game = started(3);
    const [, a, b] = game.world.players;
    const at = meadow();
    const item = give(game, a);
    a.carry = -1;
    game['putDown'](item, { ...at, y: landHeight(at.x, at.z) });
    moveTo(a, at.x - 1, at.z);
    moveTo(b, at.x + 1, at.z);
    run(game, TICK, (id) => ({ tapUse: id > 0, use: id > 0 }));
    expect([a, b].filter((p) => p.carry === item.id)).toHaveLength(1);
    expect(game.world.players[item.holder].carry).toBe(item.id);
  });

  it('two who grab each other end with one holding the other', () => {
    const game = started(3);
    const [, a, b] = game.world.players;
    const at = meadow();
    moveTo(a, at.x, at.z);
    moveTo(b, at.x, at.z + 1.1);
    run(game, 0.3, (id) => ({ grab: id > 0, yaw: id === 1 ? 0 : Math.PI, first: true }));
    const holds = [a, b].filter((p) => p.grip >= PERSON);
    expect(holds).toHaveLength(1);
    expect(game.world.players[holds[0].grip - PERSON].heldBy).toBe(holds[0].id);
  });
});

describe('the dead', () => {
  it('are held by nobody once they bled out in somebody\'s arms, and take nothing out of those arms later', () => {
    const game = started(4);
    const [k, a, b, c] = game.world.players;
    const at = meadow();
    moveTo(k, at.x + 60, at.z);
    moveTo(a, at.x, at.z);
    moveTo(c, at.x + 2, at.z);
    moveTo(b, at.x, at.z + 1);
    Object.assign(b, { status: 'down', hp: 0, bleed: 0.2, heldBy: a.id });
    a.grip = PERSON + b.id;
    // Looking at nobody else, or the hands take the next one.
    a.aim = 0;
    run(game, 0.5, (id) => ({ grab: id === 1 }));
    expect([b.status, b.heldBy, a.grip]).toEqual(['ghost', -1, -1]);
  });

  it('come back on their feet at the new place, also when they died still tumbling', () => {
    const game = started(4);
    const [k, , b] = game.world.players;
    const at = meadow();
    moveTo(b, at.x, at.z);
    moveTo(k, at.x + 2, at.z);
    game.topple(b, 3, 0, 3, 0);
    Object.assign(b, { status: 'down', hp: 0, bleed: 0.05 });
    run(game, 0.2);
    expect(b.status).toBe('ghost');
    game.world.hunger = 100;
    run(game, 0.2);
    expect(b.status).toBe('up');
    expect(b.limp).toBe(0);
    expect(dist(b, k)).toBeGreaterThan(30);
  });
});

describe('the boat', () => {
  it('does not wait its whole time for somebody who has rowed off', () => {
    const game = started(4);
    whole(game);
    const [, a, b, c] = game.world.players;
    board(a);
    board(b);
    c.status = 'escaped';
    game.world.sailing = 40;
    run(game, 0.1);
    expect(game.world.sailing).toBeLessThanOrEqual(3);
  });

  it('waits its full time again for the first one aboard after somebody has stopped it', () => {
    const game = started(3);
    whole(game);
    game.world.sailing = TICK;
    run(game, 55);
    expect(game.world.phase).toBe('play');
    game.world.sailing = game.world.engine = 0;
    run(game, 0.1);
    game.world.sailing = TICK;
    run(game, 10);
    expect(game.world.phase).toBe('play');
  });

  it('ends an offer that is still open, and nobody has signed', () => {
    const game = started(4);
    whole(game);
    const [, a, b, c] = game.world.players;
    [a, b, c].forEach(board);
    Object.assign(c, { deal: 1, dealTime: 10 });
    game.world.sailing = 0.05;
    run(game, 0.2);
    expect(game.world.phase).toBe('over');
    expect([c.deal, c.role, c.status]).toEqual([0, 'survivor', 'escaped']);
    run(game, 0.2, (id) => ({ feed: id === 3 }));
    expect(c.role).toBe('survivor');
  });
});

it('a part dropped in deep water by somebody who is knocked over comes back where it can be fetched', () => {
  for (const seed of [1, 2, 3]) {
    const game = started(3, seed);
    const p = game.world.players[1];
    const item = give(game, p);
    Object.assign(p, pierPoint(46, 8), { y: -1.05, vx: 0, vy: 0, vz: 0, pose: Pose.swim });
    game.topple(p, 1, 3, 4, 0);
    run(game, 12);
    expect(item.holder).toBe(ON_GROUND);
    expect(item.lost).toBeLessThanOrEqual(0);
    expect(gettable(p, item), `seed ${seed}`).toBe(true);
    game.physics.free();
  }
});

it('a part thrown further out than anybody can swim comes back', () => {
  const game = started(3);
  const p = game.world.players[1];
  const item = give(game, p);
  Object.assign(p, pierPoint(43, 0), { y: -1.05, vx: 0, vy: 0, vz: 0, pose: Pose.swim, aim: PIER.yaw, yaw: PIER.yaw });
  run(game, TICK, (id) => (id === 1 ? { act: true, yaw: PIER.yaw } : {}));
  expect(p.carry).toBe(-1);
  run(game, 12);
  expect(item.lost).toBeLessThanOrEqual(0);
  expect(landHeight(item.x, item.z)).toBeGreaterThan(0);
});

it('a part on a rock nobody can climb falls down, and one on a crate stays', () => {
  // Whether a rock can be climbed depends on what stands beside it, and not every island has one that cannot.
  const high = (p: Player) => SOLIDS.filter((o) => o.r > 1.5 && o.r < 2.6 && o.y1 - landHeight(o.x, o.z) > 2.4 && joined(o.x + 4, o.z)).map((o) => ({ x: o.x + 0.1, y: o.y1, z: o.z + 0.4 })).find((at) => !gettable(p, at));
  let game!: Game;
  let rock: ReturnType<typeof high>;
  for (const map of [26, 28, 33, 24, 30, 0, 1, 2]) {
    game?.physics.free();
    game = new Game(people(5), 1, map);
    if ((rock = high(game.world.players[1]))) break;
  }
  if (!rock) throw new Error('no rock out of reach on eight islands');
  Object.assign(game.world, { phase: 'play', killerWait: 1e9 });
  const p = game.world.players[1];
  const item = give(game, p);
  const land = (at: { x: number; y: number; z: number }) => {
    p.carry = -1;
    game['putDown'](item, at);
    item.thrower = p.id;
    run(game, 17);
  };
  expect(gettable(p, rock)).toBe(false);
  land(rock);
  expect(dist(item, rock)).toBeGreaterThan(1);
  expect(item.y - landHeight(item.x, item.z)).toBeLessThan(1.2);
  const crate = SOLIDS.find((o) => !o.r && Math.min(o.hx, o.hz) > 0.5 && o.y1 - landHeight(o.x, o.z) > 1.3 && o.y1 - landHeight(o.x, o.z) < 1.7
    && joined(o.x + 2, o.z) && !SOLIDS.some((q) => q !== o && dist(o, q) < 2 && q.y1 > o.y1))!;
  land({ x: crate.x, y: crate.y1, z: crate.z });
  expect(dist(item, crate)).toBeLessThan(1);
});

it('nobody climbs out of a hide into a wall or through one', () => {
  for (let map = 0; map < (LONG ? 40 : 3); map++) {
    const game = new Game(people(4), 1, map);
    const p = game.world.players[1];
    HIDING_SPOTS.forEach((spot, i) => {
      if (spot.kind === 'locker' || spot.kind === 'tent') return;
      for (let aim = 0; aim < 6.2; aim += Math.PI / 4) {
        Object.assign(p, { hiding: i, x: spot.x, y: spot.y, z: spot.z, aim });
        game['unhide'](p);
        const what = `map ${map}, ${spot.kind} ${spot.x.toFixed(1)}, ${spot.z.toFixed(1)}, looking ${aim.toFixed(1)}`;
        expect(fits({ x: p.x, y: p.y, z: p.z }, 0.3, 1.5), what).toBe(true);
        if (fits({ ...spot, y: spot.y + 0.75 }, 0.02, 0.5)) expect(canTouch(spot, p), what).toBe(true);
      }
    });
    game.physics.free();
  }
});

it.each(LONG ? Array.from({ length: 40 }, (_, i) => i) : [0, 6])('storm %i: people who press anything anywhere break nothing', (n) => {
  expect(storm(n, LONG ? {} : { seconds: 30, finish: 0 }).faults).toEqual([]);
});
