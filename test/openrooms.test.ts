/** The list of open rooms as the browser sees it (src/net/open.ts). */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { decent } from '../src/net/names';
import { cleanRooms, showRoom, watchRooms, type OpenRoom } from '../src/net/open';
import { codeReady, newCode } from '../src/net/proof';
import { sameLuck } from './play';

const real = setTimeout;
let page: EventTarget & { hidden: boolean }, asked: { url: string; body?: string }[], beacons: string[], answer: () => Response;
/** Signing takes as long as the machine is busy, so it is waited for, not timed. */
let signing = 0;
for (const name of ['importKey', 'sign', 'verify', 'digest'] as const) {
  const own = (crypto.subtle[name] as (...given: unknown[]) => Promise<unknown>).bind(crypto.subtle);
  Object.defineProperty(crypto.subtle, name, { configurable: true, value: (...given: unknown[]) => { signing++; return own(...given).finally(() => { signing--; }); } });
}
const settle = async () => { for (let quiet = 0; quiet < 4;) { await new Promise((done) => real(done, 5)); quiet = signing ? 0 : quiet + 1; } };
const pass = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); await settle(); };
beforeEach(() => {
  sameLuck();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
  page = Object.assign(new EventTarget(), { hidden: false });
  asked = []; beacons = [];
  answer = () => Response.json({ rooms: [], wait: 5 });
  vi.stubGlobal('document', page);
  vi.stubGlobal('location', { hostname: 'game.example', search: '' });
  vi.stubGlobal('navigator', { sendBeacon: (_: string, body: string) => beacons.push(body) });
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => { asked.push({ url, body: init?.body as string | undefined }); return answer(); });
});
afterEach(async () => {
  showRoom(undefined);
  await settle();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const room = (code: string, more: Partial<OpenRoom> = {}): OpenRoom => ({ code, host: 'Ann', look: 1, people: 2, most: 8, playing: false, ...more });
const text = (body?: string) => JSON.parse((JSON.parse(body ?? '{}') as { text: string }).text) as Record<string, unknown>;

it('asks every five seconds, slower after two minutes, and not at all while nobody looks', async () => {
  const lists: OpenRoom[][] = [];
  answer = () => Response.json({ rooms: [room('ABCDE')], wait: 5 });
  const stop = watchRooms((l) => lists.push(l));
  await settle();
  expect([asked.length, lists[0][0].code]).toEqual([1, 'ABCDE']);
  for (let i = 0; i < 6; i++) await pass(5000);
  expect(asked.length).toBe(7);
  page.hidden = true;
  for (let i = 0; i < 30; i++) await pass(5000);
  expect(asked.length).toBeLessThan(9);
  page.hidden = false;
  asked = [];
  page.dispatchEvent(new Event('visibilitychange'));
  await settle();
  expect(asked.length).toBe(1);
  for (let i = 0; i < 12; i++) await pass(5000);
  expect(asked.length).toBe(5);
  stop();
  await pass(60_000);
  expect(asked.length).toBe(5);
});
it('gives an empty list and asks ever less when there is no server for it', async () => {
  answer = () => new Response('', { status: 404 });
  const lists: OpenRoom[][] = [], stop = watchRooms((l) => lists.push(l));
  for (let i = 0; i < 60; i++) await pass(5000);
  stop();
  expect(asked.length).toBeLessThan(8);
  expect(lists.every((l) => !l.length) && lists.length > 0).toBe(true);
});
it('believes the list no more than anybody else', () => {
  const evil = [null, 5, {}, room('abcde'), room('ABCDEF'), room('ABCDE', { host: '<img src=x>\u202E' }), room('ABCDE'), room('FGHJK', { people: 8 }), room('MNPQR', { people: -4, most: 1e9, look: NaN, playing: 'yes' as never }), room('STUVW', { host: { a: 1 } as never })];
  expect(cleanRooms(evil)).toEqual([room('ABCDE', { host: 'img src=x' }), room('MNPQR', { people: 1, look: 0 }), room('STUVW', { host: 'Tourist' })]);
  expect(cleanRooms(Array.from({ length: 150 }, (_, i) => room(`AB${'CDEFGHJKLM'[i % 10]}${'CDEFGHJKLM'[Math.floor(i / 10) % 10]}${'AB'[Math.floor(i / 100)]}`)))).toHaveLength(50);
  expect(cleanRooms([room('ABCDE'), room('FGHJK')], 'ABCDE').map((r) => r.code)).toEqual(['FGHJK']);
  expect(cleanRooms('rooms')).toEqual([]);
});
it('hides names nobody wants to read, and leaves good ones alone', () => {
  for (const bad of ['FuCk', 'f u c k', 'fuuuuck you', 'f.u.c.k', 'Sh1t', '$hit', 'n1gg3r', 'NIIGGGGA', 'Аsshоle', 'Μαλάκας', 'πούτανα', 'nazi', 'N a z i', 'www.x', 'spam.com', '@me', '6907 335 281', 'discord me']) expect(decent(bad), bad).toBe('');
  for (const good of ['Alex', 'Γιώργος', 'Ελένη', 'Nazir', 'Analia', 'Dickson', 'Asuka', 'Bob', 'Kiki', 'Grape', 'Cassandra', 'Sasha 2', 'Мария', '李雷', 'Tourist']) expect(decent(good), good).toBe(good);
});
it('says where I am at every change and every half minute, and goodbye at once', async () => {
  vi.useRealTimers();
  await codeReady;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
  answer = () => new Response(null, { status: 204 });
  const code = newCode();
  showRoom(room(code));
  await pass(1600);
  expect(asked.map((q) => text(q.body))).toMatchObject([{ code, host: 'Ann', people: 2, playing: false }]);
  showRoom(room(code));
  await pass(2000);
  expect(asked).toHaveLength(1);
  showRoom(room(code, { people: 3 }));
  showRoom(room(code, { people: 4 }));
  await pass(1600);
  expect(asked).toHaveLength(2);
  expect(text(asked[1].body).people).toBe(4);
  await pass(30_000);
  expect(asked).toHaveLength(3);
  // Full.
  showRoom(room(code, { people: 8 }));
  expect(beacons.map(text)).toMatchObject([{ code, gone: true }]);
  expect(text(beacons[0]).n).toBeGreaterThan(text(asked[2].body).n as number);
  await pass(60_000);
  expect(asked).toHaveLength(3);
  showRoom(room(code, { people: 7 }));
  await pass(1600);
  expect(asked).toHaveLength(4);
  showRoom(undefined);
  expect(beacons).toHaveLength(2);
  // The one before me had a clock that was ahead.
  let first = true;
  answer = () => { const r = first ? Response.json({ last: 9e12 }, { status: 409 }) : new Response(null, { status: 204 }); first = false; return r; };
  asked = [];
  showRoom(room(code));
  await pass(1600);
  expect(asked).toHaveLength(2);
  expect(text(asked[1].body).n).toBeGreaterThan(9e12);
  // A room whose key is not mine is never listed.
  asked = [];
  showRoom(room('ABCDE'));
  await pass(1600);
  expect(asked).toHaveLength(0);
});
it('says nothing of the rooms our own tests make', async () => {
  vi.stubGlobal('location', { hostname: 'game.example', search: '?test&map=2' });
  showRoom(room(newCode()));
  await pass(5000);
  expect(asked).toHaveLength(0);
});
