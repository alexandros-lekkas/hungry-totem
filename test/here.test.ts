/** Everybody starts together: when a match begins, and who is waited for. */
import { beforeAll, expect, it } from 'vitest';
import { Game, KILLER_WAIT, REVEAL_TIME, TICK, idleInput, type Seat } from '../src/sim/game';
import { HostSession } from '../src/net/session';
import { physicsReady } from '../src/sim/physics';
import { absent, hears, struckBy } from '../src/sim/prowl';
import { asSeen } from '../src/sim/gimmick';
import { Bots } from '../src/sim/bots';
import { moveTo, run } from './play';

beforeAll(() => physicsReady);
const seats = (people: number, bots: number): Seat[] => Array.from({ length: people + bots }, (_, i) => ({ name: `P${i}`, bot: i >= people, look: i }));

it('begins after the card once every person is there', () => {
  const game = new Game(seats(2, 2), 3);
  expect(game.world.players.map((p) => p.here)).toEqual([false, false, true, true]);
  run(game, REVEAL_TIME - 0.2, () => ({ here: true }));
  expect(game.world.phase).toBe('reveal');
  run(game, 0.4, () => ({ here: true }));
  expect(game.world.phase).toBe('play');
});

it('waits for somebody who is still loading, but not for ever', () => {
  const game = new Game(seats(2, 1), 3);
  const press = (id: number) => ({ here: id === 0 });
  run(game, REVEAL_TIME + 1, press);
  expect(game.world.phase).toBe('reveal');
  expect(game.world.players.map((p) => p.here)).toEqual([true, false, true]);
  run(game, 12 - REVEAL_TIME - 1.2, press);
  expect(game.world.phase).toBe('reveal');
  run(game, 0.4, press);
  expect(game.world.phase).toBe('play');
});

it('stands still for somebody alone until their island is there, also on a very slow phone', () => {
  const game = new Game(seats(1, 4), 3);
  run(game, 29, () => ({ here: false }));
  const { phase, killerWait, time } = game.world;
  expect([phase, killerWait]).toEqual(['reveal', KILLER_WAIT]);
  // Nothing that comes at a certain time of the night has come nearer.
  expect(time).toBeLessThanOrEqual(REVEAL_TIME);
  run(game, 0.1, () => ({ here: true }));
  expect(game.world.phase).toBe('play');
  expect(game.world.killerWait).toBeGreaterThan(KILLER_WAIT - 0.2);
});

it('a friend\'s phone that is silent while it builds the island is waited for as well, and one that never comes is not', () => {
  const host = new HostSession(seats(2, 3).map((s, i) => ({ ...s, wants: i === 2 ? 'killer' as const : 'survivor' as const })), new Map([['phone', 1]]), 0, 3, () => undefined, 3);
  const w = host.game.world;
  const pass = (seconds: number) => { for (let t = 0; t < seconds; t += TICK) host.tick({ ...idleInput(), here: true }); };
  pass(11.5);
  expect([w.phase, w.players[1].bot, w.killerWait]).toEqual(['reveal', false, KILLER_WAIT]);
  pass(1);
  // It begins without them, and for a while their body only stands there. Then a computer player looks after it.
  expect([w.phase, w.players[1].bot]).toEqual(['play', false]);
  pass(KILLER_WAIT + 10);
  expect([w.phase, w.players[1].bot]).toEqual(['play', true]);
  host.end();
});

it('does not wait for somebody whose body a computer player looks after, and coming back changes nothing', () => {
  const game = new Game(seats(2, 1), 3);
  game.world.players[1].bot = true;
  run(game, REVEAL_TIME + 0.2, (id) => ({ here: id === 0 }));
  expect(game.world.phase).toBe('play');
  game.world.players[1].bot = false;
  run(game, 0.5, () => ({ here: false }));
  expect(game.world.phase).toBe('play');
  expect(game.world.players[1].here).toBe(false);
});

/** The match has begun without P1. The killer is awake and stands right before them. */
function late() {
  const game = new Game([{ name: 'K', bot: false, look: 0, wants: 'killer' }, { name: 'Late', bot: false, look: 1, wants: 'survivor' }, { name: 'C', bot: false, look: 2, wants: 'survivor' }], 3);
  const { world } = game;
  run(game, 12.2, (id) => ({ here: id !== 1 }));
  const [k, p] = world.players;
  expect([world.phase, p.here, absent(world, p)]).toEqual(['play', false, true]);
  Object.assign(world, { killerWait: 0, time: REVEAL_TIME + KILLER_WAIT + 1 });
  moveTo(k, p.x, p.z - 1.5, p.y);
  k.aim = k.yaw = 0;
  /** So many blows, one after the other. */
  const strike = (seconds: number) => { for (let t = 0; t < seconds; t += TICK) { for (const q of world.players) game.drive(q, { ...idleInput(q === k ? 0 : q.aim), here: q !== p, act: q === k && Math.floor(t * 4) % 2 === 0 }); game.step(); } };
  return { game, world, k, p, strike };
}

it('whoever still loads when it begins is neither seen, heard nor hurt by the killer', () => {
  const { world, k, p, strike } = late();
  expect(struckBy(world, k)).toBeUndefined();
  expect(hears(world, k, p)).toBe(false);
  expect(asSeen(world, 0).eyes.players[1].status).toBe('escaped');
  // Friends see them standing there.
  expect(asSeen(world, 2).eyes.players[1].status).toBe('up');
  const swings = k.swings;
  strike(4);
  expect(k.swings).toBeGreaterThan(swings);
  expect([p.hp, p.status, p.limp]).toEqual([3, 'up', 0]);
  // Not for ever.
  world.time = REVEAL_TIME + KILLER_WAIT + 10.1;
  strike(4);
  expect(p.hp).toBeLessThan(3);
});

it('from their first picture on they are like everybody else, and a page that hides it while it walks about gains nothing', () => {
  for (const sign of [{ here: true }, { mz: 1 }, { act: true }]) {
    const { game, world, p } = late();
    game.drive(p, { ...idleInput(p.aim), ...sign });
    expect(absent(world, p), JSON.stringify(sign)).toBe(false);
    expect(asSeen(world, 0).eyes).toBe(world);
  }
});

it('a computer killer walks past them', () => {
  const { game, world, k, p } = late();
  k.bot = true;
  const bots = new Bots(game, 5);
  for (let t = 0; t < 6; t += TICK) { for (const q of world.players) game.drive(q, q === k ? bots.think(q) : { ...idleInput(q.aim), here: q !== p }); game.step(); }
  const known = (bots as unknown as { brains: Map<number, { prey?: Map<number, { seen: number }> }> }).brains;
  expect([...known.values()].find((b) => b.prey)!.prey!.get(1)!.seen).toBeLessThan(0);
  expect(p.hp).toBe(3);
});

it('begins without the word that somebody has loaded, should it never come: alone after half a minute, in a room after twelve seconds, or as soon as they press something', () => {
  const until = (people: number, press: (id: number) => object) => {
    const game = new Game(seats(people, 5 - people), 3);
    let t = 0;
    for (; t < 100 && game.world.phase === 'reveal'; t += 0.5) run(game, 0.5, (id) => ({ here: false, ...(t >= 5 ? press(id) : {}) }));
    return t;
  };
  expect(Math.abs(until(1, () => ({})) - 30)).toBeLessThan(1);
  expect(Math.abs(until(3, () => ({})) - 12)).toBeLessThan(1);
  expect(until(1, () => ({ mz: 1 }))).toBeLessThan(6);
  // One of two who does something is there. The other is still waited for.
  expect(Math.abs(until(2, (id) => (id ? {} : { act: true })) - 12)).toBeLessThan(1);
});

it('a traitor does not point the killer at somebody who still loads, but at the next friend', () => {
  const { game, world, k, p } = late();
  const c = world.players[2];
  // C signs. A fourth stands further off than the one who loads.
  const far = { ...structuredClone(c), id: 3, name: 'D' };
  expect(game.nearestPrey(c)).toBeUndefined();
  Object.assign(c, { x: p.x + 2, z: p.z });
  expect(game.nearestPrey(k)).toBe(c);
  world.players.push(far);
  Object.assign(far, { x: p.x + 15, z: p.z });
  expect(game.nearestPrey(c)).toBe(far);
  p.here = true;
  expect(game.nearestPrey(c)).toBe(p);
  world.players.pop();
});
