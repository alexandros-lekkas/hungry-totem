/** Each key is told once, when it is useful, and the picture of the controls tells the truth. */
import { afterEach, expect, it } from 'vitest';
import { BOAT } from '../src/sim/island';
import { madeUpPage } from './page';
import { started } from './play';

const box = madeUpPage();
const { capOf, moveKey, reset } = await import('../src/settings');
const { icon } = await import('../src/ui');
const { keyboard } = await import('../src/manual');
const { Hud } = await import('../src/hud');

afterEach(() => reset('keys'));
function match(who = 1, learned = '[]') {
  localStorage.setItem('learned', learned);
  localStorage.setItem('met', '[]');
  const { world } = started(3);
  const p = world.players[who];
  Object.assign(p, { x: BOAT.x + 60, z: BOAT.z });
  const hud = new Hud();
  hud.begin(p, 'clown');
  let t = 1;
  const go = (seconds: number, each = () => {}) => { for (const to = t + seconds; t < to; t += 0.1) { each(); hud.update(world, p.id, t, 0.1, false, true); } };
  return { world, p, hud, go };
}
const says = (word: string) => box('hint').innerHTML.includes(`<b>${word}</b>`);

it('whoever has played before is told nothing again', () => {
  const { go } = match(1, '["move","run","map","throw","heavy"]');
  let seen = '';
  go(25, () => (seen += box('hint').innerHTML));
  expect(seen).toBe('');
});

it('jumping is told to somebody who walks against something, and goes with the jump', () => {
  const { p, hud, go } = match(1, '["move","run","map"]');
  hud.pushes = true;
  Object.assign(p, { grounded: true, speed: 4 });
  // In a first match what only you can do comes first, for 8 seconds.
  go(9);
  expect(says('Jump')).toBe(false);
  p.speed = 0;
  go(1.2);
  expect(says('Jump')).toBe(true);
  Object.assign(p, { grounded: false, vy: 5 });
  go(0.3);
  expect(says('Jump')).toBe(false);
});

it('the picture has every key where it is now, also a moved one', () => {
  const cap = (word: string, html = keyboard(false)) => [...html.matchAll(/<kbd>(.*?)<\/kbd><span>.*?<\/span><b>(.*?)<\/b>/gs)].filter((m) => m[2] === word).map((m) => m[1]);
  for (const word of ['Walk', 'Back', 'Left', 'Right', 'Run', 'Jump, dive', 'Take', 'Throw', 'Drop', 'Light', 'Map', 'View', 'Wave', 'Talk']) expect(cap(word), word).toHaveLength(1);
  // For a trackpad.
  expect(cap('Grab')).toEqual(['Q']);
  expect(cap('Use, hit')).toEqual(['R']);
  expect(cap('Hit', keyboard(true))).toEqual(['R']);
  moveKey('KeyF', 'KeyZ');
  expect(cap('Throw')).toEqual([capOf('KeyF', icon)]);
  // Far from the keys a hand reaches: it stands below them.
  moveKey('Tab', 'ArrowUp');
  expect(cap('Map')).toEqual(['↑']);
  // The mouse no longer grabs, a key does.
  moveKey('Grab', 'KeyC');
  expect(cap('Grab').sort()).toEqual(['C', 'Q']);
});

it('leaves the keyboard spacers blank when a second binding gives way', () => {
  moveKey('KeyF', 'KeyQ');
  expect(keyboard(false)).not.toContain('<kbd></kbd>');
});
