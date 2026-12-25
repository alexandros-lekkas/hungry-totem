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
  const run = box.kids[0].kids.find((b) => b.className === 'sprint')!;
  const down = () => run.fire('pointerdown', { pointerId: 2, clientX: 800, clientY: 230 });
  const off = () => page.fire('pointerup', { pointerId: 2 });
  return { touch, run, down, off, tap: () => { down(); off(); }, stop: box.kids[0].kids.find((b) => b.className === 'stop')! };
}

it('runs on when the bar at the side goes, and lets go when the phone is turned', async () => {
  const { touch, tap } = await start();
  canvas.fire('pointerdown', { clientX: 190, clientY: 280 });
  page.fire('pointermove', { clientX: 190, clientY: 210 });
  tap();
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

/** The left thumb pushes the stick as far as it goes. */
const pushes = () => {
  canvas.fire('pointerdown', { clientX: 190, clientY: 280 });
  page.fire('pointermove', { clientX: 190, clientY: 210 });
};

it('only walks with the stick, runs while the button is held, and looks around with the same thumb', async () => {
  let now = 0;
  vi.stubGlobal('performance', { now: () => now });
  const { touch, down, off } = await start();
  pushes();
  expect(touch.stick).toEqual({ x: 0, y: -1, run: false });
  down();
  expect(touch.stick.run).toBe(true);
  page.fire('pointermove', { pointerId: 2, clientX: 780, clientY: 230, timeStamp: 16 });
  page.fire('pointermove', { pointerId: 2, clientX: 740, clientY: 230, timeStamp: 32 });
  expect(hands.yaw).toBeGreaterThan(0.1);
  now = 900;
  off();
  expect(touch.stick).toEqual({ x: 0, y: -1, run: false });
  // Not quite at the rim he still runs at full speed.
  page.fire('pointermove', { clientX: 190, clientY: 252 });
  expect(touch.stick.y).toBeGreaterThan(-0.9);
  down();
  expect(touch.stick.y).toBe(-1);
});

it('runs on after a tap, until the next tap or until the stick is let go', async () => {
  const { touch, tap } = await start();
  pushes();
  tap();
  expect(touch.stick.run).toBe(true);
  tap();
  expect(touch.stick.run).toBe(false);
  tap();
  page.fire('pointerup');
  pushes();
  expect(touch.stick.run).toBe(false);
});

it('out of breath it stops running, and only a new press after a third runs again', async () => {
  const { Game } = await import('../src/sim/game');
  const { people } = await import('./play');
  const { world } = new Game(people(5), 3, 7);
  Object.assign(world, { phase: 'play' });
  const me = world.players.findIndex((p) => p.role === 'survivor');
  const breath = (stamina: number, tired: boolean) => { Object.assign(world.players[me], { stamina, tired, status: 'up' }); touch.update(world, me); };
  const { touch, tap, down, run } = await start();
  breath(60, false);
  expect(run.hidden).toBe(false);
  pushes();
  down();
  expect(touch.stick.run).toBe(true);
  breath(0, true);
  expect(touch.stick.run).toBe(false);
  page.fire('pointerup', { pointerId: 2 });
  tap();
  expect(touch.stick.run).toBe(false);
  breath(40, false);
  expect(touch.stick.run).toBe(false);
  tap();
  expect(touch.stick.run).toBe(true);
});
