import { Governor } from '../src/render/governor';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Quality = typeof import('../src/render/quality');
let q: Quality;
beforeEach(async () => {
  vi.resetModules();
  q = await import('../src/render/quality');
});
const play = (seconds: number, fps: number, busy = 0) => { for (let t = 0; t < seconds; t += 1 / fps) q.quality.frame(1 / fps, busy); };

describe('picture quality', () => {
  it('knows weak and strong cards by name', () => {
    const cards: [string, string][] = [
      ['ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'low'],
      ['Intel(R) HD Graphics, or similar', 'low'],
      ['ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x000046A8) Direct3D11, D3D11)', 'medium'],
      ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Ti (0x00002489) Direct3D11, D3D11)', 'high'],
      ['ANGLE (NVIDIA, NVIDIA GeForce MX150 (0x00001D10) Direct3D11, D3D11)', 'medium'],
      ['ANGLE (AMD, AMD Radeon RX 6700 XT Direct3D11, D3D11)', 'high'],
      ['ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)', 'high'],
      ['Adreno (TM) 610', 'low'], ['Adreno (TM) 740', 'high'], ['Mali-G52 MC2', 'low'], ['Mali-G78', 'high'],
      ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', 'low'],
    ];
    for (const [card, level] of cards) expect(q.levelOf(card), card).toBe(level);
    expect(q.levelOf('Something New 9000')).toBeUndefined();
  });

  it('never goes under a readable picture', () => {
    q.quality.choose('low');
    play(400, 12);
    expect(q.quality.ratio(1366, 768, 1) ** 2 * 1366 * 768).toBeGreaterThan(390000);
    // A small window is never drawn bigger than it is.
    expect(q.quality.ratio(400, 300, 1)).toBe(1);
  });

  it('keeps medium and high as chosen', () => {
    q.quality.choose('medium');
    play(20, 20);
    expect(q.quality.about.step).toBe(0);
    expect(q.quality.now.samples).toBe(2);
  });
});

describe('from one visit to the next', () => {
  const store: Record<string, string> = {};
  const screen = { hidden: false, addEventListener: () => undefined, createElement: () => ({ getContext: () => null }) };
  const visit = async () => { vi.resetModules(); return (await import('../src/render/quality')).quality; };
  beforeEach(() => {
    for (const k of Object.keys(store)) delete store[k];
    screen.hidden = false;
    for (const [name, value] of Object.entries({
      window: {}, document: screen, location: { search: '' }, devicePixelRatio: 2, matchMedia: () => ({ matches: false }),
      // Not this machine's own: with GitHub's four cores the first guess would be another one.
      navigator: { deviceMemory: 8, hardwareConcurrency: 8 },
      localStorage: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } },
    })) vi.stubGlobal(name, value);
    return () => { vi.unstubAllGlobals(); };
  });

  it('starts again at the best after a bad minute, and one step better after a bad evening', async () => {
    let q = await visit();
    const run = (seconds: number, ms: number) => { for (let t = 0, i = 0; t < seconds; i++) { const dt = (ms / 1000) * (1 + 0.2 * Math.sin(i * 1.7)); q.frame(dt, 0.004); t += dt; } };
    const { level } = q.about;
    for (let k = 0; k < 50; k++) run(1, 36 - 2 * q.about.step);
    expect(q.about.step).toBeGreaterThan(0);
    q = await visit();
    expect(q.about).toMatchObject({ level, step: 0 });
    // Slow until the third step.
    for (let k = 0; k < 200; k++) run(1, q.about.step < 3 ? 26 + 4 * (3 - q.about.step) : 20);
    expect(q.about.step).toBe(3);
    q = await visit();
    expect(q.about).toMatchObject({ level, step: 2 });
  });

  it('forgets what the first version saved, except a choice', async () => {
    store.quality = JSON.stringify({ choice: 'auto', level: 'low', step: 8 });
    const q = await visit();
    expect(q.about).toMatchObject({ level: 'high', step: 0 });
    store.quality = JSON.stringify({ choice: 'low' });
    delete store.quality2;
    expect((await visit()).about.level).toBe('low');
  });

  it('learns nothing while the tab is hidden', async () => {
    const q = await visit();
    screen.hidden = true;
    for (let i = 0; i < 600; i++) q.frame(0.1 + 0.03 * Math.sin(i), 0.004);
    expect(q.about.step).toBe(0);
  });
});

describe('when to draw less', () => {
  const sizes = [1, 0.87, 0.76, 0.76, 0.76, 0.67, 0.67, 0.58, 0.5];
  const steps = sizes.map((size, i) => ({ size, more: i > 1 }));
  /** Plays on a pretend computer. `ms` is what the best picture costs the card, `held` the most frames a second the browser allows. */
  const match = (g: Governor, seconds: number, { ms = 4, held = 60, page = 4, fence = true, jitter = 0 }) => {
    const seen = [g.step];
    for (let t = 0, i = 0; t < seconds; i++) {
      const card = ms * (0.2 + 0.8 * sizes[g.step] ** 2) * (1 - 0.03 * g.step);
      const beat = 1000 / held;
      // The next picture waits for the screen, unless `jitter` says it comes when it likes.
      const long = jitter ? Math.max(beat, card, page) * (1 + jitter * Math.sin(i * 1.7)) : Math.ceil(Math.max(card, page) / beat - 1e-6) * beat;
      if (fence && i % 12 === 0) g.card(card / 1000);
      if (g.frame(long / 1000, page / 1000)) seen.push(g.step);
      t += long / 1000;
    }
    return seen;
  };
  const make = (step = 0) => new Governor(step, steps, 1 / 44);

  for (const fence of [true, false]) for (const held of [30, 50, 60]) it(`leaves a steady ${held} alone, ${fence ? 'with' : 'without'} knowing the card`, () => {
    expect(match(make(), 600, { held, fence })).toEqual([0]);
    // And one that was too low comes back at that rate.
    const g = make(5);
    match(g, 240, { held, fence });
    expect(g.step).toBe(0);
  });

  it('comes back after one bad minute, and remembers nothing of it', () => {
    for (const fence of [true, false]) {
      const g = make();
      const down = match(g, 60, { ms: 34, fence, jitter: 0.3 });
      expect(Math.max(...down)).toBeGreaterThan(0);
      const back = match(g, 300, { fence });
      expect(g.step).toBe(0);
      expect(back).toEqual([...back].sort((a, b) => b - a));
      expect(g.settled).toBe(0);
    }
  });

  it('does not react to hitches', () => {
    const g = make();
    for (let i = 0; i < 6000; i++) expect(g.frame(i % 80 ? 1 / 60 : 0.233, 0.004)).toBe(false);
  });

  it('finds a step for a truly weak card, and stays there', () => {
    for (const fence of [true, false]) {
      const g = make();
      match(g, 60, { ms: 40, fence, jitter: 0.2 });
      const found = g.step;
      expect(found).toBeGreaterThan(1);
      const later = match(g, 1200, { ms: 40, fence, jitter: 0.2 });
      // In twenty minutes a handful of careful tries, not a picture that goes up and down.
      expect(later.length).toBeLessThan(12);
      expect(g.settled).toBeGreaterThan(1);
    }
  });

  it('says when even the last step is too much', () => {
    const g = make();
    match(g, 200, { ms: 200, jitter: 0.1 });
    expect(g.step).toBe(steps.length - 1);
    expect(g.hopeless).toBeGreaterThan(60);
  });

  it('gives nothing up when the picture is not what takes long', () => {
    const g = make();
    // Another program holds everything back, unevenly: neither the card nor the page works much.
    match(g, 300, { held: 25, jitter: 0.4 });
    expect(g.step).toBe(0);
  });

  it('ignores loading and hidden tabs', () => {
    const g = make();
    for (let k = 0; k < 40; k++) {
      match(g, 2, { ms: 60, jitter: 0.2 });
      g.calm(4);
    }
    expect([g.step, g.settled]).toEqual([0, 0]);
  });
});
