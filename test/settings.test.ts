/** What people choose: remembered, checked, and never able to break the game. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

let store: Map<string, string>;
const load = async () => { vi.resetModules(); return import('../src/settings'); };
beforeEach(() => {
  vi.useFakeTimers();
  store = new Map();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
});

describe('what is stored', () => {
  it.each(['', 'null', '[]', '7', '{"look":"fast","fov":null,"keys":[1],"music":{},"first":0}', '{"look":', '{"keys":{"KeyW":"F5","KeyE":"ControlLeft"}}'])('falls back to how the game comes: %s', async (text) => {
    store.set('settings', text);
    const { settings } = await load();
    expect(settings).toMatchObject({ look: 1, fov: 72, music: 1, first: false, keys: {} });
  });
  it('keeps numbers within their range, and the good ones beside a broken one', async () => {
    store.set('settings', '{"look":99,"fov":1e999,"music":-4,"light":8,"sounds":0.3,"push":"yes"}');
    const { settings } = await load();
    expect(settings).toMatchObject({ look: 3, fov: 72, music: 0, light: 1, sounds: 0.3, push: false });
  });
  it('takes over what was chosen before there was a board', async () => {
    for (const [k, v] of [['sense', '1.6'], ['view', 'third'], ['mute', '1']]) store.set(k, v);
    const { settings, silent } = await load();
    expect(settings).toMatchObject({ look: 1.6, finger: 1.6, first: false });
    expect(silent()).toBe(true);
  });
  it('starts everybody from behind once, and keeps what they choose after that', async () => {
    store.set('settings', '{"first":true,"fov":80}');
    const one = await load();
    expect(one.settings).toMatchObject({ first: false, fov: 80 });
    one.choose('first', true);
    vi.runAllTimers();
    const two = await load();
    expect(two.settings.first).toBe(true);
    two.choose('first', false);
    vi.runAllTimers();
    expect((await load()).settings.first).toBe(false);
  });
  it('comes back after the page is loaded again', async () => {
    const one = await load();
    one.choose('fov', 80);
    one.moveKey('KeyE', 'KeyR');
    vi.runAllTimers();
    const two = await load();
    expect(two.settings.fov).toBe(80);
    expect(two.keyOf('KeyE')).toBe('KeyR');
  });
  it('works where nothing can be stored', async () => {
    const no = () => { throw new Error('denied'); };
    vi.stubGlobal('localStorage', { getItem: no, setItem: no });
    const { choose, settings } = await load();
    choose('music', 0.5);
    vi.runAllTimers();
    expect(settings.music).toBe(0.5);
  });
});

describe('keys', () => {
  it('swaps two keys, so nothing is ever without one', async () => {
    const { DEEDS, keyOf, meant, moveKey } = await load();
    moveKey('KeyE', 'KeyF');
    expect([meant({ code: 'KeyF' }), meant({ code: 'KeyE' })]).toEqual(['KeyE', 'KeyF']);
    moveKey('KeyF', 'Mouse3' as string);
    expect([meant({ button: 3 }), meant({ code: 'KeyE' }), meant({ code: 'KeyF' })]).toEqual(['KeyF', '', 'KeyE']);
    // Any number of moves later every deed still has one key of its own.
    const codes = ['KeyW', 'KeyR', 'Space', 'Click', 'Grab', 'KeyT', 'ArrowUp', 'Digit1', 'Tab'];
    for (let i = 0; i < 300; i++) moveKey(DEEDS[(i * 7) % DEEDS.length], codes[(i * 5) % codes.length]);
    expect(new Set(DEEDS.map(keyOf)).size).toBe(DEEDS.length);
    for (const d of DEEDS) expect(meant(keyOf(d) === 'Click' ? { button: 0 } : keyOf(d) === 'Grab' ? { button: 2 } : keyOf(d).startsWith('Mouse') ? { button: 3 } : { code: keyOf(d) })).toBe(d);
  });
  it('leaves the second keys alone until they are used for something else', async () => {
    const { meant, moveKey } = await load();
    expect(meant({ code: 'ArrowUp' })).toBe('ArrowUp');
    moveKey('KeyL', 'ArrowUp');
    expect(meant({ code: 'ArrowUp' })).toBe('KeyL');
  });
  it('has everything back after a reset', async () => {
    const { choose, keyOf, meant, moveKey, reset, settings } = await load();
    choose('look', 2);
    moveKey('KeyW', 'KeyZ');
    reset();
    expect([settings.look, keyOf('KeyW'), meant({ code: 'KeyW' })]).toEqual([1, 'KeyW', 'KeyW']);
    choose('look', 2);
    moveKey('KeyW', 'KeyZ');
    reset('rest');
    expect([settings.look, keyOf('KeyW')]).toEqual([1, 'KeyZ']);
    choose('look', 2);
    reset('keys');
    expect([settings.look, keyOf('KeyW')]).toEqual([2, 'KeyW']);
  });
});

it('gives the sound back as loud as it was', async () => {
  const { choose, hush, settings } = await load();
  choose('music', 0.4);
  hush(true);
  expect([settings.sounds, settings.music]).toEqual([0, 0]);
  hush(false);
  expect([settings.sounds, settings.music]).toEqual([1, 0.4]);
});
