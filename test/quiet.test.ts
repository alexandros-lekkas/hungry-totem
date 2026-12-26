import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Sound } from '../src/audio';
import { Ambience } from '../src/audio/ambience';
import { Bored } from '../src/audio/bored';
import { Foley } from '../src/audio/foley';
import type { Mixer } from '../src/audio/mixer';
import { Score } from '../src/audio/score';
import { TICK, type World } from '../src/sim/game';
import { sameLuck, started } from './play';

/** A sound card that only counts. Whatever is asked of it answers. */
const anything = (): unknown => new Proxy(function () { /* nothing */ }, { get: (_, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => 0 : anything()), apply: () => anything(), construct: () => anything() as object, set: () => true });

function card() {
  const clock = { now: 100 };
  const played: { name: string; at: number }[] = [];
  const mix = {
    get now() { return clock.now; }, ctx: anything(), bus: anything(), far: anything(), ear: { x: 0, y: 0, z: 0, yaw: 0 }, light: false, live: true, indoors: 0,
    has: () => false, sample: () => undefined, side: () => undefined, duck: () => undefined, hush: () => undefined, colour: () => undefined, space: () => undefined, clear: () => undefined, update: () => undefined, loud: () => undefined,
    play: (name: string) => { played.push({ name, at: clock.now }); return { name, over: false, fade: () => undefined, move: () => undefined, stop() { this.over = true; } }; },
  } as unknown as Mixer;
  const score = new Score(mix);
  const sound: Sound = Object.assign(Object.create(Sound.prototype), {
    mix, score, ambience: new Ambience(mix), foley: new Foley(mix), bored: new Bored(), gun: { update: () => undefined }, hives: { update: () => undefined }, crackers: { update: () => undefined }, kegs: { update: () => undefined, cannon: () => undefined },
    stings: [], evening: [], carried: [], needed: new Map(), stale: false, slow: 0, missed: 0, overAt: -1, told: -30, mutterIn: 1e9, hushIn: 0, hidden: -1, inside: [4200, 20, 0.5], bowed: 0, moonIn: 0, left: 0, wasWaiting: false, status: 'up', hp: 3, aboard: 0,
  });
  /** Pictures, sixty a second, and the turns of `idle` in between. */
  const run = (seconds: number, world: World, each?: () => void) => {
    for (let n = 0; n < Math.round(seconds * 60); n++) {
      clock.now += 1 / 60;
      each?.();
      sound.tick(1 / 60, world, me);
      if (n % 7 === 0) sound.idle();
    }
  };
  let me = 1;
  return { sound, score, played, clock, run };
}

beforeEach(() => {
  sameLuck();
  for (const n of ['GainNode', 'StereoPannerNode', 'BiquadFilterNode', 'AudioBufferSourceNode']) vi.stubGlobal(n, anything());
  vi.stubGlobal('OfflineAudioContext', class { /* there is none */ });
  vi.stubGlobal('document', { hidden: false });
});
afterEach(() => void vi.unstubAllGlobals());

/** He runs after you, a few metres behind, and you are out of breath. */
function hunted(): { world: World; go: () => void } {
  const { world } = started(3, 3);
  const [he, you] = world.players;
  Object.assign(world, { items: [], props: [] });
  Object.assign(you, { stamina: 5, tired: true, speed: 7 });
  Object.assign(he, { x: you.x + 5, z: you.z });
  return { world, go: () => { world.time += TICK; you.speed = 7; } };
}

describe('what is quiet when nothing happens', () => {
  it('lets bodies and the chase rest while the match stands still, and goes on where it was', () => {
    const { world, go } = hunted();
    const { score, played, clock, run } = card();
    run(6, world, go);
    expect(score.band.mood.hot).toBeGreaterThan(0.5);
    // The pause: nothing in the match moves any more.
    world.players[1].speed = 0;
    run(2, world);
    const from = clock.now;
    run(30, world);
    const bodies = played.filter((p) => p.at > from && /^(breath|idle|song|heart|boot|step|shriek|gasp|part|gimmick)/.test(p.name)).map((p) => p.name);
    expect(bodies).toEqual([]);
    expect([score.band.mood.near, score.band.mood.hot]).toEqual([0, 0]);
    const back = clock.now;
    run(3, world, go);
    expect(played.some((p) => p.at > back && p.name.startsWith('breath'))).toBe(true);
    expect(score.band.mood.near).toBeGreaterThan(0.3);
  });

  it('plays the music of the results after a film of the match, not that of the film', () => {
    const { world, go } = hunted();
    const { sound, score, run } = card();
    run(3, world, go);
    const film = { ...world, players: world.players.map((p) => ({ ...p })) };
    Object.assign(world, { phase: 'over', time: world.time + 40 });
    run(0.02, world);
    sound.play('lose');
    // The last tune takes 13 seconds.
    run(14, world);
    expect(score.band.mood.place).toBe('menu');
    // The show: one scene of him behind you.
    run(4, film, () => { film.time += TICK; film.players[1].speed = 7; });
    expect(score.band.mood.place).toBe('match');
    run(3, world);
    expect(score.band.mood).toMatchObject({ place: 'menu', near: 0, hot: 0 });
  });
});
