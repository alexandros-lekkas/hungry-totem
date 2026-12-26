/** In the waiting room a short B plays any emote, held it opens the wheel. */
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('../src/emotes.css', () => ({}));
type Hear = (e: any) => void;
class Bit {
  dataset: Record<string, string> = {};
  hidden = false; offsetWidth = 90; children: Bit[] = []; onclick?: () => void; heard: Record<string, Hear> = {};
  style = { setProperty() {}, translate: '' }; names = new Set<string>(); classList = { toggle() {}, add: (n: string) => void this.names.add(n), remove: (n: string) => void this.names.delete(n) };
  append(...all: Bit[]) { this.children.push(...all); } prepend(...all: Bit[]) { this.children.unshift(...all); } before() {}
  addEventListener(kind: string, f: Hear) { this.heard[kind] = f; } contains() { return false; } focus() {}
}
let keys: Record<string, Hear[]>;
let places: Record<string, Bit>;
let said: number[];
let stage: { covers: boolean; showing: string; spots(): object[] };
let box: Bit;
let wheel: any;
let canvas: Bit;
const place = (s: string) => (places[s] ??= new Bit());
beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  keys = {}; places = {}; said = [];
  vi.stubGlobal('Image', class {});
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('document', { addEventListener() {}, createElement: () => new Bit(), getElementById: place, body: { append: (b: Bit) => (box = b) }, querySelector: (s: string) => (s.includes(':not(') ? null : place(s)) });
  vi.stubGlobal('addEventListener', (kind: string, f: Hear) => void (keys[kind] ??= []).push(f));
  vi.stubGlobal('innerWidth', 1280);
  vi.stubGlobal('innerHeight', 720);
  stage = { covers: true, showing: 'lobby', spots: () => [{ x: 400, y: 200, feet: 500, id: 0 }] };
  const { Emoting } = await import('../src/emotes');
  wheel = new Emoting({ touch: false, active: false } as never, (canvas = new Bit()) as never, stage as never, (() => ({ lobby: { me: 0, emote: (n: number) => said.push(n) }, session: undefined, playing: false, look: 0 })) as never);
  await vi.advanceTimersByTimeAsync(5000);
  said.length = 0;
});
const key = (kind: string, target: object = {}, repeat = false) => keys[kind].forEach((f) => f({ code: 'KeyB', key: 'b', repeat, target }));
const tap = (ms = 80) => { key('keydown'); vi.advanceTimersByTime(ms); key('keyup'); vi.advanceTimersByTime(1100); };

it('a short B is seen by the room, never the same twice running, and all eight come by', () => {
  for (let i = 0; i < 200; i++) tap();
  expect(said.length).toBe(200);
  said.forEach((n, i) => { expect(n).not.toBe(said[i - 1]); expect(n >= 1 && n <= 8).toBe(true); });
  expect(new Set(said.slice(0, 8)).size).toBe(8);
  expect(box.hidden).toBe(true);
});
it('not the one just chosen on the wheel either', () => {
  for (let i = 0; i < 60; i++) { wheel.say(3); vi.advanceTimersByTime(1100); tap(); expect(said.at(-1)).not.toBe(3); }
});
it('faster than the room shows them, the rest are left out', () => {
  for (let i = 0; i < 10; i++) { key('keydown'); vi.advanceTimersByTime(20); key('keyup'); vi.advanceTimersByTime(20); }
  expect(said.length).toBe(1);
});
it('held it opens the wheel, and nothing is played by itself', () => {
  key('keydown');
  for (let i = 0; i < 20; i++) { vi.advanceTimersByTime(30); key('keydown', {}, true); }
  expect(box.hidden).toBe(false);
  key('keyup');
  expect([box.hidden, said.length]).toEqual([true, 0]);
});
it('a tap says Hold over the button for a moment, until the wheel has been opened that way', () => {
  const b = place('#lobby .row').children[0];
  key('keydown'); vi.advanceTimersByTime(80); key('keyup');
  expect(b.names.has('hold')).toBe(true);
  vi.advanceTimersByTime(4000);
  expect(b.names.has('hold')).toBe(false);
  key('keydown'); vi.advanceTimersByTime(80); key('keyup');
  key('keydown'); vi.advanceTimersByTime(500);
  expect([box.hidden, b.names.has('hold')]).toEqual([false, false]);
  key('keyup'); vi.advanceTimersByTime(1100);
  tap();
  expect(b.names.has('hold')).toBe(false);
});
it('at home there is no wheel over Play: B plays one at once, held or not, and so does a click on yourself', () => {
  stage.showing = 'menu';
  key('keydown');
  expect(said.length).toBe(1);
  vi.advanceTimersByTime(1100); key('keyup'); vi.advanceTimersByTime(1100);
  expect([box.hidden, said.length]).toEqual([true, 1]);
  canvas.heard.click({ clientX: 400, clientY: 350 });
  expect([box.hidden, said.length]).toEqual([true, 2]);
  stage.showing = 'lobby';
  canvas.heard.click({ clientX: 400, clientY: 350 });
  expect([box.hidden, said.length]).toEqual([false, 2]);
});
it('in a text field B is a letter', () => {
  const field = { closest: (s: string) => (s.includes('input') ? {} : null) };
  key('keydown', field); vi.advanceTimersByTime(600); key('keyup', field);
  expect([box.hidden, said.length]).toEqual([true, 0]);
});
it('a match that starts while B is down gets neither', () => {
  key('keydown');
  stage.covers = false;
  vi.advanceTimersByTime(600);
  key('keyup');
  expect([box.hidden, said.length]).toEqual([true, 0]);
});
it('the button in the room does the same with a finger, and with a gamepad', () => {
  const b = place('#lobby .row').children[0];
  const finger = (ms: number) => { b.heard.pointerdown({}); vi.advanceTimersByTime(ms); b.heard.pointerup({}); b.onclick!(); vi.advanceTimersByTime(1100); };
  finger(90);
  expect([box.hidden, said.length]).toEqual([true, 1]);
  finger(500);
  expect([box.hidden, said.length]).toEqual([false, 1]);
  wheel.close(0);
  b.onclick!();
  expect(said.length).toBe(2);
});
it('down on the cross is B in the room, and only there', () => {
  const pad = (down: boolean, x = 0, y = 0) => ({ axes: [x, y, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down && i === 13 })) });
  expect(wheel.pad(pad(false))).toBe(false);
  expect(wheel.pad(pad(true))).toBe(true);
  vi.advanceTimersByTime(90);
  wheel.pad(pad(false));
  expect(said.length).toBe(1);
  vi.advanceTimersByTime(1100);
  wheel.pad(pad(true)); vi.advanceTimersByTime(400);
  expect(box.hidden).toBe(false);
  wheel.pad(pad(true, 0, -1)); wheel.pad(pad(false));
  expect([box.hidden, said.length, said[1]]).toEqual([true, 2, 1]);
  expect(wheel.pad(pad(false, 0, 1))).toBe(false);
  stage.showing = 'menu';
  expect(wheel.pad(pad(true))).toBe(false);
});
