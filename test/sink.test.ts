/** The light of the projector goes down once before it is out, and all plates with it. */
import { expect, it, vi } from 'vitest';
import type { World } from '../src/sim/game';
import type { Vault } from '../src/sim/vaults';

// Nothing is painted here, so a pen that does nothing is enough.
const pen: any = new Proxy({}, { get: (_, k) => (k === 'canvas' ? { width: 1, height: 1 } : () => pen), set: () => true });

it('sinks evenly in the last three seconds, every plate by the same share', async () => {
  const { Slides } = await import('../src/render/slides');
  vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, getContext: () => pen }) });
  const watch = (by: Partial<Vault> = {}) => {
    const s = new Slides();
    const v = { answer: [1, 3, 5], got: 1, push: [1, 0], lit: 100, dead: 0, open: false, broken: false, helps: false, drums: [], off: [], ...by } as unknown as Vault;
    const rows: { left: number; bright: number[] }[] = [];
    for (let left = 8; left > 0.02; left -= 1 / 60) {
      s.update(v, { time: 100 - left } as World, 1 / 60, 100 - left, -1);
      rows.push({ left, bright: [0, 2, 3, 4, 5].map((k) => (s as any).plates[k].look.color.r) });
    }
    return rows;
  };
  const rows = watch();
  const [before, last] = [rows.filter((r) => r.left < 5 && r.left > 3.1), rows.filter((r) => r.left < 2.95)];
  const full = before.at(-1)!.bright[0];
  for (const r of before) for (const b of r.bright) expect(b / full).toBeCloseTo(1, 1);
  last.forEach((r, i) => {
    // No plate stands out, and it never comes back.
    for (const b of r.bright) expect(b / r.bright[0]).toBeCloseTo(1, 2);
    if (i) expect(r.bright[0]).toBeLessThan(last[i - 1].bright[0]);
  });
  expect(last.at(-1)!.bright[0] / full).toBeLessThan(0.35);
  expect(watch({ helps: true }).at(-1)!.bright[0] / full).toBeGreaterThan(0.9);
});
