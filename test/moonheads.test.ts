/** The moon hall: the light goes from head to head and has to reach the eye beside the gate. */
import { beforeAll, describe, expect, it } from 'vitest';
import { cleanInfo, packInfo, type Info } from '../src/net/wire';
import { Bots } from '../src/sim/bots';
import { Game, IN_BOAT, TICK, idleInput, type Player } from '../src/sim/game';
import { LOCKS, clearLine, dist, fits, withLock } from '../src/sim/island';
import { mainOffer } from '../src/sim/offer';
import { findPath } from '../src/sim/path';
import { physicsReady } from '../src/sim/physics';
import { loadGame, saveGame } from '../src/sim/save';
import { EYE, GATE, HEADS, fromHouse, inCage, inHouse } from '../src/sim/vaulthouse';
import { HELP, TO_EYE, headAt, light, lookPoint, looks, planOf, seesMoon, shut, stray } from '../src/sim/vaults';
import { LONG, people } from './play';

beforeAll(() => physicsReady);
const PAIRS = HEADS.flatMap((_, a) => HEADS.map((_, b) => [a, b])).filter(([a, b]) => a !== b);
const ALL = Array.from({ length: 256 }, (_, c) => [c & 3, (c >> 2) & 3, (c >> 4) & 3, (c >> 6) & 3]);
/** Where somebody stands to turn one: towards the middle of the room. */
const before = (k: number) => {
  const [dx, dz] = [-0.9 - HEADS[k].x, 0.75 - HEADS[k].z];
  const far = Math.hypot(dx, dz);
  return { x: HEADS[k].x + (dx / far) * 1.15, z: HEADS[k].z + (dz / far) * 1.15 };
};

function begin(seed = 7, players = 5) {
  const game = new Game(people(players), seed, withLock(seed, 'heads'));
  const { world } = game;
  world.players.forEach((p) => (p.here = true));
  Object.assign(world, { phase: 'play', killerWait: 9999, time: 25 });
  const [l, v] = [LOCKS[0], world.vaults![0]];
  const me = world.players.find((p) => p.role === 'survivor')!;
  const put = (p: Player, at: { x: number; z: number }, look?: { x: number; z: number }) => {
    Object.assign(p, { x: at.x, z: at.z, y: l.y, vx: 0, vy: 0, vz: 0, stun: 0, limp: 0 });
    if (look) p.aim = p.yaw = Math.atan2(look.x - p.x, look.z - p.z);
  };
  world.players.forEach((p) => put(p, { x: -300, z: -300 + p.id * 3 }));
  const run = (seconds: number, press?: object) => {
    for (let t = 0; t < seconds; t += TICK) {
      for (const p of world.players) game.drive(p, { ...idleInput(p.aim), ...(p === me && press) });
      game.step();
    }
  };
  const turn = (k: number) => {
    put(me, fromHouse(l.works, before(k).x, before(k).z), headAt(l, k));
    run(TICK / 2, { tapUse: true, use: true });
    run(0.45);
  };
  return { game, world, l, v, me, put, run, turn };
}

describe('the light', () => {
  it('can reach the eye whatever the heads show, only from the last one, and by three heads at least', () => {
    for (const answer of PAIRS) {
      for (const drums of ALL) if (seesMoon({ answer, drums })) {
        const way = light({ answer, drums });
        expect(way.length).toBeGreaterThanOrEqual(4);
        expect(way[way.length - 2]).toBe(answer[1]);
      }
      HEADS.forEach((_, k) => expect(new Set(looks(answer, k)).size).toBe(4));
      expect(looks(answer, answer[0])).not.toContain(answer[1]);
      expect(ALL.some((drums) => seesMoon({ answer, drums }))).toBe(true);
    }
  });

  it('never goes through a head or the bars on its way', () => {
    for (const answer of PAIRS) HEADS.forEach((h, k) => looks(answer, k).forEach((to) => {
      const at = lookPoint(to);
      const long = Math.hypot(at.x - h.x, at.z - h.z);
      [...HEADS, EYE].forEach((o, n) => {
        if (n === k || n === to) return;
        const along = ((o.x - h.x) * (at.x - h.x) + (o.z - h.z) * (at.z - h.z)) / long;
        const off = Math.abs((o.x - h.x) * (at.z - h.z) - (o.z - h.z) * (at.x - h.x)) / long;
        if (along > 0 && along < long) expect(off, `${k} to ${to} past ${n}`).toBeGreaterThan(0.42);
      });
      for (let t = 0; t < 1; t += 0.02) expect(h.x + (at.x - h.x) * t > 1.8 && h.z + (at.z - h.z) * t < -0.8).toBe(false);
    }));
  });

  it('whoever always turns the head that keeps it to itself gets there', () => {
    for (const answer of PAIRS) for (const drums of ALL) {
      const v = { answer, drums: [...drums] };
      let n = 0;
      for (; !seesMoon(v) && n < 40; n++) { const k = stray(v)!.head; v.drums[k] = (v.drums[k] + 1) % 4; }
      expect(n).toBeLessThan(13);
    }
  });

  it('starts on a wall, and differs from island to island', () => {
    const seen = new Set<string>();
    for (let map = 0; map < 200; map++) {
      const { answer, drums } = planOf(withLock(map, 'heads'));
      expect(light({ answer, drums })).toHaveLength(2);
      expect(light({ answer, drums })[1]).toBeGreaterThan(TO_EYE);
      seen.add(`${answer} ${drums}`);
    }
    expect(seen.size).toBeGreaterThan(120);
  });
});

describe('the house', () => {
  it('stands on every island, and one can walk to all of it', () => {
    for (let map = 1; map <= (LONG ? 120 : 10); map++) {
      const { world, l, v } = begin(map, 2 + (map % 7));
      expect(LOCKS, `island ${map}`).toHaveLength(1);
      expect(inCage(l, world.items[v.item])).toBe(true);
      const from = fromHouse(l, l.porch.x, l.porch.z);
      for (const [k, o] of [...HEADS.map((_, n) => before(n)), { x: GATE.x, z: GATE.z + 0.9 }].entries()) {
        const at = fromHouse(l, o.x, o.z);
        expect(fits({ ...at, y: l.y + 0.05 }, 0.36, 1.8), `island ${map}, spot ${k}`).toBe(true);
        const way = findPath(from, at);
        expect(way && way.length ? dist(way[way.length - 1], at) : 99, `island ${map}, way to ${k}`).toBeLessThan(1);
      }
      expect(clearLine({ ...fromHouse(l, 1.4, 3), y: l.y }, fromHouse(l, 3.1, -2.4))).toBe(true);
    }
  });

  it('E turns the head before you, and the light in the eye opens the gate', () => {
    const { world, l, v, me, put, run, turn, game } = begin();
    HEADS.forEach((_, k) => {
      put(me, fromHouse(l.works, before(k).x, before(k).z), headAt(l, k));
      expect(mainOffer(world, me)).toMatchObject({ does: 'turn', on: { id: k } });
    });
    for (let n = 0; n < 14 && !v.open; n++) {
      const k = stray(v)!.head;
      const was = v.drums[k];
      turn(k);
      expect(v.drums[k]).toBe((was + 1) % 4);
    }
    expect([v.open, seesMoon(v)]).toEqual([true, true]);
    run(1);
    expect(game.events.filter((e) => e.type === 'sound' && e.name === 'gate')).toHaveLength(1);
    // Once it is up the heads stay as they are.
    put(me, fromHouse(l.works, before(0).x, before(0).z), headAt(l, 0));
    expect(mainOffer(world, me)?.does).not.toBe('turn');
  });

  it('after long trying each head finds the right one by itself', () => {
    const { v, turn, run } = begin();
    turn(v.answer[0]);
    run(HELP + 1);
    expect(v.helps).toBe(true);
    let n = 0;
    for (; n < 6 && !v.open; n++) turn(stray(v)!.head);
    expect(v.open).toBe(true);
    expect(n).toBeLessThanOrEqual(3);
  });

  it('a computer player alone opens it, in a bearable time', () => {
    for (let map = 1; map <= (LONG ? 60 : 4); map++) {
      const game = new Game([{ name: 'A', bot: true, look: 0, wants: 'survivor' }, { name: 'K', bot: false, look: 1, wants: 'killer' }], map, withLock(map, 'heads'));
      const { world } = game;
      world.players.forEach((p) => (p.here = true));
      Object.assign(world, { phase: 'play', killerWait: 9999, time: 25 });
      const [l, v] = [LOCKS[0], world.vaults![0]];
      const bots = new Bots(game, map);
      const [p, k] = world.players;
      game.parts.filter((i) => i.id !== v.item).forEach((i) => { game.physics.takeItem(i.id); i.holder = IN_BOAT; });
      // It sees the part: whether it looks into the house or goes elsewhere first is not asked here.
      const [stand, part] = [fromHouse(l, 1.4, 3), world.items[v.item]];
      const aim = Math.atan2(part.x - stand.x, part.z - stand.z);
      Object.assign(p, stand, { y: l.y + 0.1, aim, yaw: aim });
      // From when it is in the house: before that it may look elsewhere.
      let [t, all] = [0, 0];
      for (; all < 240 && shut(v); all += TICK) {
        if (t || inHouse(l, p)) t += TICK;
        Object.assign(k, { x: -300, z: -300, vx: 0, vz: 0 });
        game.drive(p, bots.think(p));
        game.drive(k, idleInput(0));
        game.step();
      }
      expect(t, `island ${map}`).toBeLessThan(50);
      expect(shut(v)).toBe(false);
    }
  });

  it('a guest believes an honest host about it, and nothing odd, and it can be saved', () => {
    const { game, world } = begin(3, 4);
    const say = (by: object) => {
      const info = JSON.parse(JSON.stringify(packInfo(world))) as Info;
      Object.assign((info.world as any).vaults[0], by);
      return cleanInfo(JSON.parse(JSON.stringify(info)));
    };
    for (const by of [{}, { drums: [3, 0, 1, 2] }, { helps: true }]) expect(say(by), JSON.stringify(by)).toBeTruthy();
    for (const by of [{ drums: [4, 0, 0, 0] }, { drums: [0, 0, 0] }, { answer: [0, 4] }, { answer: [1, 1] }, { answer: [0] }, { got: 1 }, { down: [0, 0] }]) expect(say(by), JSON.stringify(by)).toBeFalsy();
    expect(loadGame(saveGame(game)).world.vaults![0]).toEqual(world.vaults![0]);
  });
});
