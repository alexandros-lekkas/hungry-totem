/** The stone head that asks you to sell a friend: two heaves, then it stands where it stands (tempter.ts, unearth.ts). */
import * as THREE from 'three';
import { beforeEach, expect, it, vi } from 'vitest';
import './measure';
import type { Tempter as Stone } from '../src/render/tempter';
import { FALLEN, THUD, falls, risen } from '../src/render/unearth';
import { Game } from '../src/sim/game';
import { PIER, PIER_SIZE, floorAt, landHeight, pierPoint } from '../src/sim/island';
import { Deal, OFFER_TIME } from '../src/sim/weight';

const faced = new Set<string>();
Object.assign(document, { getElementById: () => ({ querySelectorAll: () => [], classList: { toggle: (n: string, on: boolean) => (on ? faced.add(n) : faced.delete(n)) } }) });
const { Tempter } = await import('../src/render/tempter');
vi.stubGlobal('innerWidth', 1280);
vi.stubGlobal('innerHeight', 720);

const { world } = new Game(['Ann', 'Bob', 'Cat'].map((name, look) => ({ name, bot: false, look, wants: look === 2 ? 'killer' as const : 'survivor' as const })), 1, 1);
const me = world.players.findIndex((p) => p.role !== 'killer');
const you = world.players[me];
const camera = new THREE.PerspectiveCamera(60, 16 / 9);
const hands = [new THREE.Vector3(), new THREE.Vector3()];
let tempter: Stone;
let seen: { x: number; y: number; z: number; yaw: number; maw: number; sparks: number }[];
let time = 0;
const spot = (() => { for (let i = 0; ; i++) { const [x, z] = [Math.sin(i) * i * 0.2, Math.cos(i) * i * 0.2]; if ([-3, 0, 3].every((a) => [0, 3].every((b) => Math.abs(landHeight(x + a, z + b) - landHeight(x, z)) < 0.3)) && landHeight(x, z) > 1) return { x, z }; } })();

function turn(yaw: number): void {
  you.yaw = you.aim = yaw;
  camera.position.set(you.x - Math.sin(yaw) * 3.5, you.y + 2.2, you.z - Math.cos(yaw) * 3.5);
  camera.lookAt(you.x + Math.sin(yaw) * 4, you.y + 1, you.z + Math.cos(yaw) * 4);
  camera.updateMatrixWorld();
}
const inside = () => tempter as unknown as { up: number; body: { root: THREE.Group; update(s: { maw: number }): void }; heart: THREE.Mesh };
function run(seconds: number): void {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    time += 1 / 60;
    if (you.deal) you.dealTime -= 1 / 60;
    tempter.update(world, me, false, 1 / 60, time, camera, hands);
  }
}
const ask = () => Object.assign(you, { deal: Deal.asked, dealTime: OFFER_TIME, hp: 1 });
const place = () => { const { x, z } = inside().body.root.position; return [x, z]; };

beforeEach(() => {
  world.phase = 'play';
  Object.assign(you, { x: spot.x, z: spot.z, y: landHeight(spot.x, spot.z), role: 'survivor', status: 'up', deal: Deal.none, hp: 1 });
  Object.assign(world.players.find((p) => p !== you && p.role !== 'killer')!, { x: spot.x + 4, z: spot.z + 8, status: 'up', hiding: -1 });
  hands.forEach((h, i) => h.set(you.x + (i ? 0.3 : -0.3), you.y + 1, you.z));
  tempter = new Tempter();
  tempter.begin();
  seen = [];
  const { body } = inside();
  const update = body.update.bind(body);
  vi.spyOn(body, 'update').mockImplementation((s) => { seen.push({ ...body.root.position, yaw: body.root.rotation.y, maw: s.maw, sparks: 0 }); return (update as (...a: unknown[]) => void)(s, 1 / 60, time); });
  turn(0.1);
});

it('comes out in two heaves with a rest between them, and falls back faster', () => {
  const steps = Array.from({ length: 130 }, (_, i) => risen(i / 100));
  expect(steps[45]).toBeGreaterThan(0.4);
  expect(steps[62]).toBeLessThanOrEqual(steps[42]);
  expect(Math.max(...steps)).toBeLessThan(1.1);
  expect(risen(THUD)).toBe(1);
  expect(THUD).toBeLessThan(1.2);
  expect(falls(0)).toBe(1);
  expect(falls(FALLEN)).toBeCloseTo(0);
});

it('stays where it stands, however you turn', () => {
  ask();
  run(2);
  const was = place(), { size } = tempter as unknown as { size: number };
  for (const yaw of [1, 2.6, -2, 0.1]) {
    turn(yaw);
    run(0.6);
    expect(place()).toEqual(was);
    expect((tempter as unknown as { size: number }).size).toBe(size);
    expect(inside().up).toBe(1);
  }
});

it('shows the heart, looks at the friend once, and then only at you', () => {
  ask();
  run(1.9);
  expect(inside().heart.visible).toBe(true);
  run(7.5);
  const yaws = seen.map((s) => s.yaw), rest = yaws.at(-1)!;
  const away = yaws.map((y) => Math.abs(y - rest) > 0.05);
  expect(away.filter((a, i) => a && !away[i - 1])).toHaveLength(1);
});

it('snaps shut when you sell, and something runs into your hands', () => {
  ask();
  run(3);
  expect(seen.at(-1)!.maw).toBe(1);
  const spark = vi.spyOn(tempter.earth, 'spark'), snort = vi.spyOn(tempter.earth, 'snort');
  Object.assign(you, { deal: Deal.none, role: 'traitor', hp: 2 });
  run(0.6);
  expect(seen.at(-1)!.maw).toBe(0);
  expect(inside().heart.visible).toBe(false);
  expect(snort).not.toHaveBeenCalled();
  const [x, y, z] = spark.mock.calls.at(-1)!;
  expect(Math.min(...hands.map((h) => h.distanceTo(new THREE.Vector3(x, y, z))))).toBeLessThan(0.01);
  expect(tempter.flinch).toBeGreaterThan(0.03);
  run(2.5);
  expect(tempter.root.visible).toBe(false);
  expect(tempter.light.power).toBe(0);
});

it('snorts when you stay loyal, gives you the heart, and drops', () => {
  ask();
  run(3);
  const spark = vi.spyOn(tempter.earth, 'spark'), snort = vi.spyOn(tempter.earth, 'snort');
  Object.assign(you, { deal: Deal.none, hp: 2 });
  run(0.4);
  expect(snort).toHaveBeenCalledTimes(1);
  expect(spark).not.toHaveBeenCalled();
  expect(inside().heart.visible).toBe(true);
  run(0.5);
  expect(inside().up).toBeLessThan(0.05);
  run(2.5);
  expect(tempter.root.visible).toBe(false);
});

it('just goes when nobody answers, and can be answered before it is out', () => {
  ask();
  run(OFFER_TIME - 0.05);
  const snort = vi.spyOn(tempter.earth, 'snort');
  you.deal = Deal.none;
  run(3);
  expect(snort).not.toHaveBeenCalled();
  expect(tempter.root.visible).toBe(false);
  for (const early of [0.1, 0.5, 0.9]) {
    ask();
    run(early);
    Object.assign(you, { deal: Deal.none, role: 'survivor' });
    run(3);
    expect(tempter.root.visible).toBe(false);
    expect(faced.size).toBe(0);
  }
});

it('is not drawn for an offer that is somebody else\'s', () => {
  const other = world.players.find((p) => p !== you && p.role !== 'killer')!;
  Object.assign(other, { deal: Deal.asked, dealTime: OFFER_TIME });
  run(2);
  expect(tempter.root.visible).toBe(false);
  expect(tempter.flinch).toBe(0);
  expect(tempter.knocked()).toBe(0);
  other.deal = Deal.none;
});

it('stands on the planks of the pier, and comes out of the water beside it, never on air', () => {
  const at = pierPoint(12);
  Object.assign(you, { ...at, y: PIER_SIZE.top });
  for (const yaw of [0, 1.57, 3.14, 4.71]) {
    turn(PIER.yaw + yaw);
    ask();
    run(1.4);
    const { at: spot } = tempter as unknown as { at: { x: number; y: number; z: number } };
    const floor = floorAt(spot.x, spot.z, PIER_SIZE.top + 0.4, 0.4).y;
    expect(spot.y).toBeCloseTo(Math.max(0, floor), 1);
    you.deal = Deal.none;
    run(3);
  }
});
