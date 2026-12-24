/** The hint "this button throws it" is for what the button throws. With the musket in hand it fires. */
import { expect, it } from 'vitest';
import { ON_GROUND } from '../src/sim/game';
import { madeUpPage } from './page';
import { run, started } from './play';

const box = madeUpPage();
const { Hud } = await import('../src/hud');
const { icon } = await import('../src/hud-icons');

it.each([['musket', false], ['musket', true], ['battery', false]] as const)('%s, loaded: %s', (kind, loaded) => {
  const game = started(3);
  const { world } = game;
  const [, p] = world.players;
  const thing = world.items.find((i) => i.kind === kind)!;
  Object.assign(thing, { holder: p.id, loaded });
  p.carry = thing.id;
  localStorage.setItem('learned', '["move","run","map","heavy"]');
  const hud = new Hud();
  hud.begin(p, 'fisherman', true);
  let told = false;
  for (let t = 1; t < 14; t += 0.1) {
    hud.update(world, p.id, t, 0.1, false, true);
    told ||= box('hint').innerHTML.includes(icon('toss'));
  }
  run(game, 0.1, (id) => (id === p.id ? { act: true } : {}));
  expect(told).toBe(thing.holder === ON_GROUND);
});
