/** What stays in the browser of matches that were closed midway, and what happens when it is full. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const MINUTE = 60_000;
const MOST = 1000;
let saved: Record<string, string>;
let keep: typeof import('../src/net/keep');
/** A browser's store with room for so many letters, the way main.ts has it: behind kept.ts. */
async function page(behind = true): Promise<void> {
  vi.resetModules();
  const real = Object.create({
    getItem: (k: string) => saved[k] ?? null,
    removeItem: (k: string) => void delete saved[k],
    setItem(k: string, v: string) {
      const rest = Object.entries(saved).reduce((n, [name, what]) => n + (name === k ? 0 : name.length + what.length), 0);
      if (rest + k.length + v.length > MOST) throw new DOMException('full', 'QuotaExceededError');
      saved[k] = v;
    },
  }) as Storage;
  const store = new Proxy(real, { ownKeys: () => Reflect.ownKeys(saved), getOwnPropertyDescriptor: (_, k) => ({ configurable: true, enumerable: true, value: saved[k as string] }) });
  const window = { localStorage: store, sessionStorage: store };
  vi.stubGlobal('window', window);
  if (behind) await import('../src/kept');
  vi.stubGlobal('localStorage', window.localStorage);
  keep = await import('../src/net/keep');
}
const KEY = 'ABCDEFGHJKLMNPQR';
const rooms = () => Object.keys(saved).filter((k) => k.startsWith('match ')).map((k) => k.split(' ')[1]).sort();
const later = (minutes: number) => vi.setSystemTime(Date.now() + minutes * MINUTE);
/** The tab is gone when `play` comes again: a new page. */
async function play(code: string, letters = 10): Promise<void> {
  await page();
  keep.keepMatch(code, KEY, code.repeat(letters / 5));
}

beforeEach(() => {
  saved = {};
  vi.useFakeTimers({ toFake: ['Date'], now: 1_800_000_000_000 });
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it('of matches that were closed midway only the newest few stay', async () => {
  for (const code of ['AAAAA', 'BBBBB', 'CCCCC', 'DDDDD', 'EEEEE', 'FFFFF']) { await play(code); later(5); }
  expect(rooms()).toEqual(['CCCCC', 'DDDDD', 'EEEEE', 'FFFFF']);
  expect(keep.keptMatch('CCCCC', KEY)).toBe('CCCCCCCCCC');
});

it('nothing stays of a room nobody can come back to, and nothing else is touched', async () => {
  await play('AAAAA');
  const old = JSON.stringify({ at: Date.now(), what: 'x' });
  Object.assign(saved, { [`own AAAAA ${KEY}`]: old, 'keys AAAAA': old, 'last room': old, name: 'Ann', 'match report': 'of somebody else' });
  later(41);
  await play('BBBBB');
  expect(Object.keys(saved).sort()).toEqual(['last room', `match BBBBB ${KEY}`, 'match report', 'name']);
});

it('a full store loses the old matches and not the new one', async () => {
  for (const code of ['AAAAA', 'BBBBB', 'CCCCC']) { await play(code, 250); later(5); }
  await play('DDDDD', 500);
  expect(rooms()).toEqual(['DDDDD']);
  await page();
  expect(keep.keptMatch('DDDDD', KEY)).toHaveLength(500);
});

it('a match that grows until the store is full makes room too', async () => {
  await play('AAAAA', 250);
  later(5);
  await play('BBBBB', 250);
  keep.keepMatch('BBBBB', KEY, 'B'.repeat(800));
  await page();
  expect(keep.keptMatch('BBBBB', KEY)).toHaveLength(800);
  expect(rooms()).toEqual(['BBBBB']);
});

it('a match that runs in another tab is never thrown out', async () => {
  for (const code of ['AAAAA', 'BBBBB', 'CCCCC', 'DDDDD', 'EEEEE']) await play(code);
  later(1);
  await play('FFFFF');
  expect(rooms()).toHaveLength(6);
  keep.keepMatch('FFFFF', KEY, 'F'.repeat(990));
  expect(rooms()).toHaveLength(6);
  // It does not fit: then this page still has it.
  expect(keep.keptMatch('FFFFF', KEY)).toHaveLength(990);
});

it('the same in a browser that keeps its own store', async () => {
  for (const code of ['AAAAA', 'BBBBB', 'CCCCC']) { await play(code, 250); later(5); }
  await page(false);
  keep.keepMatch('DDDDD', KEY, 'D'.repeat(500));
  expect(rooms()).toEqual(['DDDDD']);
});

it('forgets a room that was closed', async () => {
  await play('AAAAA');
  keep.forgetRoom('AAAAA', KEY);
  expect(rooms()).toEqual([]);
});
