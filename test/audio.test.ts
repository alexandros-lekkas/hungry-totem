import { describe, expect, it } from 'vitest';
import { TWISTS } from '../src/audio/nights';
import { BANK, only, order, render } from '../src/audio/bank';
import { RATE, loudness, peak, seeded, thinned, tone } from '../src/audio/dsp';
import { speak } from '../src/audio/voice';
import { Sound, tidings } from '../src/audio';
import { Beat } from '../src/audio/score';
import { Foley } from '../src/audio/foley';
import type { Mixer } from '../src/audio/mixer';
import { TICK } from '../src/sim/game';
import { HIDING_SPOTS, landHeight } from '../src/sim/island';
import { meadow, started } from './play';
import facade from '../src/audio.ts?raw';
import ambience from '../src/audio/ambience.ts?raw';
import foley from '../src/audio/foley.ts?raw';
import score from '../src/audio/score.ts?raw';
import rules from '../src/sim/game.ts?raw';

describe('sound', () => {
  it('keeps the replay voice channel open with music and game sounds both at zero', () => {
    const levels: number[][] = [];
    const mix = { live: true, beside: {}, levels: (...v: number[]) => levels.push(v) };
    const sound = Object.assign(Object.create(Sound.prototype), { mix, ctx: {}, wake() {}, rest() {} }) as Sound;
    sound.levels(0, 0);
    expect(sound.speakers()).toBeUndefined();
    sound.replay(true);
    expect(sound.speakers()?.out).toBe(mix.beside);
    expect(levels.at(-1)).toEqual([0, 0]);
    sound.replay(false);
    expect(sound.speakers()).toBeUndefined();
    sound.levels(0.5, 0);
    sound.replay(true);
    sound.replay(false);
    expect(levels.at(-1)).toEqual([0.5, 0]);
  });

  it('has a sound for every twist and every word a parrot says', () => {
    for (const n of [...Object.values(TWISTS), ...['down', 'yell', 'hit', 'engine', 'unlock', 'honk', 'snap', 'clang', 'pull', 'boo', 'punch'].map((w) => `parrots-${w}`)]) expect(BANK, n).toHaveProperty([n]);
  });
  it('has something to play for every sound the rules can ask for', () => {
    const list = rules.match(/export type SoundName =([^;]+);/)![1];
    const names = [...list.matchAll(/'(\w+)'/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(20);
    // These are played under another name, in `Sound.play`.
    const own = [...facade.matchAll(/(?:case |rare === )'(\w+)'/g)].map((m) => m[1]).concat(Object.keys(TWISTS));
    expect(names.filter((n) => !BANK[n] && !own.includes(n))).toEqual([]);
  });

  it('only plays names that exist', () => {
    for (const code of [facade, foley, score, ambience]) for (const [, name] of code.matchAll(/\.play\('([\w-]+)'/g)) expect(BANK).toHaveProperty([name]);
  });

  it('makes everything once, and on a phone still every stage of the engine', () => {
    const all = order(99).map(String);
    expect(new Set(all).size).toBe(all.length);
    // The rare ones wait until their night comes.
    expect(all.length).toBe(Object.entries(BANK).filter(([n]) => !only(n)).map(([, r]) => r).reduce((n, r) => n + (r.takes ?? 1), 0));
    expect(order(2).filter(([n]) => n === 'crank').length).toBe(4);
  });

  it('comes out at the level written in the recipe, never over the top, silent at both ends', () => {
    for (const name of ['click', 'step-sand', 'boot-planks', 'hit-clown', 'unlock', 'pull']) {
      const x = render(name, 0, seeded(5));
      expect(x.every(Number.isFinite)).toBe(true);
      expect(peak(x)).toBeLessThan(0.95);
      expect(Math.abs(loudness(x) - BANK[name].lufs)).toBeLessThan(1.5);
      expect(Math.abs(x[0]) + Math.abs(x[x.length - 1])).toBeLessThan(0.001);
    }
  });

  it('keeps a loop closed when it is thinned', () => {
    const x = tone(100, 1);
    const y = thinned(x, 2, true);
    expect(y.length).toBe(RATE / 2);
    let most = 0;
    for (let i = 1; i < y.length; i++) most = Math.max(most, Math.abs(y[i] - y[i - 1]));
    expect(Math.abs(y[0] - y[y.length - 1])).toBeLessThan(most * 1.2);
  });

  it('hears a thrown thing land once, on any screen, as host and as guest', () => {
    const { world } = started(2, 3);
    const at = meadow();
    const item = world.items.find((i) => i.kind === 'coconut')!;
    Object.assign(world, { items: [item], props: [] });
    const from = world.time;
    const knocks = (fps: number, guest: boolean) => {
      const floor = landHeight(at.x, at.z);
      const fly = (t: number) => (t < 0.7 ? { x: at.x + 7 * t, y: floor + 1.2 + 6 * t - 11 * t * t, z: at.z } : { x: at.x + 4.9, y: floor + 0.1, z: at.z });
      const heard: number[] = [];
      let t = 0;
      const mix = { ear: { x: at.x, y: floor, z: at.z, yaw: 0 }, light: false, indoors: 0, play: (name: string) => { if (name === 'coconut') heard.push(t); }, duck: () => undefined };
      const foley = new Foley(mix as unknown as Mixer);
      world.time = from;
      Object.assign(item, { holder: -1, lost: 0 }, fly(0));
      for (let n = 0; n < fps * 1.5; n++) {
        t = n / fps;
        // The host's world moves in whole ticks. A guest glides between two pictures of it, with a clock that jumps.
        const ticks = Math.floor(t / TICK + 1e-6);
        world.time = from + (guest ? Math.floor(t * 20) / 20 : ticks * TICK);
        Object.assign(item, fly(guest ? t : ticks * TICK));
        foley.update(1 / fps, world, 1);
      }
      return heard;
    };
    for (const guest of [false, true]) for (const fps of [30, 60, 75, 144]) {
      const heard = knocks(fps, guest);
      expect(heard.filter((t) => t < 0.66), `${fps} a second, ${guest ? 'guest' : 'host'}`).toEqual([]);
      expect(heard.length, `${fps} a second, ${guest ? 'guest' : 'host'}`).toBe(1);
    }
  });

  it('hears a miss when he misses, and never before a blow that lands', () => {
    const { world } = started(2, 3);
    Object.assign(world, { items: [], props: [], phase: 'play', killerWait: 0 });
    const he = world.players.find((p) => p.role === 'killer')!;
    const you = world.players.findIndex((p) => p !== he);
    // The event of the hit comes with the picture in which his arm arrives, or a little before or after it.
    const heard = (hit: number | undefined, most: number) => {
      const names: string[] = [];
      const mix = { ear: { ...he, yaw: 0 }, light: false, indoors: 0, play: (name: string) => { names.push(name); }, duck: () => undefined, hush: () => undefined };
      const foley = new Foley(mix as unknown as Mixer);
      for (let n = 0; n < 90; n++) {
        const t = n / 60;
        he.windup = t < 0.2 ? 0 : Math.max(0, most - (t - 0.2));
        if (hit !== undefined && Math.abs(t - (0.2 + most + hit)) < 0.008) foley.landed();
        foley.update(1 / 60, world, you);
      }
      return names.filter((n) => n.startsWith('miss-')).length;
    };
    expect(heard(undefined, 0.3)).toBe(1);
    for (const late of [-0.1, -0.02, 0, 0.05, 0.1]) expect(heard(late, 0.3), `${late}`).toBe(0);
    // The hook is another matter.
    expect(heard(undefined, 0.6)).toBe(0);
  });

  it('gives one swing one blow, and knows leaves from a hiding place', () => {
    started(2, 3);
    const names: string[] = [];
    const foley = new Foley({ play: (name: string) => { names.push(name); } } as unknown as Mixer);
    foley.hide(HIDING_SPOTS[0], true);
    expect(foley.blow).toBe(true);
    expect(names.length).toBe(2);
    foley.landed();
    foley.spent();
    expect(foley.blow).toBe(false);
    // He settles among ferns: nobody was found there.
    foley.hide({ x: 1e3, z: 1e3 }, true);
    expect(foley.blow).toBe(false);
    expect(names.length).toBe(3);
  });

  it('knows a disguised killer from a new match', () => {
    const { world } = started(2, 3);
    Object.assign(world, { phase: 'play', killerWait: 0, time: 60 });
    const nothing = (): unknown => new Proxy(() => undefined, { get: (_, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => 0 : nothing()), apply: () => undefined, set: () => true });
    let begun = 0;
    // Only what `tick` touches: there is no sound card here.
    const sound: Sound = Object.assign(Object.create(Sound.prototype), { stings: [], carried: [], needed: new Map(), stale: false, slow: 0, mix: nothing(), score: nothing(), ambience: nothing(), foley: Object.assign({}, { begin: () => { begun++; }, update: () => undefined }), bored: { update: () => undefined }, moments: () => undefined });
    const until = (from: typeof world, n: number) => { for (let i = 0; i < n; i++) sound.tick(1 / 60, from, 0); return begun; };
    const first = until(world, 5);
    // A borrowed face: a fresh copy of the world for every picture.
    for (let i = 0; i < 90; i++) { world.time += 1 / 60; sound.tick(1 / 60, { ...world, players: [...world.players] }, 0); }
    expect(begun).toBe(first);
    expect(until(world, 5)).toBe(first);
    // The same island again is still a new match.
    expect(until({ ...world, time: 0 }, 5)).toBeGreaterThan(first);
  });

  it('keeps the beat it is given, fast or slow, and through a hitch', () => {
    for (const gap of [0.156, 0.3, 0.9]) {
      const clock = { now: 5 };
      const beat = new Beat(clock);
      const at: number[] = [];
      for (; clock.now < 15; clock.now += 1 / 60) beat.run(true, gap, (_, wait) => at.push(clock.now + wait));
      expect(Math.abs(at.length - 10 / gap)).toBeLessThan(3);
      for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeCloseTo(gap, 5);
    }
  });

  it('is not fooled by what a player is called', () => {
    expect(tidings('Backpacker is down', ['Backpacker'])).toBe('news-bad');
    expect(tidings('Battery fitted. 2 to go', ['Ann'])).toBe('news-good');
    expect(tidings('Ann is back', ['Ann'])).toBe('news-good');
    expect(tidings('The Fisherman is awake', ['Ready'])).toBe('news');
    // Whole words only, and whatever somebody types.
    expect(tidings('Battery fitted. 2 to go', ['it', 'a+b(', 'x-y'])).toBe('news-good');
    expect(tidings('a+b( is back', ['a+b('])).toBe('news-good');
  });

  it('speaks for longer when there is more to say', () => {
    const [short, long] = ['Hello?', 'The propeller? Look by the Fishing Village.'].map((s) => speak(s, seeded(1)));
    expect(long.wave.length).toBeGreaterThan(short.wave.length * 2);
    expect(long.beats.length).toBeGreaterThan(short.beats.length);
  });
});
