/** A match begins when everybody has read who they are, and what becomes of that when somebody goes, comes, or takes over. */
import { beforeAll, expect, it } from 'vitest';
import { Game, REVEAL_TIME, TICK, idleInput, type Seat } from '../src/sim/game';
import { HostSession } from '../src/net/session';
import { physicsReady } from '../src/sim/physics';
import { noWait, rope, stillWaits } from '../src/sim/ready';
import { loadGame, saveGame } from '../src/sim/save';
import { packFrame, packInfo } from '../src/net/wire';
import { run } from './play';

beforeAll(() => physicsReady);
const seats = (people: number, bots = 0): Seat[] => Array.from({ length: people + bots }, (_, i) => ({ name: `P${i}`, bot: i >= people, look: i, wants: i ? 'survivor' : 'killer' }));
const people = (...here: boolean[]) => here.map((h) => ({ here: h, bot: false }));
/** Seconds until it begins, and the seconds at which the rope burnt. */
const lasts = (who: { here: boolean; bot: boolean }[], most = 200) => {
  const w = noWait();
  let lit = -1;
  let t = 0;
  for (; t < most && stillWaits(w, who, 0.1); t += 0.1) if (lit < 0 && rope(w) !== undefined) lit = t;
  return [Math.round(t), Math.round(lit)];
};

it('the guard: 20 seconds and a rope of 10 once half are ready, 75 at most, for ever alone, and never for computers', () => {
  expect(lasts(people(true, false))).toEqual([30, 20]);
  expect(lasts(people(true, true, true, false, false))).toEqual([30, 20]);
  expect(lasts(people(true, false, false))).toEqual([75, 65]);
  expect(lasts(people(false, false, false, false))).toEqual([75, 65]);
  expect(lasts(people(false))[0]).toBe(200);
  expect(lasts(people(true, true))[0]).toBe(0);
  expect(lasts([...people(true), { here: false, bot: true }])[0]).toBe(0);
});

it('begins the moment the last one is ready, and not a tick of the match has passed before', () => {
  const game = new Game(seats(3, 2), 3);
  run(game, 12, (id) => ({ here: id !== 2 }));
  const { phase, time, killerWait } = game.world;
  expect(phase).toBe('reveal');
  expect(time).toBeLessThanOrEqual(REVEAL_TIME);
  run(game, 0.05, () => ({ here: true }));
  expect(game.world.phase).toBe('play');
  expect(killerWait - game.world.killerWait).toBeLessThan(0.1);
});

const hosted = (n: number, bots = 1) => {
  const host = new HostSession(seats(n, bots), new Map(Array.from({ length: n - 1 }, (_, i) => [`g${i + 1}`, i + 1])), 0, 3, () => undefined, 3);
  const w = host.game.world;
  const pass = (seconds: number, here = true) => { for (let t = 0; t < seconds; t += TICK) host.tick({ ...idleInput(), here }); };
  return { host, w, pass };
};

it('a line that is silent for a while makes nobody ready', () => {
  const { host, w, pass } = hosted(2);
  pass(12);
  expect([w.phase, w.players[1].here, w.players[1].bot]).toEqual(['reveal', false, false]);
  host.end();
});

it('somebody who leaves while the others wait for them holds up nobody', () => {
  const { host, w, pass } = hosted(2);
  pass(8);
  expect(w.phase).toBe('reveal');
  host.drop('g1');
  pass(0.1);
  expect(w.phase).toBe('play');
  host.end();
});

it('who comes late is ready at once, who comes back is as ready as they were', () => {
  const { host, w, pass } = hosted(3, 2);
  pass(5);
  expect(host.take('new', 3, 'Late')).toBe(true);
  expect([w.players[3].bot, w.players[3].here, w.players[3].name]).toEqual([false, true, 'Late']);
  // One has read, one has not. Both lines break and are mended.
  w.players[1].here = true;
  for (const seat of [1, 2]) {
    host.drop(`g${seat}`);
    host.take(`again${seat}`, seat, `P${seat}`, true);
  }
  expect([w.players[1].here, w.players[2].here]).toEqual([true, false]);
  pass(5);
  expect(w.phase).toBe('reveal');
  w.players[2].here = true;
  pass(0.1);
  expect(w.phase).toBe('play');
  host.end();
});

it('the next host goes on waiting where the last one was', () => {
  const game = new Game(seats(2), 3);
  run(game, 25, (id) => ({ here: id === 1 }));
  expect(game.world.phase).toBe('reveal');
  const next = loadGame(JSON.parse(JSON.stringify(saveGame(game))))!;
  expect(next.world.players.map((p) => p.here)).toEqual([false, true]);
  run(next, 4.5, (id) => ({ here: id === 1 }));
  expect(next.world.phase).toBe('reveal');
  run(next, 1, (id) => ({ here: id === 1 }));
  expect(next.world.phase).toBe('play');
});

it('what is sent about who is ready does not tell who the traitor is', () => {
  const sent = (role: 'traitor' | 'survivor') => {
    const game = new Game(seats(4, 1), 3);
    game.world.players[2].role = role;
    run(game, 9, (id) => ({ here: id !== 2 }));
    expect(game.world.phase).toBe('reveal');
    return JSON.stringify([packFrame(game.world, 1), packInfo(game.world)]);
  };
  expect(sent('traitor')).toBe(sent('survivor'));
});
