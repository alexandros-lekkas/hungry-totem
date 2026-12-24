/** Two are down side by side and one is being helped: only on that one's screen does the ring fill. */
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
