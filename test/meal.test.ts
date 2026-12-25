import { describe, expect, it } from 'vitest';
import { MOVED, STANDS } from '../src/sim/bored';
import { ON_GROUND } from '../src/sim/game';
import { BOAT, dist } from '../src/sim/island';
import { CHEWS, lying, mealFor, swallowing } from '../src/sim/meal';
import { mainOffer } from '../src/sim/offer';
import { loadGame, saveGame } from '../src/sim/save';
import { run, started } from './play';

/** Somebody with the totem in their arms, and the killer on the floor before them (sim/meal.ts). */
function floored(role: 'survivor' | 'traitor' = 'survivor') {
  const game = started(4);
  const { world, totem } = game;
  world.killerWait = 0;
  const k = world.players.find((p) => p.role === 'killer')!;
  const [a, ...rest] = world.players.filter((p) => p !== k);
  a.role = role;
  a.food = 1;
  game.physics.takeItem(totem.id);
  totem.holder = a.id;
  a.carry = totem.id;
  Object.assign(k, { x: a.x + 1.4, y: a.y, z: a.z });
  a.aim = a.yaw = Math.PI / 2;
  game.topple(k, 2, 0, 1, 0);
  run(game, 0.2);
  return { game, world, k, a, rest, totem };
}
const E = (id: number) => (q: number) => (q === id ? { tapUse: true, use: true } : {});

describe('feeding him to the totem', () => {
  it('takes one press, and both come up far off, with a name in his nose', () => {
    const { game, world, k, a, totem } = floored();
    const from = { x: k.x, z: k.z };
    expect(mainOffer(world, a)).toMatchObject({ key: 'E', lesson: 'devour', on: { id: k.id } });
    run(game, 0.05, E(a.id));
    expect(k.under).toBeGreaterThan(0);
    expect([a.carry, a.food, totem.holder]).toEqual([-1, 1, ON_GROUND]);
    expect(swallowing(world)).toBe(k);
    run(game, MOVED / CHEWS + 0.1);
    expect(dist(k, from)).toBeGreaterThan(40);
    expect(dist(k, BOAT)).toBeGreaterThan(30);
    expect(dist(k, totem)).toBeLessThan(2.6);
    expect(swallowing(world)).toBeUndefined();
    game.events.length = 0;
    run(game, STANDS - MOVED + 0.1);
    const smelt = game.events.filter((e) => e.type === 'ping' && e.why === 'reveal') as unknown as { x: number; z: number }[];
    expect(smelt.some((e) => dist(e, a) < 6)).toBe(true);
  });

  it('is nothing for him on his feet, in a borrowed face or out of reach, and nothing without the totem', () => {
    for (const spoil of [(s: ReturnType<typeof floored>) => (s.k.limp = 0), (s: ReturnType<typeof floored>) => (s.k.guise = s.rest[0].id),
      (s: ReturnType<typeof floored>) => (s.k.x += 6), (s: ReturnType<typeof floored>) => (s.a.carry = -1)]) {
      const s = floored();
      spoil(s);
      expect(mealFor(s.world, s.a)).toBeUndefined();
      expect(mainOffer(s.world, s.a)?.lesson).not.toBe('devour');
    }
  });

  it('looks the same for a traitor, who may just stand there', () => {
    const { world, a, k } = floored('traitor');
    expect(mainOffer(world, a)).toMatchObject({ lesson: 'devour' });
    expect(lying(world)).toBe(k);
  });

  it('holds him down while it is near, however he struggles', () => {
    const up = (far: number) => {
      const s = floored();
      s.k.limp = 0;
      run(s.game, 6);
      Object.assign(s.k, { x: s.a.x + far, y: s.a.y, z: s.a.z });
      s.game.hurl(s.k, 1.5, 0, 1, 0);
      let t = 0;
      while (s.k.limp > 0 && t < 6) { run(s.game, 0.1, (id) => (id === s.k.id ? { jump: true } : {})); run(s.game, 0.1); t += 0.2; }
      return t;
    };
    expect(up(3) - up(12)).toBeGreaterThan(0.9);
  });

  it('goes on with another host', () => {
    const { game, a } = floored();
    run(game, 0.3, E(a.id));
    const heir = loadGame(JSON.parse(JSON.stringify(saveGame(game))), () => 0.5);
    run(heir, MOVED + 0.2);
    expect(dist(heir.killer!, heir.totem)).toBeLessThan(2.6);
  });
});
