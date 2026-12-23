/** Who is the killer and who the traitor, evening after evening. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { packInfo } from '../src/net/wire';
import { Game, type Player, type Role, type Seat } from '../src/sim/game';
import { makeRng } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { Turns } from '../src/sim/turns';
import { LIVE } from '../src/sim/twists';
import { Browser, FakeNet, run } from './fakenet';
import { LONG, sameLuck } from './play';

beforeAll(() => physicsReady);
beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
afterEach(() => void vi.useRealTimers());

const CODE = 'TURNS';
const seats = (persons: number, total = 5): Seat[] =>
  Array.from({ length: total }, (_, i) => ({ name: `P${i}`, bot: i >= persons, look: i }));
/** Which seats got the role in many matches. Only the dealing is done, first thing in a match, or 900 islands' worth of physics would be built for it. The long run plays real ones. */
function dealt(list: Seat[], role: Role, times = 60, real = LONG): number[] {
  const got: number[] = [];
  for (let seed = 1; seed <= times; seed++) {
    if (real) {
      got.push(new Game(list, seed, 7).world.players.findIndex((p) => p.role === role));
      continue;
    }
    const table = Object.assign(Object.create(Game.prototype), { rng: makeRng(seed) }) as { makePlayer(s: Seat, id: number): Player; dealRoles(p: Player[], s: Seat[]): void };
    const players = list.map((s, id) => table.makePlayer(s, id));
    table.dealRoles(players, list);
    got.push(players.findIndex((p) => p.role === role));
  }
  return got;
}
const kinds = (list: number[]) => [...new Set(list)].sort();

function room(guests: number) {
  const net = new FakeNet();
  const all = ['Host', ...Array.from({ length: guests }, (_, i) => `G${i + 1}`)].map((name, i) => new Browser(net, CODE, !i, name));
  run(all, 1);
  return { net, all, host: all[0] };
}
/** Starts a match and says who hunts. */
function hunter(host: Browser, all: Browser[]) {
  host.lobby.start(5);
  run(all, 0.2);
  return host.host.game.killer!;
}

describe('the killer', () => {
  it('is dealt here as in a real match', () => {
    for (const persons of [1, 3]) {
      const real = [1, 2, 3, 4].map((seed) => new Game(seats(persons), seed, 7).world.players);
      for (const role of ['killer', 'traitor'] as const) expect(dealt(seats(persons), role, 4, false)).toEqual(real.map((all) => all.findIndex((p) => p.role === role)));
    }
  });

  it('is always a person when there are two or more', () => {
    for (const persons of [2, 3, 5]) expect(kinds(dealt(seats(persons), 'killer'))).toEqual([0, 1, 2, 3, 4].slice(0, persons));
  });

  it('can be anybody when one person is alone in a room, and what they choose in practice', () => {
    expect(kinds(dealt(seats(1), 'killer'))).toEqual([0, 1, 2, 3, 4]);
    const practice = (wants: Role) => seats(1).map((s, i) => (i ? s : { ...s, wants }));
    expect(kinds(dealt(practice('killer'), 'killer', 20))).toEqual([0]);
    expect(dealt(practice('survivor'), 'killer', 20)).not.toContain(0);
    expect(dealt(practice('survivor'), 'traitor', 20)).not.toContain(0);
  });

  it('is somebody else each time, and everybody once before anybody twice', () => {
    const { all, host } = room(2);
    const names = Array.from({ length: 12 }, () => hunter(host, all).name);
    names.forEach((n, i) => i && expect(n).not.toBe(names[i - 1]));
    for (let i = 0; i < 12; i += 3) expect(new Set(names.slice(i, i + 3)).size, names.join()).toBe(3);
  });

  it('is next the one who came late and has not had a turn', () => {
    const { net, all, host } = room(1);
    const first = [hunter(host, all).name, hunter(host, all).name];
    expect([...first].sort()).toEqual(['G1', 'Host']);
    // A new round of turns has begun with this one.
    hunter(host, all);
    const late = new Browser(net, CODE, false, 'Late');
    run([...all, late], 1);
    const next = [hunter(host, [...all, late]), hunter(host, [...all, late])].map((p) => p.name);
    expect(next).toContain('Late');
    expect(next[0]).not.toBe(next[1]);
  });

  it('is played on by the computer from the moment its person leaves', () => {
    const { all, host } = room(2);
    let killer = hunter(host, all);
    while (killer.name === 'Host') killer = hunter(host, all);
    const { game } = host.host;
    Object.assign(game.world, { phase: 'play', killerWait: 0 });
    run(all, 0.3);
    const rest = all.filter((b) => b.name !== killer.name);
    all.find((b) => b.name === killer.name)!.lobby.close();
    run(rest, 0.1);
    expect(killer.bot).toBe(true);
    const from = { x: killer.x, z: killer.z };
    let far = 0;
    for (let i = 0; i < 12; i++) {
      run(rest, 0.5);
      far = Math.max(far, Math.hypot(killer.x - from.x, killer.z - from.z));
    }
    expect(far).toBeGreaterThan(5);
    expect(game.world.phase).toBe('play');
    expect(game.killer).toBe(killer);
  });
});

describe('the traitor', () => {
  it('is a person when three or more are not the killer, and anybody when there are fewer', () => {
    expect(Math.max(...dealt(seats(4), 'traitor'))).toBeLessThan(4);
    expect(kinds(dealt(seats(3), 'traitor', 120))).toEqual([-1, 0, 1, 2, 3, 4]);
  });

  it('is there just as often either way', () => {
    const times = LONG ? 200 : 90;
    const share = (persons: number) => dealt(seats(persons), 'traitor', times).filter((i) => i >= 0).length / times;
    // The same numbers are drawn, so it is there in the very same matches.
    expect([share(3), share(5)]).toEqual([share(1), share(1)]);
    expect(Math.abs(share(1) - 0.6)).toBeLessThan(LONG ? 0.11 : 0.15);
  });
});

describe('what the others learn of it', () => {
  it('is only who the killer is: not whose turn it was, nor how the traitor was found', () => {
    const { net, all, host } = room(3);
    net.keep = true;
    for (let i = 0; i < 5; i++) hunter(host, all);
    const words = net.log.filter((m) => m.from === 'Host' && !(m.message instanceof Uint8Array)).map((m) => JSON.stringify(m.message));
    expect(words.length).toBeGreaterThan(10);
    for (const w of words) expect(w).not.toMatch(/waits|traitor|key-|hunted|turns/);
    // The same players, with and without somebody who has to wait: everything told at the start has the same shape.
    const plain = new Game(seats(4), 3, 7);
    const waited = new Game(seats(4).map((s, i) => (i === 1 ? { ...s, waits: true } : s)), 3, 7);
    expect(Object.keys(packInfo(waited.world))).toEqual(Object.keys(packInfo(plain.world)));
    expect(waited.world.players.map((p) => Object.keys(p).join())).toEqual(plain.world.players.map((p) => Object.keys(p).join()));
  });
});

describe('the list of turns', () => {
  it('survives a reload of the host, and nonsense', () => {
    const turns = new Turns();
    turns.took('a');
    turns.took('b');
    const again = new Turns(turns.saved);
    expect(again.waiting(['a', 'b', 'c'])).toEqual(['a', 'b']);
    expect(again.waiting(['a', 'b'])).toEqual(['b']);
    for (const bad of ['', '{', '7', '[1,null]', null, undefined]) expect(new Turns(bad).waiting(['a'])).toEqual([]);
  });

  it('does not wait for people who have gone', () => {
    const turns = new Turns();
    turns.took('a');
    turns.took('b');
    expect(turns.waiting(['a', 'c'])).toEqual(['a']);
    turns.took('c');
    expect(turns.waiting(['a', 'c'])).toEqual(['c']);
    expect(turns.waiting(['a', 'b'])).toEqual([]);
  });
});

describe('what makes a night different', () => {
  it('never comes in the first match of a room, then in about every other one, never the same twice running', () => {
    const { host, all } = room(1);
    const had = Array.from({ length: 12 }, () => {
      host.lobby.start(5);
      run(all, 0.5);
      const name = host.host.game.world.twist?.name;
      expect(all[1].session!.world.twist?.name).toBe(name);
      host.lobby.finish();
      return name;
    });
    expect(had[0]).toBeUndefined();
    const some = had.filter((name) => name !== undefined);
    expect(some.length).toBeGreaterThan(2);
    expect(some.length).toBeLessThan(10);
    some.forEach((name, i) => {
      expect(LIVE).toContain(name);
      expect(name).not.toBe(some[i - 1]);
    });
  });
});
