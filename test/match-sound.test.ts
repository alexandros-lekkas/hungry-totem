import { expect, it, vi } from 'vitest';
import { Sound } from '../src/audio';
import { Foley } from '../src/audio/foley';
import { Gait } from '../src/audio/gait';
import type { Mixer } from '../src/audio/mixer';
import { BOAT } from '../src/sim/island';
import { meadow, started } from './play';

it('pulls the cord once a second, however often the rules call, and less loud after a while', () => {
  const { world } = started(2, 3);
  Object.assign(world, { phase: 'play', killerWait: 0, sailing: 0 });
  const gains: number[] = [];
  const mix = { now: 10, live: true, hush: () => undefined, duck: () => undefined, play: (name: string, o: { gain: number }) => { if (name === 'crank') gains.push(o.gain); } };
  const sound: Sound = Object.assign(Object.create(Sound.prototype), { world, me: 0, mix, robbedAt: -9, aboard: 0, cranked: -9, pulls: 0, foley: { blow: false } });
  for (let i = 0; i < 36; i++) { mix.now = 10 + i / 2; sound.play('engine', BOAT); }
  expect(gains.length).toBe(18);
  expect(Math.max(...gains.slice(8))).toBeLessThan(0.7 * Math.max(...gains));
  // Somebody else tries later: it is news again.
  mix.now += 20;
  sound.play('engine', BOAT);
  expect(gains.at(-1)).toBe(gains[0]);
}, 30_000);

it('does not let the killer hear his own landing as if it came from outside', () => {
  const { world } = started(2, 3);
  Object.assign(world, { items: [], props: [], phase: 'play', killerWait: 0 });
  const he = world.players.find((p) => p.role === 'killer')!;
  Object.assign(he, meadow(), { limp: 0, hiding: -1, windup: 0 });
  const lands = (me: number) => {
    const gains: number[] = [];
    const mix = { now: 0, ear: { ...he, yaw: 0 }, light: false, indoors: 0, duck: () => undefined, hush: () => undefined, play: (name: string, o: { gain: number }) => { if (name.startsWith('boot-') && !name.includes('squelch')) gains.push(o.gain); } };
    const foley = new Foley(mix as unknown as Mixer);
    for (let n = 0; n < 40; n++) { Object.assign(he, { grounded: n > 30, vy: n > 30 ? 0 : -6 }); foley.update(1 / 60, world, me); }
    return gains;
  };
  const [own, other] = [he.id, world.players.find((p) => p !== he)!.id].map(lands);
  expect(own.length).toBe(1);
  expect(other.length).toBe(1);
  expect(own[0]).toBeLessThan(0.4 * other[0]);
}, 30_000);

it('lets a landing fade with the jumps it belongs to', () => {
  const gait = new Gait();
  expect(gait.again(0)).toBe(1);
  for (let t = 0; t < 4; t += 0.6) gait.hop(t);
  expect(gait.again(4)).toBeLessThan(0.5);
  expect(gait.again(9)).toBe(1);
});

it('leaves no chase playing behind a match that was called off', () => {
  const { world } = started(2, 3);
  const said: string[] = [];
  const band = { mood: { place: 'match', near: 1, hot: 1 }, busy: false, loud: () => undefined, end: () => { said.push('tune'); }, update: () => undefined };
  const score = { band, stop: () => { band.mood = { place: 'silent', near: 0, hot: 0 }; } };
  const mix = { now: 60, live: true, ctx: new (class OfflineAudioContext {})() };
  vi.stubGlobal('OfflineAudioContext', mix.ctx.constructor);
  const sound: Sound = Object.assign(Object.create(Sound.prototype), { world, me: 0, mix, score, stings: [], evening: [], overAt: -1, missed: 0 });
  sound.play('off');
  expect(band.mood.hot).toBe(0);
  // Then what plays behind any results. Nobody won or lost, so nothing says so.
  mix.now += 2;
  sound.idle();
  expect(band.mood.place).toBe('menu');
  expect(said).toEqual([]);
  vi.unstubAllGlobals();
}, 30_000);
