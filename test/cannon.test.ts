/** The cannon beside the circus: in, three seconds of hissing, and down again 45 m further on, on ground one can stand on. */
import { beforeAll, describe, expect, it } from 'vitest';
import { cleanInfo, packInfo, type Info } from '../src/net/wire';
import { Bots } from '../src/sim/bots';
import { COOLS, HISS, cannonFor, hot, lit, stuck } from '../src/sim/cannon';
import { Game, TICK, idleInput, type Input } from '../src/sim/game';
import { CANNONS, EDGE, PLACES, buildIsland, sizeFor, dist, fits, isBlocked, landHeight } from '../src/sim/island';
import { Pose, movePlayer } from '../src/sim/move';
import { mainOffer } from '../src/sim/offer';
import { findPath } from '../src/sim/path';
import { physicsReady } from '../src/sim/physics';
import { loadGame, saveGame } from '../src/sim/save';
import { good, landing } from '../src/sim/shot';
import { joined } from '../src/sim/stranded';
import { LONG, moveTo, people, run } from './play';

beforeAll(() => physicsReady);

function circus(map = 1, n = 4): Game {
  while (buildIsland(map, sizeFor(n)), !CANNONS.length) map++;
  const game = new Game(people(n), 1, map);
  Object.assign(game.world, { phase: 'play', killerWait: 0, time: 40 });
  const [g] = CANNONS;
  game.world.players.forEach((p, i) => { p.here = true; moveTo(p, PLACES[1].x + i * 2, PLACES[1].z + 6); });
  const p = game.world.players[1];
  const a = Array.from({ length: 32 }, (_, i) => (i / 32) * Math.PI * 2).find((b) => fits({ x: g.x + Math.sin(b) * 2, y: g.y, z: g.z + Math.cos(b) * 2 }, 0.36, 1.7))!;
  moveTo(p, g.x + Math.sin(a) * 2, g.z + Math.cos(a) * 2);
  p.aim = p.yaw = a + Math.PI;
  return game;
}
const tap = (game: Game, who: number, keys: Partial<Input> = { tapUse: true, use: true }) => run(game, TICK, (id) => (id === who ? keys : {}));

describe('the cannon', () => {
  it('stands beside every circus where one gets to it, and lets people down only where one can stand', () => {
    const maps = Array.from({ length: LONG ? 120 : 4 }, (_, i) => i + 1);
    let guns = 0;
    for (const map of maps) {
      buildIsland(map, sizeFor(5));
      expect(CANNONS.length, `map ${map}`).toBe(PLACES.some((p) => p.name === 'Circus') ? 1 : 0);
      if (!CANNONS.length) continue;
      guns++;
      const [g] = CANNONS;
      const way = findPath(PLACES[1], g);
      expect(way?.length ? dist(way[way.length - 1], g) : 99, `map ${map}`).toBeLessThan(2.6);
      const spots = Array.from({ length: 24 }, (_, i) => landing(g, (i / 24) * Math.PI * 2));
      for (const s of spots) {
        expect(s, `map ${map}`).toBeDefined();
        expect(good(s!.x, s!.z) && !isBlocked(s!.x, s!.z) && joined(s!.x, s!.z) && s!.y > 0.5 && Math.max(Math.abs(s!.x), Math.abs(s!.z)) < EDGE - 10, `map ${map}`).toBe(true);
        expect(dist(s!, g)).toBeGreaterThan(38);
        expect(dist(s!, g)).toBeLessThan(52);
      }
    }
    expect(guns).toBeGreaterThan(maps.length / 3);
  });

  it('throws whoever lit it onto the mark, unhurt, in every direction', () => {
    const game = circus();
    const { world } = game;
    const p = world.players[1];
    for (let i = 0; i < 6; i++) {
      const g = CANNONS[0];
      moveTo(p, g.x + Math.sin(p.aim + Math.PI) * 2, g.z + Math.cos(p.aim + Math.PI) * 2);
      Object.assign(p, { limp: 0, stun: 0 });
      if (cannonFor(world, p) !== 'climb') throw new Error(`no way in: ${cannonFor(world, p)}`);
      expect(mainOffer(world, p)).toMatchObject({ does: 'cannon', uses: 'next' });
      tap(game, 1);
      expect(p.pose).toBe(Pose.barrel);
      const yaw = i;
      run(game, 1.6, () => ({ yaw }));
      expect(mainOffer(world, p)).toMatchObject({ does: 'cannon', uses: 'flame' });
      const to = landing(g, p.yaw)!;
      tap(game, 1, { tapUse: true, use: true, yaw });
      expect(lit(world)).toBe(true);
      // No way out now.
      run(game, HISS - 0.2, (id) => (id === 1 ? { yaw, jump: Math.floor(world.time * 8) % 2 === 0 } : {}));
      expect(p.pose).toBe(Pose.barrel);
      run(game, 0.4, () => ({ yaw }));
      expect(p.pose).toBe(Pose.fly);
      let high = 0;
      for (let t = 0; t < 4 && p.pose === Pose.fly; t += TICK) { run(game, TICK, () => ({ mx: 1, yaw: 0, jump: true, tapUse: true })); high = Math.max(high, p.y - g.y); }
      expect(high).toBeGreaterThan(12);
      expect(dist(p, to)).toBeLessThan(0.6);
      expect(p.limp).toBeGreaterThan(0.5);
      run(game, 2.5);
      expect([p.limp, p.status, p.hp]).toEqual([0, 'up', 3]);
      expect(dist(p, to)).toBeLessThan(7);
      expect(landHeight(p.x, p.z)).toBeGreaterThan(0);
      expect(hot(world)).toBe(true);
      world.time += COOLS;
      p.aim = p.yaw = 0.4;
    }
    expect(game.events.filter((e) => e.type === 'sound' && e.name === 'cannon')).toHaveLength(6);
    expect(game.events.filter((e) => e.type === 'ping' && e.why === 'blast')).toHaveLength(6);
  });

  it('is lit by a friend as well, and can be left while nobody has', () => {
    const game = circus();
    const { world } = game;
    const [, p, q] = world.players;
    tap(game, 1);
    run(game, 0.1);
    tap(game, 1, { jump: true });
    expect([p.pose, world.cannon!.who]).toEqual([Pose.stand, -1]);
    run(game, 0.1);
    moveTo(p, CANNONS[0].x + Math.sin(p.aim + Math.PI) * 2, CANNONS[0].z + Math.cos(p.aim + Math.PI) * 2);
    tap(game, 1);
    expect(p.pose).toBe(Pose.barrel);
    Object.assign(q, { x: CANNONS[0].x + Math.sin(p.aim + Math.PI) * 2, z: CANNONS[0].z + Math.cos(p.aim + Math.PI) * 2, y: CANNONS[0].y });
    expect(cannonFor(world, q)).toBe('light');
    tap(game, 2);
    run(game, HISS + 0.1);
    expect(p.pose).toBe(Pose.fly);
  });

  it('holds whoever sits inside when he comes, and he reaches them. A borrowed face gives nothing away', () => {
    const game = circus();
    const { world } = game;
    const [k, p] = world.players;
    tap(game, 1);
    expect(stuck(world, p)).toBe(false);
    const g = CANNONS[0];
    Object.assign(k, { x: g.x + Math.sin(p.yaw) * 2.6, z: g.z + Math.cos(p.yaw) * 2.6, y: landHeight(g.x + Math.sin(p.yaw) * 2.6, g.z + Math.cos(p.yaw) * 2.6) });
    expect(stuck(world, p)).toBe(true);
    expect(stuck({ ...world, players: [{ ...k, guise: 1 }, p] }, p)).toBe(false);
    tap(game, 1, { jump: true });
    expect(p.pose).toBe(Pose.barrel);
    const yaw = Math.atan2(p.x - k.x, p.z - k.z);
    run(game, 0.02, (id) => (id === 0 ? { act: true, yaw } : {}));
    run(game, 0.6, (id) => (id === 0 ? { yaw } : {}));
    expect(p.hp).toBeLessThan(3);
    expect([p.pose, world.cannon!.who]).toEqual([Pose.stand, -1]);
    expect(cannonFor(world, k)).toBeUndefined();
  });

  it('flies the same on the page of a guest', () => {
    const game = circus();
    const p = game.world.players[1];
    tap(game, 1);
    tap(game, 1);
    run(game, HISS + 0.1);
    const own = JSON.parse(JSON.stringify(p));
    for (const key of ['x', 'y', 'z', 'vx', 'vy', 'vz']) own[key] = Math.round(own[key] * 1000) / 1000;
    let far = 0;
    while (p.pose === Pose.fly) {
      const input = { ...idleInput(2), mx: 1, jump: true };
      movePlayer(own, input, TICK, false, false);
      game.drive(p, input);
      if (p.pose === Pose.fly) far = Math.max(far, Math.hypot(own.x - p.x, own.y - p.y, own.z - p.z));
      if (p.pose === Pose.fly) game.step();
    }
    expect(far).toBeLessThan(0.02);
  });

  it('is saved, and a guest believes only an honest one', () => {
    const game = circus();
    tap(game, 1);
    tap(game, 1);
    expect(loadGame(saveGame(game)).world.cannon).toEqual(game.world.cannon);
    const say = (cannon: unknown) => { const info = JSON.parse(JSON.stringify(packInfo(game.world))) as Info; Object.assign(info.world, { cannon }); return cleanInfo(info); };
    expect(say(game.world.cannon)).toBeDefined();
    for (const odd of [{ who: 9, at: 0, dead: 0 }, { who: 1 }, 3]) expect(say(odd)).toBeUndefined();
  });

  it('is used by computers: a friend lights it, whoever was left in it too, and he goes where they come down', () => {
    const game = circus();
    const { world } = game;
    const [k, p, q, r] = world.players;
    tap(game, 1);
    q.bot = r.bot = k.bot = true;
    const g = CANNONS[0];
    moveTo(q, g.x + Math.sin(p.aim) * 6, g.z + Math.cos(p.aim) * 6);
    const bots = new Bots(game, 3);
    const play = (seconds: number, done: () => boolean) => {
      for (let t = 0; t < seconds && !done(); t += TICK) {
        for (const o of world.players) game.drive(o, o.bot && o !== k ? bots.think(o) : { ...idleInput(o.aim), here: true });
        game.step();
      }
      return done();
    };
    expect(play(25, () => lit(world))).toBe(true);
    expect(play(4, () => p.pose === Pose.fly)).toBe(true);
    const hunter = new Bots(game, 5);
    hunter.think(k);
    for (const e of game.events) if (e.type === 'sound' && e.name === 'cannon') hunter.hear(e);
    const noise = (hunter.mind(k.id) as unknown as { noise?: { x: number; z: number } }).noise!;
    expect(dist(noise, landing(g, p.yaw)!)).toBeLessThan(16);
  });

  it.runIf(LONG)('stops no match of computers from ending, not even with one of them sitting in it', () => {
    const game = circus();
    const { world } = game;
    for (const q of world.players) q.bot = true;
    tap(game, 1);
    expect(world.players[1].pose).toBe(Pose.barrel);
    const bots = new Bots(game, 1);
    let flew = 0;
    while (world.phase !== 'over' && world.time < 1800) {
      for (const q of world.players) game.drive(q, bots.think(q));
      game.step();
      for (const e of game.events.splice(0)) {
        if (e.type === 'ping') bots.hear(e);
        if (e.type === 'sound' && e.name === 'cannon') flew++;
      }
    }
    expect([world.phase, flew > 0]).toEqual(['over', true]);
  });
});
