/** The fed totem turns towards the killer in the arms that hold it (stare.ts). It must not give his tricks away. */
import { beforeEach, expect, it } from 'vitest';
import { Stare } from '../src/render/stare';
import { Game } from '../src/sim/game';
import { HIMSELF, SUNK, UNSEEN } from '../src/sim/gimmick';

const { world } = new Game(['Ann', 'Bob', 'Cat'].map((name, look) => ({ name, bot: false, look, wants: look ? 'survivor' as const : 'killer' as const })), 1, 1);
const killer = world.players.find((p) => p.role === 'killer')!;
const holder = world.players.find((p) => p !== killer)!;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
let stare: Stare;
/** Lets it look for so many seconds. Gives back the way the stone faces, in the world. */
function look(seconds: number, by = holder.id): number {
  for (let t = 0; t < seconds; t += 1 / 60) stare.step(world, by, wrap((world.players[by]?.yaw ?? 0) + stare.off), 1 / 60);
  return wrap((world.players[by]?.yaw ?? 0) + stare.off);
}
const towards = (x: number, z: number) => Math.atan2(x - holder.x, z - holder.z);
const off = (a: number, b: number) => Math.abs(wrap(a - b));

beforeEach(() => {
  stare = new Stare();
  Object.assign(world, { phase: 'play', killerWait: 0, belly: 80, bloodMoon: false });
  Object.assign(holder, { x: 0, z: 0, yaw: 0.4, status: 'up' });
  Object.assign(killer, { x: -30, z: -20, guise: HIMSELF, under: 0, status: 'up' });
});

it('faces him, however its holder turns, and he may be anywhere', () => {
  for (const [x, z, yaw] of [[-30, -20, 0.4], [-30, -20, 3], [50, 5, -2], [0, 90, 1.5]]) {
    Object.assign(killer, { x, z });
    holder.yaw = yaw;
    expect(off(look(6), towards(x, z))).toBeLessThan(0.31);
  }
});

it('grinds round, and never jumps', () => {
  let was = 0;
  for (let i = 0; i < 300; i++) {
    look(1 / 60);
    expect(off(stare.off, was)).toBeLessThan(0.06);
    was = stare.off;
  }
});

it('is heard when it lets go, not at every step of somebody who turns in circles', () => {
  let heard = 0;
  for (let i = 0; i < 600; i++) {
    holder.yaw += 0.05;
    look(1 / 60);
    if (stare.grinds) heard++;
    stare.grinds = false;
  }
  expect(heard).toBeGreaterThan(1);
  expect(heard).toBeLessThan(5);
});

it('does nothing hungry, in the red night, before he wakes, or in his own hands', () => {
  for (const change of [{ belly: 49 }, { bloodMoon: true }, { killerWait: 5 }, { phase: 'over' as const }]) {
    stare = new Stare();
    Object.assign(world, { belly: 80, bloodMoon: false, killerWait: 0, phase: 'play' }, change);
    look(5);
    expect([stare.off, stare.left]).toEqual([0, undefined]);
    expect(stare.keen).toBeLessThan(0.01);
  }
  Object.assign(world, { phase: 'play', killerWait: 0 });
  stare = new Stare();
  look(5, killer.id);
  expect(stare.off).toBe(0);
});

it('never turns with a borrowed face: it goes on looking where he put it on', () => {
  look(6);
  const [x, z] = [killer.x, killer.z];
  Object.assign(killer, { guise: 3, x: 8, z: 1 });
  expect(off(look(8), towards(x, z))).toBeLessThan(0.31);
  // The same in his own arms, or everybody would see that it is he who holds it.
  const by = look(1, killer.id);
  expect(stare.left).toBeDefined();
  expect(off(by, Math.atan2(x - 8, z - 1))).toBeLessThan(3.2);
  killer.guise = HIMSELF;
  expect(off(look(6), towards(8, 1))).toBeLessThan(0.31);
});

it('loses him under water, among leaves and in the ground, and turns back', () => {
  for (const hides of [{ guise: SUNK }, { guise: UNSEEN }, { under: 1 }]) {
    Object.assign(killer, { guise: HIMSELF, under: 0 });
    look(6);
    expect(Math.abs(stare.off)).toBeGreaterThan(1);
    Object.assign(killer, hides);
    look(6);
    expect(Math.abs(stare.off)).toBeLessThan(0.03);
    expect(stare.left).toBeUndefined();
  }
});
