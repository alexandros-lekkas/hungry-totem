/** Aiming is told once, with both keys, and never again after it was done. */
import { expect, it } from 'vitest';
import { AIMS } from '../src/sim/move';
import { madeUpPage } from './page';
import { started } from './play';

const box = madeUpPage();
const { Hud } = await import('../src/hud');

it('says how to aim until somebody does', () => {
  const { world } = started(3);
  const [, p] = world.players;
  const gun = world.items.find((i) => i.kind === 'musket')!;
  Object.assign(gun, { holder: p.id, loaded: true });
  p.carry = gun.id;
  localStorage.setItem('learned', '["look","move","run","map","throw","heavy","lamp"]');
  const hud = new Hud();
  hud.begin(p, 'fisherman');
  let t = 1;
  const seen = (seconds: number) => { let any = ''; for (const to = t + seconds; t < to; t += 0.1) { hud.update(world, p.id, t, 0.1, false, true); if (box('hint').innerHTML.includes('Aim')) any = box('hint').innerHTML; } return any; };
  const hint = seen(12);
  expect(hint).toContain('<kbd>Q</kbd>');
  expect(hint.match(/<kbd>/g)).toHaveLength(2);
  p.grip = AIMS;
  seen(0.3);
  p.grip = -1;
  expect(seen(20)).toBe('');
});
