/** The list of open games (games.ts): what strangers send is only ever shown as words, and nothing moves under a finger. */
import { beforeEach, expect, it, vi } from 'vitest';

let tell: (rooms: any) => void;
let stopped = 0;
vi.mock('../src/net/open', () => ({ watchRooms: (on: any) => { tell = on; return () => void stopped++; } }));
vi.mock('../src/net/lobby', () => ({ cleanCode: (v: string) => v.toUpperCase().replace(/[^A-HJ-NP-Z]/g, '') }));
vi.mock('../src/screens', () => ({ facePicture: (n: number) => Object.assign(thing(), { look: n }), fit: () => '1' }));
import { Games, readable } from '../src/games';

function thing(): any {
  const kids: any[] = [];
  return {
    kids, textContent: '', style: { setProperty() {} }, classList: { toggle() {} },
    get firstElementChild() { return kids[0]; },
    set innerHTML(_: string) { throw new Error('markup'); },
    append(...k: any[]) { for (const c of k) { if (kids.includes(c)) kids.splice(kids.indexOf(c), 1); kids.push(c); c.parent = this; } },
    replaceChildren(...k: any[]) { kids.length = 0; kids.push(...k); },
    remove() { this.parent.kids.splice(this.parent.kids.indexOf(this), 1); },
  };
}
const page: Record<string, any> = {};
const room = (code: string, more = {}) => ({ code, host: code, look: 1, people: 2, most: 8, playing: false, ...more });
const names = () => page.rooms.kids.map((li: any) => li.kids[0].kids[1].textContent);

beforeEach(() => {
  vi.useFakeTimers();
  stopped = 0;
  page.rooms = thing(); page.none = thing(); page.roomHint = thing();
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('document', { getElementById: (id: string) => page[id], createElement: thing });
});

it('takes only what can be shown and joined', () => {
  const list = readable([null, 7, {}, room('AB'), room('ABCDE', { people: 0 }), room('KRABB', { host: '<img src=x>\u202Eevil name that never ends', look: -3, people: 1e9, playing: 'yes' }), room('KRABB'), room('PALME')]);
  expect(list.map((r) => r.code)).toEqual(['KRABB', 'PALME']);
  expect(list[0]).toMatchObject({ look: 5, people: 8, most: 8, playing: false });
  expect(list[0].host).not.toMatch(/[<>\u202E]/);
  expect(list[0].host.length).toBeLessThanOrEqual(14);
  expect(readable('nonsense')).toEqual([]);
  const letters = [...'ABCDEFGH'];
  expect(readable(letters.flatMap((a) => letters.map((b) => room(`PPP${a}${b}`)))).length).toBe(40);
});

it('joins with one tap, but not a full game', () => {
  const joined: string[] = [];
  new Games((code, host) => void joined.push(`${code} ${host}`)).open();
  tell([room('KRABB', { host: 'Mia', people: 8 }), room('PALME', { host: 'Olaf' })]);
  expect(names()).toEqual(['Olaf', 'Mia']);
  const [olaf, mia] = page.rooms.kids.map((li: any) => li.kids[0]);
  expect([olaf.disabled, mia.disabled]).toEqual([false, true]);
  olaf.onclick();
  expect(joined).toEqual(['PALME Olaf']);
});

it('keeps everybody in place when others come, change or go', () => {
  new Games(() => undefined).open();
  tell([room('KRABB', { playing: true }), room('PALME')]);
  const first = page.rooms.kids[0];
  tell([room('STRND'), room('KRABB'), room('PALME', { people: 5 })]);
  expect(names()).toEqual(['PALME', 'KRABB', 'STRND']);
  expect(page.rooms.kids[0]).toBe(first);
  tell([room('STRND')]);
  expect(names()).toEqual(['STRND']);
});

it('can start a room immediately and shows an empty reply without another wait', () => {
  const games = new Games(() => undefined);
  games.open();
  expect(page.none.textContent).toBe('Looking for games');
  expect(page.roomHint.textContent).toBe('');
  tell([]);
  expect(page.none.textContent).toBe('No games listed yet');
  expect(page.roomHint.textContent).toBe('');
  vi.advanceTimersByTime(5000);
  expect(page.none.textContent).toBe('No games listed yet');
  tell([room('PALME')]);
  expect(page.none.textContent).toBe('');
  expect(page.roomHint.textContent).toBe('');
  tell([]);
  expect(page.none.textContent).toBe('No games listed yet');
  games.close();
  expect(stopped).toBe(1);
});

it('points offline players to Practice and stops listening on leaving Play', () => {
  const games = new Games(() => undefined);
  games.open();
  Object.assign(navigator, { onLine: false });
  window.dispatchEvent(new Event('offline'));
  tell([]);
  expect(page.none.textContent).toContain('offline');
  expect(page.roomHint.textContent).toContain('Practice');
  Object.assign(navigator, { onLine: true });
  window.dispatchEvent(new Event('online'));
  expect(page.none.textContent).toBe('No games listed yet');
  games.close();
  Object.assign(navigator, { onLine: false });
  window.dispatchEvent(new Event('offline'));
  expect(page.none.textContent).toBe('No games listed yet');
});

it('keeps the reason a room closed while the list refreshes', () => {
  new Games(() => undefined).open('That room is full. Press Play to open your own.');
  tell([]);
  expect(page.none.textContent).toBe('That room is full.');
  expect(page.roomHint.textContent).toBe('');
  tell([room('PALME')]);
  expect(page.none.textContent).toBe('That room is full.');
  expect(page.roomHint.textContent).toBe('');
});
