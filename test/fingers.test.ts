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
  setAttribute() {}
  toggleAttribute() {}
  querySelector() { return null; }
  appendChild(e: El) { this.kids.push(e); return e; }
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
  page.fire('pointermove', { clientX: 190, clientY: 190 });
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

it('walks on the rim, runs beyond it, and ignores a wobble around either limit', async () => {
  const { touch } = await start();
  canvas.fire('pointerdown', { clientX: 190, clientY: 280 });
  const push = (distance: number) => page.fire('pointermove', { clientX: 190, clientY: 280 - distance });
  push(20);
  expect(-touch.stick.y).toBeCloseTo(0.417, 2);
  for (const distance of [60, 70, 83]) {
    push(distance);
    expect(touch.stick).toEqual({ x: 0, y: -1, run: false });
  }
  canvas.fire('pointerdown', { pointerId: 2, clientX: 800, clientY: 230 });
  for (const distance of [84, 83, 68, 66]) {
    push(distance);
    expect(touch.stick.run).toBe(true);
  }
  page.fire('pointermove', { pointerId: 2, clientX: 740, clientY: 230, timeStamp: 32 });
  expect(hands.yaw).toBeGreaterThan(0.1);
  for (const distance of [65, 67, 60]) {
    push(distance);
    expect(touch.stick.run).toBe(false);
  }
  push(200);
  expect(touch.stick).toEqual({ x: 0, y: -1, run: true });
  page.fire('pointercancel');
  expect(touch.stick).toEqual({ x: 0, y: 0, run: false });
});

it('leaves room beside the screen edge without running on a press or a small slip', async () => {
  const { touch } = await start();
  canvas.fire('pointerdown', { clientX: 4, clientY: 388 });
  expect(touch.stick.run).toBe(false);
  page.fire('pointermove', { clientX: 8, clientY: 384 });
  expect(touch.stick.run).toBe(false);
  page.fire('pointermove', { clientX: 100, clientY: 290 });
  expect(touch.stick.run).toBe(false);
  page.fire('pointermove', { clientX: 10, clientY: 294 });
  expect(touch.stick.run).toBe(true);
  page.fire('pointerup');
  canvas.fire('pointerdown', { clientX: 100, clientY: 290 });
  expect(touch.stick).toEqual({ x: 0, y: 0, run: false });
});

it('keeps asking like held Shift while the simulation recovers breath', async () => {
  const { started } = await import('./play');
  const { world } = started();
  const { touch } = await start();
  for (const role of ['survivor', 'killer']) {
    const me = world.players.findIndex((p) => p.role === role);
    canvas.fire('pointerdown', { clientX: 190, clientY: 280 });
    page.fire('pointermove', { clientX: 190, clientY: 190 });
    for (const [stamina, tired] of [[60, false], [0, true], [33, true], [34, false]] as const) {
      Object.assign(world.players[me], { stamina, tired, status: 'up' });
      touch.update(world, me);
      expect(touch.stick.run).toBe(true);
    }
    page.fire('pointerup');
  }
});

it('pushes straight ahead from the lower left of the ring without first walking backwards', async () => {
  const { touch } = await start();
  canvas.fire('pointerdown', { clientX: 60, clientY: 319 });
  const push = (distance: number) => page.fire('pointermove', { clientX: 60, clientY: 319 - distance });
  push(5);
  expect(Math.hypot(touch.stick.x, touch.stick.y)).toBe(0);
  push(26);
  expect(touch.stick.x).toBe(0);
  expect(touch.stick.y).toBeCloseTo(-0.60, 2);
  push(84);
  expect(touch.stick).toEqual({ x: 0, y: -1, run: true });
});

it('leaves room to run towards a close edge without speeding up a small slip', async () => {
  const { touch } = await start();
  canvas.fire('pointerdown', { clientX: 45, clientY: 280 });
  page.fire('pointermove', { clientX: 39, clientY: 280 });
  expect(Math.abs(touch.stick.x)).toBe(0);
  page.fire('pointermove', { clientX: 4, clientY: 280 });
  expect(touch.stick).toEqual({ x: -1, y: 0, run: true });
});

it('keeps the part of a fast aiming swipe beyond the first nine pixels', async () => {
  await start();
  const jump = box.kids[0].kids.find((b) => b.className === 'jump')!;
  const tilt = vi.fn();
  hands.tilt = tilt;
  jump.fire('pointerdown', { clientX: 700, clientY: 320 });
  page.fire('pointermove', { clientX: 697, clientY: 316, timeStamp: 5 });
  expect(hands.yaw).toBe(0);
  expect(tilt).not.toHaveBeenCalled();
  page.fire('pointermove', { clientX: 670, clientY: 280, timeStamp: 25 });
  expect(hands.yaw).toBeCloseTo(41 * 0.6 * 0.007);
  expect(tilt.mock.calls[0][0]).toBeCloseTo(-41 * 0.8 * 0.007 * 0.8);
});

it('does not pause if a look around ends back on the button', async () => {
  const { stop } = await start();
  under = stop;
  stop.fire('pointerdown', { clientX: 700, clientY: 30 });
  page.fire('pointermove', { clientX: 640, clientY: 30, timeStamp: 40 });
  page.fire('pointermove', { clientX: 700, clientY: 30, timeStamp: 100 });
  stop.fire('pointerup', { clientX: 700, clientY: 30 });
  expect(paused).toBe(0);
});
