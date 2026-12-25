/** The post office shows how it works to whoever comes in, one winding is enough for one person, and a wrong plate leaves the light on. */
import { beforeAll, expect, it } from 'vitest';
import { Game, TICK, idleInput, type Input } from '../src/sim/game';
import { LOCKS, dist, withLock } from '../src/sim/island';
import { findPath } from '../src/sim/path';
import { physicsReady } from '../src/sim/physics';
import { loadGame, saveGame } from '../src/sim/save';
import { BOARD, GATE, PROJECTOR, fromHouse, plateX } from '../src/sim/vaulthouse';
import { DEAD, GLIMMER, WOUND, found, gateAt, out, plateAt, projectorAt, worksAt } from '../src/sim/vaults';

beforeAll(() => physicsReady);

function begin(map = 7) {
  let game = new Game(Array.from({ length: 5 }, (_, i) => ({ name: `P${i}`, bot: false, look: i, wants: i === 1 ? 'killer' as const : 'survivor' as const })), map, withLock(map, 'slides'));
  Object.assign(game.world, { phase: 'play', killerWait: 9999, time: 25 });
  game.world.players.forEach((p) => (p.here = true));
  const l = LOCKS[0];
  const heard: string[] = [];
  const m = {
    l, heard,
    get v() { return game.world.vaults![0]; },
    get now() { return game.world.time; },
    get p() { return game.world.players[0]; },
    again: () => { game = loadGame(JSON.parse(JSON.stringify(saveGame(game)))); },
    put: (x: number, z: number, look: { x: number; z: number }, id = 0) => {
      const p = game.world.players[id];
      Object.assign(p, fromHouse(l, x, z), { y: l.y, vx: 0, vy: 0, vz: 0, stun: 0, limp: 0 });
      p.aim = p.yaw = Math.atan2(look.x - p.x, look.z - p.z);
    },
    run: (seconds: number, keys: Partial<Input> = {}, id = 0) => {
      for (let t = 0; t < seconds - TICK / 2; t += TICK) {
        for (const p of game.world.players) game.drive(p, { ...idleInput(p.aim), ...(p.id === id ? keys : {}) });
        game.step();
        for (const e of game.events) if (e.type === 'sound') heard.push(e.name);
        game.events.length = 0;
      }
    },
    push: (k: number) => { m.put(plateX(k), BOARD.z + 1, plateAt(l, k)); m.run(TICK, { tapUse: true, use: true }); },
    wrong: () => [0, 1, 2, 3, 4, 5].find((k) => !m.v.answer.includes(k))!,
  };
  return m;
}
type House = ReturnType<typeof begin>;
const atGate = (m: House, id = 0) => m.put(GATE.x, GATE.z + 1.6, gateAt(m.l), id);

it('glimmers for each who comes in for the first time, and goes out again', () => {
  const m = begin();
  m.run(3);
  expect([m.v.lit, out(m.v, m.now)]).toEqual([0, false]);
  atGate(m);
  m.run(0.5);
  expect(out(m.v, m.now)).toBe(true);
  expect(m.v.lit! - m.now).toBeLessThanOrEqual(GLIMMER);
  // Heard in both rooms, but it gives nobody away with a groan.
  expect(m.heard.filter((s) => ['newslide', 'drum', 'groan'].includes(s))).toEqual(['newslide', 'drum']);
  m.run(GLIMMER);
  expect(out(m.v, m.now)).toBe(false);
  // Whoever stays sees it once, also after the match has changed hands. The next one sees it again.
  m.again();
  m.run(20);
  expect(out(m.v, m.now)).toBe(false);
  atGate(m, 2);
  m.run(0.5);
  expect(out(m.v, m.now)).toBe(true);
});

it('shows it again to whoever steps up to the dark board, but not all the time', () => {
  const m = begin();
  atGate(m);
  m.run(GLIMMER + 14);
  const board = () => { m.put(BOARD.x, BOARD.z + 1.1, worksAt(m.l)); m.run(0.3); return out(m.v, m.now); };
  expect(board()).toBe(true);
  m.run(GLIMMER);
  atGate(m);
  m.run(2);
  expect(board()).toBe(false);
});

it('stays dark for somebody who hides, for the killer and for computer friends', () => {
  const m = begin();
  atGate(m, 1);
  m.run(1);
  const p = m.p;
  p.bot = true;
  atGate(m);
  m.run(1);
  expect(m.v.lit).toBe(0);
  p.bot = false;
  m.run(TICK);
  expect(m.v.lit).toBeGreaterThan(0);
});

it('one winding lasts for one person: look, walk to the front, push all three, with seconds to spare', () => {
  for (const map of [7, 12]) {
    const m = begin(map);
    m.put(PROJECTOR.x + 1.3, PROJECTOR.z, projectorAt(m.l));
    m.run(5.5, { use: true });
    // Walking, not running.
    const to = fromHouse(m.l, BOARD.x, BOARD.z + 1.1), way = [...findPath(m.p, to), to];
    let i = 0;
    const from = m.now;
    while (dist(m.p, to) > 0.4 && m.now < from + 40) {
      while (i < way.length - 1 && dist(m.p, way[i]) < 0.7) i++;
      const yaw = Math.atan2(way[i].x - m.p.x, way[i].z - m.p.z);
      m.run(TICK, { yaw, mx: Math.sin(yaw), mz: Math.cos(yaw) });
    }
    // Two seconds to find each plate.
    for (const k of [...m.v.answer].sort()) { m.run(2); m.push(k); }
    expect(m.v.open).toBe(true);
    expect(m.v.lit! - m.now).toBeGreaterThan(3);
  }
});

it('a wrong plate leaves the light on: the next try begins at once, and only guessing is slow', () => {
  const m = begin();
  m.put(PROJECTOR.x + 1.3, PROJECTOR.z, projectorAt(m.l));
  m.run(5.5, { use: true });
  const [first, second] = [m.v.answer[1], m.v.answer[0]];
  // In any order.
  m.push(first);
  expect([m.v.got, found(m.v, first)]).toEqual([1, true]);
  const until = m.v.lit;
  m.run(0.4);
  m.push(m.wrong());
  expect([m.v.got, m.v.lit, out(m.v, m.now)]).toEqual([1, until, false]);
  m.run(DEAD + 0.1);
  expect(out(m.v, m.now)).toBe(true);
  m.push(m.wrong());
  m.run(DEAD + 0.1);
  expect(out(m.v, m.now)).toBe(false);
  m.run(DEAD);
  m.push(second);
  expect(m.v.got).toBe(2);
  expect(m.v.lit).toBe(until);
  expect(until! - m.now).toBeLessThan(WOUND);
});
