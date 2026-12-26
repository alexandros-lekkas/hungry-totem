import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AFTER, BEFORE, Keep, MARKS, ROLL } from '../src/keep';
import { choose, reset, settings } from '../src/settings';
import { Voice, agreed, keeps } from '../src/voice';

// Only the tests run in Node; the types here are the browser's.
const node = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ node)) as { readFileSync(file: URL, how: string): string };

// Made-up sounds only: A hums 440, B 660, C 880 turns a second.
const RATE = 24000, LONG = 2048, PIECE = LONG / RATE;
const hum = (hz: number, at: number, loud = 0.2) => Int16Array.from({ length: LONG }, (_, i) => Math.sin(2 * Math.PI * hz * (at + i / RATE)) * loud * 32767);
/** How loud one hum is in what came out, whoever is said to have made it. */
const level = (words: { left: Float32Array }[], hz: number) => {
  let most = 0;
  for (const { left: wave } of words) {
    let [a, b] = [0, 0];
    for (let i = 0; i < wave.length; i++) { a += wave[i] * Math.sin((2 * Math.PI * hz * i) / RATE); b += wave[i] * Math.cos((2 * Math.PI * hz * i) / RATE); }
    most = Math.max(most, (2 * Math.hypot(a, b)) / Math.max(1, wave.length));
  }
  return most;
};
const speak = (k: Keep, who: string, seat: number, hz: number, from: number, to: number) => {
  for (let t = from; t < to; t += PIECE) { k.tick(t); k.put(who, seat, t, 0, hum(hz, t)); }
};
const over = (k: Keep) => { k.open = true; return k.words(-1, 1e4); };

describe('what is kept', () => {
  it('is given out only after the match', () => {
    const k = new Keep();
    speak(k, 'a', 1, 440, 5, 8);
    expect(k.words(0, 100)).toEqual([]);
    const [one, ...more] = over(k);
    expect(more).toEqual([]);
    expect([one.who, one.from]).toEqual([1, 5]);
    expect(one.left.length / RATE).toBeCloseTo(3, 0);
    expect(level([one], 440)).toBeGreaterThan(0.2);
  });

  it('is the last minute, and up to four marked pieces', () => {
    const k = new Keep();
    speak(k, 'a', 1, 440, 0, 300);
    expect(k.size / RATE).toBeLessThan(ROLL + 1);
    expect(over(k)[0].from).toBeGreaterThan(300 - ROLL - 1);
    const m = new Keep();
    for (let t = 0; t < 600; t += PIECE) {
      if ([40, 120, 200, 280, 360].some((x) => t >= x && t < x + PIECE)) m.mark(t, t > 100 && t < 140 ? 0.1 : 1);
      m.tick(t);
      m.put('a', 1, t, 0, hum(440, t));
    }
    const kept = over(m);
    expect(kept).toHaveLength(MARKS + 1);
    // The dullest of five went.
    expect(kept.some((w) => w.from < 120 && w.from + w.left.length / RATE > 110)).toBe(false);
    expect(kept[0].from).toBeCloseTo(40 - BEFORE, 0);
    expect(kept[0].from + kept[0].left.length / RATE).toBeCloseTo(40 + AFTER, 0);
    expect(m.size / RATE).toBeLessThan(ROLL + MARKS * (BEFORE + AFTER) + 2);
  });

  it('goes with whoever takes the yes back, and only theirs', () => {
    const k = new Keep();
    const told = vi.fn();
    k.follow(told);
    for (let t = 0; t < 20; t += PIECE) { k.put('a', 1, t, 0, hum(440, t)); k.put('b', 2, t, 0, hum(660, t)); }
    k.drop('a');
    expect(told).toHaveBeenCalledTimes(1);
    expect(level(over(k), 440)).toBeLessThan(0.001);
    // And what b said meanwhile goes too, as a may be in b's microphone. Later words stay.
    expect(over(k)).toEqual([]);
    for (let t = 25; t < 30; t += PIECE) k.put('b', 2, t, 0, hum(660, t));
    expect(level(over(k), 660)).toBeGreaterThan(0.2);
    k.drop('nobody');
    expect(told).toHaveBeenCalledTimes(1);
    k.clear();
    expect([k.size, k.open, told.mock.calls.length]).toEqual([0, false, 2]);
  });

  it('leaves out everybody while somebody who said no is talking, and half a second around it', () => {
    const k = new Keep();
    for (let t = 0; t < 20; t += PIECE) { k.tick(t); if (t > 8 && t < 10) k.hush(t); k.put('b', 2, t, 0, hum(660, t)); }
    for (const w of over(k)) {
      const [from, to] = [w.from, w.from + w.left.length / RATE];
      expect(to <= 7.6 || from >= 10.3).toBe(true);
    }
    expect(over(k)).toHaveLength(2);
  });

  it('walks past from one ear to the other', () => {
    const k = new Keep();
    for (let i = 0; i < 40; i++) k.put('a', 1, i * PIECE, -0.85 + (i / 39) * 1.7, hum(440, i * PIECE));
    const [{ left, right }] = over(k);
    const much = (w: Float32Array, from: number) => Math.hypot(...w.slice(from, from + 4000));
    expect(much(left, 1000)).toBeGreaterThan(much(right, 1000) * 4);
    expect(much(right, left.length - 5000)).toBeGreaterThan(much(left, left.length - 5000) * 4);
  });

  it('is one piece for each time somebody speaks, without a click in it, and nothing twice when the match stands still', () => {
    const k = new Keep();
    for (let i = 0; i < 24; i++) k.put('a', 1, 3 + i * PIECE + (i % 3) * 0.02, 0.4, hum(440, i * PIECE));
    for (let i = 0; i < 40; i++) k.put('a', 1, 5, 0.4, hum(440, (24 + i) * PIECE));
    for (let i = 0; i < 12; i++) k.put('a', 1, 9 + i * PIECE, 0.4, hum(440, i * PIECE));
    const [one, two, ...more] = over(k);
    expect(more).toEqual([]);
    expect(two.from).toBe(9);
    const ear = (x: Float32Array) => Math.hypot(...x.slice(5000, 15000));
    expect(ear(one.right) / ear(one.left)).toBeCloseTo(Math.tan((1.4 * Math.PI) / 4), 1);
    let step = 0;
    for (let i = 1; i < one.left.length; i++) step = Math.max(step, Math.abs(one.left[i] - one.left[i - 1]));
    expect(step).toBeLessThan(0.06);
  });
});

describe('the ear in the sound thread', () => {
  type Ear = { process(i: Float32Array[][]): boolean; port: { postMessage: ReturnType<typeof vi.fn>; onmessage?: (m: object) => void } };
  let Listen: new () => Ear;
  const clock = { now: 0 };
  beforeEach(() => {
    clock.now = 0;
    class Base { port = { postMessage: vi.fn(), close: vi.fn() }; }
    const code = readFileSync(new URL('../src/keep.worklet.js', import.meta.url), 'utf8').replaceAll('currentTime', 'clock.now');
    new Function('AudioWorkletProcessor', 'sampleRate', 'clock', 'registerProcessor', code)(Base, 48000, clock, (_: string, c: typeof Listen) => { Listen = c; });
  });
  const feed = (ear: Ear, sound: ((t: number) => number) | undefined, blocks: number) => {
    for (let b = 0; b < blocks; b++, clock.now += 128 / 48000) ear.process([sound ? [Float32Array.from({ length: 128 }, (_, i) => sound(clock.now + i / 48000))] : []]);
  };
  it('hands on a voice with its time, and no silence', () => {
    const ear = new Listen();
    feed(ear, () => 0, 100);
    expect(ear.port.postMessage).not.toHaveBeenCalled();
    feed(ear, (t) => 0.3 * Math.sin(2 * Math.PI * 440 * t), 64);
    const [{ at, wave }] = ear.port.postMessage.mock.calls[0];
    expect(wave).toHaveLength(LONG);
    expect(at).toBeLessThan(100 * 128 / 48000 + 0.001);
    expect(Math.max(...wave) / 32767).toBeCloseTo(0.3, 1);
  });
  it('ends when the page says so, and never by itself', () => {
    const ear = new Listen();
    const some = [[Float32Array.from({ length: 128 }, () => 0.3)]];
    expect([ear.process([[]]), ear.process(some), ear.process([[]])]).toEqual([true, true, true]);
    ear.port.onmessage!({ data: 'done' });
    for (let i = 0; i < 64; i++) expect(ear.process(some)).toBe(false);
    expect(ear.port.postMessage).not.toHaveBeenCalled();
  });
  it('forgets what it had begun when it is cut off', () => {
    const ear = new Listen();
    feed(ear, () => 0.5, 20);
    feed(ear, undefined, 1);
    feed(ear, () => 0.1, 32);
    const [{ wave }] = ear.port.postMessage.mock.calls[0];
    expect(Math.max(...wave) / 32767).toBeCloseTo(0.1, 2);
  });
});

describe('who is kept', () => {
  it('needs exactly a yes, from somebody in the list who has voice on', () => {
    const f = (says: object, known = true) => agreed({ says: { on: true, muted: false, ...says }, known });
    expect(f({ clips: true })).toBe(true);
    for (const no of [undefined, false, 1, 'yes', 'true', {}, null]) expect(f({ clips: no })).toBe(false);
    expect([f({}), f({ clips: true }, false), f({ clips: true, on: false })]).toEqual([false, false, false]);
  });
  it('is only the match itself', () => {
    expect([keeps(undefined), ...(['reveal', 'play', 'over'] as const).map((phase) => keeps({ phase, players: [] })), keeps({ phase: 'play', lesson: {}, players: [] })]).toEqual([false, false, true, false, false]);
  });

  // --- The voice chat itself, with a pretend sound card -----------------------------------------------------------
  class Node { port = { onmessage: undefined as ((m: object) => void) | null | undefined, close: () => undefined, said: [] as unknown[], postMessage(m: unknown) { this.said.push(m); } }; gain = { value: 0 }; to = new Set<unknown>(); connect(n: unknown) { this.to.add(n); return n; } disconnect(n?: unknown) { n ? this.to.delete(n) : this.to.clear(); } }
  /** The browser has read the worklet. Before that it makes none, and says so with an error. */
  let read = false;
  class Ear extends Node { constructor() { super(); if (!read) throw new Error('no valid AudioWorkletGlobalScope'); } }
  // Mine is on when the game comes. Off here, so that a test hears only the friends it names.
  beforeEach(() => { read = false; choose('clips', false); vi.stubGlobal('AudioWorkletNode', Ear); vi.stubGlobal('GainNode', Node); });
  afterEach(() => { vi.unstubAllGlobals(); reset(); });
  const friend = (id: string, seat: number, clips?: unknown) => ({ id, seat, known: true, silenced: false, name: id, says: { on: true, muted: false, clips }, mouth: { talking: true, leveller: { gain: 1 } }, sending: false, heard: { ear: undefined as Node | undefined, gain: new Node(), on: true, loud: 0.8, told: { pan: 0 } } });
  async function room(...friends: ReturnType<typeof friend>[]) {
    const session = { me: 0, world: { map: 7, phase: 'play', time: 10, players: [0, 3, 90].map((x) => ({ x, y: 0, z: 0, status: 'up' })) } };
    const ctx = { currentTime: 3, sampleRate: 48000, destination: {}, audioWorklet: { addModule: () => new Promise<void>((done) => { let n = 0; const wait = () => void Promise.resolve().then(() => (++n < 5 ? wait() : (read = true, done()))); wait(); }) } };
    const v: any = Object.assign(Object.create(Voice.prototype), { keep: new Keep(), on: true, muted: false, mic: {}, ctx, tapped: new Node(), mouth: { leveller: { gain: 1 } }, ahead: NaN, ready: false, stood: [], friends: new Map(friends.map((f) => [f.id, f])), signOf: new Map(), silencedNames: new Set(), parts: { around: () => ({ session }) } });
    /** Time passes, and whoever is listened to hums. */
    const go = async (seconds: number, hz: Record<string, number> = { me: 330, a: 440, b: 660 }) => {
      for (let t = 0; t < seconds; t += PIECE) {
        v.keeping(session.world);
        await Promise.resolve();
        if (v.myEar) v.myEar.port.onmessage({ data: { at: ctx.currentTime, wave: hum(hz.me, t) } });
        for (const f of friends) f.heard?.ear?.port.onmessage!({ data: { at: ctx.currentTime, wave: hum(hz[f.id], t) } });
        ctx.currentTime += PIECE;
        session.world.time += PIECE;
      }
    };
    const end = () => { session.world.phase = 'over'; v.keeping(session.world); return v.keep.words(-1, 1e4); };
    await go(0.5);
    return { v, session, go, end };
  }

  it('nobody, when I said no and the others have not answered', async () => {
    const { v, go, end } = await room(friend('a', 1), friend('b', 2));
    await go(5);
    expect([v.listens, v.keep.size, end()]).toEqual([undefined, 0, []]);
  });
  it('me without being asked, and the others by their own answer', async () => {
    reset();
    expect(settings.clips).toBe(true);
    const { v, go, end } = await room(friend('a', 1, true), Object.assign(friend('b', 2), { mouth: { talking: false, leveller: { gain: 1 } } }));
    await go(5);
    expect([v.agrees(0), v.agrees(1), v.agrees(2), v.agrees(5)]).toEqual([true, true, false, false]);
    const words = end();
    expect(new Set(words.map((w: { who: number }) => w.who))).toEqual(new Set([0, 1]));
    expect(level(words, 440)).toBeGreaterThan(0.2);
    expect(level(words, 660)).toBeLessThan(0.01);
  });
  it('nobody while somebody who said no can be heard', async () => {
    const { go, end } = await room(friend('a', 1, true), friend('b', 2, false));
    await go(5);
    expect(end()).toEqual([]);
  });
  it('nobody while somebody I silenced, who said no, is near, but only while they are and can speak', async () => {
    const b = Object.assign(friend('b', 2, false), { silenced: true, mouth: { talking: false, leveller: { gain: 1 } } });
    const { session, go, end } = await room(friend('a', 1, true), b);
    await go(5);
    session.world.players[2].x = 5;
    const came = session.world.time;
    await go(5);
    b.says.muted = true;
    const shut = session.world.time;
    await go(5);
    const words = end();
    expect(words).toHaveLength(2);
    expect(words[0].from + words[0].left.length / RATE).toBeLessThan(came);
    expect(words[1].from).toBeGreaterThan(shut);
  });
  it('only what comes after the last yes', async () => {
    const a = friend('a', 1, true);
    const { v, session, go, end } = await room(a);
    await go(5);
    a.says.clips = false; v.unkeep(a); a.says.clips = true;
    const yes = session.world.time;
    await go(5);
    for (const w of end()) expect(w.from).toBeGreaterThan(yes - 0.1);
    expect(v.keep.size).toBeGreaterThan(0);
  });
  it('nobody who took it back, also from before, and nothing that was still on its way', async () => {
    const a = friend('a', 1, true);
    const { v, go, end } = await room(a);
    await go(5);
    expect(v.keep.size).toBeGreaterThan(0);
    const { ear } = a.heard;
    a.says.clips = false;
    v.unkeep(a);
    // A piece that was on its way finds nobody.
    expect(ear!.port.onmessage).toBe(null);
    expect([v.keep.size, a.heard.ear, a.heard.gain.to.size]).toEqual([0, undefined, 0]);
    await go(2);
    expect(end()).toEqual([]);
  });
  it('a no in the settings reaches every friend, also over a line that fails at first, and nobody once it is a yes again', async () => {
    vi.useFakeTimers();
    const got: string[] = [];
    let fails = 3;
    const { v } = await room(friend('a', 1), friend('b', 2));
    v.saying = async (id: string) => { if (id === 'b' && fails-- > 0) throw new Error('no line'); got.push(id); };
    v.tell();
    await vi.advanceTimersByTimeAsync(5000);
    expect(got).toEqual(['a', 'b']);
    fails = 3;
    v.tell();
    await vi.advanceTimersByTimeAsync(1);
    choose('clips', true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(got).toEqual(['a', 'b', 'a']);
    // Voice off is a no as well.
    fails = 2;
    v.on = false;
    v.tell();
    await vi.advanceTimersByTimeAsync(5000);
    expect(got).toEqual(['a', 'b', 'a', 'a', 'b']);
    vi.useRealTimers();
  });
  it('nobody I silenced, from then on, and nothing of mine while I am muted', async () => {
    choose('clips', true);
    const a = friend('a', 1, true);
    const { v, go, end } = await room(a);
    await go(3);
    const had = v.keep.size;
    a.silenced = v.muted = true;
    await go(3);
    expect(v.keep.size).toBe(had);
    expect(end().length).toBeGreaterThan(0);
  });
  it('what was said before somebody near me fell stays, and a fall far away is nothing', async () => {
    const { session, go, end } = await room(friend('a', 1, true));
    await go(20);
    session.world.players[1].status = 'down';
    const fell = session.world.time;
    await go(40);
    session.world.players[2].status = 'down';
    await go(80);
    const words = end();
    expect(words).toHaveLength(2);
    expect(words[0].from).toBeCloseTo(fell - BEFORE, 0);
  });
  it('nobody who comes back under a new name without a yes, while the old name still counts as here', async () => {
    const [a, b] = [friend('a', 2, true), Object.assign(friend('a2', -1), { told: false })];
    const { v, session, go } = await room(a);
    await go(5);
    const follow = vi.fn();
    v.keep.follow(follow);
    v.friends.set('a2', b);
    b.seat = 2;
    v.keeping(session.world);
    // Not a word from them yet.
    expect(v.keep.size).toBeGreaterThan(0);
    // The old name still says yes.
    b.told = true;
    v.keeping(session.world);
    expect([v.keep.size, follow.mock.calls.length]).toEqual([0, 1]);
  });
  it('lets go of the ear each time somebody walks out of earshot', async () => {
    const a = friend('a', 1, true);
    const { go } = await room(a);
    const all = new Set<Node>();
    for (let i = 0; i < 3; i++) {
      a.heard.on = true; await go(1); all.add(a.heard.ear!);
      a.heard.on = false; await go(1);
      expect(a.heard.ear).toBe(undefined);
    }
    expect([...all].map((n) => n.port.said.length)).toEqual([1, 1, 1]);
  });
  it('nobody who left the room', async () => {
    const a = friend('a', 1, true);
    const { v, go } = await room(a);
    await go(3);
    v.unhear = () => undefined;
    v.forget(a);
    expect(v.keep.size).toBe(0);
  });
  it('nothing of the talk after the end, and nothing of the last match in the next', async () => {
    const { v, session, go, end } = await room(friend('a', 1, true));
    await go(3);
    end();
    const had = v.keep.size;
    await go(3);
    expect(v.keep.size).toBe(had);
    Object.assign(session.world, { map: 8, phase: 'play', time: 0 });
    v.keeping(session.world);
    expect([v.keep.size, v.keep.open]).toEqual([0, false]);
    await go(2);
    // Out of the match.
    v.keeping(undefined);
    expect(v.keep.size).toBe(0);
  });
});

it('nothing of it is stored, sent or logged', () => {
  const code = readFileSync(new URL('../src/keep.ts', import.meta.url), 'utf8') + readFileSync(new URL('../src/keep.worklet.js', import.meta.url), 'utf8');
  expect(code).not.toMatch(/localStorage|sessionStorage|indexedDB|caches|fetch\(|sendBeacon|XMLHttp|WebSocket|console|\.send\(/);
  expect(readFileSync(new URL('../public/playlog.js', import.meta.url), 'utf8')).not.toMatch(/\.keep\b|clips/);
});
