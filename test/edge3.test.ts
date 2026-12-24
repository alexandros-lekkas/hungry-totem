/** Dying behind the lock, shooting from the boat, hooked as it leaves, and a match that nobody plays. */
import { beforeAll, describe, expect, it } from 'vitest';
import { Game, IN_BOAT, ON_GROUND, PERSON, REACH, TICK, idleInput, type Input, type Player } from '../src/sim/game';
import { BOAT, HELM, LOCKS, PIER_SIZE, dist, pierPoint, withLock } from '../src/sim/island';
import { FUSE, reach } from '../src/sim/move';
import { CAGE, GATE, fromHouse, inCage } from '../src/sim/vaulthouse';
import { barred, shut } from '../src/sim/vaults';
import { physicsReady } from '../src/sim/physics';
import { meadow, moveTo, people, playUntil, run, started } from './play';

beforeAll(() => physicsReady);

const give = (game: Game, p: Player, kind: string) => {
  const item = game.world.items.find((i) => i.kind === kind)!;
  game.physics.takeItem(item.id);
  Object.assign(item, { holder: p.id, stuck: 0 });
  p.carry = item.id;
  return item;
};
const kill = (game: Game, p: Player) => {
  playUntil(() => p.status !== 'up', () => {
    p.safe = 0;
    game['hurt'](p, game.killer!);
  });
};
const whole = (game: Game) => game.parts.forEach((i) => {
  game.physics.takeItem(i.id);
  i.holder = IN_BOAT;
});

describe('dying in the locked house', () => {
  const begin = (seed: number) => {
    const game = new Game(people(4), seed, withLock(seed));
    Object.assign(game.world, { phase: 'play', killerWait: 9999, time: 25 });
    const l = LOCKS[0];
    const [k, a, b] = game.world.players;
    const put = (p: Player, x: number, z: number) => Object.assign(p, fromHouse(l, x, z), { y: l.y, vx: 0, vy: 0, vz: 0, stun: 0, limp: 0, grounded: true });
    return { game, l, k, a, b, put, v: game.world.vaults![0] };
  };
  it.each([7, 11, 12])('before the gate, what they carried can be fetched by a friend (island %i)', (seed) => {
    const { game, l, k, a, b, put } = begin(seed);
    put(k, -3, 0);
    put(a, 1, 1);
    const item = give(game, a, 'battery');
    kill(game, a);
    run(game, 3);
    expect([a.status, a.carry, item.holder]).toEqual(['down', -1, ON_GROUND]);
    expect(inCage(l, item), 'thrown through the bars').toBe(false);
    moveTo(k, l.x + 60, l.z);
    a.bleed = 0.1;
    run(game, 0.5);
    expect(a.status).toBe('ghost');
    Object.assign(b, { x: item.x, z: item.z, y: l.y });
    expect(reach(b, item)).toBeLessThan(REACH);
    expect(barred(game.world, b, item)).toBe(false);
  });
  it.each([7, 11, 12])('behind the gate that came down again: nothing is lost, and it opens again (island %i)', (seed) => {
    const { game, l, k, a, b, put, v } = begin(seed);
    const inside = [(CAGE.left + CAGE.right) / 2, (CAGE.front + CAGE.back) / 2] as const;
    put(a, ...inside);
    put(k, GATE.x, GATE.z + 1.5);
    const item = give(game, a, 'battery');
    expect(shut(v)).toBe(true);
    kill(game, a);
    run(game, 3);
    expect(a.status).toBe('down');
    for (const o of [a, item]) expect(inCage(l, o)).toBe(true);
    // Not through the bars.
    put(b, GATE.x, GATE.z + 1);
    b.aim = Math.atan2(a.x - b.x, a.z - b.z);
    moveTo(k, l.x + 60, l.z);
    run(game, 1, (id) => (id === b.id ? { use: true } : {}));
    expect(a.status).toBe('down');
    a.bleed = 0.1;
    run(game, 0.5);
    expect(a.status).toBe('ghost');
    v.drums = [...v.answer];
    Object.assign(v, { open: true, since: game.world.time });
    run(game, 2);
    put(b, item.x, item.z);
    Object.assign(b, { x: item.x, z: item.z });
    expect(barred(game.world, b, item)).toBe(false);
    run(game, TICK * 2, (id) => (id === b.id ? { tapUse: true, use: true } : {}));
    expect(item.holder === b.id || b.carry >= 0, 'fetched').toBe(true);
    game.world.hunger = 100;
    run(game, 0.3);
    expect(a.status).toBe('up');
    expect(inCage(l, a), 'back behind bars').toBe(false);
  });
});

describe('the musket on the boat', () => {
  const aboard = () => {
    const game = started(4);
    const [k, me, b, c] = game.world.players;
    moveTo(me, HELM.x, HELM.z, PIER_SIZE.top + 0.5);
    moveTo(k, pierPoint(5, 0).x, pierPoint(5, 0).z, PIER_SIZE.top + 0.5);
    for (const [i, p] of [b, c].entries()) moveTo(p, meadow().x + i * 2, meadow().z);
    game.physics.takeItem(game.world.items.find((i) => i.kind === 'musket')!.id);
    give(game, me, 'musket').loaded = true;
    const yaw = Math.atan2(k.x - me.x, k.z - me.z);
    const pitch = Math.atan2(me.y - k.y, dist(me, k));
    me.aim = me.yaw = yaw;
    return { game, k, me, b, c, keys: { first: true, yaw, pitch } as Partial<Input> };
  };
  const shoot = (game: Game, keys: Partial<Input>, seconds = (FUSE + 2) * TICK) => {
    run(game, TICK, (id) => (id === 1 ? { ...keys, act: true } : {}));
    run(game, seconds, (id) => (id === 1 ? keys : {}));
  };
  it('hits the killer who comes along the pier, and leaves the shooter in the boat', () => {
    const { game, k, me, keys } = aboard();
    shoot(game, keys);
    const shot = game.events.find((e) => e.type === 'shot');
    expect(shot && 'hit' in shot && shot.hit).toBe(k.id);
    expect(k.stun).toBeGreaterThan(0.5);
    run(game, 3);
    expect(dist(me, BOAT)).toBeLessThan(9);
    expect(me.y).toBeGreaterThan(0);
  });
  it('lit as the boat leaves: no shot afterwards, and the shooter got away', () => {
    const { game, me, keys } = aboard();
    whole(game);
    game.world.sailing = TICK * 6;
    shoot(game, keys, 2);
    expect([game.world.phase, me.status]).toEqual(['over', 'escaped']);
    expect(game.events.filter((e) => e.type === 'shot')).toHaveLength(0);
  });
});

describe('the hook as the boat leaves', () => {
  /** `left`: seconds until it sails when he throws. */
  const throwing = (left: number) => {
    const game = started(4);
    game.world.killerLook = 'fisherman';
    whole(game);
    const [k, me, b, c] = game.world.players;
    for (const p of [me, b]) moveTo(p, HELM.x, HELM.z, PIER_SIZE.top + 0.5);
    moveTo(c, meadow().x, meadow().z);
    c.status = 'ghost';
    const at = pierPoint(11, 0);
    moveTo(k, at.x, at.z, PIER_SIZE.top + 0.5);
    const yaw = Math.atan2(me.x - k.x, me.z - k.z);
    k.aim = k.yaw = yaw;
    k.trick = 0;
    game.world.sailing = left;
    run(game, TICK, (id) => (id === 0 ? { feed: true, yaw } : {}));
    return { game, k, me, b, yaw };
  };
  it('thrown too late catches nobody, and the match is over for good', () => {
    const { game, me, b } = throwing(0.3);
    run(game, 3);
    expect([game.world.phase, me.status, b.status]).toEqual(['over', 'escaped', 'escaped']);
    expect(game.events.filter((e) => e.type === 'hook')).toHaveLength(0);
  });
  it('in time pulls somebody off: the boat goes with whoever is still in it, once', () => {
    const { game, k, me, b, yaw } = throwing(3);
    run(game, 0.7, () => ({ yaw }));
    const hook = game.events.find((e) => e.type === 'hook');
    const hit = hook && 'hit' in hook ? hook.hit : -1;
    expect([me.id, b.id]).toContain(hit);
    run(game, 6);
    expect(game.world.phase).toBe('over');
    for (const p of [me, b]) {
      expect(['up', 'down', 'ghost', 'escaped']).toContain(p.status);
      expect([p.x, p.y, p.z].every(Number.isFinite)).toBe(true);
    }
    expect([me, b].some((p) => p.status === 'escaped')).toBe(true);
    expect(k.status).toBe('up');
  });
  it('a friend in his fists does not come along, and he does not either', () => {
    const { game, k, me, b } = throwing(9);
    const at = pierPoint(2, 0);
    moveTo(k, at.x, at.z, PIER_SIZE.top + 0.5);
    game['hook'] = undefined;
    k.windup = k.stun = 0;
    moveTo(b, pierPoint(3, 0).x, pierPoint(3, 0).z, PIER_SIZE.top + 0.5);
    k.grip = PERSON + b.id;
    b.heldBy = k.id;
    game.world.sailing = TICK;
    run(game, 0.2, (id) => ({ grab: id === 0 }));
    expect([game.world.phase, me.status, b.status, k.status]).toEqual(['over', 'escaped', 'up', 'up']);
  });
});

describe('a match that nobody plays', () => {
  const late = () => {
    const game = started(3);
    Object.assign(game.world, { time: 1190, killerWait: 1e9 });
    const at = meadow();
    game.world.players.forEach((p, i) => moveTo(p, at.x + i * 40, at.z));
    // The boat, hunger and the hermit's nose are other stories.
    game.world.hunger = 0;
    for (const p of game.world.players) game.drive(p, idleInput(0));
    game['untouched'] = 295;
    return game;
  };
  const wait = (game: Game, keys: (id: number, t: number) => Partial<Input> = () => ({})) => {
    let most = 0;
    for (let t = 0; t < 20 && game.world.phase === 'play'; t += TICK) {
      for (const p of game.world.players) game.drive(p, { ...idleInput(0), ...keys(p.id, t) });
      game.step();
      most = Math.max(most, t);
    }
    return most;
  };
  it('ends after 20 minutes, 5 of them without a key', () => {
    const game = late();
    expect(wait(game)).toBeGreaterThan(9);
    expect(game.world.phase).toBe('over');
  });
  it('goes on for one key, and for one look round', () => {
    for (const keys of [{ mx: 1 }, { yaw: 1 }]) {
      const game = late();
      wait(game, (id, t) => (id === 2 && Math.abs(t - 8) < 0.1 ? keys : {}));
      expect(game.world.phase).toBe('play');
    }
  });
  it('goes on while somebody only watches', () => {
    const game = late();
    game.world.players[2].status = 'ghost';
    game.world.bloodMoon = true;
    wait(game);
    expect(game.world.phase).toBe('play');
  });
  it('takes no key of a computer player for one, and leaves matches without people alone', () => {
    const game = late();
    game.world.players[2].bot = true;
    wait(game, (id) => (id === 2 ? { mx: 1 } : {}));
    expect(game.world.phase).toBe('over');
    const bots = late();
    bots.world.players.forEach((p) => (p.bot = true));
    wait(bots);
    expect(bots.world.phase).toBe('play');
  });
});
