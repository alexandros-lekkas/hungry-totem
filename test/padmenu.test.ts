import { expect, it, vi } from 'vitest';
import { padMenu } from '../src/padmenu';

it('moves down settings one row at a time even when the switches sit far to the right', () => {
  const box = (left: number, top: number, main = false) => ({
    offsetWidth: 50,
    matches: (selector: string) => selector === '.main' && main,
    closest: (selector: string) => selector === '#settings .category' ? board : null,
    getBoundingClientRect: () => ({ left, top, width: 50, height: 40 }),
    focus() { page.activeElement = this; },
    scrollIntoView() {},
  });
  const first = box(0, 0), slider = box(300, 60, true), switcher = box(470, 120), last = box(300, 180);
  const board = { querySelectorAll: () => [first, slider, switcher, last] };
  const page = { activeElement: null as unknown, getElementById: (id: string) => id === 'settings' ? board : null, querySelector: () => null };
  vi.stubGlobal('document', page);
  const down = { axes: [0, 0], buttons: { 13: { pressed: true } } } as unknown as Gamepad;
  for (const want of [slider, switcher, last]) {
    padMenu(undefined, 0);
    padMenu(down, 10);
    expect(page.activeElement).toBe(want);
  }
  vi.unstubAllGlobals();
});
