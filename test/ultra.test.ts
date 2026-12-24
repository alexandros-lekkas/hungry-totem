/** The quality step Ultra: only by hand, only where it can be drawn, and it gives way by itself. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The game is typed for browsers, so Node's own things have no types here.
const node = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ node)) as { readFileSync(file: string, as: 'utf8'): string };

let store: Record<string, string> = {};
async function visit({ phone = false, search = '' } = {}) {
  vi.resetModules();
  for (const [name, value] of Object.entries({
    window: {}, document: { hidden: false, addEventListener: () => undefined, createElement: () => ({ getContext: () => null }) }, location: { search }, devicePixelRatio: 1,
    matchMedia: () => ({ matches: phone }), navigator: { deviceMemory: 8, hardwareConcurrency: 8 },
    localStorage: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } },
  })) vi.stubGlobal(name, value);
  return import('../src/render/quality');
}
beforeEach(() => { store = {}; return () => { vi.unstubAllGlobals(); }; });
const ORDER = ['low', 'medium', 'high'];
type Page = Awaited<ReturnType<typeof visit>>;
/** Seconds of play in which the card takes `ms(step)` for a picture. */
const play = (q: Page['quality'], seconds: number, ms: (step: number) => number) => {
  for (let t = 0, i = 0; t < seconds; i++) {
    const work = ms(q.about.step), dt = Math.max(work, 16.7) * (1 + 0.15 * Math.sin(i * 1.7)) / 1000;
    if (i % 12 === 0) q.card(work / 1000);
    q.frame(dt, 0.004);
    t += dt;
  }
};

describe('Ultra', () => {
  it('is never what the game picks by itself, however fast the machine', async () => {
    for (let n = 0; n < 4; n++) {
      const page = await visit();
      expect([page.ULTRA, page.quality.choice]).toEqual([false, 'auto']);
      play(page.quality, 200, () => 2);
      expect(page.quality.about.level).not.toBe('ultra');
    }
  });

  it('is chosen by hand, comes with the next page, and draws what high draws and more', async () => {
    const page = await visit();
    page.quality.choose('high');
    const high = { ...page.quality.now };
    page.quality.choose('ultra');
    expect(page.quality.pending).toBe(true);
    const next = await visit();
    expect([next.ULTRA, next.LEVEL, next.PLAIN, next.quality.pending, next.quality.about.level]).toEqual([true, 'high', false, false, 'ultra']);
    const { now } = next.quality;
    for (const k of ['samples', 'shadow', 'grass', 'reach'] as const) expect(now[k], k).toBeGreaterThanOrEqual(high[k]);
    next.quality.choose('high');
    expect(next.quality.pending).toBe(true);
    expect((await visit()).ULTRA).toBe(false);
  });

  it('gives up pixels before anything else, and only under 50 pictures a second', async () => {
    store = { quality2: '{"choice":"ultra"}' };
    const { quality } = await visit();
    play(quality, 60, () => 15);
    expect(quality.about.step).toBe(0);
    const full = { ...quality.now };
    play(quality, 10, (step) => (step ? 14 : 21));
    expect(quality.about.step).toBeGreaterThan(0);
    expect(quality.now.size).toBeLessThan(1);
    expect(quality.now).toMatchObject({ fine: full.fine, samples: full.samples, grass: full.grass, reach: full.reach });
  });

  it('leaves a machine that cannot draw it at high from the next visit on', async () => {
    store = { quality2: '{"choice":"ultra"}' };
    const { quality } = await visit();
    play(quality, 260, (step) => 90 - 9 * step);
    const next = await visit();
    expect(quality.swap).toBe(true);
    expect([next.ULTRA, next.quality.choice]).toEqual([false, 'high']);
  });

  it('given up in a match, it goes on as it was and still gives way, until the next page', async () => {
    for (const to of ['high', 'medium', 'low', 'auto'] as const) {
      store = { quality2: '{"choice":"ultra"}' };
      const { quality } = await visit();
      const before = { ...quality.now };
      quality.choose(to);
      expect([quality.choice, quality.swap, quality.about.level]).toEqual([to, true, 'ultra']);
      expect(quality.now, to).toEqual(before);
      play(quality, 10, (step) => (step ? 14 : 26));
      expect(quality.now.size, to).toBeLessThan(1);
      const next = await visit();
      expect([next.ULTRA, next.quality.choice, next.quality.swap], to).toEqual([false, to, false]);
      expect(ORDER, to).toContain(next.quality.about.level);
    }
  });

  it('chosen in a match, it changes nothing until the next page', async () => {
    for (const from of ['auto', 'low', 'high'] as const) {
      store = { quality2: JSON.stringify({ choice: from, level: 'high' }) };
      const { quality } = await visit();
      const before = { ...quality.now }, { level } = quality.about;
      quality.choose('ultra');
      expect([quality.swap, quality.about.level], from).toEqual([true, level]);
      expect(quality.now, from).toEqual(before);
      play(quality, 10, (step) => (step ? 14 : 40));
      // What gave way by itself before still does.
      expect(quality.now.size < 1, from).toBe(from !== 'high');
      expect((await visit()).ULTRA, from).toBe(true);
      // Changed their mind.
      quality.choose(from);
      expect(quality.swap, from).toBe(false);
    }
  });

  it('is not there on a phone', async () => {
    store = { quality2: '{"choice":"ultra"}' };
    const phone = await visit({ phone: true });
    expect([phone.ULTRA, phone.PLAIN, phone.quality.pending]).toEqual([false, true, false]);
  });

  it('is a file of its own that nobody else downloads', () => {
    expect(readFileSync('src/render/ultra.ts', 'utf8')).toContain('LIFT.post = Ultra');
    const main = readFileSync('src/main.ts', 'utf8');
    expect(main).toMatch(/if \(ULTRA\) await import\('\.\/render\/ultra'\)/);
    expect(readFileSync('vite.config.ts', 'utf8')).toContain('ultra-');
  });
});
