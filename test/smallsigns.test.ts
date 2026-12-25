/** Two things nobody was told: a musket loads while you stand still, and in hiding your breath runs out. */
import { expect, it } from 'vitest';
import { BREATH } from '../src/sim/game';
import { madeUpPage } from './page';
import { started } from './play';

const box = madeUpPage();
const { Hud } = await import('../src/hud');
const { pic } = await import('../src/hud-icons');

function hudOf(known: string) {
  const game = started(3);
  const { world } = game;
  const p = world.players[1];
  localStorage.setItem('learned', known);
  const hud = new Hud();
  hud.begin(p, 'fisherman', true);
  return { world, p, hud };
}

it.each([[1, true], [0, false]])('an empty musket and %s powder: stand still (%s)', (powder, says) => {
  const { world, p, hud } = hudOf('["look","move","run","map","lamp"]');
  const gun = world.items.find((i) => i.kind === 'musket')!;
  Object.assign(gun, { holder: p.id, loaded: false });
  Object.assign(p, { carry: gun.id, powder });
  let [told, taught] = [false, false];
  for (let t = 1; t < 9; t += 0.1) {
    hud.update(world, p.id, t, 0.1, false, true);
    told ||= box('hint').innerHTML.includes('Stand still');
    taught ||= hud.teaches === 'load';
  }
  expect([told, taught]).toEqual([says, says]);
});

it('shows that you will be heard before the breath is gone, and not at once', () => {
  const { world, p, hud } = hudOf('["look","move","run","map","lamp"]');
  p.hiding = 0;
  const heard: number[] = [];
  for (let t = 1; t < BREATH; t += 0.1) {
    hud.update(world, p.id, t, 0.1, false, true);
    if (box('slow').innerHTML === pic('noise') && box('slow').classList.contains('on') && hud.teaches === 'cough') heard.push(t);
  }
  expect(heard.length).toBeGreaterThan(20);
  expect(heard[0]).toBeGreaterThan(BREATH / 2);
});
