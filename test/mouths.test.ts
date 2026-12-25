/** Mouths go with the voices: as loud as this browser hears them, and shut for whoever it does not hear. */
import { beforeEach, expect, it, vi } from 'vitest';
import { Feeling } from '../src/render/faces';
import { moodOf, speaking } from '../src/render/motion';
import type { Mouth as Ear } from '../src/voice';
import { started } from './play';

vi.mock('../src/render/quality', async (real) => ({ ...(await real<object>()), PLAIN: false }));

/** Four syllables a second, as in voicelevel.test.ts. */
let now = 0;
const tap = { getFloatTimeDomainData(w: Float32Array) { const v = 0.14 * Math.abs(Math.sin((now / 250) * Math.PI)); for (let i = 0; i < w.length; i++) w[i] = i % 2 ? v : -v; } };
let Mouth: typeof Ear;
let voice: { step(): void; friends: Map<string, object>; tap?: object; muted: boolean };
const talkers = new Set<number>();
const levels: number[] = [];

beforeEach(async () => {
  vi.resetModules();
  now = 1000;
  talkers.clear();
  levels.length = 0;
  const part = () => {
    const p: Record<string, unknown> = { dataset: {}, style: { setProperty() {} }, classList: { toggle() {}, contains: () => false } };
    for (const f of ['append', 'before', 'after', 'addEventListener', 'setAttribute']) p[f] = () => undefined;
    return p;
  };
  vi.stubGlobal('document', { hidden: false, body: part(), getElementById: part, addEventListener() {}, createElement: part });
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() {} });
  vi.stubGlobal('navigator', {});
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const made = await import('../src/voice');
  Mouth = made.Mouth;
  for (const f of ['show', 'send', 'meet', 'watchStart', 'wake', 'begin', 'keeping', 'sign', 'place', 'stayOut']) vi.spyOn(made.Voice.prototype as unknown as Record<string, () => void>, f).mockReturnValue(undefined);
  const room = {};
  const session = { me: 0, world: { phase: 'play', players: started(5).world.players } };
  const parts = { talkers, levels, dip() {}, around: () => ({ lobby: { room, who: [] }, session, playing: true }) };
  voice = Object.assign(new made.Voice(parts as unknown as ConstructorParameters<typeof made.Voice>[0]), { on: true, room, tap }) as unknown as typeof voice;
});
const friend = (seat: number, loud: number, known = true) => ({ seat, known, says: { on: true, muted: false }, heard: { loud, tap }, mouth: new Mouth() });

it('tells how loud each one is who is heard, and nobody else', () => {
  voice.friends.set('near', friend(1, 1)).set('far', friend(2, 0)).set('waiting', friend(-1, 1));
  const heard: number[] = [];
  for (; now < 3000; now += 16) { voice.step(); heard.push(levels[1]); }
  expect([...talkers].sort()).toEqual([-1, 0, 1]);
  expect(Math.max(...heard.slice(30))).toBeGreaterThan(0.6);
  expect(Math.max(...heard.slice(30)) - Math.min(...heard.slice(30))).toBeGreaterThan(0.2);
  expect(levels[0]).toBeGreaterThan(0);
  expect(levels[2]).toBeUndefined();
  expect(Object.keys(levels)).toEqual(['0', '1']);
});

it('opens and shuts the mouth with the syllables, without trembling, and shuts it after', () => {
  const { world } = started(5);
  const p = world.players.find((q) => q.role !== 'killer')!;
  const mouth = new Mouth();
  const face = new Feeling(false);
  const open: number[] = [];
  for (let f = 0; f < 240; f++, now += 1000 / 60) {
    mouth.listen(f < 180 ? (tap as unknown as AnalyserNode) : undefined, now);
    const mood = moodOf(world, p, false);
    if (mouth.talking) speaking(mood, p, mouth.level);
    const look = face.update(p, mood, 1 / 60, f / 60);
    open.push(look.up + look.down);
  }
  const said = open.slice(60, 180);
  expect(Math.max(...said)).toBeGreaterThan(0.25);
  let turns = 0;
  for (let i = 2; i < said.length; i++) if ((said[i] - said[i - 1]) * (said[i - 1] - said[i - 2]) < 0) turns++;
  // Two seconds, four syllables each: once open and once shut, and a little room.
  expect(turns).toBeGreaterThan(10);
  expect(turns).toBeLessThan(24);
  expect(open.at(-1)).toBeLessThan(0.05);
});

it('says nothing about the killer, and moves the mouth of the frightened too', () => {
  const { world } = started(5);
  for (const p of world.players) {
    const mood = moodOf(world, p, false);
    mood.act = undefined;
    mood.scared = 1;
    speaking(mood, p, 0.7);
    expect([mood.loud, mood.act]).toEqual([p.role === 'killer' ? undefined : 0.7, undefined]);
  }
});
