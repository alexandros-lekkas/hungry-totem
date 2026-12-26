/** Keys, mouse and gamepad, on a pretend page. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Fingers have their own file, which needs a real page.
vi.mock('../src/touch', () => ({ Touch: class {} }));

type Handler = (e: Record<string, unknown>) => void;
let on: Record<string, Handler[]>;
let frames: ((now: number) => void)[];
let pads: { connected: boolean; mapping: string; timestamp: number; axes: number[]; buttons: { pressed: boolean }[] }[];
let doc: { hasFocus: () => boolean; pointerLockElement: unknown; addEventListener: unknown; getElementById: () => null; exitPointerLock: () => void };
let now = 0;

const listen = (name: string, run: Handler) => void (on[name] ??= []).push(run);
const fire = (name: string, e: Record<string, unknown> = {}) => on[name]?.forEach((run) => run({ preventDefault: () => undefined, timeStamp: now, ...e }));
const key = (name: string, code: string) => fire(name, { code });
const pad = () => ({ connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) });
/** Pictures drawn at `rate` a second. */
function draw(seconds: number, rate = 60): void {
  for (let i = 0; i < Math.round(seconds * rate); i++) {
    now += 1000 / rate;
    for (const run of frames.splice(0)) run(now);
  }
}
async function start(locked = true) {
  const { Controls } = await import('../src/input');
  const canvas = { style: {} };
  const seen: boolean[] = [];
  const c = new Controls(canvas as HTMLCanvasElement, (l) => seen.push(l));
  Object.assign(canvas, { requestPointerLock: async () => {
    if (!locked) throw Object.assign(new Error('no'), { name: 'NotAllowedError' });
    doc.pointerLockElement = canvas;
    fire('pointerlockchange');
  } });
  const locking = c.lock();
  if (locked) await locking;
  return { c, seen, canvas };
}

beforeEach(() => {
  on = {};
  frames = [];
  pads = [];
  doc = { hasFocus: () => true, pointerLockElement: null, getElementById: () => null, addEventListener: listen, exitPointerLock: () => { doc.pointerLockElement = null; fire('pointerlockchange'); } };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('addEventListener', listen);
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
  vi.stubGlobal('innerWidth', 1000);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('navigator', { getGamepads: () => pads });
  vi.stubGlobal('requestAnimationFrame', (run: (now: number) => void) => frames.push(run));
  vi.stubGlobal('cancelAnimationFrame', () => (frames.length = 0));
});

describe('keys and mouse', () => {
  it('keeps a tap that starts and ends between two reads, once', async () => {
    const { c } = await start();
    key('keydown', 'Space');
    key('keyup', 'Space');
    expect(c.read().jump).toBe(true);
    expect(c.read().jump).toBe(false);
  });
  it('a short tap on Q keeps the musket up until the next tap, the shot, the other button or a pause, and holding stays holding', async () => {
    const { c } = await start();
    const press = (ms: number) => { key('keydown', 'KeyQ'); const down = c.read().grab; now += ms; key('keyup', 'KeyQ'); return [down, c.read().grab, c.read().grab]; };
    // Without a musket Q grabs as ever.
    expect(press(100)).toEqual([true, false, false]);
    c.armed = true;
    expect(press(400)).toEqual([true, false, false]);
    expect(press(100)).toEqual([true, true, true]);
    expect(press(100)).toEqual([true, false, false]);
    // The read that fires still aims.
    press(100);
    fire('mousedown', { button: 0 });
    expect(c.read()).toMatchObject({ act: true, grab: true });
    fire('mouseup', { button: 0, buttons: 0 });
    expect(c.read().grab).toBe(false);
    press(100);
    fire('mousedown', { button: 2 });
    expect(c.read().grab).toBe(true);
    fire('mouseup', { button: 2, buttons: 0 });
    expect(c.read().grab).toBe(false);
    // Out of the hands, and a pause: neither comes back by itself, and a pause drops nothing.
    press(100);
    c.armed = false;
    expect(c.read().grab).toBe(false);
    c.armed = true;
    expect(c.read().grab).toBe(false);
    press(100);
    doc.exitPointerLock();
    expect(c.read()).toMatchObject({ grab: false, drop: false });
    await c.lock();
    expect(c.read().grab).toBe(false);
  });
  it('laid down between two matches, Q aims nothing, tapped before, across or after, and the mouse turns as ever', async () => {
    const { c } = await start();
    const tap = () => { key('keydown', 'KeyQ'); now += 100; key('keyup', 'KeyQ'); };
    Object.assign(c, { armed: true, slow: 0.6 });
    tap();
    expect(c.read().grab).toBe(true);
    c.lay();
    expect([c.read().grab, c.slow]).toEqual([false, 1]);
    tap();
    expect(c.read().grab).toBe(false);
    // Pressed with the old musket, let go with the new one.
    c.armed = true;
    key('keydown', 'KeyQ');
    c.lay();
    c.armed = true;
    now += 100;
    key('keyup', 'KeyQ');
    expect(c.read().grab).toBe(false);
    // Nor does a tap from before come back with it.
    tap();
    c.lay();
    c.armed = true;
    expect(c.read().grab).toBe(false);
  });
  it('sees both presses of a double tap that is quicker than a tick', async () => {
    const { c } = await start();
    key('keydown', 'Space');
    const seen = [c.read().jump];
    key('keyup', 'Space');
    key('keydown', 'Space');
    seen.push(c.read().jump, c.read().jump);
    key('keyup', 'Space');
    seen.push(c.read().jump);
    expect(seen).toEqual([true, false, true, false]);
  });
  it('still hears other keys while Control is held', async () => {
    const { c } = await start();
    fire('keydown', { code: 'KeyD', ctrlKey: true });
    expect(Math.hypot(c.read().mx, c.read().mz)).toBeCloseTo(1);
  });
  it('goes the way of the key pressed last when both sides are held', async () => {
    const { c } = await start();
    key('keydown', 'KeyA');
    const left = c.read().mx;
    key('keydown', 'KeyD');
    expect(Math.sign(c.read().mx)).toBe(-Math.sign(left));
    key('keyup', 'KeyD');
    expect(Math.sign(c.read().mx)).toBe(Math.sign(left));
  });
  it('puts down what it held when the match is paused, once', async () => {
    const { c } = await start();
    fire('mousedown', { button: 2 });
    expect(c.read().grab).toBe(true);
    c.unlock();
    expect([c.read().drop, c.read().drop]).toEqual([true, false]);
  });
  it('lets go of everything when the mouse is lost in the middle of a match, and still looks where it looked', async () => {
    const { c, seen } = await start();
    fire('mousemove', { movementX: 100, movementY: 60 });
    const { yaw, pitch } = c.read();
    expect(pitch).not.toBe(0);
    for (const k of ['KeyW', 'ShiftLeft', 'KeyE', 'Space']) key('keydown', k);
    fire('mousedown', { button: 0 });
    // Escape, another window, or the browser's own idea.
    doc.exitPointerLock();
    expect(seen.at(-1)).toBe(false);
    for (const i of [c.read(), c.read()]) expect(i).toMatchObject({ mx: 0, mz: 0, sprint: false, jump: false, use: false, tapUse: false, act: false, yaw, pitch });
    // Moving the free mouse over the menu turns nothing, and keys pressed there do nothing.
    fire('mousemove', { movementX: 100, movementY: 60 });
    key('keydown', 'KeyW');
    expect([Math.hypot(c.read().mx, c.read().mz), c.read().yaw, c.read().pitch]).toEqual([0, yaw, pitch]);
    // Back in: nothing goes on by itself, and a fresh key works at once.
    await c.lock();
    expect(seen.at(-1)).toBe(true);
    const back = c.read();
    expect(Math.hypot(back.mx, back.mz)).toBe(0);
    expect(back).toMatchObject({ sprint: false, act: false, yaw, pitch });
    key('keydown', 'KeyW');
    expect(Math.hypot(c.read().mx, c.read().mz)).toBeCloseTo(1);
  });
  it('is no faster on the diagonal', async () => {
    const { c } = await start();
    key('keydown', 'KeyW');
    key('keydown', 'KeyD');
    const { mx, mz } = c.read();
    expect(Math.hypot(mx, mz)).toBeCloseTo(1);
  });
  it('turns the same for a move sideways and up, and skips a jump the hand never made', async () => {
    const { c } = await start();
    const { yaw, pitch } = c;
    fire('mousemove', { movementX: 20, movementY: 0 });
    fire('mousemove', { movementX: 0, movementY: 20 });
    expect(yaw - c.yaw).toBeCloseTo(c.pitch - pitch);
    const at = c.yaw;
    fire('mousemove', { movementX: 900, movementY: 0 });
    expect(c.yaw).toBe(at);
  });
  it('grabs with Q, without a button of the mouse, and holds on until both are up', async () => {
    const { c } = await start();
    for (const k of ['KeyQ', 'KeyW', 'ShiftLeft']) key('keydown', k);
    fire('mousemove', { movementX: 30, movementY: 0 });
    expect(c.read()).toMatchObject({ grab: true, sprint: true });
    fire('mousedown', { button: 2, buttons: 2 });
    key('keyup', 'KeyQ');
    expect(c.read().grab).toBe(true);
    fire('mouseup', { button: 2, buttons: 0 });
    expect(c.read().grab).toBe(false);
  });
  it('hits once for a press of R, as for a click', async () => {
    const { c } = await start();
    key('keydown', 'KeyR');
    expect([c.read().act, c.read().act]).toEqual([true, false]);
    c.wheel = { open: true, steer() {}, aim() {} };
    key('keydown', 'KeyR');
    expect(c.read().act).toBe(false);
  });
  it('keeps nothing held when a trackpad ends a click as another button than it began', async () => {
    const { c } = await start();
    fire('mousedown', { button: 2, buttons: 2, ctrlKey: true });
    expect(c.read().grab).toBe(true);
    fire('mouseup', { button: 0, buttons: 0 });
    expect(c.read().grab).toBe(false);
    // Of two buttons, the one still down goes on.
    fire('mousedown', { button: 2, buttons: 2 });
    fire('mousedown', { button: 0, buttons: 3 });
    fire('mouseup', { button: 0, buttons: 2 });
    expect(c.read().grab).toBe(true);
  });
  it('does not scroll, zoom or go back a page for two fingers on a trackpad, but does in the menu', async () => {
    const { c } = await start();
    const stopped = (name: string) => { const preventDefault = vi.fn(); fire(name, { preventDefault, deltaX: 40, deltaY: 3, ctrlKey: true }); return preventDefault.mock.calls.length; };
    expect(['wheel', 'gesturestart', 'gesturechange'].map(stopped)).toEqual([1, 1, 1]);
    c.unlock();
    expect(['wheel', 'gesturestart', 'gesturechange'].map(stopped)).toEqual([0, 0, 0]);
  });
  it('loses nothing of a trackpad: small steps, parts of a pixel, a run-out, and quick swipes one after the other', async () => {
    const { c } = await start();
    for (const every of [8.3, 16.7]) for (const top of [0.5, 6, 60, 220]) for (let swipe = 0; swipe < 4; swipe++) {
      const from = c.yaw;
      let sum = 0;
      // The finger lands, is quickest after a third of the way, and runs out in crumbs.
      for (let i = 0; i <= 24; i++) {
        const x = top * (i < 8 ? (i + 1) / 8 : Math.exp((8 - i) / 4));
        now += every;
        fire('mousemove', { movementX: x, movementY: 0 });
        sum += x;
      }
      expect(from - c.yaw).toBeCloseTo(sum * 0.0022, 6);
      // The finger is lifted and put back.
      now += 180;
    }
  });
  it('stops when Command swallowed the news that a key came up', async () => {
    const { c } = await start();
    key('keydown', 'KeyW');
    key('keyup', 'MetaLeft');
    expect(c.read().mz).toBe(0);
  });
  it('lets go of everything when the window loses the keyboard', async () => {
    const { c } = await start();
    key('keydown', 'KeyW');
    fire('blur');
    expect(c.read().mz).toBe(0);
  });
});

describe('a browser that will not lock the mouse', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => void vi.useRealTimers());

  it.each([
    ['refuses', () => Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' }))],
    ['says nothing', () => undefined],
    ['does not know how', undefined],
  ])('%s: the match goes on, and the mouse still turns the view', async (_, ask) => {
    const { c, seen, canvas } = await start(false);
    Object.assign(canvas, { requestPointerLock: ask });
    await vi.advanceTimersByTimeAsync(3000);
    expect(c.active).toBe(true);
    expect(seen.at(-1)).toBe(true);
    const from = c.yaw;
    fire('mousemove', { movementX: 20, movementY: 0, clientX: 500 });
    expect(c.yaw).toBeLessThan(from);
    // There is no room left to move at the side of the window.
    fire('mousemove', { movementX: 1, movementY: 0, clientX: 999 });
    const side = c.yaw;
    draw(0.5);
    expect(c.yaw).toBeLessThan(side - 0.5);
    key('keydown', 'KeyW');
    expect(Math.hypot(c.read().mx, c.read().mz)).toBeCloseTo(1);
    key('keydown', 'Escape');
    expect(c.active).toBe(false);
    expect(seen.at(-1)).toBe(false);
    // Resume works at once the second time.
    void c.lock();
    expect(c.active).toBe(true);
    c.unlock();
    await vi.advanceTimersByTimeAsync(3000);
    expect(c.active).toBe(false);
  });
  it('waits out the second after Escape in which Chrome refuses', async () => {
    const { c, canvas } = await start(false);
    await vi.advanceTimersByTimeAsync(500);
    expect(c.active).toBe(false);
    Object.assign(canvas, { requestPointerLock: async () => { doc.pointerLockElement = canvas; fire('pointerlockchange'); } });
    await vi.advanceTimersByTimeAsync(3000);
    expect(doc.pointerLockElement).toBe(canvas);
    expect(c.active).toBe(true);
  });
  it('plays at once for a friend who did not press Start, and the click that catches the mouse counts', async () => {
    vi.stubGlobal('navigator', { getGamepads: () => pads, userActivation: { isActive: false } });
    const { c, seen, canvas } = await start(false);
    expect(c.active).toBe(true);
    expect(seen).not.toContain(false);
    key('keydown', 'KeyW');
    Object.assign(canvas, { requestPointerLock: async () => { doc.pointerLockElement = canvas; fire('pointerlockchange'); } });
    fire('mousedown', { button: 0 });
    await vi.advanceTimersByTimeAsync(50);
    expect(doc.pointerLockElement).toBe(canvas);
    const input = c.read();
    expect(input.act).toBe(true);
    expect(Math.hypot(input.mx, input.mz)).toBeCloseTo(1);
    expect(c.read().act).toBe(false);
  });
  it('stays paused in a window behind others', async () => {
    doc.hasFocus = () => false;
    const { c } = await start(false);
    await vi.advanceTimersByTimeAsync(3000);
    expect(c.active).toBe(false);
  });
});

describe('gamepad', () => {
  it('Start cannot resume through a board covering the pause menu', async () => {
    const { c } = await start();
    doc.exitPointerLock();
    const p = plug();
    for (const id of ['settings', 'manual']) {
      Object.assign(doc, { getElementById: (key: string) => key === id ? { hidden: false } : null });
      p.buttons[9].pressed = true;
      draw(0.05);
      expect(c.active).toBe(false);
      p.buttons[9].pressed = false;
      draw(0.05);
    }
  });
  const plug = () => {
    pads = [pad()];
    fire('gamepadconnected');
    return pads[0];
  };
  it('looks round equally fast at any picture rate', async () => {
    const turned = [];
    for (const rate of [30, 60, 144]) {
      const { c } = await start();
      const p = plug();
      draw(0.1, rate);
      const from = c.yaw;
      p.axes[2] = 1;
      draw(1, rate);
      turned.push(from - c.yaw);
      on = {};
      frames = [];
    }
    expect(turned[0]).toBeCloseTo(turned[2], 1);
    expect(turned[1]).toBeGreaterThan(4);
  });
  it('ignores a worn stick at rest and walks slowly for a small push', async () => {
    const { c } = await start();
    const p = plug();
    p.axes[1] = -0.12;
    draw(0.1);
    expect(Math.hypot(c.read().mx, c.read().mz)).toBe(0);
    p.axes[1] = -0.5;
    draw(0.1);
    const { mx, mz } = c.read();
    expect(Math.hypot(mx, mz)).toBeGreaterThan(0.2);
    expect(Math.hypot(mx, mz)).toBeLessThan(0.6);
  });
  it('clicks with either button, also while the other is held', async () => {
    const { c } = await start();
    const p = plug();
    p.buttons[7].pressed = true;
    draw(0.05);
    expect(c.read().act).toBe(true);
    expect(c.read().act).toBe(false);
    p.buttons[5].pressed = true;
    draw(0.05);
    expect(c.read().act).toBe(true);
  });
  it('listens to the pad in use, not to one lying around', async () => {
    const { c } = await start();
    plug();
    const used = Object.assign(pad(), { timestamp: 50 });
    pads.push(used);
    used.axes[1] = -1;
    draw(0.05);
    expect(c.read().mz).not.toBe(0);
  });
  it('lets go of what it held when it is unplugged', async () => {
    const { c } = await start();
    const p = plug();
    p.buttons[6].pressed = true;
    p.axes[1] = -1;
    draw(0.05);
    expect(c.read().grab).toBe(true);
    p.connected = false;
    draw(0.05);
    expect(c.read().grab).toBe(false);
    expect(c.read().mz).toBe(0);
  });
  it('starts, pauses and starts again without a mouse', async () => {
    const { c, seen } = await start(false);
    const p = plug();
    const press = () => {
      p.buttons[9].pressed = true;
      draw(0.05);
      p.buttons[9].pressed = false;
      draw(0.05);
    };
    expect(c.active).toBe(false);
    for (const want of [true, false, true]) {
      press();
      expect(c.active).toBe(want);
      expect(seen.at(-1)).toBe(want);
    }
    c.unlock();
    press();
    // Not in the menu.
    expect(c.active).toBe(false);
  });
});

it('a keyboard repeating F without a repeat flag still needs a release', async () => {
  const { c } = await start();
  for (let i = 0; i < 4; i++) {
    key('keydown', 'KeyF');
    expect(c.read().feed).toBe(i === 0);
  }
  key('keyup', 'KeyF');
  key('keydown', 'KeyF');
  expect(c.read().feed).toBe(true);
});

it('a held gamepad trick button taps F just once', async () => {
  const { c } = await start();
  pads.push(pad());
  fire('gamepadconnected');
  pads[0].buttons[3].pressed = true;
  draw(0.1);
  expect(c.read().feed).toBe(true);
  draw(1);
  expect(c.read().feed).toBe(false);
});
