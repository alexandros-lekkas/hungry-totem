/** The Junkman's button calls him to lie down (`Call` in src/sim/nook.ts). It must never tell him of anybody. */
import { beforeAll, expect, it } from 'vitest';
import { packFrame, packInfo, unpackFrame } from '../src/net/wire';
import type { Game, World } from '../src/sim/game';
import { posing, watched } from '../src/sim/gimmick';
import { AGAIN, ALONE, CALLS, Call } from '../src/sim/nook';
import { physicsReady } from '../src/sim/physics';
import { meadow, moveTo, started } from './play';

beforeAll(() => physicsReady);

const EAST = Math.PI / 2, FAR = 90;
/** He stands in a meadow and looks east. The others are far off behind him. */
function alone() {
  const g = started(4);
  const w = g.world;
  Object.assign(w, { killerLook: 'junkman', killerWait: 0 });
  const at = meadow();
  w.players.forEach((p, i) => { moveTo(p, at.x - (i && FAR + i), at.z); p.aim = p.id ? -EAST : EAST; });
  return { g, w, k: w.players[0], a: w.players[1], at };
}
/** When the calls began and ended, over so many seconds. `each`: what happens meanwhile. */
function calls(w: World, seconds: number, each: (t: number) => void = () => undefined, light = true) {
  const call = new Call(), out: [from: number, to: number][] = [], from = w.time;
  let on = false;
  for (let i = 0; i <= seconds * 20; i++) {
    const t = i / 20;
    w.time = from + t;
    each(t);
    const now = call.update(w, w.players[0], light ? { x: 1, z: 1 } : undefined);
    if (now && !on) out.push([t, seconds]);
    if (!now && on) out.at(-1)![1] = t;
    on = now;
  }
  return out;
}
const done = (g: Game) => g.physics.free();

it('calls when he has seen nobody for a while, for a moment, and not again too soon', () => {
  const { g, w } = alone();
  const all = calls(w, 60);
  expect(all.length).toBe(3);
  all.forEach(([from, to], i) => {
    expect(from).toBeCloseTo(ALONE + i * AGAIN, 0);
    expect(to - from).toBeCloseTo(CALLS, 0);
  });
  done(g);
});

it('waits from the last time he saw somebody, and stops when somebody comes into view', () => {
  const { g, w, a, at } = alone();
  const [[from]] = calls(w, 20, (t) => moveTo(a, at.x + (t < 5 ? 6 : -FAR), at.z));
  expect(from).toBeCloseTo(5 + ALONE, 0);
  const [[begun, over]] = calls(w, 20, (t) => moveTo(a, at.x + (t > ALONE + 1 ? 6 : -FAR), at.z));
  expect(over - begun).toBeLessThan(1.2);
  done(g);
});

it('not without the green light, nor while the key would not work or somebody would see him fold up', () => {
  const { g, w, k, a, at } = alone();
  expect(calls(w, 30, undefined, false)).toEqual([]);
  const no = (more: object) => { const was = { ...k }; Object.assign(k, more); expect(calls(w, 30)).toEqual([]); Object.assign(k, was); };
  no({ grip: 3 });
  no({ limp: 1 });
  no({ cooldown: 1 });
  w.killerWait = 5;
  expect(calls(w, 30)).toEqual([]);
  w.killerWait = 0;
  // From behind, with a light: he does not see them, and the eye is on the button anyway.
  moveTo(a, at.x - 6, at.z);
  Object.assign(a, { aim: EAST, lantern: true });
  expect(watched(w, k)).toBe(true);
  expect(calls(w, 30)).toEqual([]);
  done(g);
});

it('is exactly the same whoever hides, and wherever', () => {
  const { g, w, k, a, at } = alone();
  const usual = calls(w, 60);
  expect(usual.length).toBe(3);
  for (const [x, z] of [[3, 0], [8, 1], [-3, 0], [0, 4], [11, 0]]) {
    for (const lantern of [true, false]) {
      moveTo(a, at.x + x, at.z + z);
      Object.assign(a, { aim: Math.atan2(k.x - a.x, k.z - a.z), lantern, hiding: 0 });
      const before = w.time;
      expect(calls(w, 60)).toEqual(usual);
      // The same person not hidden does change it, so the test sees something.
      a.hiding = -1;
      if (x > 0 || lantern) expect([x, z, lantern, calls(w, 60).length]).toEqual([x, z, lantern, 0]);
      w.time = before;
    }
  }
  expect(posing(k)).toBe(false);
  done(g);
});

it('is the same for a killer who plays as a guest, by what he is sent', () => {
  const { g, w, a, at } = alone();
  moveTo(a, at.x + 5, at.z);
  a.hiding = 0;
  const call = new Call(), from = w.time;
  let first = -1;
  for (let t = 0; t < 12 && first < 0; t += 0.05) {
    w.time = from + t;
    const seen = unpackFrame(packFrame(w, 0), packInfo(w)) as World;
    if (call.update(seen, seen.players[0], { x: 1, z: 1 })) first = t;
  }
  expect(first).toBeGreaterThan(ALONE - 0.2);
  expect(first).toBeLessThan(ALONE + 0.3);
  done(g);
});
