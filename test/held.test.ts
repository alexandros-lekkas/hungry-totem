/** The app on a phone's home screen finds its room again after the phone threw it out. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { heldRoom, holdRoom } from '../src/held';

let saved: Map<string, string>;
let seen: () => void;
const doc = { hidden: false, fullscreenElement: null, addEventListener: (_type: string, run: () => void) => { seen = run; } };
const see = (hidden: boolean) => { doc.hidden = hidden; seen(); };
const page = (app: boolean) => {
  seen = () => undefined;
  doc.hidden = false;
  vi.stubGlobal('navigator', { standalone: app });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
};
beforeEach(() => {
  vi.useFakeTimers();
  saved = new Map();
  vi.stubGlobal('document', doc);
  vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('thrown out while its owner sends the link, it goes back into that room, once', () => {
  page(true);
  holdRoom(() => 'ABCDE');
  see(true);
  vi.advanceTimersByTime(60_000);
  page(true);
  expect([heldRoom(), heldRoom()]).toEqual(['ABCDE', '']);
});
it('not after five minutes, when nobody waits any more', () => {
  page(true);
  holdRoom(() => 'ABCDE');
  see(true);
  vi.advanceTimersByTime(301_000);
  expect(heldRoom()).toBe('');
});
it('not when the room was left, or the app was seen again', () => {
  page(true);
  let room: string | undefined = 'ABCDE';
  holdRoom(() => room);
  see(true);
  see(false);
  expect(heldRoom()).toBe('');
  see(true);
  see(false);
  room = undefined;
  see(true);
  expect(heldRoom()).toBe('');
});
it('never in a browser: there the address has the code, and a closed tab is closed', () => {
  page(false);
  holdRoom(() => 'ABCDE');
  see(true);
  expect([saved.size, heldRoom()]).toEqual([0, '']);
});
it('and what it cannot read is nothing', () => {
  page(true);
  for (const odd of ['', '7', 'null', '{"code":7,"at":0}', `{"code":"ABCDE<b>","at":${Date.now()}}`]) { saved.set('held room', odd); expect(heldRoom()).toBe(''); }
});
