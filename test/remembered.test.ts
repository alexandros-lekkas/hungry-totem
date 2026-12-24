/** Whatever somebody chooses comes back after a reload. A new setting that is forgotten fails here. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KEYS, STAYS, pack, unpack } from '../src/carry';
import { asksAloud, stay } from '../src/stay';

let store: Map<string, string>;
const load = async () => { vi.resetModules(); return import('../src/settings'); };
beforeEach(() => {
  vi.useFakeTimers();
  store = new Map();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

/** Another value than the one there is, whatever the setting is called. */
const other = (key: string, v: unknown): unknown =>
  typeof v === 'boolean' ? !v : typeof v === 'number' ? (v === 1 ? 0.75 : v === 0 ? 0.5 : v + 1) : typeof v === 'string' ? 'other' : v === undefined ? true
    : Array.isArray(v) ? v.map(() => 0.25) : key === 'keys' ? { KeyE: 'KeyR' } : { other: 'other' };

describe('everything that can be chosen', () => {
  it('comes back, setting by setting', async () => {
    const { settings } = await load();
    for (const key of Object.keys(settings) as (keyof typeof settings)[]) {
      const one = await load();
      const want = other(key, one.settings[key]);
      one.choose(key, want as never);
      vi.runAllTimers();
      expect((await load()).settings[key], key).toEqual(want);
    }
  });
  it('remembers how loud it was before it was turned off', async () => {
    const one = await load();
    one.choose('sounds', 0.6);
    one.choose('music', 0.3);
    one.hush(true);
    vi.runAllTimers();
    const two = await load();
    expect(two.silent()).toBe(true);
    two.hush(false);
    expect(two.settings).toMatchObject({ sounds: 0.6, music: 0.3 });
  });

  const files = Object.entries(import.meta.glob<string>('../src/**/*.ts', { query: '?raw', import: 'default', eager: true })).map(([f, text]) => ({ f, text }));
  it('on the board goes through what is kept', () => {
    const board = files.find(({ f }) => f.endsWith('/settings-board.ts'))!.text;
    const rows = board.split('\n').filter((l) => /this\.(pick|toggle)\('/.test(l) && !/private/.test(l));
    expect(rows.length).toBeGreaterThan(4);
    // The whole screen is the one thing browsers give only for a touch, every time.
    for (const row of rows) expect(/choose\(/.test(row) || /requestFullscreen/.test(row), row.trim()).toBe(true);
  });
  it('is on one of the two lists of what the page remembers', () => {
    const known = [...KEYS, ...STAYS];
    let seen = 0;
    for (const { f, text } of files) for (const [, open, word] of text.matchAll(/localStorage\.setItem\(\s*(['"`]?)([\w-]+)/g)) {
      const name = open ? word : new RegExp(`const ${word} = '([^']+)'`).exec(text)?.[1] ?? (word === 'key' ? 'told-' : word);
      expect(known, `${f} keeps "${name}": put it into KEYS or STAYS in carry.ts`).toContain(name);
      seen++;
    }
    expect(seen).toBeGreaterThan(12);
  });
  it('goes along to the home screen, voice and quality too', () => {
    const kept = new Map([['voice', 'muted'], ['silenced', '["Todd"]'], ['quality2', '{"choice":"low"}'], ['name', 'Ann']]);
    const app = new Map<string, string>();
    unpack(`carried=${pack({ getItem: (k) => kept.get(k) ?? null, setItem: () => undefined })}`, { getItem: (k) => app.get(k) ?? null, setItem: (k, v) => void app.set(k, v) });
    expect(Object.fromEntries(app)).toEqual(Object.fromEntries(kept));
  });
});

describe('what this player knows', () => {
  it.each(['null', '7', '[1]', '{"a', '"x"'])('survives a broken note: %s', async (text) => {
    store.set('signs', text);
    vi.resetModules();
    const { did, knows } = await import('../src/known');
    did('door');
    expect(knows('door')).toBe(false);
    did('door');
    expect(knows('door')).toBe(true);
  });
});

describe('asking the browser to keep it', () => {
  const nav = (userAgent: string, has = false) => ({ userAgent, storage: { persisted: vi.fn(async () => has), persist: vi.fn(async () => true) } }) as any;
  it('happens where nobody is bothered by a question', async () => {
    const [chrome, firefox] = [nav('Chrome/143.0 Safari/537.36'), nav('Gecko/20100101 Firefox/146.0')];
    expect([await stay(chrome), await stay(firefox)]).toEqual([true, false]);
    expect(firefox.storage.persist).not.toHaveBeenCalled();
    const safe = nav('Chrome/143.0', true);
    await stay(safe);
    expect(safe.storage.persist).not.toHaveBeenCalled();
    expect(asksAloud('Mozilla/5.0 (iPhone) AppleWebKit/605 FxiOS/146.0 Safari/605')).toBe(false);
  });
  it('never fails', async () => expect(await stay({ userAgent: 'old' } as any)).toBe(false));
});
