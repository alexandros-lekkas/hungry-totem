/** Two are down side by side and one is being helped: only on that one's screen does the ring fill. */
import { asSeen, HIMSELF } from '../src/sim/gimmick';
import { expect, it } from 'vitest';
import { madeUpPage } from './page';
import { meadow, moveTo, run, started } from './play';

const box = madeUpPage();
const { Hud } = await import('../src/hud');

it('the ring of help fills only for whoever is helped', () => {
  const game = started(4);
  const { world } = game;
  const [killer, helper, ...down] = world.players;
  const at = meadow();
  moveTo(killer, at.x + 60, at.z);
  moveTo(helper, at.x, at.z);
  down.forEach((p, i) => {
    moveTo(p, at.x + (i ? 1 : -1), at.z);
    Object.assign(p, { status: 'down', hp: 0, bleed: 40 });
  });
  const rings = () => down.map((p) => {
    const hud = new Hud();
    hud.begin(p, 'fisherman', true);
    hud.update(world, p.id, 1, 0.1, false, true);
    return box('cross').classList.contains('hold');
  });
  expect(rings()).toEqual([false, false]);
  run(game, 3, (id) => (id === helper.id ? { use: true } : {}));
  const ring = rings();
  run(game, 0.6, (id) => (id === helper.id ? { use: true } : {}));
  expect(down.map((p) => p.status)).toEqual(['up', 'down']);
  expect(ring).toEqual([true, false]);
});

it('shows how to reach help, then how soon the friend will have me up', () => {
  const game = started(4);
  const { world } = game;
  const [, helper, me, other] = world.players;
  const at = meadow();
  moveTo(me, at.x, at.z);
  moveTo(helper, at.x + 6, at.z);
  moveTo(other, at.x + 9, at.z);
  Object.assign(me, { status: 'down', hp: 0, bleed: 30 });
  const hud = new Hud();
  hud.begin(me, 'fisherman', true);
  let t = 0;
  const state = () => {
    hud.update(world, me.id, ++t, 0.1, false, true);
    return box('state').innerHTML;
  };
  expect(state()).toContain('Crawl to a friend');
  me.heldBy = helper.id;
  expect(state()).not.toContain('Crawl');
  me.heldBy = -1;
  moveTo(helper, at.x + 1, at.z);
  expect(state()).not.toContain('Crawl');
  helper.hold = 2;
  me.bleed = 0;
  expect(state()).toContain('Up in <strong>2</strong>');
  helper.hold = 0;
  expect(state()).not.toContain('Up in');
  game.physics.free();
});

it('a borrowed face changes the crawl prompt exactly as the real friend would', () => {
  const game = started(4);
  const { world } = game;
  const [killer, me, friend, other] = world.players;
  const at = meadow();
  moveTo(me, at.x, at.z);
  Object.assign(me, { status: 'down', hp: 0, bleed: 30 });
  world.killerLook = 'clown';
  const state = (borrowed: boolean, away: number) => {
    killer.guise = borrowed ? friend.look % 8 : HIMSELF;
    friend.status = borrowed ? 'ghost' : 'up';
    moveTo(borrowed ? killer : friend, at.x + away, at.z);
    const hud = new Hud();
    hud.begin(me, 'clown', true);
    const seen = asSeen(world, me.id);
    hud.update(seen.signs, me.id, 1, 0.1, false, true, seen.ears);
    return box('state').innerHTML;
  };
  moveTo(other, at.x + 12, at.z);
  for (const status of ['ghost', 'up'] as const) {
    other.status = status;
    for (const away of [1, 6]) {
      const real = state(false, away);
      expect(real.includes('Crawl')).toBe(away === 6);
      expect(state(true, away)).toBe(real);
    }
  }
  game.physics.free();
});

it('the same ring stays partly filled for both people when a hand slips', async () => {
  const { mainOffer, REVIVE } = await import('../src/sim/offer');
  const game = started(3);
  const [, helper, down] = game.world.players;
  const at = meadow();
  moveTo(helper, at.x, at.z);
  moveTo(down, at.x + 1, at.z);
  Object.assign(down, { status: 'down', hp: 0, bleed: 30 });
  run(game, 2, (id) => ({ use: id === helper.id }));
  run(game, 1);
  expect(mainOffer(game.world, helper)?.share).toBeCloseTo(1.8 / REVIVE);
  const hud = new Hud();
  hud.begin(down, 'fisherman', true);
  hud.update(game.world, down.id, 1, 0.1, false, true);
  expect(box('cross').classList.contains('hold')).toBe(true);
  expect(box('state').innerHTML).not.toContain('Up in');
  run(game, 10);
  expect(mainOffer(game.world, helper)?.share).toBe(0);
  game.physics.free();
});
