/** A browser that refuses to save anything must not stop the game. */
import { afterEach, describe, expect, it, vi } from 'vitest';

const no = (name: string) => () => { throw new DOMException('no', name); };
async function page(storage: PropertyDescriptor) {
  vi.resetModules();
  const window = {} as Window;
  for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { configurable: true, ...storage });
  vi.stubGlobal('window', window);
  await import('../src/kept');
  return window;
}
afterEach(() => vi.unstubAllGlobals());

describe('what the game remembers', () => {
  it('lasts until the page closes when cookies are blocked', async () => {
    const w = await page({ get: no('SecurityError') });
    expect(w.localStorage.getItem('name')).toBe(null);
    w.localStorage.setItem('name', 'Ann');
    w.sessionStorage.setItem('hosting', 'ABCDE');
    expect([w.localStorage.getItem('name'), w.sessionStorage.getItem('hosting')]).toEqual(['Ann', 'ABCDE']);
    w.localStorage.removeItem('name');
    expect(w.localStorage.getItem('name')).toBe(null);
  });
  it('goes on with the new value when the disk is full', async () => {
    const w = await page({ value: { getItem: () => 'old', setItem: no('QuotaExceededError') } });
    expect(w.localStorage.getItem('name')).toBe('old');
    w.localStorage.setItem('name', 'new');
    expect(w.localStorage.getItem('name')).toBe('new');
  });
  it('saves where it can', async () => {
    const saved = new Map<string, string>();
    const w = await page({ value: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) } });
    w.localStorage.setItem('look', '3');
    expect(saved.get('look')).toBe('3');
    saved.set('look', '4');
    expect(w.localStorage.getItem('look')).toBe('4');
  });
});
