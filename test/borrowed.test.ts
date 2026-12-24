/** In a borrowed face the Clown gives himself away by what he does, never by a slip of ours. */
import { beforeAll, describe, expect, it } from 'vitest';
import { Emote } from '../src/sim/emotes';
import type { Game } from '../src/sim/game';
import { masked } from '../src/sim/gimmick';
import { HIDING_SPOTS, PIER, dist } from '../src/sim/island';
import { Pose } from '../src/sim/move';
import { physicsReady } from '../src/sim/physics';
import { meadow, moveTo, run, started, tap } from './play';

beforeAll(() => physicsReady);

/** The Clown with somebody close by and the rest far off, in a borrowed face. */
function disguised(n = 4): Game {
  const g = started(n);
  g.world.killerLook = 'clown';
  const at = meadow();
  g.world.players.forEach((q, i) => moveTo(q, at.x + (i === 0 ? 0 : i === 1 ? 6 : 50 + i * 4), at.z));
  tap(g, 0, { feed: true, yaw: Math.PI / 2 });
  expect(masked(g.world.players[0])).toBe(true);
  return g;
}

describe('in a borrowed face', () => {
  it('has only the gestures a friend has', () => {
    const g = disguised();
    const [k] = g.world.players;
    run(g, 0.5);
    tap(g, 0, { emote: Emote.own });
    run(g, 0.2);
    expect(k.emote).toBe(0);
    tap(g, 0, { emote: Emote.wave });
    run(g, 0.2);
    expect(k.emote).toBe(Emote.wave);
    expect(masked(k)).toBe(true);
    g.physics.free();
  });

  it('is as deep in the water as a friend', () => {
    const g = disguised();
    const [k, a] = g.world.players;
    const [s, c] = [Math.sin(PIER.yaw), Math.cos(PIER.yaw)];
    for (const [q, side] of [[k, 0], [a, 4]] as const) {
      moveTo(q, PIER.x + s * 45 + c * side, PIER.z + c * 45 - s * side);
      q.y = -1;
    }
    run(g, 2, (id) => (id < 2 ? { mx: s, mz: c, yaw: PIER.yaw } : {}));
    expect(masked(k)).toBe(true);
    expect([k.pose, a.pose]).toEqual([Pose.swim, Pose.swim]);
    expect(k.y).toBeCloseTo(a.y, 1);
    g.physics.free();
  });

  it('is over once he drags somebody out of hiding, and not when he looks in vain', () => {
    const g = disguised();
    const [k, a] = g.world.players;
    const spot = HIDING_SPOTS.findIndex((h, i) => HIDING_SPOTS.every((o, j) => i === j || dist(o, h) > 4) && g.world.items.every((o) => dist(o, h) > 4));
    const h = HIDING_SPOTS[spot];
    moveTo(k, h.x + 1, h.z);
    tap(g, 0, { use: true, tapUse: true });
    expect(masked(k)).toBe(true);
    Object.assign(a, { x: h.x, y: h.y, z: h.z, hiding: spot });
    moveTo(k, h.x + 1, h.z);
    tap(g, 0, { use: true, tapUse: true });
    expect(a.hiding).toBe(-1);
    expect(a.hp).toBe(2);
    expect(masked(k)).toBe(false);
    g.physics.free();
  });
});
