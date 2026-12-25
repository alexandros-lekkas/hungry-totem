/** Whoever comes in the middle of a match: whose body they get, and what it does until they are there. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TICK, idleInput } from '../src/sim/game';
import { packInput, writeKeys } from '../src/net/wire';
import { HostSession } from '../src/net/session';
import { fillWithBots } from '../src/net/lobby';
import { meadow, moveTo, sameLuck } from './play';

beforeEach(() => sameLuck());
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

/** The host and one friend, three computer players. The match is on. */
function match() {
  const host = new HostSession(fillWithBots([{ name: 'Ann', look: 0, bot: false }, { name: 'Ben', look: 1, bot: false }], 5), new Map([['ben', 1]]), 0, 5, () => undefined);
  const { players } = host.game.world;
  players.forEach((p) => (p.role = p.id === 4 ? 'killer' : 'survivor'));
  Object.assign(host.game.world, { phase: 'play', time: 30, killerWait: 0 });
  const at = meadow();
  moveTo(players[0], at.x, at.z);
  moveTo(players[1], at.x + 2, at.z);
  const run = (seconds: number, each: () => void = () => undefined) => { for (let t = 0; t < seconds / TICK; t++) { host.tick(idleInput()); each(); } };
  return { host, players, at, run };
}

it('gives them the free body nearest to a friend, whatever the dice say', () => {
  const { host, players, at } = match();
  moveTo(players[2], at.x + 60, at.z);
  moveTo(players[3], at.x + 5, at.z);
  for (let i = 0; i < 20; i++) expect(host.freeSeat(new Set([0, 1]))).toBe(3);
  // It does not matter who has been sold.
  players[3].role = 'traitor';
  expect(host.freeSeat(new Set([0, 1]))).toBe(3);
  // Beside the killer is not beside a friend.
  Object.assign(players[0], { role: 'killer' });
  Object.assign(players[4], { role: 'survivor' });
  moveTo(players[1], at.x + 58, at.z);
  expect(host.freeSeat(new Set([0, 1, 4]))).toBe(2);
});

it('does not put them beside somebody who is being chased', () => {
  const { host, players, at } = match();
  moveTo(players[0], at.x, at.z);
  moveTo(players[1], at.x + 60, at.z);
  moveTo(players[2], at.x + 4, at.z);
  moveTo(players[3], at.x + 70, at.z);
  moveTo(players[4], at.x, at.z + 8);
  expect(host.freeSeat(new Set([0, 1]))).toBe(3);
  // Everybody is: then beside the nearest.
  players[1].status = 'ghost';
  expect(host.freeSeat(new Set([0, 1]))).toBe(2);
});

it('gives any free body when no friend is left on the island', () => {
  const { host, players } = match();
  players[0].status = players[1].status = 'ghost';
  const got = new Set(Array.from({ length: 40 }, () => host.freeSeat(new Set([0, 1]))));
  expect([...got].sort()).toEqual([2, 3]);
});

it('walks on until they are there, and nobody says that they went home', () => {
  const { host, players, run } = match();
  run(3);
  expect(host.take('jo', 3, 'Jo')).toBe(true);
  const jo = players[3];
  let way = 0, was = { x: jo.x, z: jo.z };
  const said: string[] = [];
  const walk = () => {
    way += Math.hypot(jo.x - was.x, jo.z - was.z);
    was = { x: jo.x, z: jo.z };
    for (const e of host.takeEvents()) if (e.type === 'tip' || e.type === 'news') said.push(e.text);
    // The show after a match counts what they do from here on by this.
    expect(jo.bot).toBe(false);
  };
  // In the old days it stood there for the first eight seconds.
  run(7, walk);
  expect(way).toBeGreaterThan(4);
  run(13, walk);
  expect(said.filter((s) => /Jo/.test(s))).toEqual([]);
  // No sign over them as over somebody who has gone.
  expect(host.away).not.toContain(3);
});

it('is theirs from the moment they see the island, not while the loading picture stands', () => {
  const { host, players, run } = match();
  run(3);
  host.take('jo', 3, 'Jo');
  const jo = players[3];
  let n = 0;
  const send = (here: boolean) => host.receive('jo', writeKeys({ match: host.match, got: 0, heard: 0, inputs: [packInput(++n, { ...idleInput(jo.aim), here })] }));
  let way = 0, was = { x: jo.x, z: jo.z };
  const walk = () => { way += Math.hypot(jo.x - was.x, jo.z - was.z); was = { x: jo.x, z: jo.z }; };
  run(12, () => { send(false); walk(); });
  expect(way).toBeGreaterThan(8);
  // Now they look round. Nobody walks for them any more.
  run(1, () => send(true));
  walk();
  way = 0;
  run(4, () => { send(true); walk(); });
  expect(way).toBeLessThan(0.5);
  expect(jo.bot).toBe(false);
});

it('is no way to run faster: a page that keeps silent and then sends a heap of keys moves as fast as any other', () => {
  vi.useFakeTimers({ toFake: ['performance'] });
  const { host, players } = match();
  const jo = players[3];
  let n = 0;
  const keys = (here: boolean) => packInput(++n, { ...idleInput(jo.aim), here, mx: here ? 1 : 0 });
  const send = (...inputs: ReturnType<typeof packInput>[]) => { for (const input of inputs) host.receive('jo', writeKeys({ match: host.match, got: 0, heard: 0, inputs: [input] })); };
  const tick = () => { vi.advanceTimersByTime(TICK * 1000); host.tick(idleInput()); };
  host.take('jo', 3, 'Jo');
  for (let i = 0; i < 60; i++) { send(keys(false)); tick(); }
  send(...Array.from({ length: 60 }, () => keys(true)));
  const drive = vi.spyOn(host.game, 'drive');
  for (let i = 0; i < 60; i++) { send(keys(true)); tick(); }
  const steps = drive.mock.calls.filter(([p]) => p === jo).length;
  expect(steps).toBeGreaterThan(50);
  expect(steps).toBeLessThan(65);
});

it('before the match has begun it waits for them, as for everybody who still loads', () => {
  const { host, players, run } = match();
  Object.assign(host.game.world, { phase: 'reveal', time: 0 });
  host.take('jo', 3, 'Jo');
  players[3].here = false;
  run(2);
  expect(players[3].here).toBe(false);
});
