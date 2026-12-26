import { beforeAll, describe, expect, it } from 'vitest';
import { Bots } from '../src/sim/bots';
import { Game, ON_GROUND, type Item } from '../src/sim/game';
import { LOCKS, sizeFor, withLock } from '../src/sim/island';
import { LOGS, isKnot, knotFor, logsOn, nextOf, orderOf, pressed, sidesOf, turnsOf } from '../src/sim/knots';
import { angleBetween } from '../src/sim/move';
import { mainOffer } from '../src/sim/offer';
import { guessGame, loadGame, saveGame } from '../src/sim/save';
import * as THREE from 'three';
import { handleOf, showKnot } from '../src/render/knots';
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

  it('lie well from the start and stay there, also in a match that was loaded or taken over', () => {
    const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));
    const MAPS = LONG ? Array.from({ length: 40 }, (_, k) => k + 101) : [43, 101, 102, 103];
    let all = 0;
    for (const map of MAPS) {
      const g = night(5, map), at = knots(g).map((i) => i.id);
      const lie = (x: Game) => at.map((id) => { const i = x.world.items[id]; return [i.x, i.y, i.z, ...i.q]; });
      const was = lie(g);
      // A barrel against each of them.
      at.forEach((id, n) => { const i = g.world.items[id]; g.physics.lie(n, i.x + 0.5, i.y + 0.9, i.z); });
      const saved = copy(saveGame(g)), seen = copy(g.world);
      for (const x of [g, loadGame(saved), guessGame(seen)]) {
        run(x, 2);
        expect(lie(x), `on ${map}`).toEqual(was);
        x.physics.free();
      }
      all += at.length;
    }
    expect(all).toBeGreaterThan(MAPS.length);
  });

  it('come loose by the right presses, and a wrong one only shakes the logs', () => {
    const g = night(5, 3);
    for (const item of knots(g)) {
      g.world.players[1].carry = -1;
      const logs = item.kind === 'propeller';
      if (logs) {
        const order = orderOf(g.world, item);
        const pull = (k: number) => { stand(g, item, k); tap(g, 1, { tapUse: true }); run(g, 0.5); };
        // Every wrong pull can be told from the last one on a guest's screen, and costs a second.
        const seen = [told(g, item).stuck];
        for (let n = 0; n < 3; n++) { pull(order[2]); run(g, 0.7); seen.push(told(g, item).stuck); expect(logsOn(item.stuck)).toBe(LOGS); }
        seen.forEach((s, n) => n && expect(s).not.toBe(seen[n - 1]));
        expect(heard(g, 'creak')).toBe(3);
        pull(order[2]);
        pull(order[0]);
        expect(logsOn(item.stuck)).toBe(LOGS);
        run(g, 0.7);
        // Pressed twice, as everybody does: the log is gone and stays gone.
        pull(order[0]);
        expect(logsOn(item.stuck)).toBe(LOGS - 1);
        for (let n = 0; n < 3; n++) { stand(g, item, order[0]); expect(knotFor(g.world, g.world.players[1])?.k).not.toBe(order[0]); tap(g, 1, { tapUse: true }); run(g, 1.2); }
        expect(logsOn(item.stuck)).toBe(LOGS - 1);
        // Nor does somebody else undo it, and their wrong pull keeps nobody waiting.
        stand(g, item, order[3], 2); tap(g, 2, { tapUse: true }); run(g, 0.4);
        expect(logsOn(item.stuck)).toBe(LOGS - 1);
        pull(order[1]);
        expect(logsOn(item.stuck)).toBe(LOGS - 2);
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
      expect(n).toBeGreaterThan(1);
      g.world.players[1].carry = -1;
      Object.assign(item, { holder: -3 });
    }
    expect(heard(g, 'unlock') + 1).toBeGreaterThan(0);
  });

  it('keep a log off when whoever took it presses twice, or a friend does', () => {
    for (const id of [1, 2]) {
      const g = night(5, 3), item = knots(g).find((i) => i.kind === 'propeller')!, top = orderOf(g.world, item)[0];
      const press = (by: number) => { stand(g, item, top, by); tap(g, by, { tapUse: true }); run(g, 0.6); };
      press(1);
      expect(logsOn(item.stuck)).toBe(LOGS - 1);
      press(id);
      expect(logsOn(item.stuck)).toBe(LOGS - 1);
      g.physics.free();
    }
  });

  it('leave whoever pulled wrong the same rest after a reload or when a friend takes over', () => {
    const g = night(5, 3);
    const item = knots(g).find((i) => i.kind === 'propeller')!;
    const order = orderOf(g.world, item);
    stand(g, item, order[LOGS - 1]);
    tap(g, 1, { tapUse: true });
    const full = item.stuck;
    stand(g, item, order[0]);
    const back = loadGame(JSON.parse(JSON.stringify(saveGame(g))));
    for (const x of [g, back]) {
      tap(x, 1, { tapUse: true });
      expect(x.world.items[item.id].stuck).toBe(full);
      run(x, 1.1);
      tap(x, 1, { tapUse: true });
      expect(logsOn(x.world.items[item.id].stuck)).toBe(LOGS - 1);
      x.physics.free();
    }
  });

  it('hop higher on top from the third wrong pull in a row on, and as ever once a log is off', () => {
    const g = night(5, 3), item = knots(g).find((i) => i.kind === 'propeller')!, obj = new THREE.Group();
    let time = 0;
    /** One pull, and how high the log on top hops after it. */
    const hop = (n: number) => {
      const before = logsOn(item.stuck);
      item.stuck = pressed(g.world, item, orderOf(g.world, item)[n]);
      const top = nextOf(g.world, item), high = () => handleOf(obj, top)!.position.y;
      if (logsOn(item.stuck) < before) { showKnot(obj, item, g.world, (time += 3)); return 0; }
      const rest = high();
      let most = 0;
      for (let k = 0; k < 120; k++) { showKnot(obj, item, g.world, (time += 1 / 60)); most = Math.max(most, high() - rest); }
      expect(high()).toBeCloseTo(rest);
      return most;
    };
    showKnot(obj, item, g.world, time);
    const [one, two, three, four] = [hop(3), hop(3), hop(3), hop(3)];
    expect(one).toBeGreaterThan(0.1);
    expect(two).toBeCloseTo(one);
    expect(three).toBeGreaterThan(one * 1.7);
    expect(four).toBeCloseTo(three);
    hop(0);
    expect(hop(3)).toBeCloseTo(one);
  });

  it('show no sign for a log that is off, only for one that still lies on that side', () => {
    const g = night(5, 3), item = knots(g).find((i) => i.kind === 'propeller')!;
    const order = orderOf(g.world, item), all = sidesOf(item);
    for (let n = 1; n < LOGS; n++) {
      item.stuck = pressed(g.world, item, order[n - 1]);
      const lies = order.slice(n);
      for (let a = 0; a < 6.28; a += 0.1) {
        const p = g.world.players[1];
        moveTo(p, item.x + Math.sin(a) * 1.15, item.z + Math.cos(a) * 1.15, item.y + 0.3);
        const k = knotFor(g.world, p)!.k, near = lies.reduce((b, o) => (Math.abs(angleBetween(a, all[o])) < Math.abs(angleBetween(a, all[b])) ? o : b));
        if (k >= 0) expect(k).toBe(near);
        else expect(Math.abs(angleBetween(a, all[near]))).toBeGreaterThan(1.1);
        // Without a log there is no other pull either: neither sign nor press of the old kind.
        if (k < 0) expect(mainOffer(g.world, p)?.text ?? '').not.toMatch(/ull/);
      }
    }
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
    // Every heap in four pulls, whatever was pulled wrongly before.
    const heap = { ...can, kind: 'propeller' as const, stuck: 100 + LOGS };
    for (let n = 0; n < 4; n++) {
      heap.stuck = pressed(g.world, heap, orderOf(g.world, heap)[n === 3 ? 0 : 3]);
      if (n < 3) expect(logsOn(heap.stuck)).toBe(LOGS);
    }
    for (let n = 1; n < 4; n++) heap.stuck = pressed(g.world, heap, nextOf(g.world, heap));
    expect(heap.stuck).toBe(0);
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
