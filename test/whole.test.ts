/** The whole screen on phones: which browser can do what, when the sign hangs, and what an iPhone's app brings along. */
import { describe, expect, it } from 'vitest';
import { pack, unpack } from '../src/carry';
import { codeIn } from '../src/phone';
import { offers, versionOf, wayOf, type Moment } from '../src/whole';

const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const SAFARI = `${IOS} Version/26.1 Mobile/15E148 Safari/604.1`;
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15';

describe('the way to the whole screen', () => {
  const way = (ua: string, more = {}) => wayOf({ ua, touch: true, app: false, can: false, ...more });
  it.each([
    ['Safari on an iPhone', SAFARI, {}, 'safari'],
    ['Chrome on an iPhone', `${IOS} CriOS/143.0.0.0 Mobile/15E148 Safari/604.1`, {}, 'chrome'],
    ['Firefox on an iPhone', `${IOS} FxiOS/146.0 Mobile/15E148 Safari/605.1.15`, {}, 'none'],
    ['Edge on an iPhone', `${IOS} Version/18.0 EdgiOS/143.0 Mobile/15E148 Safari/604.1`, {}, 'none'],
    ['Instagram on an iPhone', `${IOS} Mobile/15E148 Instagram 400.0.0.0 (iPhone16,1)`, {}, 'none'],
    ['X on an iPhone', `${IOS} Mobile/15E148 Twitter for iPhone/12.46`, {}, 'none'],
    ['X on Android', `${ANDROID.replace('K)', 'K; wv)').replace('Chrome', 'Version/4.0 Chrome')} TwitterAndroid/12.46.1`, { can: true }, 'none'],
    ['any other app on an iPhone', `${IOS} Mobile/15E148`, {}, 'none'],
    ['Chrome on Android', ANDROID, { can: true }, 'full'],
    ['Slack on Android', ANDROID.replace('K)', 'K; wv)').replace('Chrome', 'Version/4.0 Chrome'), { can: true }, 'none'],
    // In its own full screen it would take quick touches for typing, and stop the page.
    ['an iPad', IPAD, { can: true }, 'safari'],
    ['Chrome on an iPad', IPAD.replace('Version/26.1', 'CriOS/143.0.0.0'), { can: true }, 'chrome'],
    ['Edge on an iPad', IPAD.replace('Version/26.1', 'Version/18.0 EdgiOS/143.0'), { can: true }, 'none'],
    ['a computer', IPAD, { can: true, touch: false }, 'none'],
    ['the app itself', SAFARI, { app: true }, 'none'],
  ])('%s', (_, ua, more, want) => expect(way(ua, more)).toBe(want));
  it('knows the number of Safari, not the one the system pretends to have', () => expect(versionOf(SAFARI)).toBe(26));
});

describe('the sign in the menu', () => {
  const DAY = 86400e3;
  const at = (more: Partial<Moment>) => offers({ way: 'safari', installs: false, tablet: false, invited: false, played: false, shut: 0, last: 0, now: 100 * DAY, ...more });
  it('hangs on the first visit on an iPhone', () => expect(at({})).toBe(true));
  it('waits on an iPad until a match has been played', () => {
    expect(at({ tablet: true })).toBe(false);
    expect(at({ tablet: true, played: true })).toBe(true);
  });
  it('never stands in the way of joining a friend, and comes after that match', () => {
    expect(at({ invited: true })).toBe(false);
    expect(at({ invited: true, played: true })).toBe(true);
  });
  it('waits on Android for the first match, and for the browser to be able to', () => {
    expect(at({ way: 'full', installs: true })).toBe(false);
    expect(at({ way: 'full', played: true })).toBe(false);
    expect(at({ way: 'full', installs: true, played: true })).toBe(true);
  });
  it('comes once more after some days, then never', () => {
    expect(at({ shut: 1, last: 97 * DAY, played: true })).toBe(false);
    expect(at({ shut: 1, last: 94 * DAY })).toBe(true);
    expect(at({ shut: 2, last: 0, played: true })).toBe(false);
  });
  it('is not for browsers that cannot', () => expect(at({ way: 'none', installs: true, played: true })).toBe(false));
});

describe('what the app on the home screen brings along', () => {
  const store = (from: Record<string, string> = {}) => {
    const kept = new Map(Object.entries(from));
    return { kept, getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
  };
  it('has the name, the looks and the settings', () => {
    const [old, app] = [store({ name: 'Ζωή; =%', look: '5', settings: '{"music":0.2}', voice: 'on', told: '[]' }), store()];
    expect(unpack(`a=1; carried=${pack(old)}; b=2`, app)).toBe(true);
    expect(Object.fromEntries(app.kept)).toEqual({ name: 'Ζωή; =%', look: '5', settings: '{"music":0.2}', voice: 'on' });
  });
  it('fits into a cookie, the name first', () => {
    const note = pack(store({ name: 'Maria', look: '2', signs: 'x'.repeat(9000) }));
    expect(note.length).toBeLessThan(4000);
    const app = store();
    unpack(`carried=${note}`, app);
    expect(app.kept.get('name')).toBe('Maria');
  });
  it('keeps who somebody already is there, and lives with a broken note', () => {
    const app = store({ name: 'Old' });
    unpack(`carried=${pack(store({ name: 'New' }))}`, app);
    expect(app.kept.get('name')).toBe('Old');
    expect(() => unpack('carried=%7Bnope', store())).not.toThrow();
    expect(unpack('other=1', store())).toBe(false);
  });
});

it('finds the code in whatever was pasted', () => {
  expect(codeIn('https://hungry-totem.aflekkas.com/#abcde')).toBe('ABCDE');
  expect(codeIn('Come! https://hungry-totem.aflekkas.com/#QWERT now')).toBe('QWERT');
  expect(codeIn(' abc de ')).toBe('ABCDE');
});
