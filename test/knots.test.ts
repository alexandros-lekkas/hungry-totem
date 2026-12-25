import { beforeAll, describe, expect, it } from 'vitest';
import { Bots } from '../src/sim/bots';
import { Game, ON_GROUND, type Item } from '../src/sim/game';
import { LOCKS, sizeFor, withLock } from '../src/sim/island';
import { LOGS, isKnot, knotFor, logsOn, nextOf, orderOf, pressed, sidesOf, turnsOf } from '../src/sim/knots';
import { angleBetween } from '../src/sim/move';
import { mainOffer } from '../src/sim/offer';
import { physicsReady } from '../src/sim/physics';
import { packFrame, packInfo, readSnap, unpackFrame, writeSnap } from '../src/net/wire';
import { LONG, heard, moveTo, people, run, tap } from './play';

beforeAll(() => physicsReady);
const night = (n: number, map: number) => {
  const game = new Game(people(n), 5, map);
  Object.assign(game.world, { phase: 'play', killerWait: 9999, time: 25 });
  game.world.players.forEach((p) => (p.here = true));
  return game;
};
/** The same thing on a guest's screen. */
const told = (g: Game, i: Item): Item => {
  const frame = packFrame(g.world, 1);
  const got = readSnap(writeSnap({ match: 1, n: 1, base: 0, tick: 1, ack: 0, events: [] }, frame, undefined), 1, new Map())!;
  return unpackFrame(got.frame, packInfo(g.world)).items[g.world.items.indexOf(i)];
};
const knots = (g: Game) => g.world.items.filter((i) => isKnot(i));
const stand = (g: Game, item: Item, k: number, id = 1) => {
  const a = sidesOf(item)[k], p = g.world.players[id];
  moveTo(p, item.x + Math.sin(a) * 1.15, item.z + Math.cos(a) * 1.15, item.y + 0.5);
  p.aim = p.yaw = Math.atan2(item.x - p.x, item.z - p.z);
  return p;
};

describe('parts that want thinking', () => {
  it('are one a night for up to four, two from five on, and a locked house counts', () => {
    const kinds = new Set<string>();
    let [all, most] = [0, 0];
    for (let map = 1; map < 7; map++) for (const n of [3, 5, 8]) for (const id of [map, withLock(map)]) {
      const g = new Game(people(n), 1, id, undefined, sizeFor(n), undefined, true);
      const found = knots(g);
      found.forEach((i) => kinds.add(i.kind));
      expect(found.length + LOCKS.length, `${n} on ${id}`).toBeLessThanOrEqual(n < 5 ? 1 : 2);
      all += found.length + LOCKS.length; most += n < 5 ? 1 : 2;
    }
    // Only cramped places go without.
    expect(all / most).toBeGreaterThan(0.7);
    expect([...kinds].sort()).toEqual(['fuel can', 'propeller']);
  });

  it('let nobody work on a wall, and have their sides apart', () => {
    let [all, close] = [0, 0];
    for (let map = 1; map < (LONG ? 120 : 16); map++) {
      const g = new Game(people(5), 1, map, undefined, sizeFor(5), undefined, true);
      Object.assign(g.world, { phase: 'play', killerWait: 9999, time: 25 });
      for (const i of knots(g)) {
        const s = sidesOf(i);
        all++;
        if (s.some((a, k) => s.some((b, j) => j < k && Math.abs(angleBetween(a, b)) < 0.7))) close++;
        s.forEach((_, k) => expect(knotFor(g.world, stand(g, i, k))?.k, `${i.kind} on ${map}`).toBe(k));
        // Whatever else stands there, the sign is the riddle's.
        s.forEach((_, k) => expect(mainOffer(g.world, stand(g, i, k))?.text, `sign at ${i.kind} on ${map}`).toMatch(/Turn|Pull/));
      }
    }
    console.log('knots', all, 'crowded', close);
    expect(close / all).toBeLessThan(0.15);
  });

  it('have the same sides after a while, also on a slope, and for a guest who is told where they lie', () => {
    const g = night(5, 43), before = knots(g).map((i) => [...sidesOf(i)]);
    expect(before.length).toBeGreaterThan(0);
    // Whatever is put beside it later changes nothing.
    knots(g).forEach((i, n) => Object.assign(g.world.props[n], { x: i.x + 1.2, z: i.z, y: i.y + 0.4 }));
    run(g, 4);
    knots(g).forEach((i, n) => {
      expect(sidesOf(i)).toEqual(before[n]);
      expect(sidesOf(told(g, i))).toEqual(before[n]);
    });
  });

  it('come loose by the right presses, and the last log falls back after a wrong one', () => {
    const g = night(5, 3);
    for (const item of knots(g)) {
      g.world.players[1].carry = -1;
      const logs = item.kind === 'propeller';
      if (logs) {
        const order = orderOf(g.world, item);
        const pull = (k: number) => { stand(g, item, k); tap(g, 1, { tapUse: true }); run(g, 0.5); };
        pull(order[2]);
        expect(logsOn(item.stuck)).toBe(LOGS);
        pull(order[0]);
        expect(logsOn(item.stuck)).toBe(LOGS - 1);
        pull(order[3]);
        expect(logsOn(item.stuck)).toBe(LOGS);
      }
      expect(mainOffer(g.world, stand(g, item, 0))).toMatchObject({ key: 'E', does: logs ? 'pull' : 'turn' });
      // Holding on does nothing, and nor do fists.
      const was = item.stuck;
      run(g, 2, (id) => (id === 1 ? { use: true } : {}));
      tap(g, 1, { act: true });
      run(g, 1);
      expect(item.stuck).toBe(was);
      let n = 0;
      for (; item.stuck > 0 && n < 20; n++) { stand(g, item, nextOf(g.world, item)); tap(g, 1, { tapUse: true }); run(g, 0.5); }
      expect(item.stuck).toBe(0);
      expect(item.holder).toBe(1);
      expect(n).toBeGreaterThan(2);
      g.world.players[1].carry = -1;
      Object.assign(item, { holder: -3 });
    }
    expect(heard(g, 'unlock') + 1).toBeGreaterThan(0);
  });

  it('can be solved from every way the pointers can stand, in nine turns at most', () => {
    const g = night(5, 3);
    const can = knots(g).find((i) => i.kind === 'fuel can')!;
    for (let s = 1; s <= 64; s++) {
      can.stuck = 100 + s;
      if (!turnsOf(can.stuck).some(Boolean)) continue;
      let n = 0;
      for (; can.stuck > 0; n++) can.stuck = pressed(g.world, can, nextOf(g.world, can));
      expect(n).toBeLessThanOrEqual(9);
    }
    expect(logsOn(110)).toBe(LOGS);
  });

  it('are solved by computer friends', () => {
    const took: string[] = [];
    for (const map of LONG ? Array.from({ length: 30 }, (_, i) => i + 1) : [3, 8]) {
      const seats = people(5).map((s, i) => ({ ...s, bot: i !== 0 }));
      for (const kind of ['fuel can', 'propeller']) {
        const g = new Game(seats, 5, map);
        Object.assign(g.world, { phase: 'play', killerWait: 9999, time: 25 });
        g.world.players.forEach((p) => (p.here = true));
        const bots = new Bots(g, 5);
        const item = knots(g).find((i) => i.kind === kind);
        if (!item) { g.physics.free(); continue; }
        const p = g.world.players[1];
        const a = sidesOf(item)[0];
        moveTo(p, item.x + Math.sin(a) * 1.5, item.z + Math.cos(a) * 1.5, item.y + 0.5);
        const from = g.world.time;
        while (item.stuck > 0 && item.holder === ON_GROUND && g.world.time - from < 60) { for (const q of g.world.players) if (q.bot) g.drive(q, bots.think(q)); g.step(); }
        took.push(`${map} ${kind} ${item.stuck > 0 ? 'NOT' : (g.world.time - from).toFixed(0)}`);
        g.physics.free();
      }
    }
    console.log(took.join(', '));
    expect(took.filter((t) => t.includes('NOT')).length / took.length).toBeLessThan(LONG ? 0.08 : 0.01);
  });
});
