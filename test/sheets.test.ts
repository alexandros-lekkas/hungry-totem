/** On the wheel of emotes you see yourself: every person and every killer has a sheet, and the right one is shown. */
import { beforeEach, expect, it, vi } from 'vitest';
import type { Controls } from '../src/input';
import type { Stage } from '../src/render/stage';

const node = 'node:fs';
const { readFileSync } = await import(/* @vite-ignore */ node) as { readFileSync(at: URL, how?: string): Uint8Array & string };
const at = (path: string) => new URL(`../${path}`, import.meta.url);
vi.mock('../src/emotes.css', () => ({}));

const asked: string[] = [];
let line = true;
class Picture {
  onload = () => {};
  onerror = () => {};
  set src(path: string) { asked.push(path); void Promise.resolve().then(() => (line ? this.onload() : this.onerror())); }
}
class Bit {
  dataset: Record<string, string> = {};
  innerHTML = '';
  hidden = false;
  offsetWidth = 90;
  vars: Record<string, string> = {};
  style = { setProperty: (name: string, v: string) => void (this.vars[name] = v), translate: '' };
  classList = { toggle() {} };
  append(): void {}
  prepend(): void {}
  before(): void {}
  addEventListener(): void {}
}
const made: Bit[] = [];
vi.stubGlobal('Image', Picture);
vi.stubGlobal('document', { createElement: () => { const b = new Bit(); made.push(b); return b; }, body: new Bit(), getElementById: () => new Bit(), querySelector: () => new Bit(), addEventListener() {} });
vi.stubGlobal('addEventListener', () => undefined);
vi.stubGlobal('innerWidth', 900);
vi.stubGlobal('innerHeight', 620);
const told: string[] = [];
let worker: { postMessage(m: { keep: string }): void } | null = null;
const changes: (() => void)[] = [];
vi.stubGlobal('navigator', { serviceWorker: { get controller() { return worker; }, addEventListener: (_: string, f: () => void) => void changes.push(f) } });
const { Emoting } = await import('../src/emotes');

let now: { session?: object; playing: boolean; look: number };
let wheel: InstanceType<typeof Emoting>;
let box: Bit;
/** The one on a phone, in the room, and on the last picture. */
let buttons: Bit[];
const settle = async () => { wheel.dress(); await new Promise((done) => setTimeout(done)); };
const match = (role: string, look: number, more = {}) => ({ me: 1, world: { killerLook: 'clown', players: [{ role: 'survivor', look: 5, status: 'up' }, { role, look, status: 'up', ...more }] } });
beforeEach(() => {
  made.length = 0;
  line = true;
  now = { playing: false, look: 3 };
  wheel = new Emoting({ held: () => false, touch: true, active: true } as unknown as Controls, new Bit() as unknown as HTMLElement, { covers: true } as unknown as Stage, () => now as never);
  [box] = made;
  buttons = made.slice(-3);
});

it.each([0, 1, 2, 3, 4, 5, 6, 7])('look %i appears on the wheel and results button, with a hand on the phone and in the room', async (look) => {
  now.look = look;
  await settle();
  const [phone, room, results] = buttons;
  expect(phone.innerHTML).toContain('<svg');
  expect(room.innerHTML).toContain('<svg');
  for (const it of [box, results]) expect([it.vars['--sheet'], it.vars['--of']]).toEqual([`url(/art/emotes-${look}.webp)`, '8']);
});
it('another look in the room changes the wheel at once, and fetches only that one', async () => {
  await settle();
  asked.length = 0;
  now.look = 6;
  await settle();
  expect(box.vars['--sheet']).toBe('url(/art/emotes-6.webp)');
  expect(asked.filter((f) => !f.includes('emotes-6'))).toEqual([]);
});
it('the page asks for it with every picture, also in the menu, while a match loads and during the show', () => {
  // Whatever the function is called that draws a picture: nothing leaves it before the wheel has been asked.
  const [before, after] = readFileSync(at('src/main.ts'), 'utf8').split('  emotes.dress();\n');
  expect(after).toBeTruthy();
  const inside = before.slice(before.lastIndexOf('\nfunction '));
  expect(inside).toMatch(/^\nfunction (draw|picture)\(now: number\): void \{/);
  expect(inside).not.toMatch(/return/);
});
it('while a new person is made ready, the wheel stays with the one who still stands there', async () => {
  const { standing } = await import('../src/sheets');
  expect(standing({ key: '3', shown: true })).toBe(3);
  expect(standing({ key: '4', shown: false, before: { key: '3' } })).toBe(3);
  expect(standing({ key: '4', shown: false })).toBe(4);
  expect(readFileSync(at('src/main.ts'), 'utf8')).toContain('look: stage.worn(lobby?.me ?? 0) ?? look }');
});
it('in a match you are who you play: a killer is himself, also in disguise', async () => {
  Object.assign(now, { playing: true, session: match('killer', 2, { guise: 5 }) });
  await settle();
  expect([box.vars['--sheet'], box.vars['--of']]).toEqual(['url(/art/emotes-clown.webp)', '9']);
  now.session = match('survivor', 2);
  await settle();
  expect(box.vars['--sheet']).toBe('url(/art/emotes-2.webp)');
});
it('opened before the pictures have come, it shows them as they load, not bare wood', () => {
  // Nothing drawn yet, so nothing asked for yet.
  (wheel as unknown as { show(x: number, y: number, done: () => void): void }).show(400, 300, () => {});
  expect(box.vars['--sheet']).toBe('url(/art/emotes-3.webp)');
});
it('a traitor has the same wheel as any survivor', async () => {
  now.session = match('traitor', 4);
  await settle();
  expect(box.vars['--sheet']).toBe('url(/art/emotes-4.webp)');
});
it('without a line the pictures that were there stay', async () => {
  await settle();
  line = false;
  Object.assign(now, { playing: true, session: { me: 0, world: { killerLook: 'hermit', players: [{ role: 'killer', look: 1, status: 'up' }] } } });
  await settle();
  expect(box.vars['--sheet']).toBe('url(/art/emotes-3.webp)');
});
it('the worker hears which one to keep, also one that comes later', async () => {
  await settle();
  worker = { postMessage: (m) => void told.push(m.keep) };
  changes.forEach((f) => f());
  expect(told.at(-1)).toBe('/art/emotes-3.webp');
  now.look = 7;
  await settle();
  expect(told.at(-1)).toBe('/art/emotes-7.webp');
  worker = null;
});

it.each([['0', 8], ['1', 8], ['2', 8], ['3', 8], ['4', 8], ['5', 8], ['6', 8], ['7', 8], ['fisherman', 9], ['clown', 9], ['hermit', 9]])('the sheet of %s has %i square pictures and is no heavier than the one of before', (who, many) => {
  const b = readFileSync(at(`public/art/emotes-${who}.webp`));
  expect(String.fromCharCode(...b.slice(12, 16))).toBe('VP8 ');
  const [wide, tall] = [(b[26] | (b[27] << 8)) & 0x3fff, (b[28] | (b[29] << 8)) & 0x3fff];
  expect([wide, tall]).toEqual([many * 176, 176]);
  expect(b.length).toBeLessThan(47_000);
});

it('offline there are the pictures of one person and of one killer, not of all', async () => {
  expect(/UNUSED = \/(.*)\/;/.exec(readFileSync(at('vite.config.ts'), 'utf8'))![1]).toContain('emotes-');
  const on: Record<string, (e: object) => void> = {};
  const shelf = new Set<string>(['http://x/art/face-1.webp']);
  const cache = { match: async (f: string) => shelf.has(`http://x${f}`) || undefined, add: async (f: string) => { if (!line) throw new Error('no line'); shelf.add(`http://x${f}`); }, keys: async () => [...shelf].map((url) => ({ url })), delete: async (url: string) => shelf.delete(url) };
  new Function('self', 'caches', readFileSync(at('public/sw.js'), 'utf8'))({ addEventListener: (name: string, f: (e: object) => void) => void (on[name] = f) }, { open: async () => cache });
  const tell = async (keep: unknown) => { let work: Promise<void> | undefined; on.message({ data: { keep }, waitUntil: (p: Promise<void>) => void (work = p) }); await work; };
  for (const who of ['3', 'clown', '5', 'hermit']) await tell(`/art/emotes-${who}.webp`);
  await tell('/art/../secret');
  await tell(undefined);
  expect([...shelf].sort()).toEqual(['http://x/art/emotes-5.webp', 'http://x/art/emotes-hermit.webp', 'http://x/art/face-1.webp']);
  line = false;
  await tell('/art/emotes-6.webp');
  expect(shelf.has('http://x/art/emotes-5.webp')).toBe(true);
});
