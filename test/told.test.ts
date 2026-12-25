/** Whoever points at a sign without a word is told what it is, and nothing stays when the sign is gone. */
import { beforeEach, expect, it, vi } from 'vitest';
import { says, telling } from '../src/told';

class Sign {
  dataset: Record<string, string> = {};
  heard: Record<string, (e: unknown) => void> = {};
  textContent = '';
  seen = true;
  constructor(public parentElement: Sign | null, private kind = '', private about: Record<string, string> = {}) {}
  addEventListener(name: string, f: (e: unknown) => void) { this.heard[name] = f; }
  getAttribute(name: string) { return this.about[name] ?? null; }
  setAttribute(name: string, to: string) { this.about[name] = to; }
  matches(css: string) { return css === ':focus-visible' || css.split(', ').includes(this.kind) || (css === '.toggle' && 'aria-pressed' in this.about); }
  closest(_: string): Sign | null { return 'tells' in this.dataset ? this : this.parentElement?.closest(_) ?? null; }
  checkVisibility() { return this.seen; }
}
let page: Sign, line: Sign;
const go = (name: string, target: Sign, pointerType = 'mouse') => page.heard[name]({ target, pointerType });
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('Element', Sign);
  vi.stubGlobal('window', globalThis);
  [page, line] = [new Sign(null), new Sign(null)];
  telling(line as unknown as HTMLElement, page as unknown as HTMLElement);
});

it('names a round button, also from its picture, and what it says changes with a press', () => {
  const b = new Sign(page, '.btn.round', { 'aria-label': 'Sound', 'aria-pressed': 'true' });
  go('pointerover', new Sign(b));
  expect(line.textContent).toBe('Sound on');
  b.setAttribute('aria-pressed', 'false');
  go('click', b);
  vi.advanceTimersByTime(1);
  expect(line.textContent).toBe('Sound off');
  go('pointerover', page);
  expect(line.textContent).toBe('');
});
it('says what a row means, by mouse and by keyboard', () => {
  const row = new Sign(page);
  says(row as unknown as HTMLElement, 'How loud your friends talk.');
  go('focusin', new Sign(row));
  expect(line.textContent).toBe('How loud your friends talk.');
  go('focusout', row);
  expect(line.textContent).toBe('');
});
it('is gone when the match begins under the mouse, and a moment after a finger', () => {
  const b = new Sign(page, '.btn.round', { 'aria-label': 'Settings' });
  go('pointerover', b);
  b.seen = false;
  vi.advanceTimersByTime(400);
  expect(line.textContent).toBe('');
  b.seen = true;
  go('click', b, 'touch');
  vi.advanceTimersByTime(100);
  expect(line.textContent).toBe('Settings');
  vi.advanceTimersByTime(2600);
  expect(line.textContent).toBe('');
});
it('does not speak of what comes to lie under a mouse that rests after its press', () => {
  const [pressed, next] = ['Boar', 'Chaos'].map((name) => new Sign(page, '.btn.round', { 'aria-label': name }));
  const at = (name: string, target: Sign, x: number) => page.heard[name]({ target, pointerType: 'mouse', clientX: x, clientY: 9 });
  at('pointerover', pressed, 50);
  at('click', pressed, 50);
  vi.advanceTimersByTime(1);
  pressed.seen = false;
  at('pointerover', next, 50);
  expect(line.textContent).toBe('');
  at('pointermove', next, 60);
  expect(line.textContent).toBe('Chaos');
});
it('leaves a board with a line of its own alone', () => {
  const board = new Sign(page);
  const own = new Sign(null);
  telling(own as unknown as HTMLElement, board as unknown as HTMLElement, () => 'Normal');
  go('pointerover', new Sign(board, '.btn.round', { 'aria-label': 'Boar' }));
  expect([line.textContent, own.textContent]).toEqual(['', 'Normal']);
});
