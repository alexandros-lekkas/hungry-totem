/** Holds movement and throwing to the numbers they were tuned to. The original Unity game's are in docs/hill-climb/feel.md. */
import { beforeAll, describe, expect, it } from 'vitest';
import { physicsReady } from '../src/sim/physics';
import { RUNS, topSpeed, type Mover } from '../src/sim/move';
import { guestDrift, measure, type Numbers } from '../tools/feel';
import { routeNotes, routes, trappedSpots, wander, windows } from '../tools/stuck';

beforeAll(() => physicsReady);

it('nobody walks as fast as a run, and a borrowed face walks like its owner', () => {
  const who = (role: string, more = {}) => ({ role, status: 'up', stamina: 100, carry: -1, grip: -1, heldBy: -1, ...more }) as unknown as Mover;
  expect(topSpeed(who('killer'), false, false)).toBeLessThan(RUNS - 0.2);
  expect(topSpeed(who('killer'), true, false)).toBeGreaterThan(RUNS + 0.2);
  expect(topSpeed(who('survivor'), true, false)).toBeGreaterThan(RUNS + 0.2);
  expect(topSpeed(who('survivor', { stamina: 10 }), false, false)).toBeLessThan(topSpeed(who('survivor'), false, false));
  for (const moon of [false, true]) for (const sprint of [false, true]) expect(topSpeed(who('killer', { guise: 1 }), sprint, moon)).toBe(topSpeed(who('survivor'), false, moon));
});

describe('feel', () => {
  let n: Numbers;
  beforeAll(() => void (n = measure()));
  const within = (key: string, low: number, high: number) => it(`${key} is ${low} to ${high}`, () => {
    expect(n[key]).toBeGreaterThanOrEqual(low);
    expect(n[key]).toBeLessThanOrEqual(high);
  });
  within('sprint m/s', 6.9, 7.1);
  within('sprint to 90% s', 0.15, 0.3);
  within('sprint stop m', 0.4, 0.8);
  within('reverse s', 0.3, 0.45);
  within('jump m', 1.22, 1.32);
  within('tap jump m', 0.8, 1);
  within('coyote s', 0.1, 0.18);
  within('jump buffer s', 0.1, 0.17);
  within('dive to feet s', 1.2, 1.8);
  within('walks up m', 0.75, 0.85);
  // Hands reach up for an edge (walls.test.ts), and the killer gets to wherever people get, never less high.
  within('climbs up m', 2.8, 3.1);
  within('killer climbs up m', 3.4, 3.9);
  within('doorway, 1.1 off s', 0, 1.2);
  within('past a trunk, 0.05 off s', 0, 1.4);
  within('up slope 0.9 m/s', 4, 6);
  within('down slope 0.9 airborne s', 0, 0.05);
  within('standing on 0.9 slides m', 0, 0.01);
  within('crate: pusher keeps m/s', 2.3, 3.5);
  within('crate: thrown level, lands m', 4, 6);
  within('keg: pusher keeps m/s', 2.3, 3.5);
  within('ball: thrown level, rests m', 6, 16);
  within('mallet: thrown back m', 4, 8);
  within('mallet: back on feet s', 0.8, 1.6);
  within('put a crate down at a wall, wall at 2.2, body at', 0, 1.75);
  for (const kind of ['crate', 'keg', 'log']) {
    within(`${kind}: let go at a wall, wall at 2.2, body at`, 0, 1.75);
    within(`${kind}: let go at a wall, wall at 2.2, it or a friend at`, 0, 2.1);
    within(`${kind}: pinned to a wall by it, walks out m`, 0.5, 6);
  }
  within('past a thin post, slowest of 24 s', 0.8, 1.6);
  within('through a thin wall, of 162', 0, 0);
  within('crate hit through a wall, moves m', -0.01, 0.01);
  within('killer stands up under a low roof, biggest jump sideways in a tick m', 0, 0.16);
  within('and walks out, at x', 4, 20);
  within('through a window', 1, 1);
  within('killer through a window', 0, 0);
  within('walks up over a log on a slope s', 0.5, 2.2);
  within('knocked over beside a thin wall, through it, of 16', 0, 0);
  within('slides along a wall, keys held m', 2, 6);
  within('crate in your arms, lags in a jump m', 0, 0.35);
  within('still held after falling 5 m', 1, 1);
  within('punched out of your arms', 1, 1);
  within('jump at the end of a vault dives', 0, 0);
  within('hammered into a friend, who falls', 1, 1);
  within('thrown sideways by a ceiling, of 160', 0, 0);
  within('flick round and throw, crate at', -9, -3);
  within('dive away floors who is behind', 0, 0);
  within('friend let go under a ceiling, lies at m', -0.1, 0.6);
  within('hop out of the water m', 0.3, 1.5);
  within('knocked out on top of a wall, up after s', 0.4, 4);
  within('tackle lands', 1, 1);
  within('downed friend carried', 1, 1);
  within('downed friend let go at a wall, wall at 2.2, friend at', -1, 1.8);
  within('hammered through a wall, hearts left', 3, 3);
  within('grabbed through a wall', 0, 0);
  within('climbs at a cupboard behind a wall', 0, 0);
  within('slid in under a slab, biggest jump sideways in a tick m', 0, 0.16);
  within('click-throw with the button held, crate at', 4, 9);
  within('dragging someone, still held', 1, 1);
  within('dragging someone, trails m', -0.4, 0.4);
  within('jumped free', 1, 1);
  within('someone thrown m', 1.5, 5);
  within('killer stands up beside a crate, crate flies up at m/s', 0, 1);
  within('up a cliff walking m', 0, 1);
  within('up a cliff jumping m', 0, 1.6);
  within('killer up a cliff jumping m', 0, 1.6);
  within('jumping uphill, feet under the ground m', 0, 0.02);
});

describe('a guest', () => {
  for (const [kind, most] of [['survivor', 0.01], ['killer', 0.01], ['carrying', 0.02], ['swimming', 0.01]] as const) it(`ends up where the host does, after replaying its keys from a snapshot, ${kind}`, () => {
    expect(guestDrift(kind)).toBeLessThan(most);
  });
});

describe('nobody gets stuck', () => {
  for (const map of [3, 11, 116]) {
    it(`on island ${map}`, () => {
      const jams = [...wander(map, 20), ...routes(map, 60)];
      expect(jams).toEqual([]);
      expect(routeNotes.done).toBeGreaterThan(0);
      expect([routeNotes.late, routeNotes.none]).toEqual([0, 0]);
      expect(trappedSpots(map, 150)).toEqual([]);
      expect(windows(map, true, 0).filter((w) => w.seconds < 3.9)).toEqual([]);
      const tries = windows(map);
      expect(tries.filter((w) => w.seconds > 1.6).length).toBeLessThanOrEqual(tries.length * 0.15);
    });
  }
});
