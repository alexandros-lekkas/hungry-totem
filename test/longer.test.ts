/** The scenes of the reel are long enough to follow: he comes, it happens, and one sees how it ends. */
import { beforeAll, describe, expect, it } from 'vitest';
import * as finder from '../src/reel/moments';
import { STEP, Track, type Kind, type Moment } from '../src/reel/moments';
import { HIMSELF } from '../src/sim/gimmick';
import { Pose } from '../src/sim/move';
import { cut } from '../src/reel/cut';
import type { Shot, Tape } from '../src/reel/tape';
import { Game } from '../src/sim/game';
import { physicsReady } from '../src/sim/physics';
import { people } from './play';

const K = 1;
const LONG = 400;
/** Somebody and the killer on an empty field, `far` metres apart, told by the numbers alone. */
function field(far: (s: number) => number, change: (t: Track) => void = () => undefined, over = 300): Track {
  const t = new Track();
  const line = (role: 'survivor' | 'killer', x: (k: number) => number) => {
    const all = <T>(v: T) => Array.from({ length: LONG }, () => v);
    return { x: Array.from({ length: LONG }, (_, k) => x(k)), y: all(0), z: all(0), vy: all(0), status: all('up'), hp: all(3), limp: all(0), hiding: all(-1), carry: all(-1), heldBy: all(-1), pose: all(Pose.stand), snared: all(0), guise: all(HIMSELF), caught: all(false), swings: all(0), speed: all(5), aim: all(0), bot: true, role };
  };
  t.people = [line('survivor', () => 0), line('killer', (k) => far((k - 100) * STEP))] as unknown as Track['people'];
  Object.assign(t, { length: LONG, over, told: true, gap: Array(LONG).fill(false), red: Array(LONG).fill(false) });
  change(t);
  return t;
}
const down = (t: Track, i: number, from: number, secs: number, hurt = true) => {
  for (let k = 0; k < Math.round(secs / STEP); k++) t.people[i].limp[from + k] = secs - k * STEP;
  if (hurt) for (let k = from; k < LONG; k++) t.people[i].hp[k]--;
};
const short = (kind: Kind, before = 1.7, after = 1.5): Moment => ({ kind, at: 10, from: 10 - before, to: 10 + after, who: [0, K], score: 7 });
/** Without the mend a scene is what it was. */
const scene = (t: Track, m: Moment): Moment => ((finder as { whole?: (t: Track, all: Moment[]) => Moment[] }).whole?.(t, [m]) ?? [m])[0];

describe('a scene of the reel', () => {
  let away: (s: number) => number;
  beforeAll(() => { away = (s) => (s < 0 ? 2 - s * 4 : 2 + s * 5); });

  it('has time before and after, whatever it is', () => {
    for (const kind of ['down', 'hit', 'unmasked', 'floored', 'theft', 'oops', 'gift', 'part', 'escape'] as Kind[]) {
      const m = scene(field(away), short(kind));
      expect(m.at - m.from, kind).toBeGreaterThanOrEqual(2.4);
      expect(m.to - m.at, kind).toBeGreaterThanOrEqual(1.9);
      expect(m.to - m.from, kind).toBeLessThan(11);
    }
  });

  it('shows the blow that follows the hook, and whoever was struck on their feet again', () => {
    const m = scene(field((s) => (s < 0 ? 11 : s < 2 ? 11 - s * 4.5 : 2 + (s - 2) * 5), (t) => { down(t, 0, 100, 0.8, false); down(t, 0, 119, 0.8); }), short('hook'));
    expect(m.to).toBeGreaterThan(11.9 + 0.8 + 0.4);
  });

  it('begins when he comes, and not in the middle of an earlier fall', () => {
    expect(scene(field(() => 5), short('down')).from).toBeLessThan(6.2);
    const m = scene(field(away, (t) => down(t, 0, 76, 0.7)), short('hit'));
    expect(m.from).toBeLessThan(7);
  });

  it('goes on until he is gone, but not for ever', () => {
    expect(scene(field((s) => (s < 3 ? 3 : 3 + (s - 3) * 8)), short('dodge')).to).toBeGreaterThan(14);
    expect(scene(field(() => 3), short('dodge')).to).toBeLessThan(16.5);
  });

  it('never shows what is not known, and stops before the match does', () => {
    const hole = scene(field(() => 3, (t) => { t.gap[125] = t.gap[80] = true; }), short('hit'));
    expect([hole.from, hole.to]).toEqual([expect.closeTo(8.1, 5), expect.closeTo(12.4, 5)]);
    const late = scene(field(() => 3, undefined, 109), { ...short('hit', 1.7, 0.8) });
    expect(late.to).toBeCloseTo(10.8, 5);
    // And something that one sees to its end is worth more.
    expect(late.score).toBeLessThan(6);
  });

  it('leaves what the show takes as it was', () => {
    const [t, m] = [field(away), short('hit')];
    scene(t, m);
    expect(m).toEqual(short('hit'));
  });

  it('shows whoever throws something from far off, and then whom it hits', async () => {
    await physicsReady;
    const { world } = new Game(people(3), 2, 0);
    const [a, b] = world.players;
    [a.role, b.role] = ['survivor', 'killer'];
    Object.assign(b, { x: a.x + 10, z: a.z, y: a.y });
    const shots = Array.from({ length: 140 }, (_, i): Shot => ({ time: 7 + i * 0.05, world: structuredClone(world), events: [] }));
    const m: Moment = { kind: 'floored', at: 10, from: 7.4, to: 12.7, who: [1, 0], score: 7 };
    const [piece] = await cut({ read: () => shots } as unknown as Tape, [m], world.players.map((p) => p.role), false, async () => () => true, () => undefined);
    expect(piece.look(8.5).to[0]).toBeLessThan(a.x + 5);
    expect(piece.look(10.5).to[0]).toBeGreaterThan(a.x + 5);
  });
});
