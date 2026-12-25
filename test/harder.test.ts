/** Whoever has met a lock before meets it a little differently: only the clue is drawn another way, never the rules. */
import { expect, it } from 'vitest';
import { begun, nextIsland } from '../src/nights';
import { cleanInfo, isIsland, packInfo, type Info } from '../src/net/wire';
import { paintOrder } from '../src/render/vaults';
import { Game } from '../src/sim/game';
import { LOCKED, LOCKS, NUMBERS, buildIsland, hardOf, houseOf, lockOf, sizeFor, withLock } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { planOf, type Vault } from '../src/sim/vaults';
import { people } from './play';

it.each(['wheels', 'slides'] as const)('the harder %s are the same island, house and answer', (kind) => {
  const [easy, hard] = [withLock(7, kind), withLock(7, kind, true)];
  expect([lockOf(hard), hardOf(hard), hardOf(easy), hardOf(7)]).toEqual([kind, true, false, false]);
  expect([planOf(hard), houseOf(hard)]).toEqual([planOf(easy), houseOf(easy)]);
  expect(withLock(hard, kind)).toBe(easy);
  expect(hard % LOCKED).toBe(7);
  for (const map of [7, 2 ** 32 - 1]) expect(isIsland(withLock(map, kind, true), sizeFor(5))).toBe(true);
  expect(isIsland(NUMBERS, sizeFor(5))).toBe(false);
  buildIsland(easy, sizeFor(5));
  const was = JSON.stringify(LOCKS);
  buildIsland(hard, sizeFor(5));
  expect(JSON.stringify(LOCKS)).toBe(was);
});

it('a guest believes a host who tells of one', async () => {
  await physicsReady;
  for (const kind of ['wheels', 'slides'] as const) {
    const { world } = new Game(people(4), 3, withLock(3, kind, true));
    expect(cleanInfo(JSON.parse(JSON.stringify(packInfo(world))) as Info)).toBeDefined();
  }
});

it('the signs hang out of order, and never read as they would in order', () => {
  let twice = false;
  for (let n = 0; n < 60; n++) {
    const { answer } = planOf(withLock(n));
    const order = paintOrder(answer, true);
    expect([...order].sort()).toEqual([0, 1, 2]);
    const read: number[] = [];
    order.forEach((at, k) => (read[at] = answer[k]));
    expect(read).not.toEqual(answer);
    twice ||= answer[0] === answer[2];
    expect(paintOrder(answer, false)).toEqual([0, 1, 2]);
  }
  expect(twice).toBe(true);
});

it('comes when that kind was played here before, not sooner', () => {
  const night = (map: number) => begun({ map, vaults: [planOf(map) as unknown as Vault] });
  expect(hardOf(nextIsland(undefined, 'wheels'))).toBe(false);
  night(withLock(3));
  expect(hardOf(nextIsland(undefined, 'wheels'))).toBe(true);
  expect(hardOf(nextIsland(undefined, 'slides'))).toBe(false);
  // The next one is handed out while this one is played. Slides show places and masks in turn (masks.test.ts).
  expect(hardOf(nextIsland(withLock(5), 'wheels'))).toBe(true);
  expect(nextIsland(undefined, 'none')).toBeLessThan(LOCKED);
  // The mill and the bells have no harder one.
  for (const kind of ['plates', 'bells', 'heads'] as const) {
    night(withLock(3, kind));
    const next = nextIsland(undefined, kind);
    expect([lockOf(next), hardOf(next)]).toEqual([kind, false]);
  }
});
