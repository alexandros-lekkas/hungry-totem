import { beforeAll, beforeEach, expect, it } from 'vitest';
import { SpringSound, TIRES, gap } from '../src/audio/spring';
import type { Mixer } from '../src/audio/mixer';
import { Game, TICK, idleInput } from '../src/sim/game';
import { LOCKS, dist, withLock } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { BOARD, PROJECTOR, fromHouse } from '../src/sim/vaulthouse';
import { DEAD, GLIMMER, WOUND, projectorAt, worksAt } from '../src/sim/vaults';
import { sameLuck } from './play';

beforeAll(() => physicsReady);
beforeEach(sameLuck);

/** A locked house with the projector, one friend at the crank, and the ears of another at the map. */
function house() {
  const game = new Game(Array.from({ length: 3 }, (_, i) => ({ name: `P${i}`, bot: false, look: i, wants: i === 1 ? 'killer' as const : 'survivor' as const })), 7, withLock(7, 'slides'));
  const { world } = game;
  Object.assign(world, { phase: 'play', killerWait: 9999, time: 25 });
  const [l, v] = [LOCKS[0], world.vaults![0]];
  const winder = world.players[2];
  Object.assign(winder, fromHouse(l, PROJECTOR.x + 1.3, PROJECTOR.z), { y: l.y, stun: 0, limp: 0 });
  winder.aim = winder.yaw = Math.atan2(projectorAt(l).x - winder.x, projectorAt(l).z - winder.z);
  const heard: { name: string; at: number; from?: { x: number; z: number } }[] = [];
  const mix = { play: (name: string, o: { at: { x: number; z: number } }) => void heard.push({ name, at: world.time, from: o.at }) } as unknown as Mixer;
  const spring = new SpringSound();
  const ear = fromHouse(l, 0, BOARD.z + 1);
  const run = (seconds: number, wind = false) => {
    for (let t = 0; t < seconds; t += TICK) {
      for (const p of world.players) game.drive(p, { ...idleInput(p.aim), use: wind && p === winder });
      game.step();
      spring.update(mix, world, ear);
    }
  };
  return { world, l, v, run, heard, ear };
}

it('ticks as long as the lamp burns, tires before the end, and says when it is over', () => {
  const { l, v, run, heard, world, ear } = house();
  // Both rooms are within earshot of each other.
  expect(dist(projectorAt(l), ear)).toBeLessThan(10);
  expect(dist(projectorAt(l), worksAt(l))).toBeLessThan(10);
  // The glimmer for whoever comes in is over.
  run(GLIMMER + 1);
  heard.length = 0;
  run(1);
  expect(heard).toEqual([]);
  run(6, true);
  const [end, from] = [v.lit!, world.time];
  expect(end - from).toBeGreaterThan(WOUND - 3);
  heard.length = 0;
  run(WOUND + 3);
  const ticks = heard.filter((h) => h.name === 'spring-tick').map((h) => h.at);
  const gaps = ticks.slice(1).map((t, i) => t - ticks[i]);
  expect(gaps[1]).toBeCloseTo(gap(WOUND), 1);
  expect(gaps.at(-1)!).toBeGreaterThan(gaps[1] * 1.6);
  // From the board you stand at, not from behind the wall.
  expect(heard.every((h) => dist(h.from!, worksAt(l)) < 0.01)).toBe(true);
  expect(ticks.at(-1)!).toBeLessThanOrEqual(end);
  expect(end - ticks.at(-1)!).toBeLessThan(1.3);
  const over = heard.filter((h) => h.name === 'spring-end');
  expect(over.length).toBe(1);
  expect(over[0].at - end).toBeLessThan(0.1);
  expect(TIRES).toBeLessThan(WOUND / 2);
}, 30_000);

it('leaves a wrong place to its own clang, and an open gate in peace', () => {
  const { v, run, heard, world } = house();
  run(4, true);
  Object.assign(v, { lit: 0, dead: world.time + DEAD });
  heard.length = 0;
  run(3);
  expect(heard).toEqual([]);
  run(4, true);
  v.open = true;
  heard.length = 0;
  run(WOUND + 2);
  expect(heard).toEqual([]);
}, 30_000);
