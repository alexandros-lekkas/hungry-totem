/** Whose time is up is not lost while a friend is pulling them up, but the moment that friend lets go or is hit. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TICK, idleInput, type Game, type Role } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { loadGame, saveGame } from '../src/sim/save';
import { Browser, FakeNet, run as pass } from './fakenet';
import { meadow, moveTo, run, sameLuck, started } from './play';

beforeAll(() => physicsReady);

/** P1 beside P2, who lies there with so many seconds left, usually after the bedside pause. The killer is far off. */
function fallen(bleed: number, helper: Role = 'survivor', respite = 0) {
  const g = started(4);
  const [killer, friend, down, other] = g.world.players;
  const at = meadow();
  moveTo(killer, at.x + 60, at.z);
  moveTo(friend, at.x, at.z);
  moveTo(down, at.x + 1, at.z);
  moveTo(other, at.x + 40, at.z);
  friend.role = helper;
  Object.assign(down, { status: 'down', hp: 0, bleed, respite });
  const pull = (seconds: number, use = true) => run(g, seconds, (id) => (id === friend.id ? { use } : {}));
  return { g, killer, friend, down, pull };
}

describe('a friend holds on', () => {
  it('and whoever lies there is up again, though their time ran out meanwhile', () => {
    const { down, pull } = fallen(1);
    pull(0.5);
    // It runs on all the same.
    expect(down.bleed).toBeCloseTo(0.5, 1);
    pull(2.5);
    expect([down.status, down.bleed]).toEqual(['down', 0]);
    pull(0.6);
    expect(down.status).toBe('up');
  });

  it('lets go, and it is over at once: nobody is kept alive by beginning again and again', () => {
    const { down, pull } = fallen(1);
    pull(3.2);
    expect(down.status).toBe('down');
    pull(0.05, false);
    expect(down.status).toBe('ghost');
  });

  it('lets go in time, and what is left runs on from there', () => {
    const { down, pull } = fallen(5);
    pull(2);
    pull(1, false);
    expect(down.status).toBe('down');
    expect(down.bleed).toBeCloseTo(2, 1);
    pull(1.9, false);
    expect(down.status).toBe('down');
    pull(0.2, false);
    expect(down.status).toBe('ghost');
  });

  it('is hit, and it is over', () => {
    const { g, killer, friend, down, pull } = fallen(1);
    pull(2);
    expect(down.status).toBe('down');
    (g as unknown as { hurt: (p: object, by: object) => void }).hurt(friend, killer);
    expect(friend.status).toBe('up');
    pull(0.1);
    expect(down.status).toBe('ghost');
  });

  describe('on a line that loses keys', () => {
    /** So many steps in which nothing comes from the friend. */
    const silence = (g: Game, friend: { id: number }, steps: number) => {
      for (let i = 0; i < steps; i++) {
        for (const p of g.world.players) if (p.id !== friend.id) g.drive(p, idleInput(p.aim));
        g.step();
      }
    };
    it('no keys is no letting go, and the first ones without E are', () => {
      const { g, friend, down, pull } = fallen(1);
      pull(2);
      silence(g, friend, 11);
      expect([down.status, down.bleed]).toEqual(['down', 0]);
      pull(0.5);
      expect(down.status).toBe('down');
      pull(TICK, false);
      expect(down.status).toBe('ghost');
    });
    it('is hit meanwhile, and it is over', () => {
      const { g, killer, friend, down, pull } = fallen(1);
      pull(2);
      (g as unknown as { hurt: (p: object, by: object) => void }).hurt(friend, killer);
      silence(g, friend, 1);
      expect(down.status).toBe('ghost');
    });
    it('is moved away meanwhile, and it is over', () => {
      const { g, friend, down, pull } = fallen(1);
      pull(2);
      moveTo(friend, down.x + 9, down.z);
      silence(g, friend, 1);
      expect(down.status).toBe('ghost');
    });
  });

  it('is a traitor: no other than anybody else', () => {
    const { down, pull } = fallen(1, 'traitor');
    pull(3);
    expect(down.status).toBe('down');
    pull(0.05, false);
    expect(down.status).toBe('ghost');
  });

  it('also while the match goes over to another browser', () => {
    const { g, friend, down, pull } = fallen(1);
    pull(2);
    const next: Game = loadGame(JSON.parse(JSON.stringify(saveGame(g))));
    run(next, 0.5, (id) => (id === friend.id ? { use: true } : {}));
    expect(next.world.players[down.id].status).toBe('down');
    run(next, 1.2, (id) => (id === friend.id ? { use: true } : {}));
    expect(next.world.players[down.id].status).toBe('up');
  });
});

it('nobody holds on: it ends when it always did', () => {
  const { down, pull } = fallen(3);
  pull(2.9, false);
  expect(down.status).toBe('down');
  pull(0.2, false);
  expect(down.status).toBe('ghost');
});

describe('in a room', () => {
  beforeEach(() => void (sameLuck(), vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'Date'] })));
  afterEach(() => void vi.useRealTimers());
  it('the ring of the fallen one stands empty and still, for the host and on their own screen', () => {
    const net = new FakeNet();
    const all = [new Browser(net, 'ABCDE', true, 'Host'), new Browser(net, 'ABCDE', false, 'G1')];
    const [host, guest] = all;
    pass(all, 1);
    host.lobby.start(5);
    pass(all, 1);
    const { game } = host.host;
    Object.assign(game.world, { phase: 'play', killerWait: 0 });
    const { players } = game.world;
    players.forEach((p, i) => (p.role = i === players.length - 1 ? 'killer' : 'survivor'));
    game.killer!.stun = 1e5;
    const me = guest.session!.me;
    const at = meadow();
    players.forEach((p, i) => moveTo(p, at.x + (i === 0 ? 0 : i === me ? 1 : 40 + i * 3), at.z));
    Object.assign(players[me], { status: 'down', hp: 0, bleed: 1, respite: 0 });
    host.press = () => ({ use: true });
    const seen: [string, number][] = [];
    for (let i = 0; i < 9; i++) {
      pass(all, 0.2);
      const q = guest.session!.world.players[me];
      if (i > 5) seen.push([q.status, q.bleed], [players[me].status, players[me].bleed]);
    }
    expect(seen).toEqual(seen.map(() => ['down', 0]));
    host.press = () => ({});
    pass(all, 0.5);
    expect([players[me].status, guest.session!.world.players[me].status]).toEqual(['ghost', 'ghost']);
  });

  const LINES = { good: { delay: 15, jitter: 3 }, phone: { delay: 60, jitter: 40 }, far: { delay: 75, jitter: 30, loss: 0.05 }, poor: { delay: 150, jitter: 120, loss: 0.2 } };
  it.each(Object.entries(LINES))('a guest who holds E pulls them up though the time runs out, and who lets go does not: %s line', (_, weather) => {
    /** What each try is about. An island without a meadow does not count, and the next one takes its place. */
    const tries = [false, false, false, true];
    for (let n = 0; tries.length; n++) {
      expect(n).toBeLessThan(20);
      const lets = tries[0];
      sameLuck(n + 1);
      const net = new FakeNet();
      const all = [new Browser(net, 'ABCDE', true, 'Host'), new Browser(net, 'ABCDE', false, 'G1')];
      const [host, guest] = all;
      pass(all, 1);
      host.lobby.start(5);
      pass(all, 1);
      const { game } = host.host;
      Object.assign(game.world, { phase: 'play', killerWait: 0 });
      const { players } = game.world;
      players.forEach((p, i) => (p.role = i === players.length - 1 ? 'killer' : 'survivor'));
      game.killer!.stun = 1e5;
      const me = guest.session!.me;
      const down = players.find((p, i) => i !== 0 && i !== me && p.role !== 'killer')!;
      let at: ReturnType<typeof meadow>;
      try { at = meadow(); } catch { continue; }
      tries.shift();
      // The others are too far off to help.
      players.forEach((p, i) => moveTo(p, at.x + (p === down ? 0 : i === me ? 1 : 40 + i * 3), at.z));
      Object.assign(net.weather, weather);
      pass(all, 2);
      // A computer plays them, and in two seconds it may have walked out of reach.
      moveTo(down, players[me].x - 1, players[me].z);
      Object.assign(down, { status: 'down', hp: 0, bleed: 2.5, respite: 0 });
      guest.press = () => ({ use: true });
      let empty = 0;
      for (let k = 0; k < 60 && down.status === 'down' && !(lets && empty > 2); k++) {
        pass(all, 0.1);
        if (down.bleed <= 0) empty++;
      }
      if (lets) {
        expect(down.status).toBe('down');
        guest.press = () => ({});
        pass(all, 1);
      }
      expect([down.status, empty > 0], `try ${n}`).toEqual([lets ? 'ghost' : 'up', true]);
    }
  });
});

it('a second friend can finish an interrupted rescue, without stacking two sets of hands', () => {
  const { g, friend, down, pull } = fallen(30);
  const other = g.world.players[3];
  moveTo(other, down.x + 1, down.z);
  run(g, 2, (id) => ({ use: id === friend.id || id === other.id }));
  expect(down.status).toBe('down');
  pull(1, false);
  expect(down.aid).toBeCloseTo(1.8);
  run(g, 1.8, (id) => ({ use: id === other.id }));
  expect(down.status).toBe('up');
  g.physics.free();
});

it('standing guard stops the clock for six seconds total, even if friends trade places', () => {
  const { g, friend, down, pull } = fallen(3, 'survivor', 6);
  pull(4, false);
  expect(down.bleed).toBe(3);
  moveTo(friend, down.x + 8, down.z);
  moveTo(g.world.players[3], down.x + 1, down.z);
  pull(4, false);
  expect(down.bleed).toBeCloseTo(1, 1);
  pull(1.1, false);
  expect(down.status).toBe('ghost');
  g.physics.free();
});

it('somebody stunned cannot help or stop the clock', () => {
  const { g, friend, down, pull } = fallen(3, 'survivor', 6);
  friend.stun = 2;
  pull(1, false);
  expect(down.bleed).toBeCloseTo(2);
  g.physics.free();
});

it.each(['help', 'scare'])('returns away from danger with a shield after %s', (how) => {
  const { g, killer, down, pull } = fallen(20);
  moveTo(killer, down.x + 2, down.z);
  if (how === 'help') pull(3.6);
  else {
    Object.assign(down, { status: 'ghost', hp: 2 });
    run(g, TICK, (id) => ({ feed: id === down.id }));
  }
  expect(down.status).toBe('up');
  expect(Math.hypot(down.x - killer.x, down.z - killer.z)).toBeGreaterThan(6);
  const hp = down.hp;
  moveTo(killer, down.x - 1.5, down.z);
  run(g, 3.2);
  const hit = () => (g as unknown as { hurt: (p: object, by: object) => void }).hurt(down, killer);
  hit();
  expect(down.hp).toBe(hp);
  expect(Math.hypot(down.vx, down.vz)).toBeLessThan(0.1);
  run(g, 2);
  hit();
  expect(down.hp).toBe(hp - 1);
  g.physics.free();
});
