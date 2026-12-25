/** What he makes of leaves that rustle while he searches. */
import { beforeAll, expect, it } from 'vitest';
import { Bots } from '../src/sim/bots';
import { physicsReady } from '../src/sim/physics';
import { meadow, moveTo, started } from './play';

beforeAll(() => physicsReady);

it('looks where it rustles, but not after somebody he has just let go, nor for what he heard before he began', () => {
  const game = started(5, 3);
  const [killer, ...others] = game.world.players;
  const m = meadow();
  moveTo(killer, m.x, m.z);
  others.forEach((q) => moveTo(q, 0, 0));
  killer.bot = true;
  const looks = (letGo: boolean, began = 1) => {
    const bots = new Bots(game, 1);
    bots.think(killer);
    const now = bots.now;
    const at = { x: m.x + 5, z: m.z };
    const mind = bots.mind(0) as unknown as { mood: string; search(): void };
    Object.assign(mind, {
      mood: 'search', since: now - began, until: now + 4, checks: [{ at: { x: m.x + 3, z: m.z }, spot: -1 }],
      noise: { ...at, time: now, loud: 1, bush: true }, shunned: letGo ? { ...at, until: now + 12 } : undefined,
    });
    mind.search();
    return mind.mood === 'check';
  };
  expect(looks(false)).toBe(true);
  expect(looks(true)).toBe(false);
  expect(looks(false, -0.5)).toBe(false);
});
