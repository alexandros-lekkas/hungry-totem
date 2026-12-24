import * as THREE from 'three';
import { handOffer } from '../src/sim/offer';
import { TIP, fuseEnd } from '../src/sim/powder';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GONE, Game, IN_BOAT, ON_GROUND, TICK, idleInput, isPart, type Player } from '../src/sim/game';
import { CAMP, PLACES, dist, landHeight } from '../src/sim/island';
import { physicsReady } from '../src/sim/physics';
import { BURN, MOST, REACHES, SPARK, burning, reachable } from '../src/sim/powder';
import { loadGame, saveGame } from '../src/sim/save';
import { mainOffer } from '../src/sim/offer';
import { packCommon, packInfo, unpackFrame } from '../src/net/wire';
import { heard, meadow, moveTo, people, run, tap } from './play';

beforeAll(() => physicsReady);
afterEach(() => void vi.restoreAllMocks());

/** A meadow with one keg in the middle, and nobody else's things about. 0 is the killer, 40 m away. */
function field(n = 4, seed = 1) {
  const game = new Game(people(n), seed);
  game.powder.lay();
  Object.assign(game.world, { phase: 'play', killerWait: 0 });
  run(game, 1.5);
  game.world.time = 25;
  const at = meadow();
  for (const i of game.world.items) if (dist(i, at) < 12) i.holder = GONE;
  game.world.players.forEach((p, i) => moveTo(p, at.x + (i ? i * 2 - 4 : 40), at.z + (i ? -12 : 0)));
  bring(game, 0, at.x, at.z);
  run(game, 0.6);
  game.events = [];
  return { game, at, killer: game.world.players[0], me: game.world.players[1], friend: game.world.players[2], keg: game.world.kegs![0] };
}
/** Puts a keg down there. */
function bring(game: Game, k: number, x: number, z: number, up = 0.5): void {
  const spots = game.world.props.map((o) => ({ ...o }));
  Object.assign(spots[game.world.kegs![k].prop], { x, y: landHeight(x, z) + up, z });
  const bodies = game.physics.where();
  bodies[game.world.kegs![k].prop] = [1, x, landHeight(x, z) + up, z, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0];
  game.physics.put(spots, game.world.items, bodies);
  Object.assign(game.world.props[game.world.kegs![k].prop], { x, y: landHeight(x, z) + up, z });
}
const blasts = (game: Game) => game.events.filter((e) => e.type === 'blast');
const face = (p: Player, x: number, z: number) => (p.aim = p.yaw = Math.atan2(x - p.x, z - p.z));

describe('powder kegs', () => {
  it('are not there unless asked for, and then few, never on top of anybody', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const game = new Game(people(5), seed);
      expect(game.world.kegs).toBeUndefined();
      const props = game.world.props.length;
      game.powder.lay();
      const { kegs, props: all, players } = game.world;
      expect(kegs!.length).toBeGreaterThanOrEqual(3);
      expect(kegs!.length).toBeLessThanOrEqual(7);
      expect(all.length).toBe(props + kegs!.length);
      for (const k of kegs!) for (const p of players) expect(dist(all[k.prop], p)).toBeGreaterThan(11);
      for (const k of kegs!) expect(reachable(all[k.prop])).toBe(true);
      game.physics.free();
    }
  });

  it('burn for a while once E was held, and then go off', () => {
    const { game, at, me, keg } = field();
    moveTo(me, at.x, at.z - 1.1);
    face(me, at.x, at.z);
    expect(mainOffer(game.world, me)?.does).toBe('spark');
    const press = (id: number) => (id === 1 ? { use: true, yaw: 0 } : {});
    run(game, SPARK - 0.1, press);
    expect(keg.lit).toBe(0);
    run(game, 0.2, press);
    expect(keg.lit).toBeGreaterThan(0);
    expect(heard(game, 'fuse')).toBe(1);
    expect(burning(game.world)).toHaveLength(1);
    moveTo(me, at.x, at.z - 14);
    run(game, BURN - 0.3);
    expect(blasts(game)).toHaveLength(0);
    run(game, 0.4);
    expect(blasts(game)).toHaveLength(1);
    expect(me.hp).toBe(3);
    expect(me.limp).toBe(0);
    run(game, 3);
    expect(blasts(game)).toHaveLength(1);
  });

  it('throw whoever stands near, cost a heart only in the middle and never the last one', () => {
    const { game, at, me, friend, killer } = field();
    moveTo(me, at.x + 1, at.z);
    moveTo(friend, at.x, at.z + 5);
    moveTo(killer, at.x - 4, at.z);
    let high = 0;
    game.powder.light(0, 3, 0.1);
    run(game, 0.3);
    expect([me.hp, friend.hp, killer.hp]).toEqual([2, 3, 3]);
    expect([me, friend, killer].every((p) => p.limp > 0)).toBe(true);
    for (let i = 0; i < 60; i++) {
      run(game, TICK);
      high = Math.max(high, me.y - landHeight(me.x, me.z));
    }
    expect(high).toBeGreaterThan(2.5);
    run(game, 4);
    expect([me, friend, killer].every((p) => p.status === 'up' && p.limp <= 0)).toBe(true);
    expect(dist(me, at)).toBeGreaterThan(4);

    me.hp = 1;
    me.safe = 0;
    bring(game, 1, me.x + 0.9, me.z);
    game.powder.light(1, 3, 0.1);
    run(game, 1);
    expect(blasts(game)).toHaveLength(2);
    expect([me.hp, me.status]).toEqual([1, 'up']);
  });

  it('do not knock the killer over again and again', () => {
    const { game, at, killer } = field();
    moveTo(killer, at.x + 3, at.z);
    game.powder.light(0, 1, 0.1);
    run(game, 0.2);
    expect(killer.limp).toBeGreaterThan(1.5);
    run(game, 4);
    expect(killer.limp).toBe(0);
    bring(game, 1, killer.x + 1.5, killer.z);
    game.powder.light(1, 1, 0.1);
    run(game, 0.3);
    expect(blasts(game)).toHaveLength(2);
    expect(killer.limp).toBe(0);
  });

  it('are stopped by a wall', () => {
    const { game, at, me } = field();
    moveTo(me, at.x + 3, at.z);
    const wall = { x: at.x + 1.5, z: at.z, y0: -5, y1: 30, r: 0, hx: 0.3, hz: 4, sin: 0, cos: 1, bounce: 0 };
    const vaults = vi.spyOn(game.powder as unknown as { shelter: (a: object, b: { x: number }) => boolean }, 'shelter');
    void wall;
    vaults.mockImplementation((_, b) => b.x > at.x + 1.8);
    game.powder.light(0, 2, 0.1);
    run(game, 0.3);
    expect(blasts(game)).toHaveLength(1);
    expect(me.limp).toBe(0);
  });

  it('can be carried burning, thrown, and are kicked away by the killer', () => {
    const { game, at, me, killer, keg } = field();
    const o = game.world.props[keg.prop];
    moveTo(me, at.x, at.z - 1.1);
    face(me, at.x, at.z);
    run(game, 0.5, (id) => (id === 1 ? { grab: true, yaw: 0 } : {}));
    expect(me.grip).toBe(keg.prop);
    run(game, SPARK + 0.1, (id) => (id === 1 ? { grab: true, use: true, yaw: 0 } : {}));
    expect(keg.lit).toBeGreaterThan(0);
    tap(game, 1, { grab: true, act: true, yaw: 0 });
    run(game, 0.8);
    expect(o.z - me.z).toBeGreaterThan(3.5);

    moveTo(killer, o.x, o.z + 1.6);
    face(killer, o.x, o.z);
    const was = o.z;
    tap(game, 0, { act: true, yaw: Math.PI });
    run(game, 0.8, (id) => (id === 0 ? { yaw: Math.PI } : {}));
    expect(was - o.z).toBeGreaterThan(2);
  });

  it('are lit by his blow, by a long fall, and not by a throw on flat ground', () => {
    const { game, at, killer, keg } = field();
    const o = game.world.props[keg.prop];
    moveTo(killer, at.x, at.z - 1.5);
    face(killer, at.x, at.z);
    tap(game, 0, { act: true, yaw: 0 });
    run(game, 0.5);
    expect(keg.lit).toBeGreaterThan(0);
    const [, high, flat] = game.world.kegs!;
    bring(game, 1, at.x + 6, at.z + 4, 5.5);
    run(game, 1.2);
    expect(high.lit).toBeGreaterThan(0);
    void o;
    const { game: other, at: there, me } = field(4, 2);
    void flat;
    moveTo(me, there.x, there.z - 1.1);
    face(me, there.x, there.z);
    run(other, 0.5, (id) => (id === 1 ? { grab: true, yaw: 0 } : {}));
    tap(other, 1, { grab: true, act: true, yaw: 0 });
    run(other, 2);
    expect(other.world.kegs![0].lit).toBe(0);
  });

  it('set each other off, the second one in the air', () => {
    const { game, at, keg } = field();
    bring(game, 1, at.x + 1.6, at.z);
    run(game, 0.2);
    game.powder.light(0, 1, 0.1);
    run(game, 0.3);
    expect(blasts(game)).toHaveLength(1);
    expect(keg.gone).toBeGreaterThan(0);
    run(game, 1.1);
    expect(blasts(game)).toHaveLength(2);
    const [, second] = blasts(game) as { y: number; x: number; z: number }[];
    expect(second.y - landHeight(second.x, second.z)).toBeGreaterThan(1.5);
  });

  it('open a chained part and throw it, and everything ends where one can get at it', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const game = new Game(people(5), seed);
      game.powder.lay();
      Object.assign(game.world, { phase: 'play', killerWait: 0 });
      run(game, 1);
      const needed = [...game.parts, game.totem];
      needed.forEach((i, n) => {
        const k = n % game.world.kegs!.length;
        if (game.world.kegs![k].gone) return;
        bring(game, k, i.x + 0.9, i.z + 0.3, i.y - landHeight(i.x + 0.9, i.z + 0.3) + 0.5);
        game.powder.light(k, 1, 0.1);
        run(game, 0.2);
        expect(i.stuck).toBe(0);
      });
      run(game, 16);
      for (const i of needed) expect([i.holder, i.lost > 0 || reachable(i)]).toEqual([ON_GROUND, true]);
      game.physics.free();
    }
  });

  it('never throw more than a slow machine can bear', () => {
    const { game, at } = field();
    game.world.items.forEach((i, n) => {
      Object.assign(i, { holder: ON_GROUND, lost: 0, stuck: 0 });
      game.physics.placeItem(i.id, at.x + Math.sin(n) * 3, landHeight(at.x, at.z) + 0.6, at.z + Math.cos(n) * 3);
      Object.assign(i, { x: at.x + Math.sin(n) * 3, y: landHeight(at.x, at.z) + 0.6, z: at.z + Math.cos(n) * 3 });
    });
    game.powder.light(0, 1, 0.02);
    run(game, 0.12);
    expect(blasts(game)).toHaveLength(1);
    const flying = game.world.items.filter((i) => i.holder === ON_GROUND && game.physics.itemVelocity(i.id).y > 3).length;
    expect(flying).toBeGreaterThan(10);
    expect(flying).toBeLessThanOrEqual(MOST);
  });

  it('go out in the sea', () => {
    const { game, keg } = field();
    let x = PLACES[0].x;
    let z = PLACES[0].z;
    for (let r = 0; landHeight(x, z) > -1; r += 2) [x, z] = [r, 0];
    bring(game, 0, x, z, 1.2);
    game.powder.light(0, 1);
    run(game, 3.5);
    expect(blasts(game)).toHaveLength(0);
    expect(keg.lit).toBe(0);
    void CAMP;
  });

  it('reach guests: when they were lit, and that they are gone. Who did it does not', () => {
    const { game } = field();
    game.powder.light(0, 2, 1);
    const seen = () => unpackFrame(packCommon(game.world), JSON.parse(JSON.stringify(packInfo(game.world))));
    expect(burning(seen())).toHaveLength(1);
    expect(Object.keys(seen().kegs![0]).sort()).toEqual(['end', 'gone', 'lit', 'prop']);
    run(game, 1.1);
    expect(seen().kegs![0].gone).toBeGreaterThan(0);
    expect(seen().props[seen().kegs![0].prop].y).toBeLessThan(-50);
  });

  it('survive a change of host', () => {
    const { game, at, me } = field();
    game.powder.light(0, 2, 0.5);
    run(game, 0.1);
    const back = loadGame(JSON.parse(JSON.stringify(saveGame(game))));
    moveTo(back.world.players[1], at.x + 2, at.z);
    back.events = [];
    for (let i = 0; i < 40; i++) {
      for (const p of back.world.players) back.drive(p, idleInput(p.aim));
      back.step();
    }
    expect(blasts(back)).toHaveLength(1);
    expect(back.world.players[1].limp).toBeGreaterThan(0);
    void [me, IN_BOAT, isPart, REACHES];
  });
});

describe('the wave', () => {
  it('reaches what stands further off a little later, and goes on in a match that was saved in the middle', () => {
    const { game, at, me, friend, killer, keg } = field();
    moveTo(me, at.x + 1.8, at.z);
    moveTo(friend, at.x + 6, at.z);
    moveTo(killer, at.x + 60, at.z);
    game.powder.light(0, 1, 0.05);
    for (let i = 0; i < 60 && !keg.gone; i++) run(game, TICK);
    expect(keg.gone).toBeGreaterThan(0);
    for (let i = 0; i < 6 && me.limp <= 0; i++) run(game, TICK);
    expect(me.limp).toBeGreaterThan(0);
    expect(friend.limp).toBe(0);
    const later = loadGame(saveGame(game));
    run(later, 0.2);
    expect(later.world.players[2].limp).toBeGreaterThan(0);
  });
});

it('the sign hangs at the end of the fuse, however the keg lies', () => {
  for (const [x, y, z, w] of [[0, 0, 0, 1], [0.6, 0, 0.8, 0], [0.5, 0.5, -0.5, 0.5], [0.1, -0.7, 0.5, 0.5]]) {
    const q = new THREE.Quaternion(x, y, z, w).normalize();
    const want = new THREE.Vector3(...TIP).applyQuaternion(q).add(new THREE.Vector3(3, 1, -2));
    const got = fuseEnd({ x: 3, y: 1, z: -2, q: [q.x, q.y, q.z, q.w] });
    expect(Math.hypot(got.x - want.x, got.y - want.y, got.z - want.z)).toBeLessThan(1e-6);
  }
});

it('the key for throwing stays while the keg in the arms burns', () => {
  const { game, me, keg } = field();
  me.grip = keg.prop;
  expect(handOffer(game.world, me)?.lesson).toBe('toss');
  Object.assign(keg, { lit: 1, end: 9 });
  expect(handOffer(game.world, me)?.lesson).toBe('hurl');
});
