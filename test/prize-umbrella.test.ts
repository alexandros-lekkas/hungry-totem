/** The umbrella of the beach club: over the head on the way down, or once between them and him. */
import { beforeAll, describe, expect, it } from 'vitest';
import { Bots } from '../src/sim/bots';
import { GADGETS, uses } from '../src/sim/gadgets';
import { GONE, TICK, idleInput, type Game, type Input, type Player } from '../src/sim/game';
import { floorHeight, landHeight } from '../src/sim/island';
import { Pose, SINK, movePlayer } from '../src/sim/move';
import { physicsReady } from '../src/sim/physics';
import { REELS } from '../src/sim/umbrella';
import { LONG, meadow, moveTo, run, started } from './play';

beforeAll(() => physicsReady);

function set() {
  const game = started(3, 1);
  const { world } = game;
  const k = game.killer!;
  const p = world.players.find((q) => q.role !== 'killer')!;
  const at = meadow();
  world.players.forEach((q, i) => moveTo(q, at.x + i * 30, at.z - 30));
  moveTo(p, at.x, at.z);
  const item = world.items.find((i) => i.kind === 'coconut' && !i.fake)!;
  Object.assign(item, { kind: 'umbrella', loaded: false });
  game.putAway(item);
  p.gadget = item.id;
  return { game, k, p, item, at };
}
const drop = (p: Player, high: number) => Object.assign(p, { y: landHeight(p.x, p.z) + high, vx: 0, vy: 0, vz: 0, grounded: false, coyote: 0 });
const only = (game: Game, who: number, seconds: number, keys: Partial<Input>) => run(game, seconds, (id) => (id === who ? keys : {}));
/** Until they touch the ground, on their feet or flat on it, and how long that took. */
const land = (game: Game, p: Player, keys: Partial<Input> = {}) => { let t = 0; for (; !p.grounded && p.limp <= 0 && t < 30; t += TICK) only(game, p.id, TICK, keys); return t; };

describe('the umbrella', () => {
  it('opens by itself on a long way down, lands softly and folds', () => {
    const { game, p, item } = set();
    drop(p, 12);
    const t = land(game, p);
    expect(t).toBeGreaterThan(3.5);
    expect(t).toBeLessThan(7);
    expect([p.limp, p.hp, p.status]).toEqual([0, 3, 'up']);
    run(game, 0.1);
    expect([p.using, item.loaded, p.gadget]).toEqual([0, false, item.id]);
    // Without it the same fall ends on the back.
    p.gadget = -1;
    drop(p, 12);
    expect(land(game, p)).toBeLessThan(1.1);
    expect(p.limp).toBeGreaterThan(0);
  });

  it('stays shut on a small jump, and opens in one with R', () => {
    const { game, p } = set();
    only(game, p.id, TICK, { jump: true });
    let opened = false;
    for (let i = 0; i < 70; i++) { only(game, p.id, TICK, { jump: true }); opened ||= p.using > 0; }
    expect(opened).toBe(false);
    run(game, 0.2);
    only(game, p.id, 0.2, { jump: true });
    only(game, p.id, TICK, { gadget: true });
    expect(uses(p, 'umbrella')).toBe(true);
    expect(p.pose).toBe(Pose.stand);
  });

  it('is steered', () => {
    const { game, p, at } = set();
    drop(p, 12);
    land(game, p, { mx: 1 });
    expect(Math.abs(p.x - at.x)).toBeGreaterThan(9);
    expect(Math.abs(p.z - at.z)).toBeLessThan(1);
  });

  it('turns one blow aside from the front, breaks, and he reels. From behind it is no use', () => {
    for (const front of [true, false]) {
      const { game, k, p, item, at } = set();
      moveTo(k, at.x, at.z + (front ? 1.8 : -1.8));
      const yaw = front ? Math.PI : 0;
      only(game, p.id, TICK, { gadget: true, yaw: 0 });
      expect([uses(p, 'umbrella'), item.loaded]).toEqual([true, false]);
      p.safe = 0;
      only(game, k.id, TICK, { act: true, yaw });
      let reels = 0;
      for (let i = 0; i < 40; i++) { only(game, k.id, TICK, { yaw }); reels = Math.max(reels, k.stun); }
      expect(p.hp).toBe(front ? 3 : 2);
      expect(item.holder).toBe(GONE);
      expect(p.using).toBe(0);
      if (front) expect([p.gadget, reels > REELS - 0.05]).toEqual([-1, true]);
      expect(game.events.filter((e) => e.type === 'sound' && e.name === 'umbrellabreaks')).toHaveLength(front ? 1 : 0);
    }
  });

  it('turns the hook aside once', () => {
    const { game, k, p, item, at } = set();
    game.world.killerLook = 'fisherman';
    moveTo(k, at.x, at.z + 6);
    only(game, p.id, TICK, { gadget: true, yaw: 0 });
    only(game, k.id, TICK, { feed: true, yaw: Math.PI });
    only(game, k.id, 1.2, { yaw: Math.PI });
    const hook = game.events.find((e) => e.type === 'hook');
    expect(hook).toMatchObject({ hit: -1 });
    expect([p.limp, p.gadget, item.holder]).toEqual([0, -1, GONE]);
  });

  it('sails the same on the page of a guest', () => {
    const { game, p } = set();
    drop(p, 14);
    only(game, p.id, 0.8, {});
    const own = JSON.parse(JSON.stringify(p));
    for (const key of ['x', 'y', 'z', 'vx', 'vy', 'vz']) own[key] = Math.round(own[key] * 1000) / 1000;
    for (let i = 0; i < 90; i++) {
      const input = { ...idleInput(1), mx: 0.8, mz: 0.3, here: true };
      movePlayer(own, input, TICK, false, false);
      game.drive(p, input);
      game.step();
    }
    expect(p.vy).toBeCloseTo(-SINK, 1);
    expect(Math.hypot(own.x - p.x, own.y - p.y, own.z - p.z)).toBeLessThan(0.03);
    expect(p.y).toBeGreaterThan(floorHeight(p.x, p.z, p.y, 0.3));
    expect(GADGETS).toHaveProperty('umbrella', 4);
  });

  it.runIf(LONG)('is put to use by computers, and their match still ends', () => {
    // They open it only face to face with him, and in many a match nobody ever stands like that: so several, until one has.
    let opened = 0;
    for (let seed = 1; seed <= 16 && !opened; seed++) {
      const game = started(3, seed);
      const { world } = game;
      for (const q of world.players) {
        q.bot = true;
        if (q.role === 'killer' || q.gadget >= 0) continue;
        const item = world.items.find((i) => i.kind === 'coconut' && !i.fake && i.holder === -1)!;
        Object.assign(item, { kind: 'umbrella', loaded: false });
        game.putAway(item);
        q.gadget = item.id;
      }
      const bots = new Bots(game, seed);
      while (world.phase !== 'over' && world.time < 1800) {
        for (const q of world.players) game.drive(q, bots.think(q));
        game.step();
        for (const e of game.events.splice(0)) {
          if (e.type === 'ping') bots.hear(e);
          if (e.type === 'sound' && e.name === 'umbrellaopens') opened++;
        }
      }
      expect(world.phase, `match ${seed}`).toBe('over');
      game.physics.free();
    }
    expect(opened).toBeGreaterThan(0);
  });
});
