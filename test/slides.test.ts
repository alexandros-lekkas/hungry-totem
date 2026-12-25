import { beforeAll, describe, expect, it } from 'vitest';
import { Bots } from '../src/sim/bots';
import { Game, IN_BOAT, TICK, idleInput, type Input, type Player } from '../src/sim/game';
import { LOCKS, buildIsland, dist, gapTo, isBlocked, lockOf, sizeFor, solidsAt, withLock, NUMBERS } from '../src/sim/island';
import { mainOffer } from '../src/sim/offer';
import { findPath } from '../src/sim/path';
import { physicsReady } from '../src/sim/physics';
import { loadGame, saveGame } from '../src/sim/save';
import { BOARD, DIVIDE, GATE, PICTURE, PLACES_ON_MAP, PROJECTOR, fromHouse, inCage, plateX, toHouse } from '../src/sim/vaulthouse';
import { DEAD, WIND_UP, WOUND, planOf, plateAt, projectorAt } from '../src/sim/vaults';
import { isIsland } from '../src/net/wire';
import { LONG } from './play';

beforeAll(() => physicsReady);

/** Room for a body. The squares of the walking map are a metre wide and may call the spot beside a table taken. */
const room = ({ x, z }: { x: number; z: number }, y: number) => !solidsAt(x, z).some((o) => o.y0 < y + 1.6 && o.y1 > y + 0.3 && gapTo(o, x, z) < 0.3);

/** In small steps, so that no wall is stepped over. */
const seen = (a: { x: number; z: number; y: number }, b: { x: number; z: number }): boolean => {
  const n = Math.ceil(dist(a, b) / 0.05);
  for (let i = 0; i <= n; i++) {
    const [x, z] = [a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n];
    if (solidsAt(x, z).some((o) => !o.thin && o.y0 < a.y + 1.5 && o.y1 > a.y + 1.5 && gapTo(o, x, z) < 0)) return false;
  }
  return true;
};

function begin(seed = 7) {
  const game = new Game(Array.from({ length: 5 }, (_, i) => ({ name: `P${i}`, bot: false, look: i, wants: i === 1 ? 'killer' as const : 'survivor' as const })), seed, withLock(seed, 'slides'));
  const { world } = game;
  Object.assign(world, { phase: 'play', killerWait: 9999, time: 25 });
  world.players.forEach((p) => (p.here = true));
  const [l, v] = [LOCKS[0], world.vaults![0]];
  const put = (p: Player, x: number, z: number, look: { x: number; z: number }) => {
    Object.assign(p, fromHouse(l, x, z), { y: l.y, vx: 0, vy: 0, vz: 0, stun: 0, limp: 0 });
    p.aim = p.yaw = Math.atan2(look.x - p.x, look.z - p.z);
  };
  const run = (seconds: number, keys: Record<number, Partial<Input>> = {}) => {
    for (let t = 0; t < seconds; t += TICK) {
      for (const p of world.players) game.drive(p, { ...idleInput(p.aim), ...keys[p.id] });
      game.step();
    }
  };
  const push = (id: number, k: number) => {
    const p = world.players[id];
    put(p, plateX(k), BOARD.z + 1, plateAt(l, k));
    for (const q of world.players) game.drive(q, { ...idleInput(q.aim), ...(q === p ? { tapUse: true, use: true } : {}) });
    game.step();
    run(0.4);
  };
  const crank = () => {
    put(world.players[4], PROJECTOR.x + 1.3, PROJECTOR.z, projectorAt(l));
    run(0.6, { 4: { use: true } });
  };
  const wrong = () => [0, 1, 2, 3, 4, 5].find((k) => !v.answer.slice(0, v.got! + 1).includes(k))!;
  return { game, world, l, v, put, run, push, wrong, crank };
}

describe('the post office', () => {
  it('has no way through the wall between the rooms, for nobody and however it is turned, and a way round', () => {
    for (let map = 1; map <= (LONG ? 60 : 8); map++) {
      buildIsland(withLock(map, 'slides'), sizeFor(5));
      const [l] = LOCKS;
      const [cx, cz] = [Math.round(l.x), Math.round(l.z)];
      for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) for (const [di, dj] of [[1, 0], [0, 1]]) {
        if (isBlocked(cx + i, cz + j) || isBlocked(cx + i + di, cz + j + dj)) continue;
        const [p, q] = [toHouse(l, { x: cx + i, z: cz + j }), toHouse(l, { x: cx + i + di, z: cz + j + dj })];
        const at = (p.x - DIVIDE.x) * (q.x - DIVIDE.x) < 0 ? p.z + ((q.z - p.z) * (DIVIDE.x - p.x)) / (q.x - p.x) : 99;
        expect(Math.abs(at), `island ${map}`).toBeGreaterThan(3.4);
      }
      // From the crank to the plates and back is a run, but a short one.
      const way = [fromHouse(l, PROJECTOR.x + 1.3, PROJECTOR.z), ...findPath(fromHouse(l, PROJECTOR.x + 1.3, PROJECTOR.z), fromHouse(l, BOARD.x, BOARD.z + 1.1))];
      const far = way.slice(1).reduce((sum, p, n) => sum + dist(p, way[n]), 0);
      expect(far, `island ${map}`).toBeGreaterThan(12);
      expect(far, `island ${map}`).toBeLessThan(45);
    }
  });

  it('has two rooms, and the picture is not seen from the map', () => {
    for (let map = 1; map <= (LONG ? 12 : 3); map++) {
      buildIsland(withLock(map, 'slides'), sizeFor(map % 2 ? 5 : 8));
      const [l] = LOCKS;
      expect(l.kind).toBe('slides');
      for (const [x, z] of [[1.2, 2], [-2, -2.2], [BOARD.x, BOARD.z + 1.1], [PROJECTOR.x + 1.3, PROJECTOR.z], [GATE.x, GATE.z - 0.9]]) expect(room(fromHouse(l, x, z), l.y), `island ${map} at ${x} ${z}`).toBe(true);
      const picture = { ...fromHouse(l, PICTURE.x + 0.1, PICTURE.z), y: l.y };
      for (let k = 0; k < PLACES_ON_MAP; k++) expect(seen({ ...fromHouse(l, plateX(k), BOARD.z + 1), y: l.y }, picture)).toBe(false);
      expect(seen({ ...fromHouse(l, PROJECTOR.x + 1.3, PROJECTOR.z + 0.6), y: l.y }, picture)).toBe(true);
    }
  });

  it('burns while somebody cranks and a while longer, and opens after three places', () => {
    const { world, l, v, put, run, push } = begin();
    put(world.players[0], PROJECTOR.x + 1.3, PROJECTOR.z, projectorAt(l));
    expect(mainOffer(world, world.players[0])?.text).toBe('Hold to crank');
    run(2, { 0: { use: true } });
    expect(v.lit).toBeGreaterThan(world.time);
    run(WOUND);
    expect(v.lit).toBeLessThan(world.time);
    run(1, { 0: { use: true } });
    for (const k of v.answer) push(2, k);
    expect(v.open).toBe(true);
    run(1.5);
    put(world.players[2], GATE.x, GATE.z - 0.5, world.items[v.item]);
    expect(inCage(l, world.players[2])).toBe(true);
  });

  it('has nothing to push in the dark, and a wrong place sinks the plates for a moment and keeps what was right', () => {
    const { game, world, l, v, put, run, push, wrong, crank } = begin();
    push(0, v.answer[0]);
    expect(v.got).toBe(0);
    crank();
    push(0, v.answer[0]);
    expect(v.got).toBe(1);
    push(0, wrong());
    expect(game.events.some((e) => e.type === 'sound' && e.name === 'clang')).toBe(true);
    expect(v.lit).toBeGreaterThan(world.time);
    put(world.players[0], BOARD.x, BOARD.z + 1.1, plateAt(l, 2));
    expect(mainOffer(world, world.players[0])?.on.kind).not.toBe('vault');
    push(0, v.answer[1]);
    expect(v.got).toBe(1);
    run(DEAD);
    crank();
    push(0, v.answer[1]);
    expect(v.got).toBe(2);
  });

  it('is an island a guest accepts, for both riddles, and nothing beyond the last one', () => {
    for (const kind of ['wheels', 'slides'] as const) expect(isIsland(withLock(2 ** 32 - 1, kind), sizeFor(5))).toBe(true);
    expect(isIsland(NUMBERS, sizeFor(5))).toBe(false);
  });

  it('takes a right place once: the second friend who pushes it does no harm', () => {
    const { v, push, crank } = begin();
    crank();
    for (const [n, k] of v.answer.entries()) {
      push(0, k);
      push(2, k);
      expect([v.got, v.dead]).toEqual([n + 1, 0]);
    }
    expect(v.open).toBe(true);
  });

  it('burns as long as it was wound, and a right place winds nothing', () => {
    const { world, l, v, put, run, push } = begin();
    const wind = (seconds: number) => {
      put(world.players[4], PROJECTOR.x + 1.3, PROJECTOR.z, projectorAt(l));
      run(seconds, { 4: { use: true } });
      return v.lit! - world.time;
    };
    // The glimmer for whoever comes in is over.
    wind(0);
    run(6);
    const short = wind(0.6);
    expect(short).toBeGreaterThan(1.5);
    expect(short).toBeLessThan(7);
    // Letting go and pressing again is no quicker.
    run(0.2);
    expect(wind(0.6)).toBeLessThan(short + 2 * WIND_UP);
    expect(wind(8)).toBeGreaterThan(WOUND - 1.1);
    expect(v.lit! - world.time).toBeLessThanOrEqual(WOUND);
    push(0, v.answer[0]);
    const left = v.lit! - world.time;
    expect(left).toBeLessThan(WOUND - 0.3);
    run(left + 0.2);
    push(0, v.answer[1]);
    expect(v.got).toBe(1);
  });

  it('never goes out for two, however slowly one of them pushes', () => {
    const { world, l, v, put, run } = begin();
    const [a, b] = [world.players[0], world.players[4]];
    put(b, PROJECTOR.x + 1.3, PROJECTOR.z, projectorAt(l));
    run(1, { 4: { use: true } });
    for (const k of v.answer) {
      put(a, plateX(k), BOARD.z + 1, plateAt(l, k));
      for (let t = 0; t < 6; t += 0.5) {
        run(0.5, { 4: { use: true } });
        expect(v.lit).toBeGreaterThan(world.time);
      }
      run(TICK, { 0: { tapUse: true, use: true }, 4: { use: true } });
    }
    expect(v.open).toBe(true);
  });

  it('comes down again when somebody pushes another one after it is open, and asks for the last place only', () => {
    const { v, run, push, wrong, crank } = begin();
    crank();
    for (const k of v.answer) push(0, k);
    run(2);
    push(3, v.answer[0]);
    expect(v.open).toBe(true);
    v.got = 2;
    const other = wrong() === v.answer[0] || wrong() === v.answer[1] ? [0, 1, 2, 3, 4, 5].find((k) => !v.answer.includes(k))! : wrong();
    v.got = 3;
    push(3, other);
    expect([v.open, v.got]).toEqual([false, 2]);
    push(0, v.answer[2]);
    expect(v.open).toBe(true);
  });

  it('offers the plate that is looked at', () => {
    const { l, world, put, crank } = begin();
    crank();
    for (let k = 0; k < PLACES_ON_MAP; k++) for (const x of [plateX(k), BOARD.x]) {
      put(world.players[0], x, BOARD.z + 1.15, plateAt(l, k));
      expect(mainOffer(world, world.players[0])?.on.id).toBe(k);
    }
  });

  it('asks for three different places, in another order on another island', () => {
    const all = new Set<string>();
    for (let map = 0; map < 60; map++) {
      const { answer } = planOf(withLock(map, 'slides'));
      expect(new Set(answer).size).toBe(3);
      all.add(answer.join());
    }
    expect(all.size).toBeGreaterThan(35);
    expect(lockOf(withLock(withLock(5), 'slides'))).toBe('slides');
  });

  it('goes on after the match has changed hands', () => {
    const { game, v, push, crank } = begin();
    crank();
    push(0, v.answer[0]);
    const again = loadGame(JSON.parse(JSON.stringify(saveGame(game))));
    expect(again.world.vaults).toEqual([v]);
    again.step();
  });

  it('is opened by computer players when nobody else is there', () => {
    let open = 0;
    const seeds = LONG ? [3, 7, 12] : [7];
    for (const seed of seeds) {
      const game = new Game(Array.from({ length: 5 }, (_, i) => ({ name: `P${i}`, bot: true, look: i })), seed, withLock(seed, 'slides'));
      const bots = new Bots(game, seed);
      while (game.world.phase !== 'over' && game.world.time < 900 && !game.world.vaults![0].open) {
        for (const p of game.world.players) game.drive(p, bots.think(p));
        game.step();
      }
      const can = game.world.items[game.world.vaults![0].item];
      if (game.world.vaults![0].open || can.holder === IN_BOAT) open++;
    }
    expect(open).toBeGreaterThan(seeds.length / 2);
  });
});
