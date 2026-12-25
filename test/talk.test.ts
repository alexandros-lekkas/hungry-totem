/** Friends' voices in the best moments: a file has only what was heard here to its end, and what the button showed. Made-up sounds only. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import './measure';
import { choose, reset } from '../src/settings';

vi.stubGlobal('addEventListener', () => undefined);
vi.mock('../src/reel/signs', () => ({ ADDRESS: '' }));
vi.mock('../src/reel/clip', async (real) => ({ ...(await real<object>()), listen: async () => ({ heard: { codec: 'aac' }, plain: 'as it is' }) }));
const { Talk, places } = await import('../src/reel/talk');
const { Reel } = await import('../src/reel/reel');
const { Quiet } = await import('../src/reel/clips');

const said = (from: number, duration: number, who = 1) => ({ from, who, wave: { duration } as AudioBuffer });
/** Five seconds, of which the third takes twice as long. */
const slow = { long: 5, time: (u: number) => 100 + (u < 2 ? u : u < 4 ? 2 + (u - 2) / 2 : u - 1) };

class Node { gain = { setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} }; connect(n: unknown) { return n; } disconnect() {} start() { going++; } stop() { going--; } }
let going = 0, now = 0, hide: () => void;
const page = { hidden: false, addEventListener: (_: string, f: () => void) => { hide = f; } };
beforeEach(() => {
  going = now = 0;
  page.hidden = false;
  vi.stubGlobal('document', page);
  vi.stubGlobal('AudioBufferSourceNode', Node);
  vi.stubGlobal('GainNode', Node);
  vi.spyOn(performance, 'now').mockImplementation(() => now);
});
afterEach(() => { vi.restoreAllMocks(); reset(); });

function talk(list = [said(100.5, 1), said(102.5, 1, 2)]) {
  let way: object | undefined = { ctx: { currentTime: 0 }, out: {} };
  const under = vi.fn();
  const t = new Talk((from, to) => list.filter((s) => s.from < to && s.from + s.wave.duration > from), () => way as never, under);
  const play = (from = 0, to = slow.long, step?: (u: number) => void) => { for (let u = from; u < to; u += 0.05) { now += 50; step?.(u); t.at(slow, u); } };
  return { t, under, play, deaf: () => { way = undefined; } };
}

it('puts a word where its instant is on the screen, at its own speed, and nobody over themselves', () => {
  const all = places(slow, [said(102.5, 0.4), said(102.8, 0.6), said(99.5, 1), said(103.5, 9, 2), said(99, 0.5), said(104.2, 1)]);
  const at = all.map((p) => [p.said.who, p.at, p.skip, p.long].map((n) => Math.round(n * 10) / 10));
  expect(at).toEqual([[1, 0, 0.5, 0.5], [1, 3, 0, 0.4], [1, 3.6, 0, 0.6], [2, 4.5, 0, 0.5]]);
});

it('counts as heard only when it was played here from its beginning to its end', () => {
  const { t, under, play } = talk();
  t.begin(slow);
  play(0, 2);
  expect(t.heard(slow)).toBe(false);
  play(2);
  expect(under).toHaveBeenCalledWith(0.45);
  t.over(slow);
  expect([t.heard(slow), under.mock.lastCall]).toEqual([true, [1]]);
  t.forget();
  expect(t.heard(slow)).toBe(false);
});

it.each<[string, (x: ReturnType<typeof talk>, u: number) => void]>([
  ['sound off in the middle', ({ deaf }, u) => { if (u > 1) deaf(); }],
  ['the voices turned down to nothing', (_, u) => { if (u > 1) choose('voices', 0); }],
  ['the page was away', (_, u) => { if (Math.abs(u - 1) < 0.03) { page.hidden = true; hide(); page.hidden = false; } }],
  ['the screen stood still', (_, u) => { if (Math.abs(u - 1) < 0.03) now += 5000; }],
  ['turned off and on again', ({ t }, u) => { t.off = u > 1 && u < 2; }],
  ['somebody took their yes back', ({ t }, u) => { if (Math.abs(u - 1) < 0.03) t.forget(); }],
  ['it stopped for Share', ({ t }, u) => { if (Math.abs(u - 1) < 0.03) t.pause(); }],
])('not heard: %s', (_, step) => {
  const x = talk();
  x.t.begin(slow);
  x.play(0, slow.long, (u) => step(x, u));
  x.t.over(slow);
  expect(x.t.heard(slow)).toBe(false);
});

it('is silent at once, and says nothing where nobody spoke', () => {
  const { t, play } = talk();
  t.begin(slow);
  play(0, 1);
  expect(going).toBe(1);
  t.pause();
  expect(going).toBe(0);
  const none = talk([]);
  none.t.begin(slow);
  none.play();
  none.t.over(slow);
  expect([none.t.heard(slow), going]).toEqual([false, 0]);
});

it('gives a file with voices only when asked for, and none that was made before somebody took their yes back', async () => {
  const q = new Quiet({ screen: { width: 720, height: 1280 } } as never) as any;
  const piece = {};
  const cut = (h?: string) => (h ?? 'plain') as never;
  q.done.set(piece, cut);
  q.files.set(piece, Promise.resolve(cut));
  q.loudly.set(piece, 'loud');
  expect([q.ready(piece), q.ready(piece, true), q.speaks(piece)]).toEqual(['plain', 'loud', true]);
  expect([await q.soon(piece), await q.soon(piece, true)]).toEqual(['plain', 'loud']);
  // A slow machine makes none beforehand. It is played once more for it, and the voices go along all the same.
  q.done.clear();
  Object.assign(q, { stopped: true, how: { way: {} } });
  expect(q.speaks(piece)).toBe(true);
  q.how = undefined;
  expect(q.speaks(piece)).toBe(false);
  q.done.set(piece, cut);
  const waits = q.soon(piece, true);
  q.anew();
  expect([await waits, q.ready(piece, true), q.speaks(piece)]).toEqual([undefined, undefined, false]);
});

it('keeps the sound as it is only for a moment in which somebody speaks', async () => {
  const [with_, without] = [{}, {}];
  const q = new Quiet({ screen: { width: 720, height: 1280 }, slices: () => () => undefined, said: (p: object) => (p === with_ ? [1] : []) } as never) as any;
  expect([(await q.sound(with_)).plain, (await q.sound(without)).plain]).toEqual(['as it is', undefined]);
  expect((await q.sound(without)).heard.codec).toBe('aac');
});

const button = () => ({ dataset: {} as Record<string, string>, disabled: false, hidden: false, innerHTML: '', setAttribute() {} });
function reel() {
  const share = vi.fn(async (_: { files: string[] }) => undefined as void);
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal('navigator', { canShare: () => true, share });
  const piece = { long: 5, moment: { at: 3, kind: 'hit' }, time: (u: number) => u, set: () => [], world: {} };
  const t = { off: false, was: false, of: () => [1], heard: () => t.was, begin() {}, at() {}, over() {}, pause() {}, forget: () => { t.was = false; } };
  const file = (name: string) => Object.assign(new File([name], `${name}.mp4`, { type: 'video/mp4' }), { is: name });
  const clips = { want() {}, speaks: () => true, coming: () => false, afresh: () => false, anew: vi.fn(), ready: (_: object, loud: boolean) => file(loud ? 'voices' : 'none') };
  const photo = vi.fn(async () => file('photo'));
  const r = Object.assign(Object.create(Reel.prototype), { pieces: [piece, piece], at: 0, u: 1, card: -1, turn: 1, forgot: 0, playing: true, held: false, files: new Map(), sheet: {}, share: button(), whose: button(), mouths: button(), clips, talk: t, photo, open() {}, picture() {}, paint() {}, last: 0, view: { anew() {} } });
  return { r, t, share, photo, clips, sent: () => share.mock.calls.map(([o]) => (o.files[0] as unknown as { is: string }).is) };
}

it('shows beside Share whether voices go along, and sends just that', async () => {
  const { r, t, sent } = reel();
  r.say();
  expect(r.mouths.dataset.how).toBe('wait');
  await r.give();
  t.was = true;
  r.tell();
  expect(r.mouths.dataset.how).toBe('on');
  await r.give();
  r.quiet();
  expect(r.mouths.dataset.how).toBe('off');
  await r.give();
  expect(sent()).toEqual(['none', 'voices', 'none']);
});

it('sends the same after a refusal, and something else only after another touch on the voices or a yes taken back', async () => {
  const { r, t, share, sent } = reel();
  const no = () => share.mockRejectedValueOnce(Object.assign(new Error(), { name: 'NotAllowedError' }));
  t.was = true;
  no();
  await r.give();
  expect(r.mouths.dataset.how).toBe('on');
  await r.give();
  r.at = 0;
  no();
  await r.give();
  r.quiet();
  await r.give();
  r.quiet();
  r.at = 0;
  no();
  await r.give();
  r.forgetVoices();
  expect([r.files.size, r.mouths.dataset.how]).toEqual([0, 'wait']);
  await r.give();
  expect(sent()).toEqual(['voices', 'voices', 'voices', 'none', 'voices', 'none']);
});

it('takes the picture once more when somebody took their yes back while it was made', async () => {
  const { r, photo, clips } = reel();
  clips.ready = (() => undefined) as never;
  Object.assign(clips, { soon: async () => undefined });
  photo.mockImplementationOnce(async () => { r.forgetVoices(); return new File([], 'old.jpg') as never; });
  await r.give();
  expect(photo).toHaveBeenCalledTimes(2);
});
