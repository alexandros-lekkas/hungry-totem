/** The night of everything has far more lying about, and every other night is as it was. */
import { beforeAll, describe, expect, it } from 'vitest';
import { Game, ON_GROUND, type ItemKind } from '../src/sim/game';
import { GUNS, POWDER } from '../src/sim/bounty';
import { CAMP, DOCK, PLACES, dist, isBlocked, landHeight } from '../src/sim/island';
import { HORNS } from '../src/sim/musket';
import { physicsReady } from '../src/sim/physics';
import { packInfo, cleanInfo } from '../src/net/wire';
import { loadGame, saveGame } from '../src/sim/save';
import { people, run } from './play';

beforeAll(() => physicsReady);

const game = (map: number, n = 5, twist?: 'chaos' | 'beast') => new Game(people(n), 1, map, undefined, undefined, twist);
const lying = (g: Game, kind: ItemKind) => g.world.items.filter((i) => i.kind === kind && i.holder === ON_GROUND);

describe('the bounty of the night of everything', () => {
  it.each([[1, 2], [2, 5], [3, 8], [4, 5]])('lies at every place, on island %i with %i', (map, n) => {
    const plain = game(map, n);
    const before = plain.world.items.filter((i) => i.holder === ON_GROUND && ['coconut', 'fish', 'bandage', 'musket', 'powder'].includes(i.kind)).length;
    plain.physics.free();
    const g = game(map, n, 'chaos');
    const places = PLACES.filter((p) => p !== DOCK && p !== CAMP);
    const count = (...kinds: ItemKind[]) => kinds.reduce((sum, k) => sum + lying(g, k).length, 0);
    expect(lying(g, 'musket').length).toBe(1 + GUNS);
    expect(lying(g, 'powder').length).toBe(HORNS + POWDER);
    expect(count('coconut', 'fish', 'bandage', 'musket', 'powder')).toBeGreaterThan(before * 1.7);
    expect(lying(g, 'bandage').length).toBeGreaterThan(places.length);
    // The wire takes no more than 250.
    expect(g.world.items.length).toBeLessThan(200);
    expect(cleanInfo(packInfo(g.world))).toBeTruthy();
    for (const i of g.world.items.filter((o) => o.holder === ON_GROUND)) expect(landHeight(i.x, i.z)).toBeGreaterThan(0);
    // The muskets are not all in one corner.
    const guns = lying(g, 'musket');
    for (const a of guns) for (const b of guns) if (a !== b) expect(dist(a, b)).toBeGreaterThan(12);
    // What lies on a slope rolls a little, as on every night. None goes into the sea.
    const all = g.world.items.filter((o) => o.holder === ON_GROUND);
    const was = all.map((i) => ({ ...i }));
    run(g, 2);
    all.forEach((i, k) => {
      expect(dist(i, was[k])).toBeLessThan(6);
      expect(i.lost).toBe(0);
      expect(landHeight(i.x, i.z)).toBeGreaterThan(0);
    });
    expect(guns.every((i) => !isBlocked(i.x, i.z))).toBe(true);
    g.physics.free();
  });

  it('is the same every time, and is still there after a change of host', () => {
    const [a, b] = [game(3, 5, 'chaos'), game(3, 5, 'chaos')];
    expect(a.world.items).toEqual(b.world.items);
    expect(loadGame(saveGame(a)).world.items).toEqual(a.world.items);
  });

  it('changes no other night', () => {
    for (const twist of [undefined, 'beast'] as const) {
      const g = game(3, 5, twist);
      expect([lying(g, 'musket').length, lying(g, 'powder').length]).toEqual([1, HORNS]);
      g.physics.free();
    }
  });
});
