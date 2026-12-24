/** The key on a sign is the one to press: also when it is a button of the mouse, and when somebody chose another. */
import { afterEach, expect, it } from 'vitest';
import { Box, madeUpPage } from './page';
import { started } from './play';

const box = madeUpPage();
const { icon } = await import('../src/ui');
const { reset, moveKey } = await import('../src/settings');
const { Tutorial } = await import('../src/tutorial');
const { Bargain } = await import('../src/render/weight');
const { Hud } = await import('../src/hud');
const { Deal } = await import('../src/sim/weight');

afterEach(() => reset('keys'));
const caps = (html: string) => [...html.matchAll(/<kbd[^>]*>(.*?)<\/kbd>/g)].map((m) => m[1]);

it('the tutorial shows the button of the mouse that hits the thief', () => {
  const { world } = started(4);
  const [, me, thief] = world.players;
  Object.assign(thief, { x: me.x + 1, z: me.z });
  const night = new Tutorial({ spot: () => ({ x: 0, y: 0, behind: false }), lend() {} }, false, () => {});
  const { html } = (night as unknown as { what(sign: object, p: object): { html: string } }).what({ at: { x: thief.x, y: thief.y + 2.3, z: thief.z }, picture: 'fist', key: 'Click', reach: 2.5 }, me);
  expect(caps(html)).toEqual([icon('mouse-left')]);
});

it('the totem\'s offer shows the keys as they are now', () => {
  const { world } = started(4);
  Object.assign(world.players[1], { deal: Deal.asked, dealTime: 5 });
  moveKey('KeyF', 'KeyR');
  moveKey('KeyE', 'Grab');
  const bargain = new Bargain(false, () => {});
  bargain.update(world, 1);
  const offer = (bargain as unknown as { box: Box }).box.child(1);
  expect(caps(offer.innerHTML)).toEqual(['R', icon('mouse-right')]);
});

it('the hint for throwing shows the button that throws, also when it was moved', () => {
  const { world } = started(3);
  moveKey('Click', 'KeyC');
  localStorage.setItem('learned', '["move","run","map"]');
  const hud = new Hud();
  hud.begin(world.players[1], 'fisherman', true);
  const can = world.items.find((i) => i.kind === 'fuel can')!;
  Object.assign(can, { holder: 1, stuck: 0 });
  world.players[1].carry = can.id;
  for (let t = 1; t < 14; t += 0.1) hud.update(world, 1, t, 0.1, false, true);
  expect(caps(box('hint').innerHTML)).toEqual(['C']);
});

it('the first night\'s offer shows the keys as they are now, also when they are moved during it', () => {
  const answers = ['KeyF', 'KeyE'].map((key) => Object.assign(new Box(), { dataset: { key }, cap: new Box(), prepend(cap: Box) { this.cap = cap; } }));
  const real = Box.prototype.querySelectorAll;
  Box.prototype.querySelectorAll = () => answers;
  new Tutorial({ spot: () => ({ x: 0, y: 0, behind: false }), lend() {} }, false, () => {});
  Box.prototype.querySelectorAll = real;
  const shown = () => answers.map((a) => a.cap.innerHTML);
  expect(shown()).toEqual(['F', 'E']);
  moveKey('KeyF', 'KeyR');
  moveKey('KeyE', 'Grab');
  expect(shown()).toEqual(['R', icon('mouse-right')]);
});

it('a hint shows the button of the mouse somebody runs with', () => {
  const { world } = started(3);
  moveKey('ShiftLeft', 'Grab');
  localStorage.setItem('learned', '["move"]');
  const hud = new Hud();
  hud.begin(world.players[1], 'fisherman', true);
  for (let t = 1; t < 14; t += 0.1) hud.update(world, 1, t, 0.1, false, true);
  expect(caps(box('hint').innerHTML)).toEqual([icon('mouse-right')]);
});
