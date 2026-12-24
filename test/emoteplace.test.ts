/** Whoever calls out with an emote is heard from where they stand: left, right, and quieter from further off. */
import { expect, it } from 'vitest';
import { Foley } from '../src/audio/foley';
import { Mixer, type Options } from '../src/audio/mixer';
import { EMOTES, Emote } from '../src/sim/emotes';
import { asSeen } from '../src/sim/gimmick';
import { meadow, moveTo, started } from './play';

const quiet = { stop: () => undefined, fade: () => undefined, move: () => undefined, over: false, name: '' };
type Place = { gain: number; pan: number };

it.each([[-3, 'right'], [3, 'left']] as const)('%i metres along x is to the %s of somebody who looks along z', (dx, side) => {
  const g = started(3);
  const at = meadow();
  const { world } = g;
  const [, me, friend] = world.players;
  moveTo(world.players[0], at.x, at.z - 60);
  moveTo(me, at.x, at.z);
  moveTo(friend, at.x + dx, at.z + 2);
  const ear = { x: me.x, y: me.y + 1.3, z: me.z, yaw: 0 };
  const place = (o: Options, more = {}): Place => (Mixer.prototype as unknown as { place(v: object): Place }).place.call({ ear, now: 0, indoors: 0 }, { name: 'say', near: 3.5, far: 16, dull: 15000, wallAt: -1, wall: 0, loop: false, at: o.at, ...more });
  /** What is called out while one of them makes a gesture. */
  const said = (who: number, emote: number): Options[] => {
    const all: Options[] = [];
    const foley = new Foley({ ear, light: false, indoors: 0, now: 0, has: () => true, play: (name: string, o: Options = {}) => { if (/^(say|em)-/.test(name)) all.push(o); return quiet; }, duck: () => undefined, hush: () => undefined } as unknown as Mixer);
    foley.begin();
    for (let i = 0; i < 12; i++) { world.time += 1 / 60; world.players[who].emote = i > 3 ? emote : 0; foley.update(1 / 60, asSeen(world, 1).ears, 1); }
    world.players[who].emote = 0;
    return all;
  };
  EMOTES.forEach((name, i) => {
    if (i + 1 === Emote.own) return;
    const theirs = said(2, i + 1);
    expect(theirs.length, name).toBeGreaterThan(0);
    for (const o of theirs) {
      expect(o, name).toMatchObject({ bus: 'world', at: { x: friend.x, z: friend.z } });
      expect(place(o).pan * (side === 'right' ? 1 : -1), name).toBeGreaterThan(0.5);
      expect(place({ at: { ...o.at!, x: me.x + 4 * dx } }).gain, name).toBeLessThan(place(o).gain);
    }
    // Your own comes from yourself.
    for (const o of said(1, i + 1)) expect(o.at, name).toBeUndefined();
  });
  g.physics.free();
});
