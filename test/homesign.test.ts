/** The sign and the guide for the home screen stay until somebody puts them away. In the owner's words: "popped away after clicking on it". */
import { beforeEach, expect, it, vi } from 'vitest';

const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
type Part = Record<string, any>;
let made: Record<string, Part>;
let on: Record<string, ((e: object) => void)[]>;
let [local, tab]: Map<string, string>[] = [];
const part = (id = ''): Part => {
  const buttons = [{}, {}] as Part[];
  return { id, hidden: false, style: {}, append() {}, after() {}, setAttribute() {}, querySelector: () => buttons[0], querySelectorAll: () => buttons, buttons };
};
const store = (kept: Map<string, string>) => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });

beforeEach(() => {
  [local, tab] = [new Map(), new Map()];
  vi.useFakeTimers({ now: 1e12 });
});
/** A page as it loads: what the browser remembers stays from one to the next. */
async function page(ua = SAFARI, standalone = false) {
  vi.resetModules();
  [made, on] = [{}, {}];
  const listen = (type: string, run: (e: object) => void) => void (on[type] ??= []).push(run);
  const link = { getContext: () => undefined, decode: async () => undefined };
  vi.stubGlobal('Image', class { decode = async () => undefined; });
  vi.stubGlobal('screen', { width: 440, height: 956 });
  vi.stubGlobal('devicePixelRatio', 3);
  vi.stubGlobal('location', { protocol: 'https:' });
  vi.stubGlobal('localStorage', store(local));
  vi.stubGlobal('sessionStorage', store(tab));
  vi.stubGlobal('navigator', { userAgent: ua, standalone });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('addEventListener', listen);
  vi.stubGlobal('document', {
    cookie: '', fullscreenEnabled: false, fullscreenElement: null, addEventListener: listen, getElementById: () => part(), head: part(),
    body: { append: (p: Part) => void (made[p.id] = p) },
    createElement: (tag: string) => {
      const p = tag === 'canvas' ? { ...part(), ...link } : part();
      // Whatever is given a name can be found by it.
      return new Proxy(p, { set: (t, k, v) => { t[k as string] = v; if (k === 'id') made[v] = p; return true; } });
    },
  });
  const { Whole } = await import('../src/whole');
  const whole = new Whole(true);
  return { whole, sign: made.offer, take: () => made.offer.buttons[0].onclick(), shut: () => made.offer.buttons[1].onclick() };
}
const guide = () => !!made.guide && !made.guide.hidden;
const DAY = 86400e3;

it('the sign stays when it is tapped, also on the next visit', async () => {
  const { sign, take, whole } = await page();
  expect(sign.hidden).toBe(false);
  take();
  expect([sign.hidden, guide()]).toEqual([false, true]);
  whole.back();
  whole.menu(false);
  expect([sign.hidden, guide()]).toEqual([false, false]);
  expect((await page()).sign.hidden).toBe(false);
});
it('its X puts it away for some days, and the second one for good', async () => {
  const first = await page();
  first.shut();
  expect(first.sign.hidden).toBe(true);
  vi.setSystemTime(1e12 + 6 * DAY);
  const second = await page();
  expect(second.sign.hidden).toBe(false);
  second.shut();
  vi.setSystemTime(1e12 + 60 * DAY);
  expect((await page()).sign.hidden).toBe(true);
});
it('only its button closes the guide, not a tap beside it', async () => {
  const { take } = await page();
  take();
  made.guide.onclick?.({ target: made.guide });
  expect(guide()).toBe(true);
  // Turning the phone, the share sheet, another app and back.
  for (const type of ['resize', 'orientationchange', 'visibilitychange', 'pagehide', 'pageshow', 'blur', 'focus']) on[type]?.forEach((run) => run({ persisted: false }));
  expect(guide()).toBe(true);
  made.guide.buttons[0].onclick();
  expect(guide()).toBe(false);
});
it('the guide is there again when Safari has loaded the page anew meanwhile, unless it was closed or that is long ago', async () => {
  (await page()).take();
  await page();
  expect(guide()).toBe(true);
  made.guide.buttons[0].onclick();
  await page();
  expect(guide()).toBe(false);
  (await page()).take();
  vi.setSystemTime(1e12 + 11 * 60e3);
  await page();
  expect(guide()).toBe(false);
});
it('on Android a no to the browser counts as an X', async () => {
  local.set('ended', '1');
  const { sign, take } = await page(ANDROID);
  on.beforeinstallprompt?.forEach((run) => run({ preventDefault() {}, prompt: async () => undefined, userChoice: Promise.resolve({ outcome: 'dismissed' }) }));
  take();
  await vi.advanceTimersByTimeAsync(0);
  expect(sign.hidden).toBe(true);
});
it('only the app has the strip that iOS takes the colour of its bar from', async () => {
  await page();
  expect(made.rim).toBeUndefined();
  await page(SAFARI, true);
  expect(made.rim).toBeDefined();
});
