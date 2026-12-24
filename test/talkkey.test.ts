/** Held to talk: whatever swallows the news that the key came up, the microphone must not stay open. */
import { beforeEach, expect, it, vi } from 'vitest';

// It asks for the graphics card, which has nothing to do with this.
vi.mock('../src/render/quality', () => ({ PLAIN: false }));

type Handler = (e: object) => void;
/** Just enough of a page: things that hear, and a badge to hold on a phone. */
const part = () => {
  const p: Record<string, unknown> = { dataset: {}, style: {}, hidden: false, classList: { toggle() {}, contains: () => false } };
  for (const f of ['append', 'before', 'after', 'addEventListener', 'setAttribute', 'setPointerCapture']) p[f] = () => undefined;
  return p;
};
let on: Record<string, Handler[]>;
let badge: Record<string, Handler>;
let page: { hidden: boolean };
let mic: { enabled: boolean; readyState: string };
let voice: { on: boolean; room?: object; problem: string; mic: object };
const listen = (name: string, run: Handler) => void (on[name] ??= []).push(run);
const fire = (name: string, e: object = {}) => on[name]?.forEach((run) => run({ target: null, ...e }));
const key = (name: string, code: string, more = {}) => fire(name, { code, key: code.startsWith('Meta') ? 'Meta' : code, ...more });
/** The end of a word is let through, so it closes a moment late. */
const open = () => { vi.advanceTimersByTime(300); return mic.enabled; };

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();
  on = {};
  const made: Record<string, unknown>[] = [];
  const doc = { hidden: false, body: part(), getElementById: part, addEventListener: listen, createElement: () => { made.push(part()); return made.at(-1); } };
  page = doc;
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('addEventListener', listen);
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() {} });
  vi.stubGlobal('navigator', {});
  const { choose } = await import('../src/settings');
  choose('push', true);
  const { Voice } = await import('../src/voice');
  vi.spyOn(Voice.prototype as unknown as { show(): void }, 'show').mockReturnValue(undefined);
  vi.spyOn(Voice.prototype as unknown as { send(): void }, 'send').mockReturnValue(undefined);
  vi.spyOn(Voice.prototype as unknown as { wake(): void }, 'wake').mockReturnValue(undefined);
  vi.spyOn(Voice.prototype as unknown as { step(): void }, 'step').mockReturnValue(undefined);
  mic = { enabled: false, readyState: 'live' };
  voice = Object.assign(new Voice({ around: () => ({}) } as unknown as ConstructorParameters<typeof Voice>[0]), { on: true, room: {}, mic }) as unknown as typeof voice;
  badge = made.find((b) => b.id === 'mic') as typeof badge;
  key('keydown', 'KeyT');
  expect(mic.enabled).toBe(true);
});

it('is open for as long as the key is held, and closes when it comes up', () => {
  key('keydown', 'KeyT', { repeat: true });
  key('keydown', 'KeyW');
  key('keyup', 'KeyW');
  // The pause: Escape comes and goes, the talk key is still down.
  key('keydown', 'Escape');
  fire('pointerlockchange');
  expect(open()).toBe(true);
  key('keyup', 'KeyT');
  expect(open()).toBe(false);
});

it('closes when the key comes up over a text field, or with Control or Alt down', () => {
  for (const more of [{ target: { closest: () => ({}) } }, { ctrlKey: true }, { altKey: true }]) {
    key('keydown', 'KeyT');
    expect(open()).toBe(true);
    key('keyup', 'KeyT', more);
    expect(open()).toBe(false);
  }
});

it('closes with Command, which swallows the release on a Mac, and a new press opens it again', () => {
  key('keydown', 'MetaLeft', { metaKey: true });
  expect(open()).toBe(false);
  key('keydown', 'KeyT', { repeat: true, metaKey: true });
  key('keyup', 'MetaLeft');
  expect(open()).toBe(false);
  key('keydown', 'KeyT');
  expect(open()).toBe(true);
});

it('closes when the window loses the keyboard, as with Alt and Tab', () => {
  key('keydown', 'AltLeft', { altKey: true });
  fire('blur');
  expect(open()).toBe(false);
});

it('closes when the page is hidden', () => {
  page.hidden = true;
  fire('visibilitychange');
  expect(open()).toBe(false);
});

it.each([
  ['the room was gone', { room: undefined }, { room: {} }],
  ['the headphones were out', { problem: 'none' }, { problem: '' }],
  ['voice was off', { on: false }, { on: true }],
])('hears the key come up while %s', (_, gone, back) => {
  Object.assign(voice, gone);
  key('keyup', 'KeyT');
  Object.assign(voice, back);
  expect(open()).toBe(false);
});

it('closes when the picture held on a phone goes away under the finger', () => {
  key('keyup', 'KeyT');
  expect(open()).toBe(false);
  badge.onpointerdown({ pointerId: 1 });
  expect(open()).toBe(true);
  badge.onlostpointercapture?.({});
  expect(open()).toBe(false);
});
