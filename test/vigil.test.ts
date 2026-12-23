import { beforeAll, describe, expect, it } from 'vitest';
import { IN_BOAT, type Game } from '../src/sim/game';
import { BOAT, dist, floorAt, isBlocked, landHeight, makeRng, pierPoint } from '../src/sim/island';
import { idleInput } from '../src/sim/move';
import { physicsReady } from '../src/sim/physics';
import { comeUp } from '../src/sim/vigil';
import { moveTo, started } from './play';

beforeAll(() => physicsReady);

/** Where the killer stands after so many seconds, everybody else at the other end of the island. */
function wait(game: Game, seconds: number, each: (t: number) => void = () => {}): number {
  const k = game.killer!;
  for (let t = 0; t < seconds; t += 1 / 60) {
    each(t);
    for (const p of game.world.players) game.drive(p, idleInput(p.aim));
    game.step();
    game.events = [];
    if (k.under > 0) return t;
  }
  return Infinity;
}
const pier = () => pierPoint(-3);
function guarding(seed = 3): Game {
  const game = started(5, seed);
  game.world.killerWait = 0;
  put(game, game.killer!.id, pier());
  for (const p of game.world.players) if (p !== game.killer && dist(p, BOAT) < 90) put(game, p.id, far(game));
  return game;
}
const put = (game: Game, id: number, at: { x: number; z: number }) => moveTo(game.world.players[id], at.x, at.z);
const far = (game: Game) => game.parts.map((i) => ({ x: i.x, z: i.z })).sort((a, b) => dist(b, BOAT) - dist(a, BOAT))[0];

describe('a killer who only sits by the boat', () => {
  it('is warned, and then taken to where the others are', () => {
    const game = guarding();
    const k = game.killer!;
    let warned = Infinity;
    const at = wait(game, 40, (t) => k.bored > 0 && (warned = Math.min(warned, t)));
    expect(at).toBeGreaterThan(20);
    // A quiet spell first, as after a blow, and then his patience.
    expect(at).toBeLessThan(33);
    expect(at - warned).toBeGreaterThan(6);
    wait(game, 0.1);
    for (let i = 0; i < 400; i++) {
      for (const p of game.world.players) game.drive(p, idleInput(p.aim));
      game.step();
    }
    expect(dist(k, BOAT)).toBeGreaterThan(55);
    const near = Math.min(...game.world.players.filter((p) => p !== k).map((p) => dist(p, k)));
    expect(near).toBeGreaterThan(25);
    expect(near).toBeLessThan(60);
  });

  it('is left alone elsewhere, and does not get far by stepping out for a moment', () => {
    const game = guarding();
    const k = game.killer!;
    put(game, k.id, far(game));
    expect(wait(game, 40)).toBe(Infinity);
    put(game, k.id, pier());
    // Ten seconds there, five away: still taken within a minute.
    const out = far(game);
    const at = wait(game, 70, (t) => {
      const there = t % 15 < 10;
      if (there !== dist(k, BOAT) < 40) put(game, k.id, there ? pier() : out);
    });
    expect(at).toBeLessThan(60);
  });

  it('is not told off right after he has run there', () => {
    const game = guarding();
    const k = game.killer!;
    const until = (press: (t: number) => boolean) => {
      for (let t = 0; t < 60; t += 1 / 60) {
        const running = press(t);
        for (const p of game.world.players) game.drive(p, idleInput(p.aim));
        // On his way up and down the pier, at a run.
        if (running) Object.assign(k, { speed: 6.6 });
        game.step();
        if (k.bored > 0) return t;
      }
      return Infinity;
    };
    // Quiet first, then twenty seconds of running: the warning is still some seconds of standing away.
    const at = until((t) => t > 8 && t < 28);
    expect(at).toBeGreaterThan(32);
    expect(at).toBeLessThan(40);
  });

  it('may stay while there is somebody to hunt, whoever that is, but not for ever', () => {
    const times = (['survivor', 'traitor'] as const).map((role) => {
      const game = guarding();
      const friend = game.world.players[2];
      friend.role = role;
      return wait(game, 90, () => {
        const at = pierPoint(-12);
        if (dist(friend, at) > 4) put(game, friend.id, at);
      });
    });
    expect(times[0]).toBeGreaterThan(50);
    expect(times[0]).toBeLessThan(80);
    // The same with a traitor, or he would learn who it is.
    expect(Math.abs(times[0] - times[1])).toBeLessThan(0.1);
  });

  /** The killer is a person who runs after a friend, round and round on open ground by the boat, and never strikes. */
  function chase(gap: number, seconds: number, blind = false, behind = 0) {
    const game = guarding();
    const k = game.killer!;
    const friend = game.world.players[1];
    let c = pierPoint(-14);
    for (let out = -8; out > -34; out -= 2) for (let side = -20; side <= 20; side += 4) {
      const at = pierPoint(out, side);
      const flat = Array.from({ length: 24 }, (_, i) => ({ x: at.x + Math.sin(i / 3.8) * 8, z: at.z + Math.cos(i / 3.8) * 8 }))
        .every((q) => !isBlocked(q.x, q.z) && landHeight(q.x, q.z) > 0.3 && Math.abs(landHeight(q.x, q.z) - landHeight(at.x, at.z)) < 1.2);
      if (flat) c = at;
    }
    // First he waits there until it grumbles.
    for (let t = 0; t < 60 && k.bored < 0.5; t += 1 / 60) wait(game, 1 / 60);
    expect(k.bored).toBeGreaterThan(0.4);
    const round = (a: number) => ({ x: c.x + Math.sin(a) * 8, z: c.z + Math.cos(a) * 8 });
    put(game, k.id, round(0));
    put(game, friend.id, round(gap));
    const to = (id: number, at: { x: number; z: number }) => {
      const p = game.world.players[id];
      const yaw = Math.atan2(at.x - p.x, at.z - p.z);
      return { ...idleInput(yaw), mx: Math.sin(yaw), mz: Math.cos(yaw) };
    };
    let angry = 0;
    let taken = Infinity;
    for (let t = 0; t < seconds && taken === Infinity; t += 1 / 60) {
      const a = Math.atan2(friend.x - c.x, friend.z - c.z);
      // Now and then the friend is out of sight for three seconds.
      friend.hiding = blind && t % 12 > 9 ? 0 : -1;
      for (const p of game.world.players) game.drive(p, p === friend ? to(p.id, round(a + 0.5)) : p === k && dist(k, friend) > behind ? to(k.id, round(Math.atan2(k.x - c.x, k.z - c.z) + 0.5)) : idleInput(p.aim));
      game.step();
      friend.hiding = -1;
      if (t > 0.5) angry = Math.max(angry, k.bored);
      if (k.under > 0) taken = t;
    }
    return { angry, taken };
  }

  it('is never taken in the middle of a chase, struck or not, seen every moment or not', () => {
    for (const blind of [false, true]) expect(chase(1.2, 55, blind)).toEqual({ angry: 0, taken: Infinity });
  });

  it('cannot run after somebody for ever without a blow, but nobody goes with a friend right beside him', () => {
    expect(chase(1.2, 110).taken).toBe(Infinity);
    const { taken } = chase(2.6, 110, false, 13.5);
    expect(taken).toBeGreaterThan(60);
    expect(taken).toBeLessThan(100);
  });

  it('comes up beside nobody, not even beside somebody who is down', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const game = guarding(seed);
      const k = game.killer!;
      const [a, b] = game.world.players.filter((p) => p !== k);
      b.status = 'down';
      put(game, b.id, { x: a.x + 3, z: a.z });
      const to = comeUp(game.world, k, makeRng(seed));
      if (!to) continue;
      for (const p of game.world.players) if (p !== k) expect(dist(p, to)).toBeGreaterThan(20);
      expect(to.y).toBeCloseTo(floorAt(to.x, to.z, landHeight(to.x, to.z) + 0.5, 0.3).y, 1);
    }
  });
});

describe('a whole boat', () => {
  it('starts by itself in the end, and the match is over soon after', () => {
    const game = guarding();
    for (const i of game.parts) i.holder = IN_BOAT;
    let t = 0;
    for (; t < 300 && game.world.phase === 'play'; t += 1 / 60) {
      for (const p of game.world.players) game.drive(p, idleInput(p.aim));
      game.step();
      if (t < 60) expect(game.world.sailing).toBe(0);
    }
    expect(t).toBeLessThan(230);
  });
});
