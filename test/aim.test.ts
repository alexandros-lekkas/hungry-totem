/** Aiming the musket: hold on, it comes up to the cheek, and the ball goes where the dot is. */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GONE, TICK, type Game, type Item, type Player } from '../src/sim/game';
import { dist, landHeight } from '../src/sim/island';
import { AIMS, FUSE } from '../src/sim/move';
import { KNEEL, RAM, SPREAD } from '../src/sim/musket';
import { physicsReady } from '../src/sim/physics';
import { packFrame, packInfo, unpackFrame } from '../src/net/wire';
import { Aiming } from '../src/render/aiming';
import { Browser, FakeNet, run as runAll } from './fakenet';
import { meadow, moveTo, run, sameLuck, started, tap } from './play';

beforeAll(() => physicsReady);
afterEach(() => void (vi.useRealTimers(), vi.restoreAllMocks()));

const gun = (game: Game): Item => game.world.items.find((i) => i.kind === 'musket')!;
function give(game: Game, p: Player, loaded = true): void {
  game.physics.takeItem(gun(game).id);
  Object.assign(gun(game), { holder: p.id, loaded });
  p.carry = gun(game).id;
}
/** 1 has the musket and looks along +z, the killer 0 stands before them, `far` metres off. */
function armed(far = 8) {
  const game = started(3);
  const at = meadow();
  const [killer, me, friend] = game.world.players;
  for (const i of game.world.items) if (dist(i, at) < 12) i.holder = GONE;
  moveTo(me, at.x, at.z - 5);
  moveTo(killer, at.x, at.z - 5 + far);
  moveTo(friend, at.x + 6, at.z - 6);
  me.aim = me.yaw = 0;
  give(game, me);
  return { game, me, killer, friend, at };
}
const only = (id: number, keys: object) => (who: number) => (who === id ? keys : {});

describe('aiming', () => {
  it('holds it up as long as the hands hold on, loaded or not, and walks slowly', () => {
    for (const loaded of [true, false]) {
      const { game, me } = armed(20);
      gun(game).loaded = loaded;
      run(game, 0.5, only(1, { mx: 1, sprint: true }));
      const quick = me.speed;
      run(game, 0.5, only(1, { mx: 1, sprint: true, grab: true, pitch: 0.2 }));
      expect(me.grip).toBe(AIMS);
      expect(me.tilt).toBe(0.2);
      expect(me.speed).toBeLessThan(quick * 0.45);
      expect(me.speed).toBeGreaterThan(1.5);
      // It faces the way it aims, not the way it walks.
      expect(Math.abs(me.yaw)).toBeLessThan(0.05);
      run(game, 0.1);
      expect(me.grip).toBe(-1);
      expect(me.carry).toBe(gun(game).id);
      game.physics.free();
    }
  });

  it('is not for the killer, and without a gun the hands grab as ever', () => {
    const { game, me, killer, friend } = armed(20);
    me.carry = -1;
    give(game, killer);
    run(game, 0.2, only(0, { grab: true }));
    expect(killer.grip).toBe(-1);
    moveTo(friend, me.x, me.z + 1);
    run(game, 0.2, only(1, { grab: true }));
    expect(me.grip).toBe(1002);
  });

  it('dropped while aiming, the same hand grabs nothing else', () => {
    const { game, me, friend } = armed(20);
    moveTo(friend, me.x, me.z + 1);
    run(game, 0.2, only(1, { grab: true }));
    tap(game, 1, { grab: true, drop: true });
    run(game, 0.3, only(1, { grab: true }));
    expect([me.carry, me.grip]).toEqual([-1, -1]);
    // The gun fell on their feet: up again first.
    run(game, 2);
    moveTo(friend, me.x, me.z + 1);
    run(game, 0.2, only(1, { grab: true }));
    expect(me.grip).toBe(1002);
  });

  it('ends with a blow, a fall, a jump, water and a hiding place', () => {
    const stops: [string, (p: Player) => void][] = [
      ['stun', (p) => (p.stun = 1)], ['limp', (p) => (p.limp = 1)], ['held', (p) => (p.heldBy = 2)], ['hiding', (p) => (p.hiding = 0)],
      ['falling', (p) => Object.assign(p, { y: p.y + 6, grounded: false, coyote: 0 })], ['swimming', (p) => { let x = p.x; while (landHeight(x, p.z) > -3) x += 1; Object.assign(p, { x, y: -1.05 }); }], ['down', (p) => (p.status = 'down')],
    ];
    for (const [why, stop] of stops) {
      const { game, me } = armed(20);
      run(game, 0.2, only(1, { grab: true }));
      expect(me.grip, why).toBe(AIMS);
      stop(me);
      run(game, 2 * TICK, only(1, { grab: true }));
      expect(me.grip, why).toBe(-1);
      game.physics.free();
    }
    const { game, me } = armed(20);
    run(game, 0.2, only(1, { grab: true }));
    run(game, 0.1, only(1, { grab: true, jump: true }));
    expect(me.grip).toBe(-1);
    run(game, 1.5, only(1, { grab: true }));
    expect(me.grip).toBe(AIMS);
  });

  it('stays up through its own kick, and is not loaded meanwhile', () => {
    const { game, me } = armed(20);
    me.powder = 1;
    run(game, 0.3, only(1, { grab: true }));
    tap(game, 1, { grab: true, act: true });
    let down = 0;
    for (let i = 0; i < FUSE + 60; i++) { tap(game, 1, { grab: true }); if (me.grip !== AIMS) down++; }
    expect(down).toBe(0);
    expect(gun(game).loaded).toBe(false);
    run(game, RAM + 1, only(1, { grab: true }));
    expect(gun(game).loaded).toBe(false);
    run(game, RAM + 1);
    expect(gun(game).loaded).toBe(true);
  });

  it('let go while the fuse burns, the shot is still an aimed one, and then the gun comes down', () => {
    for (const held of [1, 6, 15, FUSE - 1]) {
      const { game, me } = armed(20);
      const grips: number[] = [];
      const { fire } = game.musket;
      game.musket.fire = function (w, p, input) { grips.push(p.grip); return fire.call(this, w, p, input); };
      run(game, 0.3, only(1, { grab: true }));
      tap(game, 1, { grab: true, act: true });
      for (let i = 1; i < held; i++) tap(game, 1, { grab: true });
      run(game, (FUSE + 3) * TICK);
      expect(grips, `${held} ticks`).toEqual([AIMS]);
      expect(me.grip).toBe(-1);
      game.physics.free();
    }
    // Never raised, it stays down.
    const { game, me } = armed(20);
    tap(game, 1, { act: true });
    run(game, 0.1);
    expect(me.grip).toBe(-1);
  });

  it('goes where the dot is, and from the hip only about there', () => {
    const { game, me } = armed();
    const from = { ...me };
    const off = (grip: number) => Array.from({ length: 200 }, (_, i) => {
      game.world.time = 30 + i / 60;
      const { from: a, to: b } = game.musket.fire(game.world, Object.assign(me, from, { grip }), { yaw: 1, pitch: -0.5 } as never);
      const [x, y, z] = [b.x - a.x, b.y - a.y, b.z - a.z];
      const long = Math.hypot(x, y, z);
      return Math.acos(Math.min(1, (x * Math.sin(1) * Math.cos(0.5) + y * Math.sin(0.5) + z * Math.cos(1) * Math.cos(0.5)) / long));
    });
    expect(Math.max(...off(AIMS))).toBeLessThan(1e-6);
    const hip = off(-1);
    expect(Math.max(...hip)).toBeLessThanOrEqual(SPREAD + 1e-6);
    expect(hip.reduce((a, b) => a + b) / 200).toBeGreaterThan(SPREAD * 0.5);
    expect(off(-1)).toEqual(hip);
  });

  it('puts down a killer who runs straight at you', () => {
    const { game, me, killer } = armed(14);
    const keys = (id: number) => (id === 0 ? { mz: -1, sprint: true } : { grab: true, pitch: 0.03 });
    run(game, 0.4, keys);
    const from = dist(me, killer);
    run(game, TICK, (id) => ({ ...keys(id), act: id === 1 }));
    run(game, (FUSE + 2) * TICK, keys);
    expect(from).toBeLessThan(13);
    expect(killer.stun).toBeGreaterThan(KNEEL - 0.2);
    expect(me.hp).toBe(3);
  });

  it('is promised by the dot far off when aimed, from the hip only near by', () => {
    for (const [far, grip, sure] of [[18, AIMS, true], [18, -1, false], [5, -1, true]] as const) {
      const { game, me, killer } = armed(far);
      me.grip = grip;
      killer.y = me.y;
      expect(new Aiming().update(game.world, 1, 0, 0.02, 0).sure, `${far} ${grip}`).toBe(sure);
      game.physics.free();
    }
  });

  it('is seen by everybody, the killer too, in the messages as they are', () => {
    const { game } = armed(20);
    run(game, 0.2, only(1, { grab: true, pitch: 0.3 }));
    for (const viewer of [0, 2]) {
      const seen = unpackFrame(packFrame(game.world, viewer), packInfo(game.world)).players[1];
      expect(seen).toMatchObject({ grip: AIMS, tilt: 0.3 });
    }
  });

  it('a guest walks and aims as the host has it', async () => {
    sameLuck();
    vi.useFakeTimers({ toFake: ['performance', 'Date', 'setTimeout', 'clearTimeout'] });
    const net = new FakeNet({ delay: 60, jitter: 10 }, 3);
    const host = new Browser(net, 'ABCDE', true, 'Host');
    const guest = new Browser(net, 'ABCDE', false, 'G1');
    const all = [host, guest];
    runAll(all, 1);
    host.lobby.start(5);
    runAll(all, 1);
    const { game } = host.host;
    const at = meadow();
    const mine = game.world.players[guest.guest.me];
    for (const p of game.world.players) {
      p.role = p.bot && p.id === game.world.players.length - 1 ? 'killer' : 'survivor';
      moveTo(p, at.x + 40, at.z + 40);
    }
    Object.assign(game.world, { phase: 'play', killerWait: 1000 });
    moveTo(mine, at.x, at.z - 5);
    give(game, mine);
    runAll(all, 1);
    guest.guest.stats.fixes.length = 0;
    // Up and down with it four times a second while they go to and fro.
    let ups = 0;
    guest.press = (t) => ({ first: true, mx: Math.sin(t * 3), grab: Math.floor(t * 4) % 2 === 0, pitch: 0.1 });
    runAll(all, 3, () => { if (mine.grip === AIMS) ups++; });
    expect(ups).toBeGreaterThan(20);
    expect(Math.max(...guest.guest.stats.fixes)).toBeLessThan(0.05);
  });
});
