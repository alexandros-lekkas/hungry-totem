/** Your own name opens for writing when you come into a room. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Naming, OPEN } from '../src/naming';

let box: any, sign: any, naming: Naming, focused: boolean, selected: boolean;
const type = (text: string) => { box.value = text; box.dispatchEvent(new Event('input')); };
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
  focused = selected = false;
  box = Object.assign(new EventTarget(), {
    value: 'Ann', select: () => void (selected = true), focus: () => void (focused = true),
    blur: () => { if (focused) { focused = false; box.dispatchEvent(new Event('blur')); } },
  });
  const is = new Set<string>();
  sign = { classList: { add: (c: string) => is.add(c), remove: (c: string) => is.delete(c), contains: (c: string) => is.has(c) } };
  naming = new Naming(sign, box);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('opens with the old name selected, and who does nothing keeps it and gets the keys back', () => {
  naming.open(true);
  // A slow page: nobody has seen it yet.
  vi.advanceTimersByTime(OPEN * 3);
  expect([naming.on, focused, selected]).toEqual([true, true, true]);
  naming.seen();
  vi.advanceTimersByTime(OPEN + 1);
  expect([naming.on, focused, box.value]).toEqual([false, false, 'Ann']);
});

it('stays open for whoever writes, however slowly', () => {
  naming.open(true);
  type('B');
  naming.seen();
  vi.advanceTimersByTime(OPEN * 5);
  expect([naming.on, focused]).toEqual([true, true]);
  box.blur();
  expect([naming.on, box.value]).toEqual([false, 'B']);
});

it('emptied and left, the old name comes back and is told', () => {
  naming.open(true);
  type('');
  const told: string[] = [];
  box.addEventListener('input', () => told.push(box.value));
  box.blur();
  expect([box.value, told]).toEqual(['Ann', ['Ann']]);
});

it('on a phone it only shows itself: no keyboard comes up', () => {
  naming.open(false);
  expect([naming.on, focused]).toEqual([true, false]);
  naming.seen();
  vi.advanceTimersByTime(OPEN + 1);
  expect(naming.on).toBe(false);
});

it('the match takes the keys at once', () => {
  naming.open(true);
  naming.close();
  expect([naming.on, focused]).toEqual([false, false]);
});
