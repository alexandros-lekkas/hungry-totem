/** Whoever has never played is shown how to walk and how to look round: at once, each until it is done, and never again. */
import { expect, it } from 'vitest';
import { BOAT } from '../src/sim/island';
import { madeUpPage } from './page';
import { started } from './play';

const box = madeUpPage();
const { Hud } = await import('../src/hud');
const { capFor } = await import('../src/who');

function match(who: number, learned?: string) {
  if (learned) localStorage.setItem('learned', learned);
  const { world } = started(3);
  const p = Object.assign(world.players[who], { x: BOAT.x + 60, z: BOAT.z });
  const hud = new Hud();
  hud.begin(p, 'clown');
  let t = 1;
  const go = (seconds: number, each = () => {}) => { for (const to = t + seconds; t < to; t += 0.1) { each(); hud.update(world, p.id, t, 0.1, false, true); } };
  return { world, p, hud, go };
}

it.each([['survivor', 1], ['killer', 0]])('a new %s', (_, who) => {
  const { p, hud, go } = match(who, '[]');
  go(0.5);
  expect(hud.first).toEqual({ look: true, move: true });
  expect(box('hint').innerHTML).toContain(capFor('KeyW'));
  // No clock takes it away, and what only this one can do waits.
  go(20);
  expect(hud.first).toEqual({ look: true, move: true });
  expect(box('hud').classList.contains('telling')).toBe(false);
  expect(box('hud').classList.contains('starting')).toBe(true);
  // Thrown across the island is not walked.
  p.x += 30;
  go(0.5);
  expect(hud.first.move).toBe(true);
  // Each goes by itself, in any order.
  go(2, () => (p.x += 0.4));
  expect(hud.first).toEqual({ look: true, move: false });
  expect(box('hint').innerHTML).not.toContain(capFor('KeyW'));
  // One short swipe of 26 degrees.
  go(0.5, () => (p.aim += 0.09));
  expect(hud.first).toEqual({ look: false, move: false });
  // The next match, in the same browser.
  const next = match(who);
  next.go(3);
  expect(next.hud.first).toEqual({ look: false, move: false });
});

it('whoever has played before sees none of it', () => {
  const { hud, go } = match(1, '["move","run","map","throw","heavy"]');
  go(3);
  expect(hud.first).toEqual({ look: false, move: false });
});

it('the tutorial shows its own', () => {
  const { world, hud, go } = match(1, '[]');
  Object.assign(world, { lesson: { step: 'walk', n: 0, done: [] } });
  go(1);
  expect(hud.first).toEqual({ look: false, move: false });
});
