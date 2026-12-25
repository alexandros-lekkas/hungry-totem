import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Game, IN_BOAT, TICK, idleInput, type Input, type Player } from '../src/sim/game';
import { begun, nextIsland } from '../src/nights';
import { Bots } from '../src/sim/bots';
import { BOAT, LOCKS, buildIsland, clearLine, dist, houseOf, isBlocked, lockOf, sizeFor, withLock } from '../src/sim/island';
import { FIRST_MAP, FIRST_SIZE } from '../src/sim/school/first';
import { mainOffer, refusal } from '../src/sim/offer';
import { physicsReady } from '../src/sim/physics';
import { loadGame, saveGame } from '../src/sim/save';
import { FORCE, HELP, SIGNS, coverAt, drumAt, firstVaults, gateAt, inVain, planOf, type Vault } from '../src/sim/vaults';
import { BOARDS, COVERS, DRUMS, GATE, fromHouse, inCage, toHouse } from '../src/sim/vaulthouse';

beforeAll(() => physicsReady);
const seats = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `P${i}`, bot: false, look: i, wants: i === 1 ? 'killer' as const : 'survivor' as const }));

function begin(seed = 7, players = 5) {
  const game = new Game(seats(players), seed, withLock(seed));
  const { world } = game;
  world.players.forEach((p) => (p.here = true));
  world.phase = 'play';
  world.killerWait = 9999;
  world.time = 25;
  const [l, v] = [LOCKS[0], world.vaults![0]];
  const put = (p: Player, x: number, z: number, look?: { x: number; z: number }) => {
    Object.assign(p, fromHouse(l, x, z), { y: l.y, vx: 0, vy: 0, vz: 0, stun: 0, limp: 0 });
    if (look) p.aim = p.yaw = Math.atan2(look.x - p.x, look.z - p.z);
  };
  const run = (seconds: number, keys: Record<number, Partial<Input>> = {}) => {
    for (let t = 0; t < seconds; t += TICK) {
      for (const p of world.players) game.drive(p, { ...idleInput(p.aim), ...keys[p.id] });
      game.step();
    }
  };
  const press = (id: number, key: 'tapUse' | 'act', wait = 0.4) => {
    for (const p of world.players) game.drive(p, { ...idleInput(p.aim), ...(p.id === id ? { [key]: true, use: key === 'tapUse' } : {}) });
    game.step();
    run(wait);
  };
  const heard = (name: string) => game.events.filter((e) => e.type === 'sound' && e.name === name).length;
  const me = world.players[0];
  const solve = (right = v.answer) => DRUMS.forEach((d, k) => {
    put(me, d.x, d.z + 1, drumAt(l, k));
    for (let i = 0; i < SIGNS && v.drums[k] !== right[k]; i++) press(0, 'tapUse');
  });
  return { game, world, l, v, me, put, run, press, heard, solve };
}

describe('the house with the cage', () => {
  it('stands on every island but the first night\'s, and can be walked into from both sides', () => {
    for (let map = 1; map <= 14; map++) {
      buildIsland(withLock(map), sizeFor(map % 2 ? 5 : 8));
      expect(LOCKS, `island ${map}`).toHaveLength(1);
      const [l] = LOCKS;
      for (const [x, z] of [[1.2, 2], [-2, -2], [0.4, 0.4], [GATE.x, GATE.z - 0.9]]) expect(isBlocked(fromHouse(l, x, z).x, fromHouse(l, x, z).z), `island ${map} at ${x} ${z}`).toBe(false);
      // The part is seen from the front door.
      const door = { ...fromHouse(l, 1.4, 3), y: l.y };
      expect(clearLine(door, fromHouse(l, 3.1, -2.4))).toBe(true);
    }
    buildIsland(FIRST_MAP, FIRST_SIZE);
    expect(LOCKS).toHaveLength(0);
  });

  it('keeps the part behind bars until the three signs are right', () => {
    const { world, l, v, me, put, run, press, heard, solve } = begin();
    const can = world.items[v.item];
    run(1);
    expect(inCage(l, can)).toBe(true);
    // Hands do not go through a gate, nor do feet.
    put(me, GATE.x, GATE.z + 0.6, can);
    press(0, 'tapUse');
    expect(me.carry).toBe(-1);
    run(1.5, { 0: { mx: Math.sin(me.aim), mz: Math.cos(me.aim) } });
    expect(inCage(l, me)).toBe(false);
    solve();
    expect(v.open).toBe(true);
    expect(heard('gate')).toBe(1);
    run(1.5);
    put(me, GATE.x, GATE.z + 0.7, can);
    run(1.2, { 0: { mx: Math.sin(me.aim), mz: Math.cos(me.aim) } });
    press(0, 'tapUse');
    expect(me.carry).toBe(can.id);
  });

  it('answers a hand at the bars with the riddle, and at a part in chains with the lock', () => {
    const { world, l, v, me, put } = begin();
    const can = world.items[v.item];
    put(me, GATE.x, GATE.z + 0.6, can);
    Object.assign(can, { x: me.x + (can.x - me.x) * 0.6, z: me.z + (can.z - me.z) * 0.6 });
    expect(refusal(world, me, 'E')).toMatchObject({ on: { kind: 'item', id: can.id }, lacks: 'riddle' });
    // The same can on this side of the bars, with a chain on it.
    Object.assign(can, fromHouse(l, GATE.x, GATE.z + 1.4), { kind: 'fuel can', stuck: 1 });
    put(me, GATE.x, GATE.z + 2.2, can);
    expect(refusal(world, me, 'E')).toMatchObject({ on: { kind: 'item', id: can.id }, lacks: 'lock' });
  });

  it('shows the answer under one of three covers, and it can be painted over and wiped clean', () => {
    const { world, l, v, me, put, run, press } = begin(11);
    COVERS.forEach((c, k) => {
      put(me, c.x + Math.sin(c.out) * 1.1, c.z + Math.cos(c.out) * 1.1, coverAt(l, k));
      expect(mainOffer(world, me)?.text).toBe('Pull it off');
      press(0, 'tapUse');
      expect(v.off[k]).toBeGreaterThan(0);
    });
    expect(v.paint).toEqual(v.answer);
    const c = COVERS[v.under];
    put(me, c.x + Math.sin(c.out) * 1.4, c.z + Math.cos(c.out) * 1.4, coverAt(l, v.under));
    run(8);
    // From where one reads it there is nothing to press by mistake.
    expect(mainOffer(world, me)?.does).not.toBe('smudge');
    put(me, c.x + Math.sin(c.out) * 0.65, c.z + Math.cos(c.out) * 0.65, coverAt(l, v.under));
    run(0.1);
    expect(mainOffer(world, me)).toMatchObject({ does: 'smudge', dark: false });
    me.role = 'traitor';
    expect(mainOffer(world, me)).toMatchObject({ does: 'smudge', dark: true });
    me.role = 'survivor';
    run(2.1, { 0: { use: true } });
    expect(v.paint.filter((s, k) => s !== v.answer[k])).toHaveLength(1);
    expect(me.paint).toBeGreaterThan(40);
    run(4.5);
    run(2.1, { 0: { use: true } });
    expect(v.paint).toEqual(v.answer);
    run(46);
    expect(me.paint).toBe(0);
  });

  it('falls when somebody turns a drum, and whoever is inside breaks out through the boards', () => {
    const { world, l, v, me, put, run, press, heard, solve } = begin(3);
    solve();
    run(2);
    const friend = world.players[2];
    put(friend, 2.6, -1.7);
    put(me, DRUMS[0].x, DRUMS[0].z + 1, drumAt(l, 0));
    press(0, 'tapUse', 1);
    expect(v.open).toBe(false);
    expect(heard('gatefall')).toBe(1);
    put(friend, BOARDS.x - 1, BOARDS.z + 0.7, fromHouse(l, BOARDS.x, BOARDS.z));
    for (let i = 0; i < 4; i++) press(2, 'act', 0.5);
    expect(v.boards).toBe(0);
    put(friend, BOARDS.x - 1, BOARDS.z, fromHouse(l, BOARDS.x + 3, BOARDS.z));
    run(1, { 2: { mx: Math.sin(friend.aim), mz: Math.cos(friend.aim) } });
    expect(toHouse(l, friend).x).toBeGreaterThan(BOARDS.x);
  });

  it('gives way to blows only after people have tried, and never quicker than by thinking', () => {
    const { game, world, v, me, put, run, press, l } = begin(5);
    put(me, GATE.x, GATE.z + 0.9, gateAt(l));
    const blows = (seconds: number, ids = [0]) => { for (let t = 0; t < seconds; t += TICK) { for (const p of world.players) game.drive(p, { ...idleInput(p.aim), act: ids.includes(p.id) }); game.step(); } };
    blows(HELP - 2);
    expect([v.broken, v.bent, v.helps]).toEqual([false, 0, false]);
    put(me, DRUMS[1].x, DRUMS[1].z + 1, drumAt(l, 1));
    press(0, 'tapUse');
    run(HELP + 1);
    expect(v.helps).toBe(true);
    put(me, GATE.x - 0.5, GATE.z + 0.9);
    me.aim = me.yaw = l.turn + Math.PI;
    put(world.players[2], GATE.x + 0.5, GATE.z + 0.9);
    world.players[2].aim = l.turn + Math.PI;
    const from = world.time;
    while (!v.broken && world.time - from < 200) blows(1, [0, 2]);
    expect(world.time - from).toBeGreaterThan(FORCE / 1.3);
    expect(world.time - from).toBeLessThan(FORCE + 5);
    expect(game.events.some((e) => e.type === 'ping' && e.why === 'reveal')).toBe(true);
  });

  it('stands still under blows that get nowhere, and bends a little with every one that counts', () => {
    const { v, me, put, press, l } = begin(5);
    put(me, GATE.x, GATE.z + 0.9, gateAt(l));
    press(0, 'act', 0.5);
    expect([v.bent, inVain(v)]).toEqual([0, true]);
    v.helps = true;
    let was = 0;
    for (let i = 0; i < 6; i++) {
      press(0, 'act', 0.5);
      expect(v.bent).toBeGreaterThan(was);
      was = v.bent;
    }
    expect(was).toBeLessThan(1);
  });

  it('lets in whoever only ever hits it, and not before HELP and FORCE are over', () => {
    const { game, world, v, me, put, l } = begin(5);
    put(me, GATE.x, GATE.z + 0.9, gateAt(l));
    const from = world.time;
    while (!v.broken && world.time - from < 200) {
      for (const p of world.players) game.drive(p, { ...idleInput(p.aim), act: p === me });
      game.step();
    }
    expect(world.time - from).toBeGreaterThan(HELP + FORCE - 3);
    expect(world.time - from).toBeLessThan(HELP + FORCE + 12);
  });

  it('is no safe place from the killer: five blows and the gate is gone', () => {
    const { world, l, v, me, put, run } = begin(9);
    const killer = world.players[1];
    world.killerWait = 0;
    put(me, 3.1, -1.75);
    put(killer, GATE.x, GATE.z + 0.9, gateAt(l));
    const hp = me.hp;
    for (let i = 0; i < 4; i++) run(1.3, { 1: { act: true } });
    expect(v.broken).toBe(false);
    expect(me.hp).toBe(hp);
    run(2.6, { 1: { act: true } });
    expect(v.broken).toBe(true);
  });

  it('is left alone by the killer while nobody is behind it', () => {
    const { world, l, v, me, put, run } = begin(9);
    world.killerWait = 0;
    put(me, -3, 2);
    put(world.players[1], GATE.x, GATE.z + 0.9, gateAt(l));
    run(8, { 1: { act: true } });
    expect([v.broken, v.bent]).toEqual([false, 0]);
  });

  it('lets the killer walk in and out once it is open', () => {
    const { l, world, put, run, solve, v } = begin();
    solve();
    expect(v.open).toBe(true);
    run(1.5);
    const killer = world.players[1];
    world.killerWait = 0;
    put(world.players[0], -3, 2);
    const inside = fromHouse(l, GATE.x, GATE.z - 0.75);
    const outside = fromHouse(l, GATE.x, GATE.z + 1.5);
    const go = (to: { x: number; z: number }) => {
      const a = Math.atan2(to.x - killer.x, to.z - killer.z);
      run(1, { 1: { mx: Math.sin(a), mz: Math.cos(a) } });
    };
    put(killer, GATE.x, GATE.z + 1.5);
    go(inside);
    expect(inCage(l, killer)).toBe(true);
    go(outside);
    expect(inCage(l, killer)).toBe(false);
  });

  it('is the same after the match has changed hands', () => {
    const { game, v, solve } = begin(4);
    solve();
    const again = loadGame(JSON.parse(JSON.stringify(saveGame(game))));
    expect(again.world.vaults).toEqual([v]);
    again.step();
  });

  it('never starts with a drum that is right', () => {
    const { world } = begin(6);
    for (let map = 0; map < 40; map++) for (const v of firstVaults(world.items, map)) v.drums.forEach((d, k) => expect(d).not.toBe(v.answer[k]));
  });

  it('is there only on islands that ask for it, which are otherwise the same', () => {
    buildIsland(7, sizeFor(5));
    expect(LOCKS.length).toBe(0);
    const boat = { ...BOAT };
    expect(new Game(seats(5), 7).world.vaults).toBeUndefined();
    buildIsland(withLock(7), sizeFor(5));
    expect(LOCKS.length).toBe(1);
    expect({ ...BOAT }).toEqual(boat);
  });

  it('is somewhere else and says something else than last time', () => {
    vi.stubGlobal('location', { search: '?escape' });
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, s: string) => void kept.set(k, s) });
    let n = 0;
    vi.stubGlobal('crypto', { getRandomValues: (a: Uint32Array) => a.fill(Math.imul((n += 7919), 2654435761)) });
    const last = new Map<string, ReturnType<typeof planOf>>();
    let map = nextIsland();
    expect(lockOf(map)).toBe('wheels');
    const count = new Map<string, number>();
    let before: number | undefined;
    for (let k = 0; k < 500; k++) {
      const [kind, now] = [lockOf(map)!, planOf(map)];
      const same = last.get(kind);
      // Never the same puzzle in the same building, nor the same part, twice running. And each differs from the last of its own kind.
      if (before !== undefined) expect([lockOf(before), houseOf(before)]).not.toEqual([kind, houseOf(map)]);
      if (before !== undefined) expect(planOf(before).part).not.toBe(now.part);
      if (kind === 'wheels') expect(now.under).not.toBe(same?.under);
      // The plates have no answer.
      if (kind !== 'plates') expect(now.answer).not.toEqual(same?.answer);
      for (const s of [`${kind} ${houseOf(map)}`, `part ${now.part}`, ...(kind === 'wheels' ? [`${now.under}/${now.swap}`] : [])]) count.set(s, (count.get(s) ?? 0) + 1);
      last.set(kind, now);
      before = map;
      begun({ map, vaults: [now as unknown as Vault] });
      map = nextIsland();
    }
    // Six houses, three parts, six ways to hide it: all of them come, and none is rare.
    expect(count.size).toBe(15);
    for (const [what, n] of count) expect(n, what).toBeGreaterThan(what.includes('/') ? 5 : 30);
    vi.unstubAllGlobals();
  });

  it('is on the island when the night asks for it, with the riddle it asks for', () => {
    expect([nextIsland(), nextIsland(undefined, 'none')].map((m) => lockOf(m))).toEqual([undefined, undefined]);
    for (const kind of ['wheels', 'slides', 'slides', 'wheels'] as const) expect(lockOf(nextIsland(undefined, kind))).toBe(kind);
  });

  it('turns the drum that is looked at, from wherever', () => {
    const { l, v, me, put, press } = begin();
    // Too far off for the third: then nothing turns, and not the first one instead.
    put(me, -0.6, 0.4, drumAt(l, 2));
    const all = [...v.drums];
    press(0, 'tapUse');
    expect(v.drums).toEqual(all);
    for (const [x, z] of [[0.95, 0.2], [0.2, 0.1], [1.7, 0.1], [0.95, 0.5]]) DRUMS.forEach((_, k) => {
      put(me, x, z, drumAt(l, k));
      const before = [...v.drums];
      v.open = false;
      press(0, 'tapUse');
      expect(v.drums.flatMap((s, n) => (s === before[n] ? [] : [n]))).toEqual([k]);
    });
  });

  it('is left to people: computer friends help only somebody who is stuck, or when nobody comes', () => {
    const { game, world, v, me, put, run } = begin();
    const may = () => game.vaults.mayHelp(0);
    expect(may()).toBe(false);
    put(me, -1, 1);
    run(55);
    expect(may()).toBe(false);
    run(6);
    expect(may()).toBe(true);
    // Somebody gets on: they have it to themselves again.
    v.off[v.under] = world.time;
    run(1);
    expect(may()).toBe(false);
    // Late, and nobody near it.
    world.players.forEach((p, i) => put(p, 30 + i * 3, 30));
    world.time = 400;
    run(1);
    expect(may()).toBe(true);
    // Nobody at a keyboard but the killer.
    world.time = 100;
    expect(may()).toBe(false);
    world.players.forEach((p) => (p.bot = p.role !== 'killer'));
    expect(may()).toBe(true);
  });

  it('has computer friends wait out of the way while a person is at it, and lets the person at the part first', () => {
    const { game, world, l, v, me, put, solve } = begin(7, 4);
    world.players.forEach((p) => (p.bot = p !== me));
    const bots = new Bots(game, 5);
    const friends = world.players.filter((p) => p.bot && p.role !== 'killer');
    friends.forEach((p, i) => put(p, 1 + i, 1.2));
    const stay = { x: 0.95, z: 0.4 };
    const play = (seconds: number) => {
      for (let t = 0; t < seconds; t += TICK) {
        for (const p of world.players) game.drive(p, p.bot && p.role !== 'killer' ? bots.think(p) : idleInput(p.aim));
        game.step();
      }
    };
    put(me, stay.x, stay.z, drumAt(l, 1));
    const before = [...v.drums];
    play(12);
    put(me, stay.x, stay.z, drumAt(l, 1));
    play(20);
    expect(v.drums).toEqual(before);
    expect(v.off.some(Boolean)).toBe(false);
    for (const p of friends) {
      const q = toHouse(l, p);
      // Neither before the drums nor in the gateway.
      expect(Math.abs(q.x) < 4.5 && q.x > -0.5 && q.z > -0.9 && q.z < 1.6 && q.x < 3.4, `${q.x}, ${q.z}`).toBe(false);
    }
    solve();
    put(me, 2, 1.5);
    play(8);
    expect(world.items[v.item].holder).toBe(-1);
  });

  it('is opened by computer players who look first', () => {
    for (const seed of [2, 8, 21]) {
      const game = new Game(Array.from({ length: 5 }, (_, i) => ({ name: `P${i}`, bot: true, look: i })), seed, withLock(seed));
      game.killer!.status = 'ghost';
      const bots = new Bots(game, seed);
      const { world } = game;
      let [first, open] = [0, 0];
      while (world.phase !== 'over' && world.time < 900 && !open) {
        for (const p of world.players) game.drive(p, bots.think(p));
        game.step();
        for (const e of game.events.splice(0)) if (e.type === 'ping') bots.hear(e);
        const v = world.vaults![0];
        if (!first && v.off.some(Boolean)) first = world.time;
        if (v.open) open = world.time;
      }
      console.log(seed, 'first touch', first.toFixed(0), 'open', open.toFixed(0), 'part', world.items[world.vaults![0].item].holder === IN_BOAT, dist(world.players[0], LOCKS[0]).toFixed(0), world.vaults![0].broken);
      expect(open).toBeGreaterThan(first);
      expect(open - first).toBeLessThan(150);
    }
  });
});
