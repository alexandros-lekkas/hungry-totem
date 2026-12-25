import { describe, expect, it } from 'vitest';
import { GONE, Game, TICK, isFood, type Input, type Player } from '../src/sim/game';
import { BOAT, DECOR, HIDING_SPOTS, buildIsland, dist, floorAt, isBlocked, landHeight, sizeFor } from '../src/sim/island';
import { idleInput, movePlayer } from '../src/sim/move';
import { mainOffer } from '../src/sim/offer';
import { HOLDS, UP, perchOf, seatOf, trunkOf } from '../src/sim/trees';
import { heard, moveTo, run, sameLuck, started, tap } from './play';

const trees = () => HIDING_SPOTS.map((h, i) => ({ h, i })).filter(({ h }) => h.kind === 'perch');
/** Everybody far off, one of them up the first tree. */
function sat(n = 3): { game: Game; up: Player; killer: Player; spot: number } {
  sameLuck();
  const game = started(n, 5);
  const [killer, up] = game.world.players;
  const { i } = trees()[0];
  for (const p of game.world.players) moveTo(p, BOAT.x, BOAT.z, 3);
  stand(up, i, 0.4);
  tap(game, up.id, { tapUse: true });
  return { game, up, killer, spot: i };
}
/** `off` metres outside the boards, looking at the trunk. */
function stand(p: Player, spot: number, off: number): void {
  const h = HIDING_SPOTS[spot];
  moveTo(p, h.x + Math.sin(h.turn) * off, h.z + Math.cos(h.turn) * off);
  const t = trunkOf(h);
  p.aim = p.yaw = Math.atan2(t.x - p.x, t.z - p.z);
}

describe('trees to climb', () => {
  it('stand on every island, a few of them, far apart, with room to fall', () => {
    for (const [map, n] of [[3, 3], [7, 5], [1204, 8]]) {
      buildIsland(map, sizeFor(n));
      const list = trees();
      const once = JSON.stringify(list);
      expect(list.length, `island ${map}`).toBeGreaterThanOrEqual(3);
      expect(list.length).toBeLessThanOrEqual(7);
      for (const { h } of list) {
        expect(DECOR.some((o) => o.climb && dist(o, trunkOf(h)) < 0.01)).toBe(true);
        expect(HIDING_SPOTS.filter((o) => o !== h && dist(o, h) < 2.5)).toEqual([]);
        expect(isBlocked(h.x + Math.sin(h.turn) * 1.3, h.z + Math.cos(h.turn) * 1.3)).toBe(false);
      }
      // The old hiding places keep their numbers.
      expect(HIDING_SPOTS.findIndex((h) => h.kind === 'perch')).toBe(HIDING_SPOTS.length - list.length);
      buildIsland(map, sizeFor(n));
      expect(JSON.stringify(trees())).toBe(once);
    }
  });

  it('take a second and a half up, the same for a guest, and let you down on your feet', () => {
    const { game, up, spot } = sat();
    expect(up.hiding).toBe(spot);
    const guest = structuredClone(up);
    run(game, 0.7);
    for (let t = 0; t < Math.round(0.7 / TICK); t++) movePlayer(guest, idleInput(up.aim), TICK, false, false);
    expect(guest.y).toBeCloseTo(up.y, 5);
    expect(up.y).toBeGreaterThan(perchOf(spot)!.y + 0.6);
    expect(up.y).toBeLessThan(seatOf(perchOf(spot)!) - 0.6);
    run(game, UP);
    expect(up.y).toBeCloseTo(seatOf(perchOf(spot)!), 3);
    tap(game, up.id, { jump: true });
    run(game, 0.8);
    expect(up.hiding).toBe(-1);
    expect([up.limp, up.hp, up.grounded]).toEqual([0, 3, true]);
    expect(up.y).toBeCloseTo(floorAt(up.x, up.z, up.y + 0.2, 0.3).y, 1);
  });

  it('are for one, with empty hands', () => {
    const { game, spot } = sat(4);
    const other = game.world.players[2];
    stand(other, spot, 0.4);
    expect(mainOffer(game.world, other)?.does).not.toBe('hide');
    tap(game, other.id, { tapUse: true });
    expect(other.hiding).toBe(-1);
  });

  for (const [who, keys, off] of [['the killer', { act: true }, 0.9], ['the killer, with the key for searching', { tapUse: true }, 0.9], ['a friend', { act: true }, 0.4]] as [string, Partial<Input>, number][]) {
    it(`${who} hits the trunk, and down you come, on your back and unhurt`, () => {
      const { game, up, killer, spot } = sat();
      run(game, 2);
      const by = who === 'a friend' ? game.world.players[2] : killer;
      stand(by, spot, off);
      game.events = [];
      tap(game, by.id, keys);
      run(game, 0.45);
      expect(up.hiding).toBe(-1);
      expect(up.limp).toBeGreaterThan(0);
      expect(heard(game, 'shake')).toBe(1);
      run(game, 1.4);
      expect([up.limp, up.hp, up.status]).toEqual([0, 3, 'up']);
      expect(up.y - landHeight(up.x, up.z)).toBeLessThan(0.3);
      expect(dist(up, trunkOf(HIDING_SPOTS[spot]))).toBeGreaterThan(0.7);
    });
  }

  it('leave you time to run: a killer who goes on hitting does not hurt whoever has just fallen', () => {
    const { game, up, killer, spot } = sat();
    run(game, 2);
    stand(killer, spot, 1.2);
    run(game, 0.4, (id) => (id === killer.id ? { act: true } : {}));
    expect(up.limp).toBeGreaterThan(0);
    run(game, 1.5, (id) => (id === killer.id ? { act: true, yaw: Math.atan2(up.x - killer.x, up.z - killer.z) } : {}));
    expect([up.limp, up.hp]).toEqual([0, 3]);
  });

  it('do not hold for ever: two creaks, then the bough breaks, and it remembers', () => {
    const { game, up, spot } = sat();
    game.events = [];
    run(game, HOLDS - 1);
    expect([heard(game, 'creak'), up.hiding]).toEqual([2, spot]);
    run(game, 1.2);
    expect([up.hiding, heard(game, 'crack')]).toEqual([-1, 1]);
    expect(up.limp).toBeGreaterThan(0);
    run(game, 3);
    stand(up, spot, 0.4);
    tap(game, up.id, { tapUse: true });
    run(game, 8);
    expect(up.hiding).toBe(-1);
  });

  it('empty trees only drop leaves, and a blow the other way hits nothing', () => {
    const { game, up, killer, spot } = sat();
    run(game, 2);
    stand(killer, spot, 0.9);
    killer.aim += Math.PI;
    tap(game, killer.id, { act: true });
    run(game, 0.5);
    expect(up.hiding).toBe(spot);
  });

  it('a coconut dropped from above floors him, and one thrown at the trunk brings you down', () => {
    const { game, up, killer, spot } = sat();
    run(game, 2);
    const h = HIDING_SPOTS[spot];
    moveTo(killer, h.x + Math.sin(h.turn) * 0.7, h.z + Math.cos(h.turn) * 0.7);
    const gives = (p: Player) => { p.food = 1; game.world.items.find((i) => isFood(i) && !i.fake)!.holder = GONE; };
    gives(up);
    up.aim = h.turn;
    tap(game, up.id, { feed: true });
    run(game, 0.7);
    expect(killer.limp).toBeGreaterThan(0);
    expect(up.hiding).toBe(spot);
    // Until he is on his feet again he would lie in the way.
    run(game, 3);
    const friend = game.world.players[2];
    moveTo(killer, BOAT.x, BOAT.z, 3);
    stand(friend, spot, 4);
    gives(friend);
    tap(game, friend.id, { feed: true });
    run(game, 0.6);
    expect(up.hiding).toBe(-1);
  });
});
