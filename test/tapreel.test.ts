/** Watching the best moments: a touch goes on, Share gives something at once, and nobody waits for a film. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import './measure';

vi.stubGlobal('addEventListener', () => undefined);
vi.mock('../src/reel/signs', () => ({ ADDRESS: '' }));
const { Reel } = await import('../src/reel/reel');
const { give } = await import('../src/reel/share');

const box = () => ({ style: { setProperty() {} }, disabled: false, innerHTML: '', setAttribute() {} });
const [film, photo] = [new File(['film'], 'f.mp4', { type: 'video/mp4' }), new File(['photo'], 'p.jpg', { type: 'image/jpeg' })];
let share: ReturnType<typeof vi.fn>;
function reel(clips?: object) {
  const pieces = [5, 6, 7].map((long) => ({ long, moment: { at: 3, kind: 'hit' }, time: (u: number) => u, set: () => [], world: {} }));
  const r = Object.assign(Object.create(Reel.prototype), { pieces, at: 0, u: 1, card: -1, turn: 1, playing: true, held: false, files: new Map(), sheet: { width: 720, height: 1280 }, share: box(), whose: box(), clips: clips && { coming: () => false, afresh: () => false, leave() {}, over() {}, seen() {}, ...clips }, open: () => undefined, picture: () => undefined, paint: () => undefined, last: 0, view: { anew: () => undefined }, photo: vi.fn(async () => photo) });
  return r;
}
beforeEach(() => {
  vi.useFakeTimers();
  share = vi.fn(async () => undefined);
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {} }));
  vi.stubGlobal('navigator', { canShare: () => true, share });
});
afterEach(() => vi.useRealTimers());
const sent = () => share.mock.calls.map(([o]) => o.files[0]);

it('goes on to the next moment with a touch, and round again after the last', () => {
  const want = vi.fn();
  const r = reel({ want });
  const seen = [];
  for (let i = 0; i < 4; i++) { r.onward(); seen.push(r.at); }
  expect(seen).toEqual([1, 2, 0, 1]);
  expect(want.mock.calls.map(([p]) => p.long)).toEqual([6, 7, 5, 6]);
  // Also past the last card.
  Object.assign(r, { at: 2, card: 0.4 });
  r.onward();
  expect([r.at, r.card]).toEqual([0, -1]);
});

it('gives the film of the moment on the screen when it is there', async () => {
  const r = reel({ want() {}, ready: (p: { long: number }) => (p.long === 6 ? film : undefined) });
  r.at = 1;
  await r.give();
  expect(sent()).toEqual([film]);
  expect(r.photo).not.toHaveBeenCalled();
});

it('waits two seconds at most, on the same moment, and then gives the picture', async () => {
  const r = reel({ want() {}, ready: () => undefined, soon: () => new Promise(() => undefined) });
  const over = r.give();
  await vi.advanceTimersByTimeAsync(1600);
  r.onward();
  expect([r.at, sent().length, r.share.disabled]).toEqual([0, 0, true]);
  await vi.advanceTimersByTimeAsync(450);
  await over;
  expect(sent()).toEqual([photo]);
  expect([r.held, r.share.disabled]).toEqual([false, false]);
});

it('goes on from where it was after the picture, however far a film was drawn meanwhile', async () => {
  const r = reel({ want() {}, ready: () => undefined, soon: async () => { r.u = 0.17; return undefined; } });
  r.u = 2.4;
  await r.give();
  expect([sent(), r.at, r.u]).toEqual([[photo], 0, 2.4]);
});

it('gives the picture at once where no film can be made', async () => {
  const r = reel();
  const over = r.give();
  await vi.advanceTimersByTimeAsync(1);
  await over;
  expect(sent()).toEqual([photo]);
});

it('stays on the moment when the phone wants one more touch, and that touch sends the same file', async () => {
  share.mockRejectedValueOnce(Object.assign(new Error(), { name: 'NotAllowedError' }));
  const r = reel({ want() {}, ready: () => film });
  r.at = 1;
  r.u = 5.9;
  await r.give();
  // Ten seconds, where a moment takes six.
  for (let n = 1; n < 500; n++) r.step(n * 20);
  // On its best instant, just after the blow, and not on whatever was drawn last.
  expect([r.at, r.share.disabled]).toEqual([1, false]);
  expect(r.u).toBeCloseTo(3.12, 1);
  r.clips = undefined;
  await r.give();
  expect(sent()).toEqual([film, film]);
  // It was looked at long enough.
  expect([r.at, r.u]).toEqual([2, 0]);
});

it('lets go of the file with a touch to the next moment', async () => {
  share.mockRejectedValueOnce(Object.assign(new Error(), { name: 'NotAllowedError' }));
  const r = reel({ want() {}, ready: () => film });
  await r.give();
  r.onward();
  expect([r.at, r.files.size, r.rests]).toEqual([1, 0, false]);
});

it('keeps nothing when the next match began behind the open window', async () => {
  let refuse = (_: Error) => {};
  share.mockImplementationOnce(() => new Promise((_, no) => { refuse = no; }));
  const r = reel({ want() {}, ready: () => film });
  const over = r.give();
  await vi.advanceTimersByTimeAsync(1);
  r.turn++;
  refuse(Object.assign(new Error(), { name: 'NotAllowedError' }));
  await over;
  expect(r.files.size).toBe(0);
});

it('says Send on a phone and Save on a computer', () => {
  const r = reel();
  r.say();
  expect(r.share.innerHTML).toContain('Send');
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
  r.say();
  expect(r.share.innerHTML).toContain('Save');
});

it('sends nothing after it was closed', async () => {
  const r = reel({ want() {}, ready: () => undefined, soon: () => new Promise(() => undefined) });
  const over = r.give();
  r.turn++;
  await vi.advanceTimersByTimeAsync(2100);
  await over;
  expect([sent().length, r.photo.mock.calls.length]).toEqual([0, 0]);
});

it('is no fault when somebody changes their mind', async () => {
  share.mockRejectedValueOnce(Object.assign(new Error(), { name: 'AbortError' }));
  expect(await give(film)).toBe('done');
});

it('never lets time stand still or go back between two pictures, whatever a file has done to the clock', () => {
  const r = reel();
  const passed: number[] = [];
  r.picture = (_p: unknown, _t: number, some: number) => { passed.push(some); };
  for (const held of [true, false]) {
    Object.assign(r, { held, last: 5000, u: 1 });
    // The browser's picture is older than what was drawn last, then of the same time, then a little newer.
    for (const now of [4000, 4000, 4001]) r.draw(now);
    expect(r.u).toBeGreaterThanOrEqual(1);
  }
  expect(passed).toHaveLength(6);
  expect(Math.min(...passed)).toBeGreaterThan(0);
});

/** Nothing was recorded: it needs its moment once more. */
function late(file: File | undefined = film) {
  let there = false;
  const clips = { want() {}, ready: () => undefined, soon: async () => (there ? file : undefined), coming: () => there, afresh: vi.fn(() => true), over: vi.fn(() => { there = true; }), leave: vi.fn(() => { there = false; }) };
  return { r: reel(clips), clips };
}
const played = async (r: { step(now: number): boolean }, from: number, seconds: number) => {
  for (let n = 0; n < seconds * 50; n++) { r.step(from + n * 20); await Promise.resolve(); }
};

it('plays a moment once more only when there is no film of it, says so, and sends that film', async () => {
  const { r, clips } = late();
  r.u = 2.4;
  const over = r.give();
  await vi.advanceTimersByTimeAsync(1);
  expect([r.u, r.share.disabled]).toEqual([0, true]);
  expect(r.share.innerHTML).toContain('Saving clip');
  expect(r.share.innerHTML).toContain('ring');
  await played(r, 1000, 4);
  expect([sent().length, r.at]).toEqual([0, 0]);
  await played(r, 5000, 2);
  await over;
  expect([sent(), clips.afresh.mock.calls.length, r.photo.mock.calls.length]).toEqual([[film], 1, 0]);
  expect(r.share.innerHTML).not.toContain('Saving clip');
  // Recorded while it was watched: nothing is played again.
  const other = late();
  other.r.clips.ready = () => film;
  await other.r.give();
  expect(other.clips.afresh).not.toHaveBeenCalled();
});

it('lets nobody wait for the clip: a touch goes on and sends nothing', async () => {
  const { r, clips } = late();
  const over = r.give();
  await vi.advanceTimersByTimeAsync(1);
  await played(r, 1000, 1);
  r.onward();
  await over;
  expect([r.at, r.held, r.rests, sent().length, r.photo.mock.calls.length]).toEqual([1, false, false, 0, 0]);
  expect(clips.leave).toHaveBeenCalled();
  expect(r.share.innerHTML).toContain('Send');
});

it('gives the picture when the clip fails even then', async () => {
  const { r } = late(undefined);
  r.clips.soon = async () => undefined;
  const over = r.give();
  await vi.advanceTimersByTimeAsync(1);
  await played(r, 1000, 6);
  await over;
  expect(sent()).toEqual([photo]);
});

it('takes enough pictures on a slow machine: it plays slower, not in jerks', async () => {
  const { r, clips } = late();
  const over = r.give();
  await vi.advanceTimersByTimeAsync(1);
  const seen = (r.clips.seen = vi.fn());
  for (let n = 0; n < 80; n++) { r.step(1000 + n * 200); await Promise.resolve(); if (clips.over.mock.calls.length) break; }
  await over;
  expect(seen.mock.calls.length).toBeGreaterThanOrEqual(5 * 13);
});
