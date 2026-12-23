/** End match asks once. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { sure } from '../src/sure';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const button = () => {
  const names = new Set<string>();
  return { textContent: 'End match', classList: { add: (n: string) => names.add(n), remove: (n: string) => names.delete(n), contains: (n: string) => names.has(n) } } as unknown as HTMLButtonElement;
};
const press = (b: HTMLButtonElement) => b.onclick!({} as PointerEvent);

it('acts on the second press only, and not on a double click', () => {
  const [b, act] = [button(), vi.fn()];
  sure(b, act);
  press(b);
  expect(b.textContent).toBe('Sure?');
  vi.advanceTimersByTime(120);
  press(b);
  expect(act).not.toHaveBeenCalled();
  vi.advanceTimersByTime(600);
  press(b);
  expect(act).toHaveBeenCalledOnce();
  expect(b.textContent).toBe('End match');
});

it('forgets the question after a while, on leaving the button and with the pause', () => {
  const [b, act] = [button(), vi.fn()];
  const { calm } = sure(b, act);
  for (const forget of [() => vi.advanceTimersByTime(4000), () => b.onblur!({} as FocusEvent), calm]) {
    press(b);
    forget();
    expect(b.textContent).toBe('End match');
    vi.advanceTimersByTime(1000);
  }
  expect(act).not.toHaveBeenCalled();
});
