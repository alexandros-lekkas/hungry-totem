import { levelOf } from 'three-speedrun';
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
    for (const [card, level] of cards) expect(levelOf(card), card).toBe(level);
    expect(levelOf('Something New 9000')).toBeUndefined();
  });

  it('never goes under a readable picture', () => {
    q.quality.choose('low');
    play(400, 12);
    expect(q.quality.ratio(1366, 768, 1) ** 2 * 1366 * 768).toBeGreaterThan(q.quality.now.few ? 235000 : 390000);
    // A small window is never drawn bigger than it is.
    expect(q.quality.ratio(400, 300, 1)).toBe(1);
  });

  it('keeps medium and high as chosen', () => {
    q.quality.choose('medium');
    play(20, 20);
    expect(q.quality.now).toMatchObject({ samples: 2, size: 1, grass: 0.8 });
    // Pictures may be left out, unless that is turned off.
    expect(q.quality.about.even).toBe(true);
    q.quality.choose('rough');
    play(20, 20);
    expect(q.quality.about).toMatchObject({ even: false, step: 0 });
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

  it('starts again at the best after a bad minute, and where it settled after a bad evening', async () => {
    let q = await visit();
    const run = (seconds: number, ms: number) => { for (let t = 0, i = 0; t < seconds; i++) { const dt = (ms / 1000) * (1 + 0.2 * Math.sin(i * 1.7)); q.frame(dt, 0.004); t += dt; } };
    const { level } = q.about;
    for (let k = 0; k < 50; k++) run(1, 36 - 2 * q.about.step);
    expect(q.about.step).toBeGreaterThan(0);
    q = await visit();
    expect(q.about).toMatchObject({ level, step: 0 });
    for (let k = 0; k < 200; k++) run(1, 21 - 1.8 * Math.min(3, q.about.step));
    const { step } = q.about;
    expect(step).toBeGreaterThan(0);
    expect(q.about.even).toBe(false);
    q = await visit();
    expect(q.about).toMatchObject({ level, step });
  });

  it('forgets what the first version saved, except a choice', async () => {
    store.quality = JSON.stringify({ choice: 'auto', level: 'low', step: 8 });
    const q = await visit();
    expect(q.about).toMatchObject({ level: 'high', step: 0 });
    store.quality = JSON.stringify({ choice: 'low' });
    delete store.quality2;
    expect((await visit()).about.level).toBe('low');
  });

  /** A match on a weak machine, behind the card with your role for 3.5 s. What anybody sees change after that. */
  const night = async (speed: number, { off = 1, page = 5, hz = 60, seconds = 90 } = {}) => {
    store.quality2 = JSON.stringify({ choice: 'auto', way: 2, level: 'low', speed: speed * off });
    const q = await visit();
    for (let i = 0; i < 90; i++) q.turn((i * 1000) / hz - 9000);
    q.between();
    q.unseen = true;
    const beat = 1000 / hz, seen: number[] = [], gaps: number[] = [];
    for (let now = 0, drew = 0, i = 0; now < seconds * 1000;) {
      now += beat;
      q.turn(now);
      if (now > 3500) q.unseen = false;
      const mp = 1366 * 768 * q.ratio(1366, 768, 1) ** 2 / 1e6;
      const ms = ((0.15 + 0.4 * mp) * (1 - 0.03 * q.about.less)) / speed;
      if (now - drew < Math.ceil(Math.max(ms, page) / beat - 1e-6) * beat - 1 || q.skips(now)) continue;
      const { step } = q.about;
      if (i++ % (q.curious ? 3 : 12) === 0) q.card(ms / 1000);
      q.worked = page / 1000;
      q.frame((now - drew) / 1000);
      if (now > 3500) { gaps.push(now - drew); if (q.about.step !== step) seen.push(now); }
      drew = now;
    }
    return { q, seen, gaps };
  };
  it.each([[50, 25], [60, 30], [75, 37.5], [90, 30], [120, 30], [144, 28.8]])('a very weak laptop runs evenly before anybody sees the match, screen of %i', async (hz, rate) => {
    for (const off of [1, 3, 1 / 3]) {
      const { q, seen, gaps } = await night(1 / 85, { off, hz });
      expect(seen).toEqual([]);
      expect(q.about).toMatchObject({ even: true });
      // Every picture as long as the one before.
      expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(1);
      expect(1000 / gaps[0]).toBeGreaterThan(rate - 0.1);
    }
  });
  it('a slow processor gets an even 30 too, and a good machine all it can show', async () => {
    const slow = await night(1, { page: 22 });
    expect([slow.seen.length, slow.q.about.even]).toEqual([0, true]);
    const good = await night(1);
    expect([good.seen.length, good.q.about.even, good.q.about.step]).toEqual([0, false, 0]);
  });
  it('cuts the first pictures down promptly when even the processor cannot manage twenty a second', async () => {
    store.quality2 = JSON.stringify({ choice: 'auto', way: 2, level: 'high', speed: 1 });
    const q = await visit();
    q.between();
    for (let i = 0; i < 20; i++) {
      q.card(0.005);
      q.frame(0.075, 0.05);
    }
    expect(q.about).toMatchObject({ even: true, reach: 0.5 });
    expect(q.choice).toBe('auto');
  });
  it('keeps the first guess through a few stalls or slow pictures with an idle processor', async () => {
    store.quality2 = JSON.stringify({ choice: 'auto', way: 2, level: 'high', speed: 1 });
    const q = await visit();
    q.between();
    for (let i = 0; i < 10; i++) q.frame(0.075, i < 5 ? 0.05 : 0.003);
    expect(q.about.step).toBe(0);
  });
  it('a page that is only busy at first does not cost pictures', async () => {
    store.quality2 = JSON.stringify({ choice: 'auto', way: 2, level: 'low', speed: 1 });
    const q = await visit();
    q.between();
    for (let t = 0; t < 30; t += 1 / 55) {
      q.worked = t < 2.5 ? 0.019 : 0.012;
      q.card(0.005);
      q.frame(t < 2.5 ? 1 / 45 : 1 / 55);
    }
    expect(q.about).toMatchObject({ even: false, step: 0 });
  });
  it('one slow second after the menu has measured the card changes nothing', async () => {
    store.quality2 = JSON.stringify({ choice: 'auto', way: 2, level: 'low', speed: 1 });
    const q = await visit();
    for (let i = 0; i < 6; i++) q.menu(0.0052, 0.6);
    q.between();
    const { step } = q.about;
    for (let t = 0; t < 20; t += 1 / 58) {
      q.card(t > 0.5 && t < 1.5 ? 0.03 : 0.008);
      q.frame(t > 0.5 && t < 1.5 ? 1 / 32 : 1 / 58);
    }
    expect(q.about).toMatchObject({ even: false, step });
  });
  it('gives up looks before it gives up pictures, down to what is still good to look at', async () => {
    const { ladder } = await import('../src/render/quality');
    const rates = (hz: number) => [...new Set(ladder(hz).map((r) => Math.round(hz / r.turns)))];
    expect([50, 60, 75, 90, 120, 144].map(rates)).toEqual([[50, 25], [60, 30], [75, 38], [90, 45, 30], [120, 60, 40, 30], [144, 72, 48, 36, 29]]);
    expect(ladder(60, false).some((r) => r.even)).toBe(false);
    // What somebody chose keeps everything.
    expect(ladder(120, true, true).every((r) => r.less === 0)).toBe(true);
    // A little too slow: 60 with less in it, not 30 with more.
    const { q, gaps } = await night(1 / 38);
    expect(q.about.even).toBe(false);
    expect(q.about.step).toBeGreaterThan(0);
    expect(Math.max(...gaps)).toBeLessThan(18);
  });
  it('the menu corrects a wrong first guess', async () => {
    store.quality2 = JSON.stringify({ choice: 'auto', way: 2, level: 'low', speed: 1 });
    const q = await visit();
    expect(q.about.step).toBe(0);
    for (let i = 0; i < 12; i++) q.menu(0.06, 0.6);
    expect(q.about.even).toBe(true);
  });

  it('learns nothing while the tab is hidden', async () => {
    const q = await visit();
    screen.hidden = true;
    for (let i = 0; i < 600; i++) q.frame(0.1 + 0.03 * Math.sin(i), 0.004);
    expect(q.about.step).toBe(0);
  });
});
