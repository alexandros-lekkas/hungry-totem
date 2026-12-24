/** The dot says "now", and it is true: what it promises is what the rules then do. */
import { beforeAll, describe, expect, it } from 'vitest';
import { GONE, TICK, isFood, type Game, type Player } from '../src/sim/game';
import { Aiming, ahead, meets } from '../src/render/aiming';
import { physicsReady } from '../src/sim/physics';
import { meadow, moveTo, run, started } from './play';

beforeAll(() => physicsReady);

const PACE = 6.6;
type Way = [across: number, away: number];
function field(): { game: Game; me: Player; him: Player; at: { x: number; z: number } } {
  const game = started(3, 1);
  const him = game.killer!;
  const me = game.world.players.find((p) => p !== him)!;
  const at = meadow();
  for (const p of game.world.players) if (p !== me && p !== him) moveTo(p, at.x - 80, at.z);
  game.world.items.filter((i) => isFood(i) && !i.fake).forEach((i) => { game.physics.takeItem(i.id); i.holder = GONE; });
  game.world.killerWait = 99;
  moveTo(me, at.x, at.z);
  return { game, me, him, at };
}
/** Throws for real at somebody who runs like that. */
function hits({ game, me, him, at }: ReturnType<typeof field>, far: number, [across, away]: Way, yaw: number): boolean {
  Object.assign(me, { food: 1, aim: yaw, yaw });
  for (let t = 0; t < 1.4; t += TICK) {
    moveTo(him, at.x + across * t, at.z + far + away * t);
    Object.assign(him, { stun: 0, limp: 0 });
    run(game, TICK, (id) => (id === me.id ? { yaw, feed: t === 0 } : {}));
    if (him.limp > 0) return true;
  }
  return false;
}

describe('what the dot promises', () => {
  const ways: [string, number, Way][] = [['stands', 8, [0, 0]], ['comes', 10, [0, -PACE]], ['runs across', 7, [PACE, 0]], ['runs away', 9, [0, PACE]], ['is far off', 13, [PACE, 0]]];
  it.each(ways)('is what happens when he %s', (_, far, way) => {
    const f = field();
    moveTo(f.him, f.at.x, f.at.z + far);
    Object.assign(f.him, { vx: way[0], vz: way[1] });
    const spot = ahead(f.me, f.him);
    const right = spot ? Math.atan2(spot.x - f.me.x, spot.z - f.me.z) : 0;
    const promised = [right, 0.9].map((yaw) => meets(f.me, f.him, yaw, 0));
    expect([right, 0.9].map((yaw) => hits(field(), far, way, yaw))).toEqual(promised);
    expect(!!spot).toBe(promised[0]);
  });

  it('is silent while a blow would do nothing: he lies there, or has just got up', () => {
    const { game, me, him, at } = field();
    const aiming = new Aiming();
    const sure = () => { game.world.time += 0.1; return aiming.update(game.world, me.id, 0, 0, 0).sure; };
    moveTo(him, at.x, at.z + 6);
    me.food = 1;
    expect(sure()).toBe(true);
    him.limp = 0.5;
    expect(sure()).toBe(false);
    him.limp = 0;
    game.world.time += 2.8;
    expect(sure()).toBe(false);
    game.world.time += 1.8;
    expect(sure()).toBe(true);
  });

  it('knows how far a ball goes, and that an empty musket does nothing', () => {
    const { game, me, him, at } = field();
    const gun = game.world.items.find((i) => i.kind === 'musket')!;
    game.physics.takeItem(gun.id);
    gun.holder = me.id;
    me.carry = gun.id;
    const sure = (far: number, yaw = 0) => { moveTo(him, at.x, at.z + far); him.y = me.y; return new Aiming().update(game.world, me.id, yaw, 0, 0).sure; };
    expect([sure(6), sure(6, 0.3), sure(27)]).toEqual([true, false, false]);
    gun.loaded = false;
    expect(sure(6)).toBe(false);
  });
});
