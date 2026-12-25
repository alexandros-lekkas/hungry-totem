import { describe, expect, it } from 'vitest';
import { BANK, render } from '../src/audio/bank';
import { loudness, peak, seeded } from '../src/audio/dsp';
import { Foley } from '../src/audio/foley';
import { wallOf } from '../src/audio/ground';
import type { Mixer } from '../src/audio/mixer';
import { TICK } from '../src/sim/game';
import { BLOCKS } from '../src/sim/island';
import { Pose } from '../src/sim/move';
import { meadow, moveTo, started } from './play';

const WALLS = ['hands-planks', 'hands-stone', 'hands-big', 'haul', 'haul-big', 'sole-planks', 'sole-stone'];

/** The names that are heard while one body goes through these poses, seen by a friend. */
function heard(who: 'friend' | 'killer', poses: number[]) {
  const g = started(3);
  const at = meadow();
  g.world.players.forEach((p, i) => moveTo(p, at.x + i * 4, at.z));
  const people = g.world.players.filter((p) => p.role !== 'killer');
  const p = who === 'killer' ? g.killer! : people[1];
  Object.assign(p, { hiding: -1 });
  const played: string[] = [];
  const mix = { ear: { x: at.x, y: 0, z: at.z, yaw: 0 }, now: 0, light: false, duck() {}, hush() {}, play: (name: string) => void played.push(name) };
  const foley = new Foley(mix as unknown as Mixer);
  for (const pose of [Pose.stand, ...poses, ...poses.slice(-1)]) {
    Object.assign(p, { pose, grounded: pose === Pose.stand });
    g.world.time += TICK;
    foley.update(TICK, g.world, g.world.players.indexOf(people[0]));
  }
  return played.filter((n) => n === 'climb' || WALLS.includes(n));
}

describe('walls, heard', () => {
  it('slaps two hands on, then hauls, and he does it heavier', () => {
    expect(heard('friend', [Pose.hang, Pose.climb])).toEqual([expect.stringMatching(/^hands-(planks|stone)$/), 'haul']);
    expect(heard('killer', [Pose.hang, Pose.climb])).toEqual(['hands-big', 'haul-big']);
  });
  it('keeps the old climb for a low edge, and puts one sole on the wall', () => {
    expect(heard('friend', [Pose.climb])).toEqual(['climb']);
    expect(heard('friend', [Pose.kick])).toEqual([expect.stringMatching(/^sole-(planks|stone)$/)]);
  });
  it('knows wood from stone', () => {
    const found = new Set(BLOCKS.filter((b) => b.hy > 0.8).map((b) => wallOf({ x: b.x, y: b.y - 1, z: b.z - 0.75, yaw: 0 })));
    expect([...found].sort()).toEqual(['planks', 'stone']);
  });
  it('comes out at the level written down', () => {
    for (const n of WALLS) for (let k = 0; k < BANK[n].takes!; k++) {
      const x = render(n, k, seeded(5 + k));
      expect(peak(x), n).toBeLessThan(0.95);
      expect(Math.abs(loudness(x) - BANK[n].lufs), n).toBeLessThan(1.5);
    }
  });
});
