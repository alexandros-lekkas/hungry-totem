import { afterEach, beforeAll, expect, it } from 'vitest';
import { landHeight } from '../src/sim/island';
import type { Player } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { settings } from '../src/settings';
import { Voice } from '../src/voice';
import { meadow, started } from './play';

beforeAll(() => physicsReady);
const before = { ...settings };
afterEach(() => void Object.assign(settings, before));

/** Two friends far apart with one of the pair each, and the voice of the first of them. */
function pair(push: boolean) {
  const game = started(5, 5);
  const w = game.world;
  const [a, b, c] = w.players.filter((q) => q.role !== 'killer');
  const m = meadow();
  const put = (p: Player, x: number) => Object.assign(p, { x: m.x + x, z: m.z, y: landHeight(m.x, m.z), hiding: -1, vx: 0, vz: 0 });
  for (const p of w.players) put(p, 400);
  put(a, 0); put(b, 150); put(c, 151);
  const two = w.items.filter((i) => i.kind === 'coconut' && !i.fake).slice(0, 2);
  for (const i of w.items) if ((i.kind as string) === 'walkie') i.holder = -9;
  two.forEach((i, n) => { Object.assign(i, { kind: 'walkie', hot: 0, lost: 0 }); game.gadgets.take([a, b][n], i); });
  Object.assign(settings, { push });
  const around = { session: { me: a.id, world: w }, playing: true, calling: false };
  const sent: boolean[] = [];
  const friend = { id: 'b', known: true, seat: b.id, says: { on: true, muted: false }, sending: false, line: 'open', sender: { replaceTrack: async (t: unknown) => void sent.push(!!t) } };
  const mic = { enabled: !push };
  const voice = Object.assign(Object.create(Voice.prototype), { parts: { around: () => around }, friends: new Map([['b', friend]]), on: true, muted: false, pressing: false, onAir: false, mic, sawStart: false, gathered: -Infinity, show() {} });
  const frame = () => { voice.aired(); voice.send(); };
  return { w, a, b, c, around, friend, mic, voice, frame, put, using: (on: boolean) => (a.using = on ? 3 : 0) };
}

it('push-to-talk: the host saying so opens no microphone', () => {
  const { mic, friend, voice, frame, using } = pair(true);
  using(true);
  frame();
  expect([mic.enabled, friend.sending, voice.calls]).toEqual([false, false, false]);
});

it.each([true, false])('the key opens the line and closes it at once, while the world stands still (push-to-talk %s)', (push) => {
  const { mic, friend, voice, around, frame, using } = pair(push);
  using(true);
  around.calling = true;
  frame();
  expect([mic.enabled, friend.sending, voice.calls]).toEqual([true, true, true]);
  // The tab is hidden or the host is gone: `using` stays as it was.
  around.calling = false;
  frame();
  expect([mic.enabled, friend.sending, voice.calls]).toEqual([!push, false, false]);
});

it('muted stays muted, and shows no sign of being on the air', () => {
  const { voice, friend, around, frame, using } = pair(false);
  voice.muted = true;
  using(true);
  around.calling = true;
  frame();
  expect([friend.sending, voice.calls]).toEqual([false, false]);
});

it('whoever talks out of a walkie-talkie beside me counts as near me, so a no to clips holds back the piece', () => {
  const { w, a, b, c, around, voice, using, put } = pair(false);
  for (const ear of [b, c]) {
    around.session.me = ear.id;
    using(false);
    expect(voice.near(w, a.id)).toBe(false);
    using(true);
    expect(voice.near(w, a.id)).toBe(true);
  }
  put(c, 190);
  expect(voice.near(w, a.id)).toBe(false);
});

it('while a walkie-talkie sounds within earshot nothing is kept, whatever its speaker said to clips', () => {
  const { w, a, b, c, friend, around, voice, using, put } = pair(false);
  // I am the third: too far from the other one to hear the radio, near enough to hear whoever holds it.
  around.session.me = c.id;
  put(c, 150 + 18);
  Object.assign(friend, { seat: a.id, says: { on: true, muted: false, clips: true }, told: true, silenced: false, heard: undefined, mouth: {} });
  let hushed = 0;
  Object.assign(voice, { ctx: { sampleRate: 48000, currentTime: 0 }, listens: Promise.resolve(), ready: false, stood: [], ahead: NaN, mouth: { leveller: { gain: 1 } }, keep: { hush: () => void hushed++, tick() {}, mark() {}, drop() {}, clear() {} } });
  using(false);
  voice.keeping(w);
  expect(hushed).toBe(0);
  using(true);
  voice.keeping(w);
  expect(hushed).toBe(1);
  put(b, 220);
  voice.keeping(w);
  expect(hushed).toBe(1);
});
