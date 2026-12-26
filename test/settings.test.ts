/** What people choose: remembered, checked, and never able to break the game. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
  it('has voice and name in clips, unless somebody said no', async () => {
    for (const [text, on] of [['{}', true], ['{"clips":true}', true], ['{"clips":false}', false]] as const) {
      store.set('settings', text);
      expect((await load()).settings.clips).toBe(on);
    }
    const { choose } = await load();
    choose('clips', true); choose('clips', false);
    await vi.advanceTimersByTimeAsync(1000);
    expect((await load()).settings.clips).toBe(false);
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
    // Only a second key may have to give way.
    const has = DEEDS.filter((d) => keyOf(d) || !['KeyQ', 'KeyR'].includes(d));
    expect(new Set(has.map(keyOf)).size).toBe(has.length);
    for (const d of has) expect(meant(keyOf(d) === 'Click' ? { button: 0 } : keyOf(d) === 'Grab' ? { button: 2 } : keyOf(d).startsWith('Mouse') ? { button: 3 } : { code: keyOf(d) })).toBe(d);
  });
  it('leaves the second keys alone until they are used for something else', async () => {
    const { meant, moveKey } = await load();
    expect(meant({ code: 'ArrowUp' })).toBe('ArrowUp');
    moveKey('KeyL', 'ArrowUp');
    expect(meant({ code: 'ArrowUp' })).toBe('KeyL');
  });
  it('grabs with a key and with the right button, hits with a key and with the left one, and moves each by itself', async () => {
    const { capsOf, meant, moveKey } = await load();
    const both = () => [capsOf('Grab', String).join(' '), capsOf('Click', String).join(' ')];
    expect(both()).toEqual(['Q mouse-right', 'R mouse-left']);
    moveKey('Grab', 'KeyC');
    expect(both()[0]).toBe('C Q');
    expect([meant({ button: 2 }), meant({ code: 'KeyC' }), meant({ code: 'KeyQ' })]).toEqual(['', 'Grab', 'KeyQ']);
    moveKey('KeyQ', 'KeyX');
    expect([meant({ code: 'KeyQ' }), meant({ code: 'KeyX' })]).toEqual(['', 'KeyQ']);
  });
  it('shows only what works: a second key makes way for what somebody puts on it, and comes back once it is free', async () => {
    const { DEEDS, capOf, capsOf, keyOf, meant, moveKey } = await load();
    moveKey('KeyE', 'KeyQ');
    expect([keyOf('KeyE'), keyOf('KeyQ'), capOf('KeyQ', String), meant({ code: 'KeyQ' }), meant({ code: 'KeyE' })]).toEqual(['KeyQ', '', '', 'KeyE', '']);
    expect(capsOf('Grab', String)).toEqual(['mouse-right']);
    // From nothing onto a key in use: whoever had that one is not left without.
    moveKey('KeyQ', 'KeyW');
    expect(keyOf('KeyQ')).toBe('KeyW');
    expect(DEEDS.every((d) => keyOf(d))).toBe(true);
    expect(new Set(DEEDS.map(keyOf)).size).toBe(DEEDS.length);
    moveKey('KeyW', 'KeyW');
    moveKey('KeyE', 'KeyE');
    moveKey('KeyQ', 'KeyQ');
    expect(capsOf('Grab', String)).toEqual(['Q', 'mouse-right']);
  });
  it('keeps the keys somebody chose before there were second ones', async () => {
    store.set('settings', '{"since":3,"keys":{"KeyE":"KeyQ","Grab":"KeyR","KeyW":"ArrowUp"}}');
    const { capsOf, keyOf, settings } = await load();
    expect(settings.keys).toEqual({ KeyE: 'KeyQ', Grab: 'KeyR', KeyW: 'ArrowUp' });
    expect([keyOf('KeyE'), capsOf('Grab', String), capsOf('Click', String)]).toEqual(['KeyQ', ['R'], ['mouse-left']]);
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

describe('what a sign calls a key', () => {
  const WALK = ['KeyW', 'KeyA', 'KeyS', 'KeyD'] as const;
  const signs = async (s: Awaited<ReturnType<typeof load>>, deeds: readonly (typeof s.DEEDS)[number][] = WALK) => { await vi.runAllTimersAsync(); return deeds.map((d) => s.capOf(d, String)).join(''); };
  const layout = (keys: Record<string, string>) => vi.stubGlobal('navigator', { keyboard: { getLayoutMap: async () => new Map(Object.entries(keys)) } });
  /** Firefox and Safari: only the keys themselves tell. */
  const silentBrowser = () => {
    const heard: ((e: object) => void)[] = [];
    vi.stubGlobal('navigator', {});
    vi.stubGlobal('addEventListener', (name: string, run: (e: object) => void) => name === 'keydown' && heard.push(run));
    return (code: string, key: string, more = {}) => heard.forEach((run) => run({ code, key, ...more }));
  };
  afterEach(() => void vi.unstubAllGlobals());

  it('is the letter printed on it, where the browser tells', async () => {
    layout({ KeyQ: 'a', KeyW: 'z', KeyA: 'q', KeyS: 's', KeyD: 'd' });
    expect(await signs(await load())).toBe('ZQSD');
  });
  it('is the English letter on a Greek keyboard, which has both, and never one letter for two keys', async () => {
    layout({ KeyQ: ';', KeyW: 'ς', KeyA: 'α', KeyS: 'σ', KeyD: 'δ' });
    expect(await signs(await load())).toBe('WASD');
  });
  it('is one letter for a German ß', async () => {
    layout({ KeyA: 'a', Minus: 'ß' });
    const s = await load();
    s.moveKey('KeyG', 'Minus');
    expect(await signs(s, ['KeyG'])).toBe('ß');
  });
  it('is learnt from the keys that are pressed, where the browser does not tell', async () => {
    const press = silentBrowser();
    const s = await load();
    const seen: string[] = [];
    s.follow(() => seen.push(s.capOf('KeyW', String)));
    press('KeyZ', 'W', { shiftKey: true });
    expect(await signs(s)).toBe('ZASD');
    press('KeyQ', 'a');
    expect(await signs(s)).toBe('ZQSD');
    // Whoever draws signs hears of it.
    expect(seen.at(-1)).toBe('Z');
    // Back to an English keyboard.
    for (const k of 'WASDQZ') press(`Key${k}`, k.toLowerCase());
    expect(await signs(s)).toBe('WASD');
  });
  it('is not changed by Greek letters, shortcuts, dead keys or a key without a name', async () => {
    const press = silentBrowser();
    const s = await load();
    press('KeyW', 'ς');
    press('KeyS', 'Σ');
    press('KeyA', 'x', { altKey: true });
    press('KeyD', 'Dead');
    press('', 'q');
    press('Digit1', 'a');
    press('KeyW', undefined as unknown as string);
    expect(await signs(s)).toBe('WASD');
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
