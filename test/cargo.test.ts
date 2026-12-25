/** The ship in two halves: one can walk through her, and her horn blows some seconds after the pull, for everybody. */
import { beforeAll, describe, expect, it } from 'vitest';
import { cleanInfo, mayHear, packInfo, type Info } from '../src/net/wire';
import { BLOWS, REST, STEAM, blows, rising, spent } from '../src/sim/cargo';
import { Game } from '../src/sim/game';
import { PLACES, ROPES, dist, fits } from '../src/sim/island';
import { mainOffer } from '../src/sim/offer';
import { findPath } from '../src/sim/path';
import { physicsReady } from '../src/sim/physics';
import { loadGame, saveGame } from '../src/sim/save';
import { LONG, moveTo, people, run } from './play';

beforeAll(() => physicsReady);

function ship(who = 1): Game {
  for (let map = 1; ; map++) {
    const game = new Game(people(5), 1, map);
    if (!ROPES.length) continue;
    Object.assign(game.world, { phase: 'play', killerWait: 0, time: 40 });
    const camp = PLACES[1];
    game.world.players.forEach((p, i) => moveTo(p, camp.x + 30 + i * 2, camp.z));
    const [r, p] = [ROPES[0], game.world.players[who]];
    const [x, z] = [r.x - 0.9 * Math.cos(r.turn), r.z + 0.9 * Math.sin(r.turn)];
    Object.assign(p, { x, z, y: r.y + 0.02, vx: 0, vy: 0, vz: 0, grounded: true });
    p.aim = p.yaw = Math.atan2(r.x - x, r.z - z);
    return game;
  }
}
const pull = (game: Game, who = 1) => { const { aim } = game.world.players[who]; run(game, 0.04, (id) => (id === who ? { tapUse: true, use: true, yaw: aim } : {})); };
const heard = (game: Game) => game.events.filter((e) => (e.type === 'sound' && e.name === 'foghorn') || (e.type === 'ping' && e.why === 'horn'));

describe('the cargo ship', () => {
  it('lies on some islands, and one gets from the shore to the rope', () => {
    const maps = Array.from({ length: LONG ? 120 : 20 }, (_, i) => i + 1);
    let ships = 0;
    for (const map of maps) {
      new Game(people(5), 1, map);
      if (!ROPES.length) continue;
      ships++;
      const [r] = ROPES;
      expect(ROPES).toHaveLength(1);
      const by = { x: r.x - 0.9 * Math.cos(r.turn), z: r.z + 0.9 * Math.sin(r.turn), y: r.y };
      expect(fits({ ...by, y: r.y + 0.05 }, 0.36, 1.8), `map ${map}`).toBe(true);
      const way = findPath(PLACES[1], by);
      expect(way?.length ? dist(way[way.length - 1], by) : 99, `map ${map}`).toBeLessThan(1.5);
    }
    expect(ships).toBeGreaterThan(maps.length / 5);
    expect(ships).toBeLessThan(maps.length * 0.85);
  });

  it('blows a good while after the pull, once, and everybody hears where', () => {
    const game = ship();
    const { world } = game;
    expect(mainOffer(world, world.players[1])).toMatchObject({ does: 'horn', key: 'E' });
    pull(game);
    expect(rising(world)).toBeGreaterThan(0);
    // The sign says run, and fills by itself until it blows.
    const sign = () => mainOffer(world, world.players[1])!;
    expect(sign()).toMatchObject({ does: 'horn', uses: 'run', goes: true });
    // With a lesson of its own it hangs on the rope, not in the corner of the hearts.
    expect(sign().lesson).toBeTruthy();
    const early = sign().share!;
    run(game, STEAM - 1);
    expect(heard(game)).toHaveLength(0);
    expect(early).toBeLessThan(0.1);
    expect(sign().share).toBeGreaterThan(0.85);
    run(game, 1.5);
    expect(blows(world)).toBe(true);
    expect(sign()).toMatchObject({ lacks: 'wait' });
    const [sound, ping] = heard(game);
    expect(heard(game)).toHaveLength(2);
    for (const e of [sound, ping]) for (const p of world.players) expect(mayHear(e, p, world)).toBe(true);
    expect(dist(ping as { x: number; z: number }, ROPES[0])).toBeLessThan(0.01);
    run(game, BLOWS);
    pull(game);
    expect([blows(world), spent(world), rising(world)]).toEqual([false, true, 0]);
  });

  it('has steam again after a rest', () => {
    const game = ship();
    pull(game);
    game.world.time += STEAM + REST;
    run(game, 0.1);
    pull(game);
    expect(rising(game.world)).toBeGreaterThan(0);
  });

  it('is no use to the killer', () => {
    const game = ship(0);
    expect(mainOffer(game.world, game.world.players[0])?.does).not.toBe('horn');
    pull(game, 0);
    expect(game.world.horn).toBeUndefined();
  });

  it('is saved, and believed by a guest when the host is honest', () => {
    const game = ship();
    pull(game);
    expect(loadGame(saveGame(game)).world.horn).toEqual(game.world.horn);
    const say = (horn: unknown) => {
      const info = JSON.parse(JSON.stringify(packInfo(game.world))) as Info;
      Object.assign(info.world, { horn });
      return cleanInfo(info);
    };
    expect(say(game.world.horn)).toBeDefined();
    for (const odd of [{ at: 'x', dead: 0 }, { at: 3 }, 4]) expect(say(odd)).toBeUndefined();
  });
});
