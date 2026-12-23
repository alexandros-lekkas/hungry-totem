import { beforeAll, describe, expect, it } from 'vitest';
import { Pose } from '../src/sim/move';
import { LOUD, carries, treads } from '../src/sim/noise';
import { physicsReady } from '../src/sim/physics';
import { Foley } from '../src/audio/foley';
import type { Mixer } from '../src/audio/mixer';
import { meadow, moveTo, started } from './play';

beforeAll(() => physicsReady);

/** Everybody on open ground, far enough apart that nobody's noise is somebody else's. */
function field() {
  const g = started(3);
  const at = meadow();
  g.world.players.forEach((p, i) => moveTo(p, at.x + i * 4, at.z));
  const me = g.world.players.find((p) => p.role !== 'killer')!;
  const friend = g.world.players.find((p) => p.role !== 'killer' && p !== me)!;
  const killer = g.killer!;
  return { g, me, friend, killer };
}

describe('noise', () => {
  it('goes further the faster you are', () => {
    const { g, me } = field();
    const far = (speed: number) => carries(g.world, { ...me, speed });
    expect(far(7)).toBeGreaterThan(far(4));
    expect(far(4)).toBeGreaterThan(far(0));
    expect(LOUD.clang!).toBeGreaterThanOrEqual(far(7));
  });

  it('has nothing to hear from whoever stands, creeps or hides', () => {
    const { me } = field();
    const is = (o: object) => treads({ ...me, speed: 4, hiding: -1, pose: Pose.stand, ...o });
    expect([is({}), is({ speed: 7 })]).toEqual([true, true]);
    expect([is({ speed: 0 }), is({ pose: Pose.low, speed: 2 }), is({ hiding: 0 })]).toEqual([false, false, false]);
  });
});

describe('the killer who listens', () => {
  /** Two friends: one runs 40 m away, one stands 9 m away. Three seconds of it. */
  const night = (listening: boolean) => {
    const { g, me, friend, killer } = field();
    const all = g.world.players;
    Object.assign(killer, { hiding: -1 });
    const played: { name: string; far: number }[] = [];
    const trod: number[] = [];
    const ear = { x: killer.x, y: killer.y, z: killer.z, yaw: 0 };
    const mix = { ear, now: 0, light: false, duck() {}, hush() {}, play: (name: string, o: { at?: { x: number; z: number } } = {}) => { if (o.at) played.push({ name, far: Math.hypot(o.at.x - ear.x, o.at.z - ear.z) }); } };
    const foley = new Foley(mix as unknown as Mixer);
    Object.assign(foley, { listening, trod: (i: number) => trod.push(i) });
    Object.assign(friend, { x: killer.x + 9, z: killer.z, speed: 0, grounded: true });
    for (let t = 0; t < 3; t += 1 / 60) {
      Object.assign(me, { x: killer.x + 40, z: killer.z + t * 6, y: killer.y, speed: 6, stamina: 100, grounded: true, pose: 0, vy: 0 });
      g.world.time += 1 / 60;
      foley.update(1 / 60, g.world, all.indexOf(killer));
    }
    return { trod, runner: all.indexOf(me), steps: played.filter((p) => p.name.startsWith('step-')) };
  };

  it('hears every step that he sees, from far away too; nothing of one who stands', () => {
    const { trod, runner, steps } = night(true);
    expect(trod.length).toBeGreaterThan(6);
    expect(new Set(trod)).toEqual(new Set([runner]));
    expect(steps.length).toBe(trod.length);
    // The recordings end at 24 m, so they must be played closer than that.
    for (const s of steps) expect(s.far).toBeLessThan(18);
  });

  it('hears it as before when he walks about', () => {
    const { trod, steps } = night(false);
    expect(trod).toEqual([]);
    for (const s of steps) expect(s.far).toBeGreaterThan(35);
  });
});
