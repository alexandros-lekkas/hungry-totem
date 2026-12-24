/** Everybody calls out while they emote, each in their own voice, and a borrowed face has a borrowed one. */
import { describe, expect, it } from 'vitest';
import { BANK, only, render } from '../src/audio/bank';
import { RATE, seeded } from '../src/audio/dsp';
import { Foley, GESTURE } from '../src/audio/foley';
import type { Mixer } from '../src/audio/mixer';
import { VOICES, say } from '../src/audio/throats';
import { EMOTES, Emote } from '../src/sim/emotes';
import { asSeen } from '../src/sim/gimmick';
import type { World } from '../src/sim/game';
import { meadow, moveTo, started } from './play';

const quiet = { stop: () => undefined, fade: () => undefined, move: () => undefined, over: false, name: '' };
/** What one browser hears of two seconds of a world, picture by picture. */
function listen(world: World, me: number, each: (t: number) => void = () => undefined, seconds = 2): string[] {
  const heard: string[] = [];
  const me_ = world.players[me];
  const mix = { ear: { x: me_.x, y: me_.y, z: me_.z, yaw: 0 }, light: false, indoors: 0, now: 0, has: () => true, play: (name: string) => { heard.push(name); return quiet; }, duck: () => undefined, hush: () => undefined };
  const foley = new Foley(mix as unknown as Mixer);
  foley.begin();
  for (let i = 0; i < seconds * 60; i++) { world.time += 1 / 60; each(i / 60); foley.update(1 / 60, asSeen(world, me).ears, me); }
  return heard.filter((n) => n.startsWith('say-'));
}
function pair() {
  const g = started(3);
  const { world } = g;
  world.killerLook = 'clown';
  const at = meadow();
  world.players.forEach((q, i) => { moveTo(q, at.x + i * 3, at.z); q.look = i + 1; });
  return { g, world };
}

/** How high somebody talks, by where a stretch from the middle best fits itself a little later. */
function height(x: Float32Array): number {
  const n = Math.round(RATE * 0.05);
  const from = Math.round(x.length * 0.35);
  let [best, at] = [-1, 0];
  for (let lag = Math.round(RATE / 650); lag < RATE / 50; lag++) {
    let [a, b, c] = [0, 1e-12, 1e-12];
    for (let i = 0; i < n; i++) { const [p, q] = [x[from + i], x[from + i + lag]]; a += p * q; b += p * p; c += q * q; }
    const fit = a / Math.sqrt(b * c) - lag / RATE;
    if (fit > best) [best, at] = [fit, lag];
  }
  return RATE / at;
}

describe('calling out', () => {
  it('has a voice for every emote but a killer\'s own, for everybody, and all are equally loud', () => {
    EMOTES.forEach((name, i) => {
      if (name === 'own' || name === 'dance') return;
      const [, call] = GESTURE[i + 1];
      for (const who of Object.keys(VOICES)) expect(BANK).toHaveProperty([say(call!, who)]);
      expect(new Set(Object.keys(VOICES).map((who) => { const r = BANK[say(call!, who)]; return `${r.lufs} ${r.near} ${r.far} ${r.takes}`; })).size).toBe(1);
    });
    expect(only(say('wave', '3'))).toBe('throat3');
    expect(only(say('wave', 'clown'))).toBe('clown');
  });

  it('sounds like different people', () => {
    const [big, child] = ['1', '2'].map((who) => height(render(say('wave', who), 0, seeded(1))));
    expect(big).toBeLessThan(160);
    expect(child).toBeGreaterThan(300);
  });

  it('is heard once, by them and by everybody near', () => {
    for (const me of [1, 2]) {
      const { g, world } = pair();
      const heard = listen(world, me, (t) => { world.players[1].emote = t > 0.5 ? Emote.wave : 0; });
      expect(heard).toEqual([say('wave', '2')]);
      g.physics.free();
    }
  });

  it('is the borrowed voice under a borrowed face, for him as well', () => {
    for (const me of [0, 1]) {
      const { g, world } = pair();
      const heard = listen(world, me, (t) => { Object.assign(world.players[0], { guise: 3, emote: t > 0.5 ? Emote.come : 0 }); });
      expect(heard).toEqual([say('come', '3')]);
      const dance = listen(world, me, (t) => { Object.assign(world.players[0], { guise: 3, emote: t > 0.5 ? Emote.dance : 0 }); }, 4);
      expect(new Set(dance)).toEqual(new Set([say('la', '3'), say('wave', '3')]));
      Object.assign(world.players[0], { guise: -1 });
      expect(listen(world, me, (t) => { world.players[0].emote = t > 0.5 ? Emote.wave : 0; })).toEqual([say('wave', 'clown')]);
      g.physics.free();
    }
  });

  it('cannot be hammered', () => {
    const { g, world } = pair();
    const heard = listen(world, 2, (t) => { world.players[1].emote = Math.floor(t / 0.5) % 2 ? Emote.wave : 0; }, 12);
    expect(heard.length).toBeGreaterThan(2);
    expect(heard.length).toBeLessThan(5);
    g.physics.free();
  });
});
