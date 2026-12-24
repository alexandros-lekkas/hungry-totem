import { beforeAll, expect, test } from 'vitest';
import * as THREE from 'three';
import { BOAT, PIER, buildIsland, sizeFor } from '../src/sim/island';
import { Rocking } from '../src/render/rocking';
import { berthOf } from '../src/render/berth';
import { groundAt } from '../src/audio/ground';

beforeAll(() => { buildIsland(7, sizeFor(5)); });
const boat = () => { const o = new THREE.Object3D(); o.position.set(BOAT.x, 0.6, BOAT.z); o.rotation.y = PIER.yaw; o.updateMatrixWorld(); return o; };
const someone = (more = {}) => ({ id: 0, role: 'survivor', status: 'up', hiding: -1, x: BOAT.x, z: BOAT.z, y: 2, vy: 0, grounded: false, ...more });
const world = (p: object, engine = 0) => ({ map: 7, phase: 'play', engine, players: [p] }) as never;

test('the boat gives way at once under whoever lands in it, and is calm again within a second', () => {
  const r = new Rocking();
  const o = boat();
  const p = someone();
  r.step(world(p), o, 1 / 60);
  Object.assign(p, { vy: -6 });
  r.step(world(p), o, 1 / 60);
  Object.assign(p, { vy: 0, y: 0.1, grounded: true });
  const dips = Array.from({ length: 90 }, () => { r.step(world(p), o, 1 / 60); return r.dip; });
  expect(dips[2]).toBeLessThan(-0.02);
  expect(Math.min(...dips)).toBeGreaterThan(-0.09);
  expect(Math.max(...dips.slice(60).map(Math.abs))).toBeLessThan(0.004);
});

test('whoever stands in it already does not knock when the match is first seen', () => {
  const r = new Rocking();
  const p = someone({ y: 0.1, grounded: true });
  for (let i = 0; i < 5; i++) { r.step(world(p, 1), boat(), 1 / 60); expect(r.knocks).toHaveLength(0); expect(r.dip).toBe(0); }
});

test('the motor holds its breath, then bucks once', () => {
  const r = new Rocking();
  const p = someone({ x: 0, z: 0, y: 5, grounded: true });
  r.step(world(p, 0.9), boat(), 1 / 60);
  const at: number[] = [];
  for (let i = 0; i < 60; i++) { r.step(world(p, 1), boat(), 1 / 60); if (r.knocks.some((k) => k.why === 'start')) at.push(i); }
  expect(at).toHaveLength(1);
  expect(at[0] / 60).toBeGreaterThan(0.18);
  expect(at[0] / 60).toBeLessThan(0.25);
});

test('the boards of the boat sound like boards, the water beside it like water', () => {
  const at = { x: BOAT.x, y: 0.1, z: BOAT.z };
  expect(berthOf(at)).toBeDefined();
  expect(groundAt(at as never)).toBe('planks');
  const out = { x: BOAT.x + Math.sin(PIER.yaw) * 12, y: 0, z: BOAT.z + Math.cos(PIER.yaw) * 12 };
  expect(groundAt(out as never)).toBe('water');
});
