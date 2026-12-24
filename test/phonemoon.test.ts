/** No phone draws the moon's shadow more often than a strong computer does: nobody sees the difference, and the phone stays cooler. */
import { expect, it, vi } from 'vitest';

/** How often each level draws the shadow anew: once in so many pictures. */
async function every(phone: boolean): Promise<number[]> {
  vi.resetModules();
  Object.assign(globalThis, { document: { addEventListener() {} }, matchMedia: () => ({ matches: phone, addEventListener() {} }), localStorage: { getItem: () => null, setItem() {} }, location: { search: '?quality=high' } });
  (globalThis as { window?: unknown }).window = globalThis;
  const { PHONE, quality } = await import('../src/render/quality');
  expect(PHONE).toBe(phone);
  return (['high', 'medium', 'low'] as const).map((level) => (quality.choose(level), quality.now.every));
}

it('gives a phone no more shadows than a computer', async () => {
  const computer = await every(false);
  (await every(true)).forEach((n, i) => expect(n).toBeGreaterThanOrEqual(computer[i]));
});
