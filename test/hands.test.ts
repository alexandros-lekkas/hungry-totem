/** What people do with their hands: carry, hide, search, help, board, and betray. */
import { beforeAll, describe, expect, it } from 'vitest';
import { BLEED_TIME, IN_BOAT, ON_GROUND, PERSON, didWin, type Game, type Player } from '../src/sim/game';
import { HELM, HIDING_SPOTS, PIER_SIZE, dist } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { heard, meadow, moveTo, run, started, tap } from './play';

beforeAll(() => physicsReady);

const board = (p: Player) => moveTo(p, HELM.x, HELM.z, PIER_SIZE.top + 0.3);
const give = (game: Game, p: Player, n = 0) => {
  const part = game.parts[n];
  Object.assign(part, { stuck: 0, holder: p.id });
  game.physics.takeItem(part.id);
  p.carry = part.id;
  return part;
};
const beside = (p: Player, n: number) => {
  const s = HIDING_SPOTS[n];
  Object.assign(p, { x: s.x + 0.6, z: s.z, y: s.y, vx: 0, vz: 0, grounded: true });
};
/** Somewhere to hide with nothing lying about to pick up first. */
const lonely = (game: Game) => HIDING_SPOTS.findIndex((s, n) => game.world.items.every((i) => dist(i, s) > 5) && HIDING_SPOTS.every((o, k) => k === n || dist(o, s) > 5));

describe('carrying', () => {
  it('one thing at a time, and it falls when you are hit', () => {
    const game = started();
    const [killer, a] = game.world.players;
    const m = meadow();
    moveTo(a, m.x, m.z);
    const part = give(game, a);
    const other = game.parts[1];
    other.stuck = 0;
    game.physics.placeItem(other.id, m.x + 0.5, a.y + 0.2, m.z);
    run(game, 0.3);
    tap(game, 1, { tapUse: true });
    expect(a.carry).toBe(part.id);
    expect(other.holder).toBe(ON_GROUND);
    moveTo(killer, m.x, m.z - 1.4);
    killer.aim = 0;
    tap(game, 0, { act: true });
    run(game, 0.5);
    expect(a.hp).toBe(2);
    expect(a.carry).toBe(-1);
    expect(part.holder).toBe(ON_GROUND);
  });

  it('the killer cannot take a part', () => {
    const game = started();
    const [killer] = game.world.players;
    const part = game.parts[0];
    part.stuck = 0;
    Object.assign(killer, { x: part.x, y: part.y, z: part.z });
    tap(game, 0, { tapUse: true });
    expect(part.holder).toBe(ON_GROUND);
  });

  it('nobody can take what somebody else holds', () => {
    const game = started();
    const [, a, b] = game.world.players;
    const m = meadow();
    moveTo(a, m.x, m.z);
    moveTo(b, m.x + 0.9, m.z);
    const part = give(game, a);
    // Right in front of the other one.
    Object.assign(part, { x: b.x, y: b.y + 0.3, z: b.z, hot: 0 });
    tap(game, 2, { tapUse: true });
    expect([part.holder, b.carry]).toEqual([1, -1]);
    part.holder = ON_GROUND;
    a.carry = -1;
    Object.assign(part, { x: b.x, y: b.y + 0.3, z: b.z, hot: 0 });
    tap(game, 2, { tapUse: true });
    expect([part.holder, b.carry]).toEqual([2, part.id]);
  });
});

describe('hiding', () => {
  it('one to a place, unseen by a swing, and out again', () => {
    const game = started();
    const [killer, a, b] = game.world.players;
    const n = lonely(game);
    beside(a, n);
    tap(game, 1, { tapUse: true });
    expect(a.hiding).toBe(n);
    beside(b, n);
    tap(game, 2, { tapUse: true });
    expect(b.hiding).toBe(-1);
    moveTo(b, HELM.x, HELM.z, 1.5);
    beside(killer, n);
    killer.aim = Math.atan2(a.x - killer.x, a.z - killer.z);
    tap(game, 0, { act: true });
    run(game, 0.6);
    expect(a.hp).toBe(3);
    tap(game, 1, { tapUse: true });
    expect(a.hiding).toBe(-1);
  });

  it('a killer who looks inside finds you, and it hurts', () => {
    const game = started();
    const [killer, a] = game.world.players;
    const n = lonely(game);
    beside(a, n);
    tap(game, 1, { tapUse: true });
    beside(killer, n);
    tap(game, 0, { tapUse: true });
    expect(a.hiding).toBe(-1);
    expect(a.hp).toBe(2);
  });

  it('a click from before does not strike by itself when you come out, or get up again', () => {
    const game = started();
    const a = game.world.players[1];
    beside(a, lonely(game));
    const twice = () => {
      tap(game, 1, { act: true });
      run(game, 0.27);
      // The arm is not ready yet, so this one waits.
      tap(game, 1, { act: true });
    };
    twice();
    tap(game, 1, { tapUse: true });
    expect(a.hiding).toBeGreaterThanOrEqual(0);
    run(game, 3);
    let swings = a.swings;
    tap(game, 1, { tapUse: true });
    run(game, 0.5);
    expect([a.hiding, a.swings]).toEqual([-1, swings]);
    twice();
    Object.assign(a, { status: 'down', hp: 0, bleed: BLEED_TIME });
    run(game, 3);
    swings = a.swings;
    Object.assign(a, { status: 'up', hp: 1 });
    run(game, 0.5);
    expect(a.swings).toBe(swings);
  });

  it('nobody hides with their arms full', () => {
    const game = started();
    const a = game.world.players[1];
    give(game, a);
    beside(a, lonely(game));
    tap(game, 1, { tapUse: true });
    expect(a.hiding).toBe(-1);
  });
});

describe('helping', () => {
  const fallen = (n = 3) => {
    const game = started(n);
    const [killer, a, b] = game.world.players;
    const m = meadow();
    moveTo(a, m.x, m.z);
    moveTo(b, m.x + 1, m.z);
    moveTo(killer, HELM.x, HELM.z, 1.5);
    Object.assign(a, { status: 'down', hp: 0, bleed: BLEED_TIME });
    return { game, killer, a, b };
  };

  it('takes a while in one go: letting go starts it over', () => {
    const { game, a } = fallen();
    run(game, 2.5, (id) => ({ use: id === 2 }));
    run(game, 0.1);
    run(game, 2.5, (id) => ({ use: id === 2 }));
    expect(a.status).toBe('down');
    run(game, 2, (id) => ({ use: id === 2 }));
    expect(a.status).toBe('up');
  });

  it('gives back one heart, however many play', () => {
    for (const n of [3, 8]) {
      const { game, a } = fallen(n);
      run(game, 4, (id) => ({ use: id === 2 }));
      expect([a.status, a.hp], `${n} players`).toEqual(['up', 1]);
    }
  });

  it('is not for the killer', () => {
    const { game, killer, a, b } = fallen();
    moveTo(b, HELM.x, HELM.z, 1.5);
    moveTo(killer, a.x + 1, a.z);
    run(game, 5, (id) => ({ use: id === 0 }));
    expect(a.status).toBe('down');
  });

  it('a friend on your shoulder comes along, and lies free when you let go', () => {
    const { game, a, b } = fallen();
    b.aim = Math.atan2(a.x - b.x, a.z - b.z);
    run(game, 0.3, (id) => ({ grab: id === 2 }));
    expect([b.grip, a.heldBy]).toEqual([PERSON + 1, 2]);
    const from = { x: a.x, z: a.z };
    run(game, 1.5, (id) => ({ grab: id === 2, mx: id === 2 ? 1 : 0 }));
    expect(dist(a, from)).toBeGreaterThan(1.5);
    run(game, 1.5);
    expect([b.grip, a.heldBy, a.status]).toEqual([-1, -1, 'down']);
  });
});

describe('the boat', () => {
  it('takes parts only at the pier, starts only with all of them, and not for the killer', () => {
    const game = started();
    const [killer, a] = game.world.players;
    const m = meadow();
    moveTo(a, m.x, m.z);
    const last = give(game, a);
    tap(game, 1, { tapUse: true });
    expect(last.holder).not.toBe(IN_BOAT);
    if (a.carry < 0) give(game, a);
    for (const part of game.parts.slice(1)) {
      part.holder = IN_BOAT;
      game.physics.takeItem(part.id);
    }
    board(a);
    run(game, 1, (id) => ({ use: id === 1 }));
    expect(game.world.engine).toBe(0);
    tap(game, 1, { tapUse: true });
    expect(last.holder).toBe(IN_BOAT);
    moveTo(a, m.x, m.z);
    board(killer);
    run(game, 1, (id) => ({ use: id === 0 }));
    expect(game.world.engine).toBe(0);
    moveTo(killer, m.x, m.z + 20);
    board(a);
    run(game, 1, (id) => ({ use: id === 1 }));
    expect(game.world.engine).toBeGreaterThan(0);
  });
});

describe('the traitor', () => {
  const plot = () => {
    const game = started(5);
    const [, a] = game.world.players;
    a.role = 'traitor';
    for (const part of game.parts) {
      Object.assign(part, { holder: IN_BOAT, stuck: 0 });
      game.physics.takeItem(part.id);
    }
    return { game, a };
  };

  it('steals one part, not two in a row, and not after the boat has started', () => {
    const { game, a } = plot();
    board(a);
    game.world.engine = 0.5;
    tap(game, 1, { feed: true });
    expect(a.carry).toBeGreaterThan(-1);
    expect(game.world.engine).toBe(0);
    expect(heard(game, 'engine')).toBeGreaterThan(0);
    const first = game.world.items[a.carry];
    Object.assign(first, { holder: IN_BOAT });
    a.carry = -1;
    run(game, 1);
    tap(game, 1, { feed: true });
    expect(a.carry).toBe(-1);

    const late = plot();
    board(late.a);
    late.game.world.sailing = 20;
    tap(late.game, 1, { feed: true });
    expect(late.a.carry).toBe(-1);
  });

  it('whispers to the killer where somebody is, and then has to wait', () => {
    const { game, a } = plot();
    const b = game.world.players[2];
    const m = meadow();
    moveTo(a, m.x, m.z);
    const told = () => game.events.filter((e) => e.type === 'ping' && e.why === 'reveal');
    game.events = [];
    // Too far off to know where they are: at most a scream somewhere else (weight.test.ts).
    game.world.players.slice(2).forEach((p) => moveTo(p, m.x + 30, m.z));
    tap(game, 1, { feed: true });
    for (const e of told()) expect(dist(e as never, b)).toBeGreaterThan(3);
    game.events = [];
    a.trick = 0;
    moveTo(b, m.x + 5, m.z);
    tap(game, 1, { feed: true });
    expect(told()).toHaveLength(1);
    expect(dist(told()[0] as never, b)).toBeLessThan(1);
    run(game, 1);
    tap(game, 1, { feed: true });
    expect(told()).toHaveLength(1);
  });

  it('can do neither any more once caught, and a survivor never could', () => {
    for (const change of [{ caught: true }, { role: 'survivor' as const }]) {
      const { game, a } = plot();
      Object.assign(a, change);
      board(a);
      tap(game, 1, { feed: true });
      expect(a.carry).toBe(-1);
      expect(game.events.some((e) => e.type === 'ping' && e.why === 'reveal')).toBe(false);
    }
  });

  it('lets go of whoever they hold to steal: nobody has two things in their hands', () => {
    const { game, a } = plot();
    const b = game.world.players[2];
    board(a);
    moveTo(b, a.x + 0.8, a.z, a.y + 0.3);
    const holds = { yaw: Math.PI / 2, grab: true };
    run(game, 0.3, (id) => (id === 1 ? holds : {}));
    expect([a.grip, b.heldBy]).toEqual([PERSON + 2, 1]);
    tap(game, 1, { ...holds, feed: true });
    run(game, 0.5, (id) => (id === 1 ? holds : {}));
    expect(a.carry).toBeGreaterThanOrEqual(0);
    expect([a.grip, b.heldBy]).toEqual([-1, -1]);
  });

  it('wins with the killer, wherever they are when it ends', () => {
    const { game, a } = plot();
    a.status = 'escaped';
    a.paid = true;
    game.world.players.slice(2).forEach((p) => (p.status = 'ghost'));
    expect(didWin(a, game.world.players)).toBe(true);
    game.world.players.slice(2).forEach((p) => (p.status = 'escaped'));
    expect(didWin(a, game.world.players)).toBe(false);
  });
});
