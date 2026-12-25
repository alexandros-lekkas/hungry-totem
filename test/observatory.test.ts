/** The table under the dome: who can turn it, what it shows to whom, and that it needs a rest. */
import { beforeAll, describe, expect, it } from 'vitest';
import { cleanInfo, packInfo, type Info } from '../src/net/wire';
import { Game } from '../src/sim/game';
import { PLACES, TABLES, fits, landHeight, type Vec2 } from '../src/sim/island';
import { mainOffer } from '../src/sim/offer';
import { AFTER, COOL, HOT, burns, shown, small, tooHot } from '../src/sim/observatory';
import { physicsReady } from '../src/sim/physics';
import { SPARK } from '../src/sim/powder';
import { LONG, moveTo, people, run } from './play';

beforeAll(() => physicsReady);

const at = (t: { x: number; z: number; turn: number }, x: number, z: number): Vec2 => ({ x: t.x + x * Math.cos(t.turn) + z * Math.sin(t.turn), z: t.z - x * Math.sin(t.turn) + z * Math.cos(t.turn) });
/** Islands that have one, 5 people on it, the killer far off. */
function domes(n: number): Game[] {
  const found: Game[] = [];
  for (let map = 1; map < 200 && found.length < n; map++) {
    const game = new Game(people(5), 1, map);
    if (TABLES.length) found.push(game);
  }
  return found;
}
function there(map?: number): Game {
  const [first] = domes(1);
  const game = new Game(people(5), 1, map ?? first.world.map);
  Object.assign(game.world, { phase: 'play', killerWait: 0, time: 40 });
  const [k, a, b, c, d] = game.world.players;
  const [t] = TABLES;
  const camp = PLACES[1];
  moveTo(k, camp.x + 3, camp.z);
  [b, c, d].forEach((p, i) => moveTo(p, camp.x + 60 + i * 2, camp.z));
  const by = at(t, 0, 2);
  Object.assign(a, { x: by.x, z: by.z, y: t.y, yaw: t.turn + Math.PI, aim: t.turn + Math.PI, vx: 0, vy: 0, vz: 0, grounded: true });
  return game;
}
const turning = (game: Game, seconds: number, who = 1) => run(game, seconds, (id) => (id === who ? { use: true, yaw: TABLES[0].turn + Math.PI, first: true } : {}));

describe('the observatory', () => {
  it('has the whole island on its table, and what lies that way outside lies that way there', () => {
    for (const game of domes(4)) {
      expect(small(1), `island ${game.world.map}`).toBeGreaterThan(0);
      for (const p of PLACES) {
        expect(Math.hypot(p.x, p.z) * small(1), `${p.name} on island ${game.world.map}`).toBeLessThan(1);
      }
      // Big enough to tell places apart.
      expect(Math.max(...PLACES.map((p) => Math.hypot(p.x, p.z))) * small(1)).toBeGreaterThan(0.5);
    }
  });

  it('stands on some islands, and one can walk in by both doors, round the table and out again', () => {
    const maps = Array.from({ length: LONG ? 120 : 24 }, (_, i) => i + 1);
    let with_ = 0;
    for (const map of maps) {
      new Game(people(5), 1, map);
      if (!TABLES.length) continue;
      with_++;
      const [t] = TABLES;
      expect(TABLES).toHaveLength(1);
      for (const z of [-9, -7.5, -6, -4, -2.4, 2.4, 4, 6, 7.5, 9]) {
        const p = at(t, 0, z);
        const y = Math.abs(z) < 5.8 ? t.y : Math.max(landHeight(p.x, p.z), t.y - 0.4);
        // The killer is broad and tall.
        expect(fits({ ...p, y: y + 0.05 }, 0.5, 2.5), `map ${map}, ${z} m`).toBe(true);
      }
      for (let a = 0; a < 6.28; a += 0.2) expect(fits({ ...at(t, Math.sin(a) * 2.3, Math.cos(a) * 2.3), y: t.y + 0.05 }, 0.5, 2.5)).toBe(true);
    }
    expect(with_).toBeGreaterThan(maps.length / 5);
    expect(with_).toBeLessThan(maps.length * 0.8);
  });

  it('shows him as long as somebody turns it, a little longer, and no more', () => {
    const game = there();
    const { world } = game;
    expect(mainOffer(world, world.players[1])?.does).toBe('eye');
    expect(shown(world)).toBeUndefined();
    turning(game, 1);
    expect(shown(world)?.id).toBe(0);
    turning(game, 3);
    expect(world.players[1].x).toBeCloseTo(at(TABLES[0], 0, 2).x, 0);
    run(game, AFTER - 1);
    expect(burns(world)).toBe(true);
    run(game, 2);
    expect(shown(world)).toBeUndefined();
  });

  it('gets too hot, and has to cool before it shows him again', () => {
    const game = there();
    const { world } = game;
    turning(game, HOT + 2);
    expect([burns(world), tooHot(world)]).toEqual([false, true]);
    expect(mainOffer(world, world.players[1])?.lacks).toBe('wait');
    turning(game, 5);
    expect(burns(world)).toBe(false);
    run(game, COOL);
    turning(game, 1.5);
    expect(shown(world)?.id).toBe(0);
  });

  it('shows nobody while he wears another face, and is no use to him', () => {
    const game = there();
    const { world } = game;
    turning(game, 1);
    world.players[0].guise = 2;
    expect(shown(world)).toBeUndefined();
    const second = there();
    const [k, a] = second.world.players;
    Object.assign(k, { x: a.x, z: a.z, y: a.y, aim: a.aim, yaw: a.yaw });
    moveTo(a, PLACES[1].x, PLACES[1].z);
    turning(second, 2, 0);
    expect(second.world.sky).toBeUndefined();
  });

  it('gives nothing of its turning to a powder keg: that one is lit from the start', () => {
    const game = there();
    game.powder.lay();
    // A step back from the table, so that a keg has room between.
    const back = at(TABLES[0], 0, 2.42);
    Object.assign(game.world.players[1], { x: back.x, z: back.z });
    turning(game, 2);
    expect(game.world.sky).toBeDefined();
    const [keg] = game.world.kegs!;
    const by = at(TABLES[0], 0, 1.75);
    const spots = game.world.props.map((o) => ({ ...o }));
    Object.assign(spots[keg.prop], { x: by.x, y: TABLES[0].y + 0.5, z: by.z });
    const bodies = game.physics.where();
    bodies[keg.prop] = [1, by.x, TABLES[0].y + 0.5, by.z, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0];
    game.physics.put(spots, game.world.items, bodies);
    Object.assign(game.world.props[keg.prop], spots[keg.prop]);
    turning(game, SPARK / 2);
    expect(keg.lit).toBe(0);
    turning(game, SPARK);
    expect(keg.lit).toBeGreaterThan(0);
  });

  it('is believed by a guest when the host is honest', () => {
    const game = there();
    turning(game, 1);
    const say = (sky: unknown) => {
      const info = JSON.parse(JSON.stringify(packInfo(game.world))) as Info;
      Object.assign(info.world, { sky });
      return cleanInfo(info);
    };
    expect((cleanInfo(JSON.parse(JSON.stringify(packInfo(game.world)))) as Info).world).toMatchObject({ sky: { dead: 0 } });
    for (const odd of [{ lit: 'x', dead: 0 }, { lit: 3 }, 4]) expect(say(odd)).toBeUndefined();
    expect(say(undefined)).toBeDefined();
  });
});
