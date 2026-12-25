import { beforeAll, describe, expect, it } from 'vitest';
import { IN_BOAT, ON_GROUND, type Game } from '../src/sim/game';
import { BOAT, dist, floorAt, landHeight, makeRng, pierPoint } from '../src/sim/island';
import { idleInput } from '../src/sim/move';
import { physicsReady } from '../src/sim/physics';
import { comeUp, postOf } from '../src/sim/vigil';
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
function step(game: Game): void {
  for (const p of game.world.players) game.drive(p, idleInput(p.aim));
  game.step();
  game.events = [];
}
const purse = (game: Game) => game.vigil as unknown as { left: number; warned: number };
/** So many seconds until the ground opens. The last fifteen are the warning. */
const spend = (game: Game, seconds: number) => Object.assign(purse(game), { left: Math.max(0, seconds - 15), warned: Math.max(0, 15 - seconds) });
/** Far from the boat and from everybody. */
const out = (game: Game) => game.parts.map((i) => ({ x: i.x + 2, z: i.z })).filter((i) => dist(i, BOAT) > 75)[0];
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
  it('is warned in good time, and then taken to where the others are', () => {
    const game = guarding();
    const k = game.killer!;
    let warned = Infinity;
    const at = wait(game, 80, (t) => k.bored > 0 && (warned = Math.min(warned, t)));
    expect(at).toBeGreaterThan(40);
    expect(at).toBeLessThan(50);
    expect(at - warned).toBeGreaterThan(14);
    wait(game, 0.1);
    for (let i = 0; i < 400; i++) {
      for (const p of game.world.players) game.drive(p, idleInput(p.aim));
      game.step();
    }
    expect(dist(k, BOAT)).toBeGreaterThan(60);
    const near = Math.min(...game.world.players.filter((p) => p !== k).map((p) => dist(p, k)));
    expect(near).toBeGreaterThan(25);
    expect(near).toBeLessThan(60);
  });

  it('is left alone elsewhere, and gains little by stepping out for a moment', () => {
    const game = guarding();
    const k = game.killer!;
    put(game, k.id, out(game));
    expect(wait(game, 40)).toBe(Infinity);
    // Ten seconds there, five away.
    spend(game, 20);
    const at = wait(game, 60, (t) => {
      const there = t % 15 < 10;
      if (there !== dist(k, BOAT) < 40) put(game, k.id, there ? pier() : out(game));
    });
    // Only the seconds out there, one for one.
    expect(at).toBeLessThan(57);
  });

  it('gains nothing by company, whoever that is', () => {
    const times = (['survivor', 'traitor'] as const).map((role) => {
      const game = guarding();
      const friend = game.world.players[2];
      friend.role = role;
      spend(game, 20);
      return wait(game, 60, () => {
        const at = pierPoint(-12);
        if (dist(friend, at) > 4) put(game, friend.id, at);
      });
    });
    expect(times[0]).toBeLessThan(27);
    // The same with a traitor, or he would learn who it is.
    expect(Math.abs(times[0] - times[1])).toBeLessThan(0.1);
  });

  it('buys no time by hearts taken there', () => {
    const game = guarding();
    const friend = game.world.players[1];
    put(game, friend.id, pierPoint(-12));
    spend(game, 20);
    let left = 2;
    expect(wait(game, 60, (t) => { if (left && t > 5 * (3 - left)) { left--; game.wound(friend); } })).toBeLessThan(27);
  });

  it('has the same patience every time, and only a hunt out there buys much back', () => {
    const second = (company: boolean) => {
      const game = guarding();
      const k = game.killer!;
      spend(game, 0.5);
      expect(wait(game, 5)).toBeLessThan(5);
      const again = purse(game).left;
      const at = out(game);
      // Twenty seconds out there, with somebody in sight or with nobody.
      for (let t = 0; t < 20; t += 1 / 60) {
        k.under = 0;
        if (dist(k, at) > 3) put(game, k.id, at);
        for (const p of game.world.players) if (p !== k) p.hiding = company && p.id === 1 ? -1 : 0;
        if (company && dist(game.world.players[1], at) > 14) put(game, 1, { x: at.x + 6, z: at.z });
        step(game);
      }
      return purse(game).left - again;
    };
    const [alone, hunting] = [second(false), second(true)];
    expect(alone).toBeGreaterThan(2);
    expect(hunting).toBeGreaterThan(alone * 2);
  });

  it('may stand at a whole boat for longer, and is never taken once the engine runs', () => {
    const stand = (whole: boolean, engine: number) => {
      const game = guarding();
      spend(game, 20);
      if (whole) for (const i of game.parts) i.holder = IN_BOAT;
      game.world.engine = engine;
      return wait(game, 25);
    };
    expect(stand(false, 0)).toBeLessThan(22);
    expect(stand(true, 0)).toBe(Infinity);
    expect(stand(true, 0.5)).toBe(Infinity);
  });

  it('may follow somebody there from afar', () => {
    const game = guarding();
    const k = game.killer!;
    const friend = game.world.players[1];
    // Along the shore of a circle, first out there and then at the boat, one running after the other.
    const run = (seconds: number, from: { x: number; z: number }) => {
      put(game, friend.id, { x: from.x + 3, z: from.z });
      put(game, k.id, from);
      let worst = 0;
      for (let t = 0; t < seconds; t += 1 / 60) {
        Object.assign(friend, { x: from.x + 3, z: from.z, vx: 4, vz: 0 });
        Object.assign(k, { x: from.x, z: from.z, vx: 4, vz: 0 });
        step(game);
        worst = Math.max(worst, k.bored);
      }
      return worst;
    };
    const vigil = purse(game);
    vigil.left = 20;
    run(3, out(game));
    const before = vigil.left;
    run(12, pierPoint(-14));
    expect(before - vigil.left).toBeLessThan(5);
  });

  it('sees the sign for the same fifteen seconds before the ground opens, wherever he stands and whatever he does', () => {
    const lit = (o: number, whole: boolean, runs = 0) => {
      const game = guarding();
      const [k, friend] = [game.killer!, game.world.players[1]];
      if (whole) for (const i of game.parts) i.holder = IN_BOAT;
      const at = pierPoint(o);
      put(game, k.id, at);
      spend(game, 16);
      let first = Infinity;
      const taken = wait(game, 40, (t) => {
        // Now and then he runs a few steps after somebody.
        if (runs && t % 6 < runs) { Object.assign(friend, { x: at.x + 6, z: at.z, vx: 4, vz: 0 }); Object.assign(k, { x: at.x, z: at.z, vx: 4, vz: 0 }); }
        if (k.bored > 0) first = Math.min(first, t);
        // Once it is there it stays.
        else expect(first).toBe(Infinity);
      });
      return taken - first;
    };
    for (const seconds of [lit(-3, false), lit(-3, true), lit(-14, false, 2)]) {
      expect(seconds).toBeGreaterThan(14);
      expect(seconds).toBeLessThan(18.5);
    }
  });

  it('sees no sign during a long hunt there, and is warned again when it is over', () => {
    const game = guarding();
    const [k, friend] = [game.killer!, game.world.players[1]];
    const at = pierPoint(-14);
    spend(game, 10);
    let lit = 0;
    for (let t = 0; t < 30; t += 1 / 60) {
      Object.assign(friend, { x: at.x + 6, z: at.z, vx: 4, vz: 0 });
      Object.assign(k, { x: at.x, z: at.z, vx: 4, vz: 0 });
      step(game);
      expect(k.under).toBe(0);
      if (k.bored > 0) lit += 1 / 60;
    }
    expect(lit).toBeLessThan(14);
    expect(k.bored).toBe(0);
    put(game, friend.id, far(game));
    let first = Infinity;
    const taken = wait(game, 20, (t) => { if (k.bored > 0) first = Math.min(first, t); });
    expect(taken - first).toBeGreaterThan(4);
    expect(taken - first).toBeLessThan(7);
  });

  it('sees the sign go out on the way, before he is all the way out', () => {
    const game = guarding();
    const k = game.killer!;
    spend(game, 15);
    wait(game, 5);
    expect(k.bored).toBeGreaterThan(0.2);
    const [a, b] = [BOAT, out(game)];
    const way = Array.from({ length: 80 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / 80, z: a.z + ((b.z - a.z) * i) / 80 })).find((p) => dist(p, BOAT) > 52)!;
    put(game, k.id, way);
    step(game);
    expect(k.bored).toBe(0);
    expect(dist(k, BOAT)).toBeLessThan(65);
  });

  it('is never taken while he hunts somebody, only when that is over', () => {
    const game = guarding();
    const [k, friend] = [game.killer!, game.world.players[1]];
    const from = pierPoint(-14);
    spend(game, 0.5);
    for (let t = 0; t < 12; t += 1 / 60) {
      Object.assign(friend, { x: from.x + 6, z: from.z, vx: 4, vz: 0 });
      Object.assign(k, { x: from.x, z: from.z, vx: 4, vz: 0 });
      step(game);
      expect(k.under).toBe(0);
    }
    put(game, friend.id, far(game));
    expect(wait(game, 12)).toBeLessThan(10);
  });

  it('comes up beside nobody, not even beside somebody who is down', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const game = guarding(seed);
      const k = game.killer!;
      const [a, b] = game.world.players.filter((p) => p !== k);
      b.status = 'down';
      put(game, b.id, { x: a.x + 3, z: a.z });
      const to = comeUp(game.world, k, makeRng(seed));
      expect(to).toBeDefined();
      if (!to) continue;
      for (const p of game.world.players) if (p !== k) expect(dist(p, to)).toBeGreaterThan(20);
      expect(dist(to, BOAT)).toBeGreaterThan(65);
      expect(to.y).toBeCloseTo(floorAt(to.x, to.z, landHeight(to.x, to.z) + 0.5, 0.3).y, 1);
    }
  });

  it('is not shown where somebody hides', () => {
    const game = guarding();
    const k = game.killer!;
    for (const p of game.world.players) p.hiding = p === k ? -1 : 0;
    const spots = [far(game), pier()].map((at) => {
      for (const p of game.world.players) if (p !== k) put(game, p.id, at);
      return Array.from({ length: 8 }, (_, i) => comeUp(game.world, k, makeRng(i + 1))!);
    });
    const near = (list: { x: number; z: number }[]) => list.filter((s) => dist(s, far(game)) < 60).length;
    // No more often beside them than when they are somewhere else.
    expect(near(spots[0])).toBeLessThanOrEqual(near(spots[1]));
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

describe('a killer who only sits by the last part', () => {
  /** One part missing. It lies far from the boat and he stands beside it, everybody else a long way off. */
  function last(moon = true): { game: Game; k: Game['world']['players'][0]; part: Game['parts'][0] } {
    const game = guarding();
    const k = game.killer!;
    const part = [...game.parts].sort((a, b) => dist(b, BOAT) - dist(a, BOAT))[0];
    for (const i of game.parts) if (i !== part) i.holder = IN_BOAT;
    game.world.bloodMoon = moon;
    put(game, k.id, { x: part.x + 2, z: part.z });
    for (const p of game.world.players) if (p !== k) put(game, p.id, pierPoint(-30));
    return { game, k, part };
  }

  it('is warned as at the boat, and taken away from it', () => {
    const { game, k, part } = last();
    let warned = Infinity;
    const at = wait(game, 60, (t) => k.bored > 0 && (warned = Math.min(warned, t)));
    expect(at).toBeGreaterThan(40);
    expect(at).toBeLessThan(50);
    expect(at - warned).toBeGreaterThan(14);
    for (let i = 0; i < 400; i++) step(game);
    expect(dist(k, part)).toBeGreaterThan(38);
    expect(dist(k, BOAT)).toBeGreaterThan(65);
  });

  it('but not before the moon shows it to him, nor while two are missing or somebody carries it', () => {
    const { game, k, part } = last(false);
    expect(postOf(game.world, k).kind).toBe('boat');
    game.world.bloodMoon = true;
    expect(postOf(game.world, k).kind).toBe(part.kind);
    part.holder = 1;
    expect(postOf(game.world, k).kind).toBe('boat');
    part.holder = ON_GROUND;
    game.parts.find((i) => i !== part)!.holder = ON_GROUND;
    expect(postOf(game.world, k).kind).toBe('boat');
  });
});
