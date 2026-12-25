/** A board stays open while things are changed on it. With real fingers: `node tools/boards.mjs`. */
import { expect, it } from 'vitest';
import house from '../src/house.ts?raw';
import settings from '../src/settings-board.ts?raw';
import { beside } from '../src/ui';

it('closes with a clear tap beside it, and with nothing else', () => {
  /** What an event says it was on. */
  let on: unknown;
  const box = new EventTarget();
  const send = (type: string, target: unknown = box, button = 0) => {
    on = target;
    box.dispatchEvent(Object.defineProperties(new Event(type), { target: { get: () => on }, button: { value: button } }));
  };
  let closed = 0;
  beside(box, () => closed++);
  const button = {};
  // A choice is pressed.
  send('pointerdown', button); send('click', button);
  // The mouse goes down on the board and up beside it, and the other way round.
  send('pointerdown', button); send('click');
  send('pointerdown'); send('click', button);
  // The finger rolls the board.
  send('pointerdown'); send('pointercancel'); send('click');
  send('pointerdown', box, 2); send('click');
  expect(closed).toBe(0);
  send('pointerdown');
  expect(closed).toBe(0);
  send('click');
  expect(closed).toBe(1);
});

it('does not go away by itself after a choice', () => {
  expect(house).not.toMatch(/setTimeout\([^;]*(close|back)\(/);
  for (const board of [house, settings]) {
    expect(board).toContain('beside(this.box');
    expect(board).not.toMatch(/'pointerdown'[^;]*close\(/);
  }
});
