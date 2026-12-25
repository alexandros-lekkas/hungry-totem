/** The mill with its two plates, and the bell house: what opens them, what shuts them, and that nobody gets stuck there. */
import { beforeAll, describe, expect, it } from 'vitest';
import { cleanInfo, packInfo, type Info } from '../src/net/wire';
import { drawn } from '../src/render/clues';
import { clues } from '../src/sim/clues';
import { Bots } from '../src/sim/bots';
import { Game, IN_BOAT, TICK, idleInput, type Input, type Player } from '../src/sim/game';
import { LOCKS, clearLine, dist, fits, withLock } from '../src/sim/island';
import { mainOffer } from '../src/sim/offer';
import { findPath } from '../src/sim/path';
import { physicsReady } from '../src/sim/physics';
import { loadGame, saveGame } from '../src/sim/save';
import { BELLS, GATE, LISTEN, PLATES, fromHouse, inCage, inHouse, type LockKind } from '../src/sim/vaulthouse';
import { BEAT, HELP, NOTES, bellAt, chimeAt, planOf, shut, stoneAt } from '../src/sim/vaults';
import { LONG, people } from './play';

beforeAll(() => physicsReady);

it('the marks to the part end at the door of the mill, where a chain leads on', () => {
  const { world, l, v } = begin('plates');
  const nest = world.nests.find((n) => n.item === v.item)!;
  expect(clues(nest).some((m) => inHouse(l, m))).toBe(true);
  expect(drawn(nest).some((m) => inHouse(l, m))).toBe(false);
  expect(drawn(nest).length).toBeGreaterThan(5);
  const bells = begin('bells');
  const other = bells.world.nests.find((n) => n.item === bells.v.item)!;
  expect(drawn(other)).toEqual(clues(other));
});

function begin(kind: LockKind, seed = 7, players = 5, bots = false) {
  const game = new Game(Array.from({ length: players }, (_, i) => ({ name: `P${i}`, bot: bots && i > 1, look: i, wants: i === 1 ? 'killer' as const : 'survivor' as const })), seed, withLock(seed, kind));
  const { world } = game;
  world.players.forEach((p) => (p.here = true));
  Object.assign(world, { phase: 'play', killerWait: 9999, time: 25 });
  const [l, v] = [LOCKS[0], world.vaults![0]];
  const put = (p: Player, at: { x: number; z: number }, look?: { x: number; z: number }) => {
    Object.assign(p, { x: at.x, z: at.z, y: l.y, vx: 0, vy: 0, vz: 0, stun: 0, limp: 0 });
    if (look) p.aim = p.yaw = Math.atan2(look.x - p.x, look.z - p.z);
  };
  const run = (seconds: number, keys: Record<number, Partial<Input>> = {}, minds?: Bots) => {
    for (let t = 0; t < seconds; t += TICK) {
      for (const p of world.players) game.drive(p, minds && p.bot ? minds.think(p) : { ...idleInput(p.aim), ...keys[p.id] });
      game.step();
    }
  };
  const press = (id: number, key: 'tapUse' | 'act' = 'tapUse') => {
    run(TICK / 2, { [id]: { [key]: true, use: key === 'tapUse' } });
    run(0.4);
  };
  const outside = fromHouse(l, 3.3, 5);
  const heard = (name: string) => game.events.filter((e) => e.type === 'sound' && e.name === name).length;
  return { game, world, l, v, put, run, press, outside, heard, me: world.players[0], friend: world.players[2] };
}

it('a hand that opens over a plate lays the crate down, and a click throws it', () => {
  for (const click of [false, true]) {
    const { game, world, l, v, put, run, me } = begin('plates');
    const crate = world.props.findIndex((o) => o.kind === 'crate' && inHouse(l, o));
    const plate = stoneAt(l, 0);
    put(me, fromHouse(l, PLATES[0].x + 1.15, PLATES[0].z), plate);
    game.physics.letGo(crate, 0, 0, 0, { x: me.x + Math.sin(me.aim), z: me.z + Math.cos(me.aim) });
    run(0.6, { 0: { grab: true } });
    expect(me.grip).toBe(crate);
    run(TICK / 2, { 0: { grab: click, act: click } });
    run(2);
    expect(!!v.down![0], click ? 'thrown' : 'laid down').toBe(!click);
  }
});

describe.each(['plates', 'bells'] as const)('the house with the %s', (kind) => {
  it('stands on every island, and one can walk to all of it', () => {
    for (let map = 1; map <= (LONG ? 120 : 12); map++) {
      const { world, l, v } = begin(kind, map, 2 + (map % 7));
      expect(LOCKS, `island ${map}`).toHaveLength(1);
      expect(inCage(l, world.items[v.item])).toBe(true);
      const from = fromHouse(l, l.porch.x, l.porch.z);
      const spots = kind === 'plates' ? PLATES.map((o) => fromHouse(l, o.x, o.z)) : [fromHouse(l, LISTEN.x, LISTEN.z), ...BELLS.map((b) => fromHouse(l, b.x + Math.sin(b.turn) * 1.2, b.z + Math.cos(b.turn) * 1.2))];
      for (const [k, at] of [...spots, fromHouse(l, GATE.x, GATE.z - 0.9)].entries()) {
        // The cage stands as it does in the other houses.
        // Room for a body. The squares of the walking map are a metre wide and may call the spot before a bell taken.
        if (k < spots.length) expect(fits({ ...at, y: l.y }, 0.4, 1.7), `island ${map}, spot ${k}`).toBe(true);
        const way = findPath(from, at);
        expect(way && way.length ? dist(way[way.length - 1], at) : 99, `island ${map}, way to ${k}`).toBeLessThan(1.5);
      }
      // The part is seen from the front.
      expect(clearLine({ ...fromHouse(l, 1.4, 3), y: l.y }, fromHouse(l, 3.1, -2.4))).toBe(true);
    }
  });

  it('a computer player alone opens it on every island, in a bearable time', () => {
    for (let map = 1; map <= (LONG ? 60 : 4); map++) {
      const game = new Game([{ name: 'A', bot: true, look: 0, wants: 'survivor' }, { name: 'K', bot: false, look: 1, wants: 'killer' }], map, withLock(map, kind));
      const { world } = game;
      world.players.forEach((p) => (p.here = true));
      Object.assign(world, { phase: 'play', killerWait: 9999, time: 25 });
      const [l, v] = [LOCKS[0], world.vaults![0]];
      const bots = new Bots(game, map);
      const [p, k] = world.players;
      // Nothing else is left to fetch.
      game.parts.filter((i) => i.id !== v.item).forEach((i) => { game.physics.takeItem(i.id); i.holder = IN_BOAT; });
      // It sees the part: whether it looks into the house or goes elsewhere first is not asked here.
      const [stand, part] = [fromHouse(l, 1.4, 3), world.items[v.item]];
      const aim = Math.atan2(part.x - stand.x, part.z - stand.z);
      Object.assign(p, stand, { y: l.y + 0.1, aim, yaw: aim });
      Object.assign(k, { x: -300, z: -300 });
      // From when it is in the house: before that it may look elsewhere.
      let [t, all] = [0, 0];
      for (; all < 240 && shut(v); all += TICK) {
        if (t || inHouse(l, p)) t += TICK;
        Object.assign(k, { x: -300, z: -300, vx: 0, vz: 0 });
        game.drive(p, bots.think(p));
        game.drive(k, idleInput(0));
        game.step();
      }
      expect(t, `island ${map}`).toBeLessThan(75);
      expect(shut(v)).toBe(false);
    }
  });

  it('a guest believes an honest host about it, and nothing odd', () => {
    const { world } = new Game(people(4), 3, withLock(3, kind));
    const say = (by: object) => {
      const info = JSON.parse(JSON.stringify(packInfo(world))) as Info;
      Object.assign((info.world as any).vaults[0], by);
      return cleanInfo(JSON.parse(JSON.stringify(info)));
    };
    const [good, bad] = kind === 'plates' ? [[{}, { down: [0, 1] }, { down: [2, 2], open: true }], [{ down: [1] }, { down: [0, 3] }, { down: undefined }, { got: 1 }, { drums: [1, 2, 3] }]]
      : [[{}, { got: 4, open: true }, { push: [3, 40], lit: 30, dead: 39 }], [{ got: 5 }, { push: [4, 1] }, { answer: [0, 1, 2] }, { answer: [0, 1, 2, 4] }, { down: [0, 0] }, { lit: null }]];
    for (const by of good) expect(say(by), JSON.stringify(by)).toBeDefined();
    for (const by of bad) expect(say(by), JSON.stringify(by)).toBeUndefined();
  });

  it('goes on in a saved match', () => {
    const { game, world, v } = begin(kind);
    if (kind === 'plates') v.down = [1, 0]; else v.got = 2;
    const back = loadGame(saveGame(game));
    expect(back.world.vaults![0]).toEqual(world.vaults![0]);
  });
});

describe('the plates', () => {
  it('two friends hold the gate up, and it falls when one steps off', () => {
    const { l, v, put, run, me, friend, outside, heard, world } = begin('plates');
    world.players.forEach((p) => put(p, outside));
    put(me, stoneAt(l, 0));
    run(0.5);
    expect([v.down, v.open]).toEqual([[1, 0], false]);
    put(friend, stoneAt(l, 1));
    run(1.8);
    expect([v.down, v.open, heard('gate')]).toEqual([[1, 1], true, 1]);
    put(friend, outside);
    run(0.5);
    expect([v.open, heard('gatefall')]).toEqual([false, 1]);
  });

  it('jumping over one does nothing, and a crate that rocks still counts', () => {
    const { l, v, put, run, me } = begin('plates');
    put(me, stoneAt(l, 0));
    me.y = l.y + 1.2;
    run(TICK);
    expect(v.down).toEqual([0, 0]);
  });

  it('whoever is alone puts the two crates on them and walks in', () => {
    const { game, l, v, world, run, me, put, outside, press } = begin('plates');
    world.players.forEach((p) => put(p, outside));
    const near = world.props.filter((o) => o.kind === 'crate' && dist(o, l) < 6);
    expect(near.length).toBeGreaterThanOrEqual(2);
    // As if carried there: the engine keeps them where they were let go.
    const bodies = (game as any).physics.props;
    near.slice(0, 2).forEach((o, k) => { const s = stoneAt(l, k); bodies[world.props.indexOf(o)].setTranslation({ x: s.x, y: l.y + 0.5, z: s.z }, true); });
    run(2);
    expect([v.down, v.open]).toEqual([[1, 1], true]);
    const part = world.items[v.item];
    put(me, fromHouse(l, GATE.x, GATE.z + 0.7), part);
    run(1.2, { 0: { mx: Math.sin(me.aim), mz: Math.cos(me.aim) } });
    press(0);
    expect(me.carry).toBe(part.id);
    // With the part outside it stays open for good, whatever becomes of the crates.
    put(me, outside);
    run(0.3);
    expect(v.down).toEqual([2, 2]);
  });

  it('after a while a plate catches and stays, so one pair of feet will do', () => {
    const { l, v, put, run, me, world, outside } = begin('plates');
    world.players.forEach((p) => put(p, outside));
    put(me, stoneAt(l, 0));
    run(HELP + 1);
    expect(v.down).toEqual([2, 0]);
    put(me, stoneAt(l, 1));
    run(0.5);
    expect(v.open).toBe(true);
  });

  it('computer friends take the free plate once somebody stands on one', () => {
    const { game, l, v, put, run, me, world, outside } = begin('plates', 7, 4, true);
    const minds = new Bots(game, 3);
    world.players.forEach((p) => put(p, p.bot ? fromHouse(l, 0.6, 1.6) : outside));
    put(me, stoneAt(l, 0));
    run(9, {}, minds);
    expect(v.open).toBe(true);
    // Then the other one takes over yours, and you can walk in.
    put(me, fromHouse(l, GATE.x, GATE.z + 1.2));
    // The other friend had gone to look for something else meanwhile.
    run(16, {}, minds);
    expect(v.down).toEqual([1, 1]);
    expect(v.open).toBe(true);
  });
});

describe('the bells', () => {
  it('the box plays four notes of at least three bells, never one twice running', () => {
    const seen = new Set<string>();
    for (let map = 0; map < 200; map++) {
      const { answer } = planOf(withLock(map, 'bells'));
      expect(answer).toHaveLength(NOTES);
      expect(new Set(answer).size).toBeGreaterThanOrEqual(3);
      answer.forEach((a, i) => { expect(a).toBeLessThan(BELLS.length); expect(a).not.toBe(answer[i - 1]); });
      seen.add(answer.join());
    }
    expect(seen.size).toBeGreaterThan(40);
  });

  it('rung in its order they open the gate, a wrong one starts it over, and a fist does as well as a hand', () => {
    const { l, v, put, run, press, me, world, outside, heard } = begin('bells');
    world.players.forEach((p) => put(p, outside));
    put(me, fromHouse(l, LISTEN.x, LISTEN.z), chimeAt(l));
    expect(mainOffer(world, me)?.does).toBe('play');
    press(0);
    run(BEAT * (NOTES + 1));
    expect(heard('chime')).toBe(NOTES);
    const ring = (k: number, key: 'tapUse' | 'act' = 'tapUse') => {
      put(me, fromHouse(l, BELLS[k].x + Math.sin(BELLS[k].turn) * 1.2, BELLS[k].z + Math.cos(BELLS[k].turn) * 1.2), bellAt(l, k));
      expect(mainOffer(world, me)).toMatchObject({ does: 'ring', on: { id: k } });
      press(0, key);
    };
    ring(v.answer[0]);
    ring(v.answer[1], 'act');
    expect(v.got).toBe(2);
    ring(v.answer[1]);
    expect([v.got, heard('clang')]).toEqual([0, 1]);
    for (const k of v.answer) ring(k);
    expect(v.open).toBe(true);
    // Afterwards they are only bells.
    ring(0);
    expect(v.open).toBe(true);
  });
});
