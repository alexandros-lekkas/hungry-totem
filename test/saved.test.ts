/** The quality chooser on somebody's own machine: whatever is saved there, and whatever it cannot do, the picture has a size. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let store: Record<string, string> = {};
let broken = false;
/** As in quality.ts. */
const PROBE = 100;
/** Loads the page. `card`: what the graphics card calls itself. */
async function visit(card = '', { memory = 8, cores = 8, search = '', phone = false, speed = 0, stop = 0 } = {}) {
  let t = 0, drawn = 0;
  if (speed) vi.spyOn(performance, 'now').mockImplementation(() => t);
  // Enough of a graphics card to be asked its name.
  const gl = new Proxy({}, { get: (_, key) => (key === 'getParameter' ? () => card : key === 'getExtension' ? () => null : key === 'drawArrays' && speed ? () => { t += 1 / PROBE / speed + (++drawn === stop ? 14 : 0); } : typeof key === 'string' && /^[A-Z_0-9]+$/.test(key) ? 1 : () => ({})) });
  const dead = () => { throw new Error('not allowed'); };
  for (const [name, value] of Object.entries({
    window: {}, location: { search }, devicePixelRatio: 2, matchMedia: () => ({ matches: phone }),
    navigator: { deviceMemory: memory, hardwareConcurrency: cores },
    document: { hidden: false, addEventListener: () => undefined, createElement: () => ({ getContext: () => (card ? gl : null) }) },
    localStorage: broken ? { getItem: dead, setItem: dead } : { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } },
  })) vi.stubGlobal(name, value);
  vi.resetModules();
  return import('../src/render/quality');
}
type Page = Awaited<ReturnType<typeof visit>>;
const LEVELS = ['low', 'medium', 'high'];
const works = ({ quality: q, LEVEL }: Page, about: string) => {
  expect(LEVELS, about).toContain(LEVEL);
  for (let i = 0; i < 300; i++) q.frame(1 / 60, 0.004);
  const numbers = Object.entries(q.now).filter(([key]) => key !== 'fine' && key !== 'few');
  for (const [key, v] of numbers) expect(Number.isFinite(v), `${about}: ${key}`).toBe(true);
  for (const [w, h] of [[1600, 900], [789, 839], [390, 844], [0, 0]]) {
    const r = q.ratio(w, h);
    expect(r > 0.2 && r <= 2, `${about}: ${w}x${h} at ${r}`).toBe(true);
  }
};

beforeEach(() => {
  store = {};
  broken = false;
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('whatever is saved', () => {
  const ODD = [
    '', 'x', '{', 'null', '5', '[]', '"low"', '{"choice":"x"}', '{"choice":null}', '{"choice":5}', '{"choice":"auto","level":"ultra"}', '{"choice":"auto","level":"high","step":-4}',
    '{"choice":"auto","level":"high","step":99}', '{"choice":"auto","level":"high","step":"a"}', '{"choice":"auto","level":"high","step":1.5}', '{"choice":"auto","level":null,"step":null}', '{"choice":"toString"}',
  ];
  it.each(ODD)('%s, there is a picture', async (saved) => {
    store.quality2 = saved;
    works(await visit(), 'new');
    store = { quality: saved };
    works(await visit(), 'old');
  });

  it('nothing can be saved: it still starts, plays and can be chosen', async () => {
    broken = true;
    const page = await visit();
    works(page, 'no storage');
    page.quality.choose('low');
    expect(page.quality.about.level).toBe('low');
    works(page, 'chosen');
  });
});

describe('the first visit', () => {
  const RTX = 'NVIDIA GeForce RTX 3060';
  it.each([
    ['a strong machine', RTX, {}, 'high'],
    ['a small laptop', 'Intel(R) UHD Graphics 620', {}, 'low'],
    ['a strong card in a machine with little memory', RTX, { memory: 2 }, 'low'],
    ['a strong card with four cores', RTX, { cores: 4 }, 'medium'],
    ['no card at all, by its drawing time', 'Something New 9000', {}, 'high'],
  ])('%s', async (_, card, machine, level) => {
    // Drawing takes no time here, so only the name and the machine count.
    vi.spyOn(performance, 'now').mockReturnValue(5);
    const page = await visit(card, machine);
    vi.restoreAllMocks();
    expect(page.LEVEL).toBe(level);
    expect(page.PLAIN).toBe(level === 'low');
    expect(JSON.parse(store.quality2)).toMatchObject({ choice: 'auto', level });
    works(page, card);
  });

  it('a slow card with a good name is not believed', async () => {
    // How long one filling takes against the card everything was measured on.
    for (const [speed, level] of [[1, 'high'], [1 / 15, 'medium'], [1 / 38, 'low']] as const) {
      store = {};
      await visit(RTX, { speed });
      expect(JSON.parse(store.quality2)).toMatchObject({ level });
      expect(JSON.parse(store.quality2).speed / speed).toBeCloseTo(1, 1);
    }
  });

  it('one stop while the page opens does not make a good card a weak one', async () => {
    await visit(RTX, { speed: 1, stop: 300 });
    expect(JSON.parse(store.quality2).level).toBe('high');
  });

  it('phones always get the simple version, and scripts the same picture every time', async () => {
    const phone = await visit('Adreno (TM) 740', { phone: true });
    expect([phone.PHONE, phone.PLAIN, phone.quality.pending]).toEqual([true, true, false]);
    works(phone, 'phone');
    store = { quality2: '{"choice":"low"}' };
    const script = await visit('', { search: '?test' });
    expect(script.LEVEL).toBe('high');
    for (let i = 0; i < 6000; i++) script.quality.frame(0.05 + 0.01 * Math.sin(i), 0.004);
    expect([script.quality.about.level, script.quality.about.step]).toEqual(['high', 0]);
  });
});

it('a choice from the menu holds until the next visit, and says when the page must load again', async () => {
  const page = await visit();
  expect(page.quality.pending).toBe(false);
  page.quality.choose('low');
  expect(page.quality.pending).toBe(true);
  const again = await visit();
  expect([again.LEVEL, again.PLAIN, again.quality.pending, again.quality.choice]).toEqual(['low', true, false, 'low']);
});
