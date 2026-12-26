/** Once the lock of the post office helps, winding does nothing any more: the crank leaves the hands, hangs still and asks for nothing, and the lamp burns on. */
import { beforeAll, expect, it, vi } from 'vitest';
import { SpringSound } from '../src/audio/spring';
import type { Mixer } from '../src/audio/mixer';
import { AT_HAND, Game, TICK, idleInput, type Input, type Player, type World } from '../src/sim/game';
import { LOCKS, withLock } from '../src/sim/island';
import { mainOffer } from '../src/sim/offer';
import { physicsReady } from '../src/sim/physics';
import { lampOn, out, projectorAt, touchFor, type Vault } from '../src/sim/vaults';
import { PROJECTOR, fromHouse } from '../src/sim/vaulthouse';
import { packFrame, packInfo, unpackFrame } from '../src/net/wire';

beforeAll(() => physicsReady);

function begin() {
  const game = new Game(Array.from({ length: 5 }, (_, i) => ({ name: `P${i}`, bot: false, look: i, wants: i === 1 ? 'killer' as const : 'survivor' as const })), 7, withLock(7, 'slides'));
  const { world } = game;
  Object.assign(world, { phase: 'play', killerWait: 9999, time: 25 });
  const [l, v] = [LOCKS[0], world.vaults![0]];
  const [a, , b, c] = world.players;
  const lamp = projectorAt(l);
  const put = (p: Player, x: number, z: number, to = lamp) => {
    Object.assign(p, fromHouse(l, x, z), { y: l.y, vx: 0, vy: 0, vz: 0, stun: 0, limp: 0, grounded: true });
    p.aim = p.yaw = Math.atan2(to.x - p.x, to.z - p.z);
  };
  const tick = (keys: Record<number, Partial<Input>> = {}) => {
    for (const p of world.players) game.drive(p, { ...idleInput(p.aim), here: true, ...keys[p.id] });
    game.step();
  };
  const run = (seconds: number, keys: Record<number, Partial<Input>> = {}) => { for (let t = 0; t < seconds; t += TICK) tick(keys); };
  put(a, PROJECTOR.x + 1.2, PROJECTOR.z);
  put(b, PROJECTOR.x + 0.2, PROJECTOR.z + 1.1);
  /** Somebody has pushed a plate, and they have tried for almost long enough. */
  const nearly = () => {
    const { vaults } = game as unknown as { vaults: { tried: number[]; turned: number[]; shown: number[] } };
    v.push = [v.answer[0], world.time - 5];
    vaults.turned[0] = 1;
    vaults.tried[0] = 74.5;
  };
  return { game, world, l, v, a, b, c, put, tick, run, nearly };
}
const both = { 0: { use: true }, 2: { use: true } };

it('leaves the hands of everybody who winds in the very tick in which the lock helps, on the screens of guests as well', () => {
  const m = begin();
  m.run(3, both);
  expect([m.a.hold > 2, m.b.hold > 2, m.v.helps]).toEqual([true, true, false]);
  expect(mainOffer(m.world, m.a)?.does).toBe('wind');
  m.nearly();
  let before = 0;
  for (let i = 0; i < 120 && !m.v.helps; i++) { before = Math.min(m.a.hold, m.b.hold); m.tick(both); }
  expect(m.v.helps).toBe(true);
  expect(before).toBeGreaterThan(2);
  const there = unpackFrame(packFrame(m.world, 2), packInfo(m.world)) as unknown as World;
  for (const w of [m.world, there]) for (const id of [0, 2]) {
    const p = w.players[id];
    expect([w.vaults![0].helps, p.hold, touchFor(w, p)?.do, mainOffer(w, p)?.does === 'wind']).toEqual([true, 0, undefined, false]);
  }
  // E still down does nothing, nor pressed again.
  const { lit } = m.v;
  m.run(2, both);
  m.run(0.2);
  m.run(2, both);
  expect([m.a.hold, m.b.hold, m.v.lit]).toEqual([0, 0, lit]);
});

it('does not turn into something else in their hands: a traitor who winds beside a friend confesses nothing', () => {
  const m = begin();
  m.a.role = 'traitor';
  // The friend stands where the traitor looks, behind the lamp.
  m.put(m.b, PROJECTOR.x - 0.75, PROJECTOR.z);
  m.nearly();
  const keys = { 0: { use: true } };
  let held = 0;
  for (let i = 0; i < 60 * 9; i++) { m.tick(keys); if (m.v.helps) held = Math.max(held, m.a.hold); }
  expect([m.v.helps, held]).toEqual([true, 0]);
  // Let go and pressed again it is meant.
  m.run(0.2);
  m.run(1, keys);
  expect(m.a.hold).toBeGreaterThan(0.5);
});

it('burns on while somebody is in the house, whatever was wound, and not for one who hides', () => {
  const m = begin(), on = () => lampOn(m.world, m.v, m.l);
  expect(on()).toBe(m.world.time < m.v.lit!);
  m.v.helps = true;
  m.v.lit = 0;
  m.run(40);
  expect([on(), out(m.v, m.world.time)]).toEqual([true, true]);
  m.a.hiding = m.b.hiding = 0;
  expect(on()).toBe(false);
  m.a.hiding = m.b.hiding = -1;
  for (const p of [m.a, m.b]) m.put(p, 0, 14);
  expect(on()).toBe(false);
  m.put(m.a, 1, 1);
  expect(on()).toBe(true);
  m.v.broken = true;
  expect(on()).toBe(false);
});

it('swings and hangs still, the handle down, and nothing ticks any more', async () => {
  const pen: any = new Proxy({}, { get: (_, k) => (k === 'canvas' ? { width: 1, height: 1 } : () => pen), set: () => true });
  const { Slides } = await import('../src/render/slides');
  const { winding } = await import('../src/render/toil');
  vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, getContext: () => pen }) });
  for (const rate of [30, 60, 144]) for (const wound of [1.3, 2.1, 3.9]) {
    const s = new Slides(), dt = 1 / rate;
    const v = { answer: [1, 3, 5], got: 1, push: [1, 0], lit: 99, dead: 0, open: false, broken: false, helps: false, drums: [], off: [] } as unknown as Vault;
    const go = (from: number, to: number) => { let far = 0; for (let t = from; t < to; t += dt) { const was = winding.spin; s.update(v, { time: t } as World, dt, t, -1, undefined, true); far = Math.max(far, Math.abs(winding.spin - was) / dt); } return far; };
    expect(go(10, 10 + wound)).toBeCloseTo(7, 0);
    v.helps = true;
    expect(go(10 + wound, 11 + wound)).toBeGreaterThan(8);
    go(11 + wound, 16 + wound);
    expect(go(16 + wound, 18 + wound), `${rate} pictures a second`).toBeLessThan(0.05);
    expect(Math.cos(winding.spin)).toBeLessThan(-0.99);
    // Whoever comes later finds it hanging there, and sees no swing.
    const late = new Slides();
    late.update(v, { time: 30 } as World, dt, 30, -1, undefined, true);
    expect(Math.abs(winding.step)).toBeLessThan(0.01);
  }
  vi.unstubAllGlobals();
  const m = begin(), heard: string[] = [], spring = new SpringSound();
  const listen = () => { heard.length = 0; for (let t = 0; t < 4; t += TICK) { m.world.time += TICK; spring.update({ play: (n: string) => void heard.push(n) } as unknown as Mixer, m.world, m.a); } return heard.length; };
  m.v.lit = m.world.time + 20;
  expect(listen()).toBeGreaterThan(5);
  m.v.helps = true;
  expect(listen()).toBe(0);
  expect(AT_HAND).toBe(1.4);
});
