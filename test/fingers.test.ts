/** Fingers on a phone, on a pretend page: what slides, what cuts in, and what keeps the screen on. */
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('../src/hud-icons', () => ({ icon: () => '' }));
vi.mock('../src/ui', () => ({ icon: () => '', SIGN_NAMES: [] }));

type Run = (e: Record<string, unknown>) => void;
class El {
  on: Record<string, Run[]> = {};
  kids: El[] = [];
  className = '';
  hidden = false;
  disabled = false;
  dataset: Record<string, string> = {};
  style = { setProperty() {} };
  onclick?: () => void;
  classList = { add() {}, remove() {}, toggle() {} };
  firstElementChild?: El;
  set innerHTML(_: string) { this.firstElementChild = new El(); }
  append(...e: El[]) { this.kids.push(...e); }
  removeAttribute() {}
  contains(e: unknown) { return e === this; }
  addEventListener(name: string, run: Run) { (this.on[name] ??= []).push(run); }
  fire(name: string, e: Record<string, unknown> = {}) { this.on[name]?.forEach((run) => run({ pointerId: 1, pointerType: 'touch', clientX: 0, clientY: 0, timeStamp: 0, ...e })); }
}
let page: El, doc: El & Record<string, unknown>, box: El, canvas: El, under: unknown, locks: number, paused: number;
let hands: Record<string, unknown> & { yaw: number };

beforeEach(() => {
  page = new El(); canvas = new El(); locks = paused = 0;
  const hud = new El();
  doc = Object.assign(new El(), { hidden: false, activeElement: null, documentElement: {}, createElement: () => new El(), getElementById: () => hud, elementFromPoint: () => under }) as never;
  vi.stubGlobal('document', doc);
  vi.stubGlobal('addEventListener', (n: string, run: Run) => page.addEventListener(n, run));
  vi.stubGlobal('scrollTo', () => undefined);
  vi.stubGlobal('innerWidth', 873);
  vi.stubGlobal('innerHeight', 390);
  vi.stubGlobal('navigator', { userAgent: 'Android', wakeLock: { request: async () => (locks++, { release: async () => void locks-- }) } });
  hands = { active: true, yaw: 0, sense: 1, tilt() {}, press() {}, lift() {}, unlock() { paused++; } };
  box = hud;
});
const settle = () => new Promise((done) => setTimeout(done));
it('asks again for a screen that stays on with the next touch, when Safari refused it without one', async () => {
  const { Touch } = await import('../src/touch');
  let touched = false;
  vi.stubGlobal('navigator', { userAgent: 'iPhone', wakeLock: { request: async () => {
    if (!touched) throw new DOMException('no', 'NotAllowedError');
    return locks++, { release: async () => void locks-- };
  } } });
  const touch = new Touch(canvas as never, hands as never);
  touch.among(true);
  await settle();
  expect(locks).toBe(0);
  touched = true;
  // One touch ends with both. Only one lock is kept.
  page.fire('pointerup');
  page.fire('touchend');
  await settle();
  expect(locks).toBe(1);
  touch.among(false);
  await settle();
  expect(locks).toBe(0);
  page.fire('pointerup');
  await settle();
  expect(locks).toBe(0);
});
async function start() {
  const { Touch } = await import('../src/touch');
  const touch = new Touch(canvas as never, hands as never);
  touch.start();
  await settle();
  return { touch, stop: box.kids[0].kids.find((b) => b.className === 'stop')! };
}

it('runs on when the bar at the side goes, and lets go when the phone is turned', async () => {
  const { touch } = await start();
  canvas.fire('pointerdown', { clientX: 190, clientY: 280 });
  page.fire('pointermove', { clientX: 190, clientY: 210 });
  expect(touch.stick.run).toBe(true);
  Object.assign(globalThis, { innerWidth: 915, innerHeight: 412 });
  page.fire('resize');
  expect(touch.stick.run).toBe(true);
  Object.assign(globalThis, { innerWidth: 412, innerHeight: 915 });
  page.fire('resize');
  expect(touch.stick).toEqual({ x: 0, y: 0, run: false });
});

it('looks around with a thumb that slides off the pause button, and pauses for a press', async () => {
  const { stop } = await start();
  under = canvas;
  stop.fire('pointerdown', { clientX: 700, clientY: 30 });
  for (const x of [680, 640, 600]) page.fire('pointermove', { clientX: x, clientY: 40, timeStamp: 700 - x });
  stop.fire('pointerup', { clientX: 600, clientY: 40 });
  page.fire('pointerup', { clientX: 600, clientY: 40 });
  expect(paused).toBe(0);
  expect(hands.yaw).toBeGreaterThan(0.2);
  under = stop;
  stop.fire('pointerdown');
  stop.fire('pointerup');
  expect(paused).toBe(1);
});

it('keeps the screen on in a room, also after the match and after another app', async () => {
  const { touch } = await start();
  touch.among(true);
  await settle();
  touch.stop();
  await settle();
  expect(locks).toBe(1);
  // The phone takes the lock back while the page is hidden.
  locks = 0;
  Object.assign(doc, { hidden: true });
  doc.fire('visibilitychange');
  Object.assign(doc, { hidden: false });
  doc.fire('visibilitychange');
  await settle();
  expect([locks, paused]).toEqual([1, 0]);
  touch.among(false);
  await settle();
  expect(locks).toBe(0);
});

it('takes a second finger for a press, which gets no click, and never counts one twice', async () => {
  const { onPress } = await import('../src/still');
  const b = new El();
  let n = 0, stopped = 0;
  onPress(b as never, () => n++);
  b.fire('touchstart', { cancelable: true, preventDefault: () => stopped++ });
  under = b;
  b.fire('pointerup');
  // Without a touchstart left to the browser no click follows.
  expect([n, stopped]).toEqual([1, 1]);
  under = canvas;
  b.fire('pointerup');
  b.fire('pointerup', { pointerType: 'mouse' });
  expect(n).toBe(1);
  b.onclick!();
  expect(n).toBe(2);
});
