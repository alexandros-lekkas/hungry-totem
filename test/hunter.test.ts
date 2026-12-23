import { beforeAll, describe, expect, it } from 'vitest';
import { Game, KILLER_WAIT, TICK, idleInput, type Player } from '../src/sim/game';
import { dist } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { MISS, bound, carries, waking } from '../src/sim/prowl';
import { handOffer } from '../src/sim/offer';
import { meadow, moveTo, people, run, started, tap } from './play';

beforeAll(() => physicsReady);

/** Runs straight at whoever is nearest, clicking. */
const chase = (g: Game, k: Player) => {
  const q = g.world.players.filter((o) => o !== k).sort((a, b) => dist(a, k) - dist(b, k))[0];
  const yaw = Math.atan2(q.x - k.x, q.z - k.z);
  return { mx: Math.sin(yaw), mz: Math.cos(yaw), sprint: true, yaw, act: Math.floor(g.world.time * 8) % 2 === 0, feed: true };
};

describe('playing the killer', () => {
  it('lets a person move from the first second, and ties up only computers and longer waits', () => {
    const g = new Game(people(3), 1);
    g.world.phase = 'play';
    const k = g.world.players[0];
    expect(waking(g.world)).toBe(true);
    expect(bound(g.world, k)).toBe(false);
    const from = { x: k.x, z: k.z };
    run(g, 3, (id) => (id === 0 ? { mx: 1, mz: 0 } : {}));
    expect(dist(k, from)).toBeGreaterThan(0.8);
    expect(bound(g.world, { ...k, bot: true })).toBe(true);
    g.world.killerWait = KILLER_WAIT + 5;
    expect(bound(g.world, k)).toBe(true);
  });

  it('keeps the head start: nobody is hurt while he wakes', () => {
    let nearest = 99;
    for (let map = 1; map <= 12; map++) {
      const g = new Game(people(5), map);
      const w = g.world;
      w.phase = 'play';
      const k = w.players[0];
      while (w.killerWait > 0) {
        for (const p of w.players) g.drive(p, { ...idleInput(p.aim), ...(p === k ? chase(g, k) : {}) });
        g.step();
        nearest = Math.min(nearest, ...w.players.filter((q) => q !== k).map((q) => dist(q, k)));
      }
      expect(w.players.every((p) => p.hp === 3), `island ${map}`).toBe(true);
      g.physics.free();
    }
    console.log('nearest while waking', nearest.toFixed(1));
  });

  it('cannot harm even somebody beside him until he is awake, and can at once after', () => {
    for (const look of ['fisherman', 'clown', 'hermit'] as const) {
      const g = started(2);
      const w = g.world;
      const [k, q] = w.players;
      w.killerLook = look;
      const at = meadow();
      const beside = () => { moveTo(k, at.x, at.z); moveTo(q, at.x + 1.5, at.z); k.aim = Math.PI / 2; };
      w.killerWait = 6;
      beside();
      run(g, 5.5, (id) => {
        const on = Math.floor(w.time * 8) % 2 === 0;
        return id === 0 ? { act: on, feed: on, grab: !on, tapUse: on, sprint: true, mx: 1, yaw: Math.PI / 2 } : {};
      });
      expect([q.hp, q.limp, q.heldBy, k.trick], look).toEqual([3, 0, -1, 0]);
      w.killerWait = 0;
      beside();
      tap(g, 0, { act: true, yaw: Math.PI / 2 });
      run(g, 0.5);
      expect(q.hp, look).toBe(2);
    }
  });

  it('makes a miss cost time and speed', () => {
    const g = started(2);
    const [k, q] = g.world.players;
    const at = meadow();
    moveTo(k, at.x, at.z);
    moveTo(q, at.x + 40, at.z);
    tap(g, 0, { act: true });
    run(g, 0.35);
    expect(k.load).toBeLessThan(0.7);
    expect(k.cooldown).toBeGreaterThan(1.1 - 0.35 + MISS - 0.1);
    run(g, MISS + 0.1);
    expect(k.load).toBe(1);
  });

  it('gets him up sooner when he taps jump, but not at once', () => {
    const lies = (taps: boolean) => {
      const g = started(2);
      const k = g.world.players[0];
      k.limp = 2.4;
      let t = 0;
      while (k.limp > 0 && t < 5) {
        const jump = taps && Math.floor(t * 8) % 2 === 0;
        run(g, TICK, (id) => (id === 0 ? { jump } : {}));
        t += TICK;
      }
      return t;
    };
    const [still, tapping] = [lies(false), lies(true)];
    expect(tapping).toBeLessThan(still - 0.6);
    expect(tapping).toBeGreaterThan(0.95);
  });

  it('hears a runner far off, and somebody quiet only close by', () => {
    const g = started(2);
    const q = g.world.players[1];
    const at = (speed: number, hiding = -1) => carries(g.world, { ...q, speed, hiding });
    expect(at(6)).toBeGreaterThan(at(3));
    expect(at(3)).toBeGreaterThan(at(0));
    expect(at(0)).toBeGreaterThan(at(0, 2));
    expect(carries(g.world, { ...q, status: 'down' })).toBe(0);
  });

  it('shows the sign to hit only when the blow would land', () => {
    const g = started();
    const [k, q] = g.world.players;
    const at = meadow();
    moveTo(k, at.x, at.z);
    moveTo(q, at.x, at.z + 2.4);
    Object.assign(k, { aim: 0, vx: 0, vz: 0 });
    Object.assign(q, { vx: 0, vz: 0, safe: 0 });
    expect(k.role).toBe('killer');
    expect(handOffer(g.world, k)?.does).toBe('swipe');
    q.vz = 5;
    expect(handOffer(g.world, k)).toBeUndefined();
    Object.assign(q, { vz: 0, safe: 2 });
    expect(handOffer(g.world, k)).toBeUndefined();
  });
});
