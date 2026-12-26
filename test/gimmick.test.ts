import { beforeAll, describe, expect, it } from 'vitest';
import { asSeen, lush, masked, SUNK, UNSEEN } from '../src/sim/gimmick';
import { DECOR, PIER, dist, landHeight } from '../src/sim/island';
import { Pose } from '../src/sim/move';
import { physicsReady } from '../src/sim/physics';
import { packFrame } from '../src/net/wire';
import { meadow, moveTo, run, started, tap } from './play';

beforeAll(() => physicsReady);

describe('what each killer can do', () => {
  it('lets the Clown pass for somebody else until he strikes', () => {
    const g = started(4);
    const w = g.world;
    w.killerLook = 'clown';
    const [k, a, b, c] = w.players;
    const at = meadow();
    moveTo(k, at.x, at.z);
    moveTo(a, at.x + 1.6, at.z);
    moveTo(b, at.x + 60, at.z);
    moveTo(c, at.x + 8, at.z);
    tap(g, 0, { feed: true, yaw: Math.PI / 2 });
    expect(masked(k)).toBe(true);
    // Never the one he stands beside.
    expect(k.guise).not.toBe(a.look);
    expect(g.events.some((e) => e.type === 'sound' && e.name === 'poof')).toBe(true);
    const seen = asSeen(w, 1);
    expect(seen.eyes.players[0]).toMatchObject({ role: 'survivor', look: k.guise, name: '' });
    expect(dist(seen.signs.players[0], a)).toBeGreaterThan(1000);
    // Running does not give him away by mistake: in a face he walks.
    run(g, 0.5, (id) => (id === 0 ? { yaw: Math.PI / 2, sprint: true } : {}));
    let left = 0, hit = 0;
    for (let t = 0; t < 1.2; t += 1 / 60) {
      tap(g, 0, { act: t === 0, yaw: Math.PI / 2 });
      if (!masked(k)) left ||= t + 1 / 60;
      if (a.hp < 3) hit ||= t;
    }
    expect(left).toBeGreaterThan(0);
    expect(hit - left).toBeGreaterThan(0.33);
    expect(hit - left).toBeLessThan(0.5);
    g.physics.free();
  });

  it('hides the Hermit only while he stands still among plants, away from lanterns', () => {
    const g = started(3);
    const w = g.world;
    w.killerLook = 'hermit';
    const [k, a, b] = w.players;
    const bush = DECOR.find((d) => d.kind === 'bush' && landHeight(d.x, d.z) > 1 && lush({ x: d.x + 1.3, z: d.z }) && w.props.every((p) => dist(p, d) > 4))!;
    for (const q of [a, b]) moveTo(q, bush.x + 40, bush.z);
    moveTo(k, bush.x + 1.3, bush.z);
    run(g, 1.5);
    expect(k.guise).toBe(UNSEEN);
    expect(asSeen(w, 1).eyes.players[0].status).toBe('escaped');
    // He himself, and the dead, see what is true.
    expect(asSeen(w, 0).eyes).toBe(w);
    a.status = 'ghost';
    expect(asSeen(w, 1).eyes).toBe(w);
    a.status = 'up';
    run(g, 0.4, (id) => (id === 0 ? { mx: 1 } : {}));
    expect(k.guise).toBe(-1);
    expect(k.load).toBeGreaterThan(1.1);
    run(g, 2, (id) => (id === 0 ? { mx: 1 } : {}));
    expect(k.load).toBeCloseTo(1);
    g.physics.free();
  });

  it('makes the Fisherman quick in the sea and nowhere to be heard', () => {
    const g = started(3);
    const w = g.world;
    w.killerLook = 'fisherman';
    const k = w.players[0];
    const [s, c] = [Math.sin(PIER.yaw), Math.cos(PIER.yaw)];
    const from = { x: PIER.x + s * 45, z: PIER.z + c * 45 };
    moveTo(k, from.x, from.z);
    k.y = -1.7;
    run(g, 1.5, (id) => (id === 0 ? { mx: -s, mz: -c, yaw: PIER.yaw + Math.PI } : {}));
    expect(k.pose).toBe(Pose.swim);
    expect(k.guise).toBe(SUNK);
    expect(k.speed).toBeGreaterThan(6);
    g.physics.free();
  });

  it('says the same to everybody whoever the traitor is', () => {
    const bytes = [1, 2].map((traitor) => {
      const g = started(4);
      g.world.killerLook = 'clown';
      g.world.players[traitor].role = 'traitor';
      tap(g, 0, { feed: true });
      const said = JSON.stringify(packFrame(g.world, 3));
      g.physics.free();
      return said;
    });
    expect(bytes[0]).toBe(bytes[1]);
  });
});
